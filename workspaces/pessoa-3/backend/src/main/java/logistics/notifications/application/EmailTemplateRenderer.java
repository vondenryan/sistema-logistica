package logistics.notifications.application;

import contracts.v1.NotificationEventType;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Component;

@Component
public class EmailTemplateRenderer {
  private static final DateTimeFormatter DATE_FORMAT =
      DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm", Locale.forLanguageTag("pt-BR"))
          .withZone(ZoneId.of("America/Sao_Paulo"));

  public record RenderedEmail(String subject, String body) {}

  public RenderedEmail render(NotificationEventType eventType, UUID orderId, Instant occurredAt) {
    return render(eventType, orderId, occurredAt, null);
  }

  /** trackingCode may be null/blank (order lookup failed); the code lines are then omitted. */
  public RenderedEmail render(
      NotificationEventType eventType, UUID orderId, Instant occurredAt, String trackingCode) {
    String subject;
    String message;
    switch (eventType) {
      case ORDER_CONFIRMED -> {
        subject = "Pedido confirmado";
        message = "Seu pedido foi confirmado e está sendo preparado para envio.";
      }
      case DELIVERY_IN_TRANSIT -> {
        subject = "Entrega em trânsito";
        message = "Sua entrega saiu para transporte e está em trânsito.";
      }
      case DELIVERY_DELIVERED -> {
        subject = "Entrega concluída";
        message = "Sua entrega foi concluída com sucesso.";
      }
      case DELIVERY_FAILED_ATTEMPT -> {
        subject = "Tentativa de entrega sem sucesso";
        message = "Houve uma tentativa de entrega sem sucesso. Uma nova tentativa será programada.";
      }
      default -> throw new IllegalArgumentException("Unsupported event type: " + eventType);
    }
    StringBuilder body = new StringBuilder(message).append('\n');
    if (trackingCode != null && !trackingCode.isBlank()) {
      body.append("Código de rastreamento: ").append(trackingCode.strip()).append('\n');
      body.append("Acompanhe em: Rastreamento público do HexLog, informando esse código.\n");
    }
    body.append("Atualização registrada em: ").append(DATE_FORMAT.format(occurredAt));
    return new RenderedEmail(subject, body.toString());
  }
}
