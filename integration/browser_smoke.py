"""Check navigation, authentication and reload in a real browser."""
import os
from uuid import uuid4
from playwright.sync_api import expect, sync_playwright

base = os.environ["P2_SMOKE_URL"]
password = os.environ["P2_SMOKE_PASSWORD"]


def login(page, account):
    page.get_by_label("E-mail", exact=True).fill(f"sprint4-{account}@example.invalid")
    page.get_by_label("Senha", exact=True).fill(password)
    page.get_by_role("button", name="Entrar").click()


def check_theme(page):
    brand = page.locator(".top .brand")
    expect(brand).to_contain_text("HexLog")
    assert "svg" in brand.locator(".mark").evaluate("(mark) => getComputedStyle(mark).backgroundImage")
    assert page.locator("html").evaluate("(root) => getComputedStyle(root).backgroundColor") == "rgb(244, 247, 244)"


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
    page = browser.new_page()
    page.goto(base)
    check_theme(page)
    page.get_by_role("link", name="Pedidos, frete e rotas").click()
    check_theme(page)
    login(page, "operator")
    expect(page.get_by_role("heading", name="Pedidos", exact=True)).to_be_visible()
    page.reload()
    expect(page.get_by_role("heading", name="Pedidos", exact=True)).to_be_visible()
    page.get_by_role("button", name="Rotas", exact=True).click()
    expect(page.get_by_role("heading", name="Rotas cadastradas")).to_be_visible()
    saved_routes = page.get_by_role("table")
    active_route = saved_routes.get_by_role("row").filter(has_text="Atribuída")
    expect(active_route).to_have_count(1)
    route_id = active_route.get_by_role("cell").first.inner_text()
    page.reload()
    expect(page.get_by_role("heading", name="Pedidos", exact=True)).to_be_visible()
    page.get_by_role("button", name="Rotas", exact=True).click()
    saved_routes.get_by_role("row").filter(has_text=route_id).get_by_role(
        "button", name="Abrir rota"
    ).click()
    expect(page.get_by_role("heading", name=f"Rota {route_id}", exact=True)).to_be_visible()
    page.get_by_role("link", name="Módulos", exact=True).click()
    page.get_by_role("link", name="Parceiros e frota").click()
    check_theme(page)
    # A sessão aberta em /pedidos vale para os outros módulos.
    expect(page.get_by_role("button", name="Entrar", exact=True)).to_have_count(0)
    page.get_by_role("button", name="Cadastrar loja", exact=True).click()
    name = f"Loja Chromium {uuid4()}"
    page.get_by_label("Nome da loja", exact=True).fill(name)
    with page.expect_response(lambda result: result.url == base + "/api/v1/stores"
                              and result.request.method == "POST") as saved:
        page.get_by_role("button", name="Salvar", exact=True).click()
    assert saved.value.status == 201
    store = saved.value.json()
    assert store["name"] == name and store["active"]
    expect(page.get_by_text(f"Loja criada. UUID: {store['id']}", exact=True)).to_be_visible()
    expect(page.get_by_role("row").filter(has_text=store["id"])).to_contain_text(name)
    page.get_by_role("link", name="Origens", exact=True).click()
    page.get_by_role("button", name="Cadastrar origem", exact=True).click()
    page.get_by_label("Loja vinculada").select_option(store["id"])
    page.get_by_label("Endereço — linha 1").fill("Rua Exemplo, 100")
    page.get_by_label("Cidade", exact=True).fill("Jaraguá do Sul")
    page.get_by_label("UF", exact=True).fill("SC")
    page.get_by_label("CEP", exact=True).fill(" 01234567 ")
    page.get_by_label("Latitude", exact=True).fill("-26,48")
    page.get_by_label("Longitude", exact=True).fill("-49.07")
    with page.expect_response(lambda result: result.url == base + "/api/v1/origins"
                              and result.request.method == "POST") as saved_origin:
        page.get_by_role("button", name="Salvar", exact=True).click()
    assert saved_origin.value.status == 201
    origin = saved_origin.value.json()
    assert origin["address"]["latitude"] == -26.48 and origin["address"]["longitude"] == -49.07
    assert origin["address"]["postalCode"] == "01234567"
    expect(page.get_by_role("row").filter(has_text=origin["id"])).to_be_visible()
    page.get_by_role("link", name="Veículos", exact=True).click()
    page.reload()
    expect(page.get_by_role("heading", name="Veículos", exact=True)).to_be_visible()
    expect(page).to_have_url(base + "/frota/vehicles")
    page.get_by_role("button", name="Sair", exact=True).click()
    login(page, "other-store")
    expect(page).to_have_url(base + "/frota/stores")
    expect(page.get_by_role("link", name="Veículos", exact=True)).to_have_count(0)
    page.get_by_role("link", name="Módulos", exact=True).click()
    page.get_by_role("link", name="Rastreamento público", exact=True).click()
    expect(page.get_by_label("Código de rastreamento")).to_be_visible()
    check_theme(page)
    page.reload()
    expect(page.get_by_label("Código de rastreamento")).to_be_visible()
    # Ainda conectado como loja (sessão compartilhada): só vê as abas do seu perfil.
    expect(page.get_by_role("button", name="Documentos", exact=True)).to_be_visible()
    expect(page.get_by_role("button", name="Painel do Motorista")).to_have_count(0)
    page.get_by_role("button", name="Sair", exact=True).click()
    page.get_by_role("button", name="Entrar", exact=True).click()
    login(page, "journey-driver")
    expect(page.get_by_role("heading", name="Minhas Entregas", exact=False)).to_be_visible()
    page.reload()
    expect(page.get_by_role("heading", name="Minhas Entregas", exact=False)).to_be_visible()
    for path in ("/", "/pedidos/", "/frota/vehicles", "/entregas/#rastreamento"):
        mobile = browser.new_page(viewport={"width": 375, "height": 800})
        mobile.goto(base + path)
        check_theme(mobile)
        assert mobile.evaluate("document.documentElement.scrollWidth === window.innerWidth"), path
        mobile.close()
    browser.close()
print("Chromium verificou navegação, login, permissões da loja e recarga dos três módulos.")
