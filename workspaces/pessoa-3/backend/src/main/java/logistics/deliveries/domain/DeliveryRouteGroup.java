package logistics.deliveries.domain;

import java.util.UUID;

/**
 * Entregas de uma rota na listagem do motorista. As rotas são ordenadas pela entrega mais recente;
 * {@code firstIndex} é a posição, na listagem inteira, da primeira entrega desta rota.
 */
public record DeliveryRouteGroup(UUID routeId, long firstIndex, int deliveryCount) {}
