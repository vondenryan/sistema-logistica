package logistics.deliveries.application;

import static org.junit.jupiter.api.Assertions.*;

import contracts.v1.AddressSnapshot;
import contracts.v1.ContractException;
import contracts.v1.DeliverySnapshot;
import contracts.v1.DeliveryStatus;
import contracts.v1.OrderSnapshot;
import contracts.v1.OrderStatus;
import contracts.v1.RouteSnapshot;
import contracts.v1.RouteStatus;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import logistics.deliveries.domain.Delivery;
import logistics.deliveries.domain.DeliveryEvent;
import logistics.deliveries.domain.DeliveryRepository;
import logistics.fakes.FakeCurrentActorPort;
import logistics.fakes.FakeOrderSnapshotPort;
import logistics.fakes.FakeRouteSnapshotPort;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class DeliveryServicePortTest {
  private InMemoryDeliveryRepository deliveryRepository;
  private FakeOrderSnapshotPort fakeOrders;
  private FakeRouteSnapshotPort fakeRoutes;
  private FakeCurrentActorPort fakeActor;
  private DeliveryService deliveryService;

  private UUID canonicalOrderId;
  private UUID canonicalRouteId;

  @BeforeEach
  void setUp() {
    deliveryRepository = new InMemoryDeliveryRepository();
    fakeOrders = new FakeOrderSnapshotPort();
    fakeRoutes = new FakeRouteSnapshotPort();
    fakeActor = new FakeCurrentActorPort();

    deliveryService =
        new DeliveryService(deliveryRepository, fakeOrders, fakeRoutes, fakeRoutes, fakeActor);

    canonicalOrderId = FakeOrderSnapshotPort.CANONICAL_ORDER_ID;
    canonicalRouteId = FakeRouteSnapshotPort.CANONICAL_ROUTE_ID;
  }

  @Test
  @DisplayName("ensureCreated creates a new PENDING delivery for a CONFIRMED order")
  void testEnsureCreatedSuccess() {
    UUID eventId = UUID.randomUUID();
    DeliverySnapshot snapshot = deliveryService.ensureCreated(canonicalOrderId, eventId);

    assertNotNull(snapshot);
    assertEquals(canonicalOrderId, snapshot.orderId());
    assertEquals(DeliveryStatus.PENDING, snapshot.status());
    assertNull(snapshot.routeId());

    assertEquals(1, deliveryRepository.events.size());
    DeliveryEvent event = deliveryRepository.events.get(0);
    assertEquals(DeliveryStatus.PENDING, event.toStatus());
    assertEquals(eventId, event.id());
  }

  @Test
  @DisplayName("ensureCreated is idempotent and does not create duplicate deliveries")
  void testEnsureCreatedIdempotent() {
    DeliverySnapshot first = deliveryService.ensureCreated(canonicalOrderId, UUID.randomUUID());
    DeliverySnapshot second = deliveryService.ensureCreated(canonicalOrderId, UUID.randomUUID());

    assertEquals(first.deliveryId(), second.deliveryId());
    assertEquals(first.orderId(), second.orderId());
    assertEquals(1, deliveryRepository.deliveries.size());
  }

  @Test
  @DisplayName("ensureCreated throws PRECONDITION_FAILED if order is in DRAFT status")
  void testEnsureCreatedFailsIfDraft() {
    UUID draftOrderId = UUID.randomUUID();
    OrderSnapshot draftOrder =
        new OrderSnapshot(
            draftOrderId,
            UUID.randomUUID(),
            UUID.randomUUID(),
            OrderStatus.DRAFT,
            new AddressSnapshot(
                "Rua", null, "Cidade", "SC", null, "BR", BigDecimal.ZERO, BigDecimal.ZERO),
            new AddressSnapshot(
                "Rua", null, "Cidade", "SC", null, "BR", BigDecimal.ZERO, BigDecimal.ZERO),
            "Cliente",
            null,
            null,
            new BigDecimal("10.000"),
            null,
            "BRL");
    fakeOrders.register(draftOrder);

    ContractException ex =
        assertThrows(
            ContractException.class,
            () -> deliveryService.ensureCreated(draftOrderId, UUID.randomUUID()));
    assertEquals("PRECONDITION_FAILED", ex.code());
  }

  @Test
  @DisplayName("ensureCreated throws NOT_FOUND if order does not exist")
  void testEnsureCreatedFailsIfOrderNotFound() {
    UUID unknownId = UUID.randomUUID();
    ContractException ex =
        assertThrows(
            ContractException.class,
            () -> deliveryService.ensureCreated(unknownId, UUID.randomUUID()));
    assertEquals("NOT_FOUND", ex.code());
  }

  @Test
  @DisplayName("getMyDeliveries orders stops before paginating a route split across pages")
  void testMyDeliveriesOrdersStopsAcrossPages() {
    UUID driverId = UUID.randomUUID();
    UUID routeId = UUID.randomUUID();
    UUID first = UUID.randomUUID();
    UUID second = UUID.randomUUID();
    UUID third = UUID.randomUUID();
    fakeRoutes.register(
        new RouteSnapshot(
            routeId,
            UUID.randomUUID(),
            UUID.randomUUID(),
            RouteStatus.ASSIGNED,
            List.of(first, second, third),
            driverId,
            UUID.randomUUID(),
            null));
    // A criação não segue a ordem das paradas: o banco devolve 2ª, 3ª, 1ª.
    java.time.Instant base = java.time.Instant.parse("2026-11-14T12:00:00Z");
    deliveryRepository.save(delivery(first, routeId, base));
    deliveryRepository.save(delivery(third, routeId, base.plusSeconds(60)));
    deliveryRepository.save(delivery(second, routeId, base.plusSeconds(120)));
    fakeActor.asDriver(driverId);

    DeliveryPage firstPage = deliveryService.getMyDeliveries(0, 2);
    DeliveryPage secondPage = deliveryService.getMyDeliveries(1, 2);

    assertEquals(
        List.of(first, second), firstPage.items().stream().map(DriverDelivery::orderId).toList());
    assertEquals(List.of(1, 2), firstPage.items().stream().map(DriverDelivery::stopSequence).toList());
    assertEquals(List.of(third), secondPage.items().stream().map(DriverDelivery::orderId).toList());
    assertEquals(3, secondPage.items().get(0).stopSequence());
    assertEquals(3, firstPage.totalItems());
    assertTrue(deliveryService.getMyDeliveries(2, 2).items().isEmpty());
  }

  @Test
  @DisplayName("getMyDeliveries loads only the routes on the page for a long driver history")
  void testMyDeliveriesLoadsOnlyPageRoutes() {
    UUID driverId = UUID.randomUUID();
    java.time.Instant base = java.time.Instant.parse("2026-11-01T12:00:00Z");
    List<List<UUID>> routeOrders = new ArrayList<>();
    List<UUID> routeIds = new ArrayList<>();
    // 6 rotas antigas com 3 paradas cada (18 entregas); a mais recente é criada por último.
    for (int r = 0; r < 6; r++) {
      UUID routeId = UUID.randomUUID();
      List<UUID> orders = List.of(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID());
      fakeRoutes.register(
          new RouteSnapshot(
              routeId, UUID.randomUUID(), UUID.randomUUID(), RouteStatus.COMPLETED, orders,
              driverId, UUID.randomUUID(), null));
      // Criadas na ordem 3ª, 1ª, 2ª parada.
      int[] creation = {2, 0, 1};
      for (int i = 0; i < 3; i++) {
        deliveryRepository.save(
            delivery(orders.get(creation[i]), routeId, base.plusSeconds(600L * r + i)));
      }
      routeOrders.add(orders);
      routeIds.add(routeId);
    }
    fakeActor.asDriver(driverId);

    // Página de 4 itens a partir do item 4: 2ª e 3ª paradas da rota mais nova-1 e 1ª e 2ª da seguinte.
    DeliveryPage page = deliveryService.getMyDeliveries(1, 4);

    List<UUID> newestMinus1 = routeOrders.get(4);
    List<UUID> newestMinus2 = routeOrders.get(3);
    assertEquals(
        List.of(newestMinus1.get(1), newestMinus1.get(2), newestMinus2.get(0), newestMinus2.get(1)),
        page.items().stream().map(DriverDelivery::orderId).toList());
    assertEquals(18, page.totalItems());
    assertEquals(List.of(routeIds.get(4), routeIds.get(3)), deliveryRepository.loadedRoutes);
    assertEquals(0, deliveryRepository.bulkLoads);
  }

  private static Delivery delivery(UUID orderId, UUID routeId, java.time.Instant createdAt) {
    return new Delivery(
        UUID.randomUUID(), orderId, routeId, DeliveryStatus.ASSIGNED, null, createdAt, createdAt);
  }

  @Test
  @DisplayName("assignRoute assigns route to an existing PENDING delivery")
  void testAssignRouteSuccess() {
    deliveryService.ensureCreated(canonicalOrderId, UUID.randomUUID());

    UUID eventId = UUID.randomUUID();
    DeliverySnapshot snapshot =
        deliveryService.assignRoute(canonicalOrderId, canonicalRouteId, eventId);

    assertEquals(DeliveryStatus.ASSIGNED, snapshot.status());
    assertEquals(canonicalRouteId, snapshot.routeId());

    assertEquals(2, deliveryRepository.events.size());
    DeliveryEvent assignEvent = deliveryRepository.events.get(1);
    assertEquals(DeliveryStatus.ASSIGNED, assignEvent.toStatus());
    assertEquals(eventId, assignEvent.id());
  }

  @Test
  @DisplayName("assignRoute is idempotent when called again with same route")
  void testAssignRouteIdempotent() {
    deliveryService.ensureCreated(canonicalOrderId, UUID.randomUUID());
    DeliverySnapshot first =
        deliveryService.assignRoute(canonicalOrderId, canonicalRouteId, UUID.randomUUID());
    DeliverySnapshot second =
        deliveryService.assignRoute(canonicalOrderId, canonicalRouteId, UUID.randomUUID());

    assertEquals(first.deliveryId(), second.deliveryId());
    assertEquals(first.routeId(), second.routeId());
    assertEquals(DeliveryStatus.ASSIGNED, second.status());
  }

  @Test
  @DisplayName("[P2] assignRoute throws CONFLICT if route is PLANNED (no driver/vehicle assigned yet)")
  void testAssignRouteConflictIfRoutePlanned() {
    deliveryService.ensureCreated(canonicalOrderId, UUID.randomUUID());

    UUID plannedRouteId = UUID.randomUUID();
    RouteSnapshot plannedRoute =
        new RouteSnapshot(
            plannedRouteId,
            UUID.randomUUID(),
            UUID.randomUUID(),
            RouteStatus.PLANNED,          // not yet assigned — must be rejected
            List.of(canonicalOrderId),    // order IS in route, but route not assigned
            null,                         // no driver
            null,                         // no vehicle
            null);
    fakeRoutes.register(plannedRoute);

    ContractException ex =
        assertThrows(
            ContractException.class,
            () -> deliveryService.assignRoute(canonicalOrderId, plannedRouteId, UUID.randomUUID()));
    assertEquals("CONFLICT", ex.code());
  }

  @Test
  @DisplayName("[P2] assignRoute throws CONFLICT if route does not contain the orderId")
  void testAssignRouteConflictIfNotInRoute() {
    deliveryService.ensureCreated(canonicalOrderId, UUID.randomUUID());

    UUID otherRouteId = UUID.randomUUID();
    RouteSnapshot otherRoute =
        new RouteSnapshot(
            otherRouteId,
            UUID.randomUUID(),
            UUID.randomUUID(),
            RouteStatus.ASSIGNED,
            List.of(UUID.randomUUID()), // Does not contain canonicalOrderId
            UUID.randomUUID(),
            UUID.randomUUID(),
            null);
    fakeRoutes.register(otherRoute);

    ContractException ex =
        assertThrows(
            ContractException.class,
            () ->
                deliveryService.assignRoute(
                    canonicalOrderId, otherRouteId, UUID.randomUUID()));
    assertEquals("CONFLICT", ex.code());
  }

  @Test
  @DisplayName("getByOrderId returns snapshot for existing delivery and NOT_FOUND for unknown")
  void testGetByOrderId() {
    deliveryService.ensureCreated(canonicalOrderId, UUID.randomUUID());

    DeliverySnapshot snapshot = deliveryService.getByOrderId(canonicalOrderId);
    assertNotNull(snapshot);
    assertEquals(canonicalOrderId, snapshot.orderId());

    UUID unknown = UUID.randomUUID();
    ContractException ex =
        assertThrows(ContractException.class, () -> deliveryService.getByOrderId(unknown));
    assertEquals("NOT_FOUND", ex.code());
  }

  // In-memory fake repository for fast isolated unit tests
  private static class InMemoryDeliveryRepository implements DeliveryRepository {
    final Map<UUID, Delivery> deliveries = new HashMap<>();
    final List<UUID> loadedRoutes = new ArrayList<>();
    int bulkLoads;
    final Map<UUID, Delivery> byOrderId = new HashMap<>();
    final List<DeliveryEvent> events = new ArrayList<>();

    @Override
    public void save(Delivery delivery) {
      deliveries.put(delivery.getId(), delivery);
      byOrderId.put(delivery.getOrderId(), delivery);
    }

    @Override
    public Optional<Delivery> findById(UUID id) {
      return Optional.ofNullable(deliveries.get(id));
    }

    @Override
    public Optional<Delivery> lockById(UUID id) {
      return findById(id);
    }

    @Override
    public Optional<Delivery> findByOrderId(UUID orderId) {
      return Optional.ofNullable(byOrderId.get(orderId));
    }

    @Override
    public List<Delivery> findByRouteId(UUID routeId) {
      loadedRoutes.add(routeId);
      return deliveries.values().stream()
          .filter(d -> routeId.equals(d.getRouteId()))
          .toList();
    }

    @Override
    public List<Delivery> findByRouteIds(List<UUID> routeIds, int offset, int limit) {
      bulkLoads++;
      // Mesma ordem da consulta real: created_at DESC, id DESC.
      return deliveries.values().stream()
          .filter(d -> routeIds.contains(d.getRouteId()))
          .sorted(
              java.util.Comparator.comparing(Delivery::getCreatedAt)
                  .thenComparing(Delivery::getId)
                  .reversed())
          .skip(offset)
          .limit(limit)
          .toList();
    }

    @Override
    public long countByRouteIds(List<UUID> routeIds) {
      return deliveries.values().stream().filter(d -> routeIds.contains(d.getRouteId())).count();
    }

    @Override
    public List<logistics.deliveries.domain.DeliveryRouteGroup> findRouteGroupsInWindow(
        List<UUID> routeIds, long offset, int limit) {
      return InMemoryRouteGroups.window(deliveries.values(), routeIds, offset, limit);
    }

    @Override
    public void recordEvent(DeliveryEvent event) {
      events.add(event);
    }

    @Override
    public List<DeliveryEvent> findEventsByDeliveryId(UUID deliveryId) {
      return events.stream().filter(e -> deliveryId.equals(e.deliveryId())).toList();
    }
  }
}
