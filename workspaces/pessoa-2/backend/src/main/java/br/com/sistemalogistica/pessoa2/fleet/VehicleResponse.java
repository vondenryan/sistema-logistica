package br.com.sistemalogistica.pessoa2.fleet;

import java.math.BigDecimal;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.annotation.JsonSerialize;
import com.fasterxml.jackson.databind.ser.std.ToStringSerializer;

import contracts.v1.FleetType;

public record VehicleResponse(
		UUID id,
		String identifier,
		@JsonSerialize(using = ToStringSerializer.class) BigDecimal capacityKg,
		FleetType fleetType,
		@JsonInclude(JsonInclude.Include.NON_NULL) UUID carrierId,
		boolean active,
		// Rota da atribuição ainda não liberada; ausente quando o veículo está livre.
		@JsonInclude(JsonInclude.Include.NON_NULL) UUID currentRouteId) {
	static VehicleResponse from(Vehicle vehicle, UUID currentRouteId) {
		return new VehicleResponse(
				vehicle.getId(),
				vehicle.getIdentifier(),
				vehicle.getCapacityKg(),
				vehicle.getFleetType(),
				vehicle.getCarrierId(),
				vehicle.isActive(),
				currentRouteId);
	}
}
