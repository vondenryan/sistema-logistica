package logistics.deliveries.application;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import logistics.deliveries.domain.Delivery;
import logistics.deliveries.domain.DeliveryRouteGroup;

/** Mesma semântica de JdbcDeliveryRepository.findRouteGroupsInWindow, para os repositórios em memória. */
final class InMemoryRouteGroups {
  private InMemoryRouteGroups() {}

  static List<DeliveryRouteGroup> window(
      Collection<Delivery> deliveries, List<UUID> routeIds, long offset, int limit) {
    Map<UUID, List<Delivery>> byRoute =
        deliveries.stream()
            .filter(d -> d.getRouteId() != null && routeIds.contains(d.getRouteId()))
            .collect(Collectors.groupingBy(Delivery::getRouteId));
    Comparator<Map.Entry<UUID, List<Delivery>>> latestFirst =
        Comparator.comparing(
                (Map.Entry<UUID, List<Delivery>> e) ->
                    e.getValue().stream().map(Delivery::getCreatedAt).max(Instant::compareTo).orElseThrow())
            .thenComparing(Map.Entry::getKey)
            .reversed();
    List<DeliveryRouteGroup> result = new ArrayList<>();
    long first = 0;
    for (Map.Entry<UUID, List<Delivery>> entry : byRoute.entrySet().stream().sorted(latestFirst).toList()) {
      int count = entry.getValue().size();
      if (first < offset + limit && first + count > offset) {
        result.add(new DeliveryRouteGroup(entry.getKey(), first, count));
      }
      first += count;
    }
    return result;
  }
}
