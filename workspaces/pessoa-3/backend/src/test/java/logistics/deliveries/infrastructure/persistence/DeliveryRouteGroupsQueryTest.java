package logistics.deliveries.infrastructure.persistence;

import static org.junit.jupiter.api.Assertions.assertEquals;

import contracts.v1.DeliveryStatus;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import logistics.deliveries.domain.Delivery;
import logistics.deliveries.domain.DeliveryRepository;
import logistics.deliveries.domain.DeliveryRouteGroup;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

/** Executa a consulta de janela por rota no banco, não em memória. */
@SpringBootTest
@Transactional
class DeliveryRouteGroupsQueryTest {
  @Autowired private DeliveryRepository repository;

  private static final Instant BASE = Instant.parse("2026-11-01T12:00:00Z");

  private UUID route(int deliveries, int minutesAgo) {
    UUID routeId = UUID.randomUUID();
    for (int i = 0; i < deliveries; i++) {
      Instant at = BASE.minusSeconds(60L * minutesAgo).plusSeconds(i);
      repository.save(
          new Delivery(
              UUID.randomUUID(), UUID.randomUUID(), routeId, DeliveryStatus.ASSIGNED, null, at, at));
    }
    return routeId;
  }

  @Test
  void returnsOnlyRoutesCrossingThePageWindow() {
    UUID oldest = route(3, 300);
    UUID middle = route(4, 200);
    UUID newest = route(2, 100);
    UUID otherDriver = route(5, 50);
    List<UUID> driverRoutes = List.of(oldest, middle, newest);

    // Listagem: newest [0,2) · middle [2,6) · oldest [6,9). A rota de outro motorista não entra.
    assertEquals(
        List.of(new DeliveryRouteGroup(newest, 0, 2), new DeliveryRouteGroup(middle, 2, 4)),
        repository.findRouteGroupsInWindow(driverRoutes, 0, 3));
    assertEquals(
        List.of(new DeliveryRouteGroup(middle, 2, 4)),
        repository.findRouteGroupsInWindow(driverRoutes, 3, 3));
    assertEquals(
        List.of(new DeliveryRouteGroup(oldest, 6, 3)),
        repository.findRouteGroupsInWindow(driverRoutes, 6, 3));
    assertEquals(List.of(), repository.findRouteGroupsInWindow(driverRoutes, 9, 3));
    assertEquals(9, repository.countByRouteIds(driverRoutes));
    assertEquals(
        List.of(new DeliveryRouteGroup(otherDriver, 0, 5)),
        repository.findRouteGroupsInWindow(List.of(otherDriver), 0, 20));
  }
}
