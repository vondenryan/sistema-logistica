"""Run the full delivery and fleet lifecycle through the shared gateway."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from html.parser import HTMLParser
from pathlib import Path
import runpy
import sys
from urllib.error import HTTPError
from urllib.parse import urljoin
from urllib.request import Request, urlopen
from uuid import uuid4

from jsonschema import Draft202012Validator, FormatChecker

root = Path(__file__).resolve().parents[1]
problem_schema = root / "workspaces/pessoa-1/contract-tests/schemas/problem.json"
problem_validator = Draft202012Validator(
    json.loads(problem_schema.read_text()), format_checker=FormatChecker()
)
gateway = os.environ.get("P2_SMOKE_URL", "http://127.0.0.1:18000").rstrip("/")
os.environ["P2_SMOKE_URL"] = gateway
p2 = runpy.run_path(str(root / "workspaces/pessoa-2/scripts/smoke-integration.py"))
p3 = runpy.run_path(str(root / "workspaces/pessoa-3/scripts/smoke-integration.py"))
request = p2["request"]


class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts = []

    def handle_starttag(self, tag, attributes):
        if tag == "script" and dict(attributes).get("src"):
            self.scripts.append(dict(attributes)["src"])


def check_gateway():
    with urlopen(gateway + "/ready", timeout=10) as response:
        assert response.status == 200
    with urlopen(gateway + "/", timeout=10) as response:
        assert b"/entregas/#rastreamento" in response.read()
    for path, prefix in (("/pedidos/", "/pedidos/"), ("/frota/vehicles", "/frota/"),
                         ("/entregas/", "/entregas/")):
        parser = Assets()
        with urlopen(gateway + path, timeout=10) as response:
            parser.feed(response.read().decode())
        assert parser.scripts and all(src.startswith(prefix) for src in parser.scripts), path
        for src in parser.scripts:
            with urlopen(urljoin(gateway, src), timeout=10) as response:
                assert response.status == 200 and "javascript" in response.headers.get_content_type()
        try:
            urlopen(gateway + prefix + "assets/missing.js", timeout=10).close()
        except HTTPError as error:
            assert error.code == 404
        else:
            raise AssertionError(f"Asset inexistente em {prefix} deve retornar 404")


def register():
    check_gateway()
    operator = p3["login"]("operator")
    other_store = p3["login"]("other-store")
    request("/vehicles", statuses=(401,), code="UNAUTHENTICATED")
    request("/vehicles", token=other_store, statuses=(403,), code="FORBIDDEN")
    request("/deliveries/my", statuses=(401,), code="UNAUTHENTICATED")

    def create(path, body):
        return request(path, token=operator, statuses=(201,), body=body)[1]

    store_name = f"Loja integrada {uuid4()}"
    request("/stores", body={"name": store_name, "active": True},
            statuses=(401,), code="UNAUTHENTICATED")
    request("/stores", token=other_store, body={"name": store_name, "active": True},
            statuses=(403,), code="FORBIDDEN")
    store = create("/stores", {"name": f"  {store_name}  ", "active": True})
    assert store["name"] == store_name and store["active"]
    assert request(f"/stores/{store['id']}", token=operator)[1] == store
    request("/stores", token=operator, body={"name": store_name.upper(), "active": True},
            statuses=(409,), code="CONFLICT")
    _, reference = request(f"/origins/{p2['ORIGIN']}", token=operator)
    origin = create("/origins", {
        "storeId": store["id"], "type": "STORE", "address": reference["address"], "active": True,
    })
    carrier = create("/carriers", {"name": f"Transportadora {uuid4()}", "active": True})
    supplier = create("/suppliers", {"name": "Fornecedor integrado", "storeId": store["id"]})
    for resource, entity, patch in (
        ("stores", store, {"name": store["name"] + " editada"}),
        ("origins", origin, {"address": {**origin["address"], "latitude": -26.48}}),
        ("carriers", carrier, {"name": carrier["name"] + " editada"}),
        ("suppliers", supplier, {"contactEmail": "fornecedor@example.invalid"}),
    ):
        _, edited = request(f"/{resource}/{entity['id']}", token=operator, method="PATCH", body=patch)
        assert edited["id"] == entity["id"]
    created_driver = create("/drivers", {"name": "Motorista cadastrado no smoke", "active": True})
    vehicle = create("/vehicles", {
        "identifier": f"INT-{uuid4().hex[:10]}", "capacityKg": "3100.000",
        "fleetType": "OWN", "active": True,
    })
    _, drivers = request("/drivers", token=operator)
    for item in drivers["items"]:
        if item["id"] != created_driver["id"] and item["active"]:
            request(f"/drivers/{item['id']}", token=operator, method="PATCH", body={"active": False})
    Path(os.environ["INTEGRATION_FIXTURE_FILE"]).write_text(json.dumps({
        "store": store["id"], "origin": origin["id"], "driver": created_driver["id"],
        "vehicle": vehicle["id"],
    }))


def lifecycle():
    check_gateway()
    operator = p3["login"]("operator")
    other_store = p3["login"]("other-store")
    driver = p3["login"]("journey-driver")
    other_driver = p3["login"]("other-driver")
    state = json.loads(Path(os.environ["INTEGRATION_FIXTURE_FILE"]).read_text())
    recipient = f"cliente-{uuid4().hex}@example.invalid"

    for method, status, code in (
        ("PUT", 405, "METHOD_NOT_ALLOWED"),
        ("POST", 415, "UNSUPPORTED_MEDIA_TYPE"),
    ):
        invalid = Request(
            gateway + "/api/v1/orders",
            data=b"{}",
            method=method,
            headers={"Authorization": f"Bearer {operator}", "Content-Type": "text/plain"},
        )
        try:
            with urlopen(invalid, timeout=15) as response:
                raise AssertionError(f"{method} /orders returned HTTP {response.status}")
        except HTTPError as error:
            with error:
                assert error.code == status
                assert error.headers.get_content_type() == "application/problem+json"
                if status == 405:
                    methods = {value.strip() for value in error.headers["Allow"].split(",")}
                    assert {"GET", "POST"} <= methods
                problem = json.load(error)
                problem_validator.validate(problem)
                assert problem["status"] == status and problem["code"] == code

    def order_payload(email=None):
        return {
            "storeId": state["store"], "originId": state["origin"],
            "destination": {"line1": "Rua Destino, 12", "city": "Cidade Fictícia",
                            "state": "SC", "country": "BR", "latitude": -26.49, "longitude": -49.08},
            "recipientName": "Cliente de teste", "recipientEmail": email,
            "items": [{"description": "Carga fictícia", "quantity": 1, "unitWeightKg": "3000.000"}],
        }

    def create_order(email=None, destination_coordinates=None):
        payload = order_payload(email)
        if destination_coordinates is not None:
            payload["destination"].update(destination_coordinates)
        _, order = request("/orders", token=operator, statuses=(201,), body=payload)
        _, updated = request(f"/orders/{order['orderId']}", token=operator, method="PATCH",
                             body={**payload, "recipientName": "Cliente atualizado"})
        assert updated["recipientName"] == "Cliente atualizado"
        for _ in range(2):
            _, confirmed = request(f"/orders/{order['orderId']}/confirm", token=operator, body={})
            assert confirmed["status"] == "CONFIRMED"
        return order

    def make_route(order):
        _, route = request("/routes", token=operator, statuses=(201,), body={
            "originId": state["origin"], "orderIds": [order["orderId"]],
        })
        return f"/routes/{route['routeId']}"

    def assign(path):
        _, route = request(path + "/assign", token=operator, body={})
        assert route["driverId"] == state["driver"] and route["vehicleId"] == state["vehicle"]
        return request(f"/fleet/assignments/{route['routeId']}", token=operator)[1]

    _, rejected = request("/orders", token=operator, body={"originId": "not-a-uuid"},
                          statuses=(400,), code="VALIDATION_ERROR")
    assert rejected["details"] == [{"field": "originId", "reason": "INVALID_VALUE"}]

    for field, payload in (
        ("body", {"extraField": True}),
        ("destination", {"destination": {"extraField": True}}),
        ("items.0", {"items": [{"extraField": True}]}),
    ):
        _, problem = request("/orders", token=operator, body=payload,
                             statuses=(400,), code="VALIDATION_ERROR")
        problem_validator.validate(problem)
        assert problem["details"] == [{"field": field, "reason": "UNKNOWN_FIELD"}]

    for overrides, field, reason in (
        ({"storeId": str(uuid4())}, "storeId", "STORE_NOT_FOUND"),
        ({"originId": str(uuid4())}, "originId", "ORIGIN_NOT_FOUND_FOR_STORE"),
        ({"originId": p2["ORIGIN"]}, "originId", "ORIGIN_NOT_FOUND_FOR_STORE"),
    ):
        _, problem = request("/orders", token=operator, body={**order_payload(), **overrides},
                             statuses=(404,), code="NOT_FOUND")
        assert problem["details"] == [{"field": field, "reason": reason}]

    _, hidden = request("/orders", token=other_store, body=order_payload(),
                        statuses=(404,), code="NOT_FOUND")
    assert hidden["details"] == []

    unreachable = create_order(destination_coordinates={"latitude": 0, "longitude": 0})
    unreachable_quote = f"/orders/{unreachable['orderId']}/freight-quote"
    _, blocked_quote = request(unreachable_quote, token=operator, body={},
                               statuses=(422,), code="PRECONDITION_FAILED")
    assert blocked_quote["details"] == [{"field": "coordinates", "reason": "OSRM_NO_SEGMENT"}]
    request(unreachable_quote, token=operator, statuses=(404,), code="NOT_FOUND")

    order = create_order(recipient)
    order_path = f"/orders/{order['orderId']}"
    quote_path = order_path + "/freight-quote"
    request(quote_path, token=operator, statuses=(404,), code="NOT_FOUND")
    _, freight = request(quote_path, token=operator, body={})
    assert request(quote_path, token=operator)[1] == freight
    assert request(quote_path, token=operator, body={})[1] == freight
    request(quote_path, token=other_store, statuses=(404,), code="NOT_FOUND")
    assert request(order_path + "/route", token=operator)[1].get("routeId") is None
    route = make_route(order)
    link = request(order_path + "/route", token=operator)[1]
    assert link["routeId"] == route.rsplit("/", 1)[1]
    request("/routes", token=other_store, statuses=(403,), code="FORBIDDEN")
    request("/routes", token=driver, statuses=(403,), code="FORBIDDEN")
    request("/routes?page=-1", token=operator, statuses=(400,), code="VALIDATION_ERROR")
    request(order_path + "/route", token=other_store, statuses=(403,), code="FORBIDDEN")
    reservation = assign(route)
    assert assign(route) == reservation
    request(route + "/start", token=operator, body={})
    _, blocked = request(route + "/complete", token=operator, body={}, statuses=(422,),
                         code="PRECONDITION_FAILED")
    assert blocked["details"] == [
        {"field": f"orders.{order['orderId']}", "reason": "DELIVERY_PENDING"}
    ]
    assert request(route, token=operator)[1]["status"] == "IN_PROGRESS"
    _, listed = request("/routes?size=1", token=operator)
    assert listed["items"][0] == {"routeId": link["routeId"], "status": "IN_PROGRESS"}
    _, mine = request("/deliveries/my", token=driver)
    assert mine["totalItems"] == 1 and mine["items"][0]["orderId"] == order["orderId"]
    _, other_driver_deliveries = request("/deliveries/my", token=other_driver)
    assert other_driver_deliveries["items"] == [] and other_driver_deliveries["totalItems"] == 0
    request("/deliveries/my", token=other_store, statuses=(403,), code="FORBIDDEN")
    path = f"/deliveries/{mine['items'][0]['deliveryId']}"
    assert request(path, token=driver)[1]["orderId"] == order["orderId"]
    assert request(path, token=operator)[1]["orderId"] == order["orderId"]
    for endpoint in (path, path + "/events"):
        request(endpoint, statuses=(401,), code="UNAUTHENTICATED")
        for actor in (other_driver, other_store):
            request(endpoint, token=actor, statuses=(403,), code="FORBIDDEN")
    request(path + "/status", token=other_driver, method="PATCH", body={"status": "IN_TRANSIT"},
            statuses=(403, 404))
    for payload in ({"status": "IN_TRANSIT"},
                    {"status": "FAILED_ATTEMPT", "reason": "Local fechado"},
                    {"status": "ASSIGNED"}, {"status": "IN_TRANSIT"}):
        request(path + "/status", token=driver, method="PATCH", body=payload)
    complete = {"receiverName": "Recebedor fictício"}
    _, delivered = request(path + "/complete", token=driver, body=complete)
    assert delivered["status"] == "DELIVERED"
    _, history = request(path + "/events", token=driver)
    assert request(path + "/complete", token=driver, body=complete)[1] == delivered
    assert request(path + "/events", token=driver)[1] == history

    tracking = f"/tracking/{order['trackingCode']}"
    _, public = request(tracking)
    assert set(public) == {"status", "milestones"} and public["status"] == "DELIVERED"
    assert all(set(event) == {"status", "at"} for event in public["milestones"])
    request("/tracking/TRK-inexistente", statuses=(404,), code="NOT_FOUND")
    request(tracking, method="POST", body={}, statuses=(401,), code="UNAUTHENTICATED")
    p3["verify_documents"](order["orderId"], operator, other_store, freight["amount"])
    p3["wait_for_mail"](recipient)

    request(route + "/complete", token=other_store, body={}, statuses=(403,), code="FORBIDDEN")
    _, completed = request(route + "/complete", token=operator, body={})
    assert completed["status"] == "COMPLETED"
    assert request(order_path + "/route", token=operator)[1] == link
    assert request(quote_path, token=operator)[1] == freight
    assert request(route + "/complete", token=operator, body={})[1] == completed
    contenders = [make_route(create_order()) for _ in range(2)]
    _, first_page = request("/routes?size=1", token=operator)
    _, second_page = request("/routes?page=1&size=1", token=operator)
    assert first_page["hasNext"] and second_page["hasNext"]
    assert {first_page["items"][0]["routeId"], second_page["items"][0]["routeId"]} == {
        candidate.rsplit("/", 1)[1] for candidate in contenders
    }
    _, third_page = request("/routes?page=2&size=1", token=operator)
    assert third_page == {
        "items": [{"routeId": link["routeId"], "status": "COMPLETED"}],
        "hasNext": False,
    }

    def reserve(path):
        return request(path + "/assign", token=operator, body={}, statuses=(200, 409))

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(reserve, contenders))
    assert sorted(status for status, _ in results) == [200, 409]
    for candidate, (status, result) in zip(contenders, results):
        if status == 409:
            assert result["code"] == "NO_ELIGIBLE_RESOURCE"
        else:
            reused = assign(candidate)
            assert reused["assignmentId"] != reservation["assignmentId"]
    print("Jornada integrada aprovada pelo gateway, com liberação e reutilização da frota.")


if __name__ == "__main__":
    if sys.argv[1:] == ["register"]:
        register()
    else:
        lifecycle()
