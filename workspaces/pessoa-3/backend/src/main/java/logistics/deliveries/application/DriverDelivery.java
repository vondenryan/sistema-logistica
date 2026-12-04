package logistics.deliveries.application;

import contracts.v1.AddressSnapshot;
import contracts.v1.DeliverySnapshot;
import contracts.v1.DeliveryStatus;
import java.time.Instant;
import java.util.UUID;

/**
 * Item do painel do motorista: o snapshot da entrega mais os dados que o motorista precisa para
 * chegar ao destino. Os campos extras são nulos quando o pedido ou a rota não puderem ser lidos.
 */
public record DriverDelivery(
    UUID deliveryId,
    UUID orderId,
    UUID routeId,
    DeliveryStatus status,
    Instant updatedAt,
    String receiverName,
    String recipientName,
    AddressSnapshot destination,
    Integer stopSequence,
    Integer stopCount) {

  static DriverDelivery of(
      DeliverySnapshot delivery,
      String recipientName,
      AddressSnapshot destination,
      Integer stopSequence,
      Integer stopCount) {
    return new DriverDelivery(
        delivery.deliveryId(),
        delivery.orderId(),
        delivery.routeId(),
        delivery.status(),
        delivery.updatedAt(),
        delivery.receiverName(),
        recipientName,
        destination,
        stopSequence,
        stopCount);
  }
}
