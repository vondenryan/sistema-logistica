package logistics.geography.infrastructure;

import static org.assertj.core.api.Assertions.*;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import contracts.v1.*;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class OsrmRoutingProviderTest {
  @Test
  void convertsRoadDistanceAndRejectsFailures() throws Exception {
    var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    var status = new java.util.concurrent.atomic.AtomicInteger(200);
    var oversized = new java.util.concurrent.atomic.AtomicBoolean(false);
    var malformed = new java.util.concurrent.atomic.AtomicBoolean(false);
    var code = new AtomicReference<>("Ok");
    server.createContext(
        "/route/v1/driving/",
        e -> {
          byte[] body =
              (oversized.get()
                      ? "x".repeat(100001)
                      : malformed.get()
                          ? "not-json"
                          : "{\"code\":\"" + code.get() + "\",\"routes\":[{\"distance\":12345}]}")
                  .getBytes(StandardCharsets.UTF_8);
          e.sendResponseHeaders(status.get(), body.length);
          try (var out = e.getResponseBody()) {
            out.write(body);
          }
        });
    server.start();
    try {
      var p =
          new OsrmRoutingProvider(
              "http://127.0.0.1:" + server.getAddress().getPort(), new ObjectMapper());
      var address =
          new AddressSnapshot(
              "Rua",
              null,
              "Cidade",
              "SC",
              null,
              "BR",
              new BigDecimal("-26"),
              new BigDecimal("-49"));
      assertThat(p.roadDistanceKm(address, address)).isEqualByComparingTo("12.345");
      status.set(400);
      for (var reason :
          Map.of("NoRoute", "OSRM_NO_ROUTE", "NoSegment", "OSRM_NO_SEGMENT").entrySet()) {
        code.set(reason.getKey());
        assertThatThrownBy(() -> p.roadDistanceKm(address, address))
            .isInstanceOfSatisfying(
                ContractException.class,
                exception -> {
                  assertThat(exception.code()).isEqualTo("PRECONDITION_FAILED");
                  assertThat(exception.details())
                      .isEqualTo(
                          List.of(Map.of("field", "coordinates", "reason", reason.getValue())));
                });
      }
      status.set(200);
      code.set("Ok");
      malformed.set(true);
      assertThatThrownBy(() -> p.roadDistanceKm(address, address))
          .isInstanceOf(ContractException.class)
          .hasMessage("UPSTREAM_ERROR");
      malformed.set(false);
      oversized.set(true);
      assertThatThrownBy(() -> p.roadDistanceKm(address, address))
          .isInstanceOf(ContractException.class)
          .hasMessage("UPSTREAM_ERROR");
      oversized.set(false);
      status.set(302);
      var logger = (Logger) LoggerFactory.getLogger(OsrmRoutingProvider.class);
      var logs = new ListAppender<ILoggingEvent>();
      logs.start();
      logger.addAppender(logs);
      try {
        assertThatThrownBy(() -> p.roadDistanceKm(address, address))
            .isInstanceOfSatisfying(
                ContractException.class,
                exception -> {
                  assertThat(exception.code()).isEqualTo("UPSTREAM_ERROR");
                  assertThat(exception.details())
                      .isEqualTo(
                          List.of(Map.of("field", "routingProvider", "reason", "OSRM_INVALID_RESPONSE")));
                });
        assertThat(logs.list)
            .anySatisfy(event -> assertThat(event.getFormattedMessage())
                .contains("redirect", "HTTP 302", "base URL"));
      } finally {
        logger.detachAppender(logs);
        logs.stop();
      }
      status.set(503);
      assertThatThrownBy(() -> p.roadDistanceKm(address, address))
          .isInstanceOf(ContractException.class)
          .hasMessage("DEPENDENCY_UNAVAILABLE");
    } finally {
      server.stop(0);
    }
  }
}
