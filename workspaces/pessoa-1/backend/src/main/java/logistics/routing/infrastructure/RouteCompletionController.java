package logistics.routing.infrastructure;

import contracts.v1.*;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import logistics.orders.application.OrderService;
import logistics.routing.application.RouteStore;
import org.springframework.context.annotation.Profile;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("integration")
@RequestMapping("/api/v1")
class RouteCompletionController {
  private final RouteStore routes;
  private final OrderService orders;
  private final CurrentActorPort actors;
  private final DeliveryStatusPort deliveries;
  private final FleetReleasePort fleet;
  private final TransactionTemplate transactions;

  RouteCompletionController(
      RouteStore routes,
      OrderService orders,
      CurrentActorPort actors,
      DeliveryStatusPort deliveries,
      FleetReleasePort fleet,
      TransactionTemplate transactions) {
    this.routes = routes;
    this.orders = orders;
    this.actors = actors;
    this.deliveries = deliveries;
    this.fleet = fleet;
    this.transactions = transactions;
  }

  private void requireOperator() {
    var role = actors.requireActor().role();
    if (role != Role.ADMIN && role != Role.OPERATOR) throw new ContractException("FORBIDDEN");
  }

  record OrderRoute(UUID routeId) {}

  @GetMapping("/orders/{id}/route")
  OrderRoute orderRoute(@PathVariable UUID id) {
    requireOperator();
    orders.get(id);
    return new OrderRoute(routes.findRouteIdByOrderId(id).orElse(null));
  }

  @PostMapping("/routes/{id}/complete")
  RouteSnapshot complete(@PathVariable UUID id, @RequestBody Map<String, Object> body) {
    requireOperator();
    if (!body.isEmpty()) throw new ContractException("VALIDATION_ERROR");

    return transactions.execute(
        tx -> {
          var route = routes.get(id, true);
          if (route.status() == RouteStatus.COMPLETED) return route;
          if (route.status() != RouteStatus.IN_PROGRESS)
            throw new ContractException("CONFLICT", detail("route", "ROUTE_NOT_IN_PROGRESS"));
          for (UUID orderId : route.orderIds()) {
            DeliverySnapshot delivery;
            try {
              delivery = deliveries.getByOrderId(orderId);
            } catch (ContractException e) {
              if (!"NOT_FOUND".equals(e.code())) throw e;
              throw pending(orderId);
            }
            if (!id.equals(delivery.routeId()) || delivery.status() != DeliveryStatus.DELIVERED) {
              throw pending(orderId);
            }
          }
          routes.complete(id);
          UUID eventId =
              UUID.nameUUIDFromBytes(("route-completed:" + id).getBytes(StandardCharsets.UTF_8));
          fleet.release(new ReleaseRequest(id, eventId, ReleaseReason.ROUTE_COMPLETED));
          return routes.get(id, false);
        });
  }

  private static ContractException pending(UUID orderId) {
    return new ContractException(
        "PRECONDITION_FAILED", detail("orders." + orderId, "DELIVERY_PENDING"));
  }

  private static List<Map<String, String>> detail(String field, String reason) {
    return List.of(Map.of("field", field, "reason", reason));
  }
}
