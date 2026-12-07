package br.com.sistemalogistica.pessoa2.fleet;

import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;

public record DriverResponse(
		UUID id,
		String name,
		@JsonInclude(JsonInclude.Include.NON_NULL) UUID carrierId,
		boolean active,
		// Rota da atribuição ainda não liberada; ausente quando o motorista está livre.
		@JsonInclude(JsonInclude.Include.NON_NULL) UUID currentRouteId) {
	static DriverResponse from(Driver driver, UUID currentRouteId) {
		return new DriverResponse(
				driver.getId(), driver.getName(), driver.getCarrierId(), driver.isActive(), currentRouteId);
	}
}
