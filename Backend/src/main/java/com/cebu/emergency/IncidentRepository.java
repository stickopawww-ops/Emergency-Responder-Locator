package com.cebu.emergency;

import java.util.List;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface IncidentRepository extends JpaRepository<Incident, Long> {
    // The list endpoints render the assigned unit, so load it in the same query instead of one extra
    // query per distinct responder.
    @EntityGraph(attributePaths = "assignedResponder")
    List<Incident> findByClientIdOrderByCreatedAtDesc(String clientId);

    @EntityGraph(attributePaths = "assignedResponder")
    List<Incident> findByAssignedResponder_IdOrderByCreatedAtDesc(Long responderId);

    @EntityGraph(attributePaths = "assignedResponder")
    List<Incident> findAllByOrderByCreatedAtDesc();

    long countByStatusIn(List<String> statuses);
    long countByStatus(String status);

    boolean existsByAssignedResponder_IdAndStatusInAndIdNot(Long responderId, List<String> statuses, Long id);
}
