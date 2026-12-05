package br.com.sistemalogistica.pessoa2.fleet;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface FleetAssignmentRepository extends JpaRepository<FleetAssignment, UUID> {

	@Query(value = "SELECT seed_key FROM workspace_seed WHERE seed_key = 'pessoa2-bootstrap-v1' FOR UPDATE",
			nativeQuery = true)
	String lockReservations();

	Optional<FleetAssignment> findByRouteId(UUID routeId);

	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select assignment from FleetAssignment assignment where assignment.routeId = :routeId")
	Optional<FleetAssignment> findByRouteIdForUpdate(@Param("routeId") UUID routeId);

	List<FleetAssignment> findAllByReleasedAtIsNull();

	long countByDriverIdAndReleasedAtIsNull(UUID driverId);

	List<FleetAssignment> findAllByDriverIdInAndReleasedAtIsNull(Collection<UUID> driverIds);

	List<FleetAssignment> findAllByVehicleIdInAndReleasedAtIsNull(Collection<UUID> vehicleIds);

	@Transactional
	void deleteAllByRouteIdIn(Iterable<UUID> routeIds);
}
