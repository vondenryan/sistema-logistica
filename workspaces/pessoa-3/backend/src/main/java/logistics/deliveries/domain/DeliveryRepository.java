package logistics.deliveries.domain;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DeliveryRepository {
  void save(Delivery delivery);

  Optional<Delivery> findById(UUID id);

  Optional<Delivery> lockById(UUID id);

  Optional<Delivery> findByOrderId(UUID orderId);

  List<Delivery> findByRouteId(UUID routeId);

  List<Delivery> findByRouteIds(List<UUID> routeIds, int offset, int limit);

  long countByRouteIds(List<UUID> routeIds);

  /**
   * Rotas cujas entregas cruzam a janela {@code [offset, offset + limit)} da listagem agrupada por
   * rota (rota com a entrega mais recente primeiro). Lê só uma linha por rota da janela, não as
   * entregas do histórico.
   */
  List<DeliveryRouteGroup> findRouteGroupsInWindow(List<UUID> routeIds, long offset, int limit);

  void recordEvent(DeliveryEvent event);

  List<DeliveryEvent> findEventsByDeliveryId(UUID deliveryId);
}
