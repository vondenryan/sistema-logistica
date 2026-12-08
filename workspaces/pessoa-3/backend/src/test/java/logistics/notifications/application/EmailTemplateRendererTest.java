package logistics.notifications.application;

import static org.junit.jupiter.api.Assertions.*;

import contracts.v1.NotificationEventType;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class EmailTemplateRendererTest {
  private final EmailTemplateRenderer renderer = new EmailTemplateRenderer();
  // 2026-12-08T02:58Z = 07/12/2026 23:58 in America/Sao_Paulo (UTC-3)
  private final Instant at = Instant.parse("2026-12-08T02:58:00Z");

  @Test
  void allEmailsKeepSubjectsAndIncludeTrackingCodeAndFormattedDate() {
    Map<NotificationEventType, String> subjects =
        Map.of(
            NotificationEventType.ORDER_CONFIRMED, "Pedido confirmado",
            NotificationEventType.DELIVERY_IN_TRANSIT, "Entrega em trânsito",
            NotificationEventType.DELIVERY_FAILED_ATTEMPT, "Tentativa de entrega sem sucesso",
            NotificationEventType.DELIVERY_DELIVERED, "Entrega concluída");
    for (var e : subjects.entrySet()) {
      var mail = renderer.render(e.getKey(), UUID.randomUUID(), at, "TRK-ABC123");
      assertEquals(e.getValue(), mail.subject());
      assertTrue(mail.body().contains("Código de rastreamento: TRK-ABC123"), mail.body());
      assertTrue(
          mail.body()
              .contains("Acompanhe em: Rastreamento público do HexLog, informando esse código."));
      assertTrue(mail.body().contains("Atualização registrada em: 07/12/2026 23:58"));
      assertFalse(mail.body().contains("2026-12-08T"));
    }
  }

  @Test
  void missingTrackingCodeOmitsCodeLines() {
    for (var type : NotificationEventType.values()) {
      for (String code : new String[] {null, " "}) {
        var mail = renderer.render(type, UUID.randomUUID(), at, code);
        assertFalse(mail.body().contains("Código de rastreamento"));
        assertFalse(mail.body().contains("Acompanhe em"));
        assertTrue(mail.body().contains("Atualização registrada em: 07/12/2026 23:58"));
      }
    }
  }
}
