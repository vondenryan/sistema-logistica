package logistics.geography.infrastructure;

import com.fasterxml.jackson.databind.ObjectMapper;
import contracts.v1.*;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.*;
import java.net.*;
import java.net.http.*;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;
import java.util.concurrent.Flow;
import logistics.geography.application.RoutingProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class OsrmRoutingProvider implements RoutingProvider {
  private static final Logger LOG = LoggerFactory.getLogger(OsrmRoutingProvider.class);
  private final String base;
  private final ObjectMapper json;
  private final HttpClient client;

  public OsrmRoutingProvider(String base, ObjectMapper json) {
    this.base = base.replaceAll("/+$", "");
    this.json = json;
    var builder = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2));
    URI target = URI.create(this.base);
    String noProxy =
        System.getenv().getOrDefault("NO_PROXY", System.getenv().getOrDefault("no_proxy", ""));
    String host = target.getHost();
    boolean bypass =
        host == null
            || host.equalsIgnoreCase("localhost")
            || host.equals("127.0.0.1")
            || host.equals("::1");
    for (String item : noProxy.split(",")) {
      String rule = item.trim().toLowerCase();
      String h = host == null ? "" : host.toLowerCase();
      if (rule.equals("*")
          || (!rule.isEmpty()
              && (h.equals(rule) || h.endsWith(rule.startsWith(".") ? rule : "." + rule))))
        bypass = true;
    }
    String proxy =
        System.getenv(target.getScheme().equalsIgnoreCase("https") ? "HTTPS_PROXY" : "HTTP_PROXY");
    if (proxy == null)
      proxy =
          System.getenv(
              target.getScheme().equalsIgnoreCase("https") ? "https_proxy" : "http_proxy");
    if (!bypass && proxy != null && !proxy.isBlank()) {
      URI p = URI.create(proxy);
      if (p.getHost() != null)
        builder.proxy(
            ProxySelector.of(
                new InetSocketAddress(p.getHost(), p.getPort() < 0 ? 80 : p.getPort())));
    }
    this.client = builder.build();
  }

  public BigDecimal roadDistanceKm(AddressSnapshot a, AddressSnapshot b) {
    RoutingProviders.check(a, b);
    try {
      URI uri =
          URI.create(
              base
                  + "/route/v1/driving/"
                  + a.longitude().toPlainString()
                  + ","
                  + a.latitude().toPlainString()
                  + ";"
                  + b.longitude().toPlainString()
                  + ","
                  + b.latitude().toPlainString()
                  + "?overview=false");
      var request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(4)).GET().build();
      var pending = client.sendAsync(request, info -> new LimitedBody());
      HttpResponse<byte[]> response;
      try {
        response = pending.get(5, TimeUnit.SECONDS);
      } catch (TimeoutException e) {
        pending.cancel(true);
        throw e;
      } catch (ExecutionException e) {
        if (e.getCause() instanceof TooLarge) {
          LOG.warn("OSRM response exceeded the size limit");
          throw providerError("UPSTREAM_ERROR", "OSRM_INVALID_RESPONSE");
        }
        throw e;
      }
      return readDistance(response);
    } catch (ContractException e) {
      throw e;
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw providerError("DEPENDENCY_UNAVAILABLE", "OSRM_UNAVAILABLE");
    } catch (Exception e) {
      LOG.warn("OSRM request failed ({})", e.getClass().getSimpleName());
      throw providerError("DEPENDENCY_UNAVAILABLE", "OSRM_UNAVAILABLE");
    }
  }

  private BigDecimal readDistance(HttpResponse<byte[]> response) {
    int status = response.statusCode();
    if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
      LOG.warn("OSRM returned a redirect (HTTP {}); check the configured base URL", status);
      throw providerError("UPSTREAM_ERROR", "OSRM_INVALID_RESPONSE");
    }
    if (status >= 500 || status == 429) {
      LOG.warn("OSRM unavailable (HTTP {})", status);
      throw providerError("DEPENDENCY_UNAVAILABLE", "OSRM_UNAVAILABLE");
    }
    if (status == 200 || status == 400) {
      try {
        var root = json.readTree(response.body());
        if (root != null) {
          String code = root.path("code").asText();
          if ("NoRoute".equals(code) || "NoSegment".equals(code)) {
            throw new ContractException(
                "PRECONDITION_FAILED",
                List.of(
                    Map.of(
                        "field",
                        "coordinates",
                        "reason",
                        "NoRoute".equals(code) ? "OSRM_NO_ROUTE" : "OSRM_NO_SEGMENT")));
          }
          var distance = root.path("routes").path(0).path("distance");
          if (status == 200
              && "Ok".equals(code)
              && distance.isNumber()
              && Double.isFinite(distance.doubleValue())
              && distance.decimalValue().signum() >= 0) {
            return distance.decimalValue().divide(new BigDecimal("1000"), 3, RoundingMode.HALF_UP);
          }
        }
      } catch (IOException e) {
        LOG.warn("OSRM returned invalid JSON (HTTP {})", status);
        throw providerError("UPSTREAM_ERROR", "OSRM_INVALID_RESPONSE");
      }
    }
    LOG.warn("Unexpected OSRM response (HTTP {})", status);
    throw providerError("UPSTREAM_ERROR", "OSRM_INVALID_RESPONSE");
  }

  private static ContractException providerError(String code, String reason) {
    return new ContractException(
        code, List.of(Map.of("field", "routingProvider", "reason", reason)));
  }

  private static final class TooLarge extends RuntimeException {}

  private static final class LimitedBody implements HttpResponse.BodySubscriber<byte[]> {
    private final CompletableFuture<byte[]> result = new CompletableFuture<>();
    private final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
    private Flow.Subscription subscription;

    public CompletionStage<byte[]> getBody() {
      return result;
    }

    public void onSubscribe(Flow.Subscription subscription) {
      this.subscription = subscription;
      subscription.request(1);
    }

    public void onNext(List<ByteBuffer> buffers) {
      for (ByteBuffer buffer : buffers) {
        if (buffer.remaining() > 100000 - bytes.size()) {
          subscription.cancel();
          result.completeExceptionally(new TooLarge());
          return;
        }
        byte[] chunk = new byte[buffer.remaining()];
        buffer.get(chunk);
        bytes.writeBytes(chunk);
      }
      subscription.request(1);
    }

    public void onError(Throwable error) {
      result.completeExceptionally(error);
    }

    public void onComplete() {
      result.complete(bytes.toByteArray());
    }
  }

  public String source() {
    return "OSRM";
  }
}
