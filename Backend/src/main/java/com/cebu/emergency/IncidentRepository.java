package com.cebu.emergency;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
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

    @EntityGraph(attributePaths = "assignedResponder")
    Optional<Incident> findByRequestId(String requestId);

    @EntityGraph(attributePaths = "assignedResponder")
    @Query("""
        select i from Incident i
        where i.status in :statuses
          and (:role = 'ADMIN' or i.assignedResponder.id = :subjectId)
          and not exists (
              select a.id from IncidentAcknowledgement a
              where a.incident = i and a.role = :role and a.subjectId = :subjectId
          )
        order by i.createdAt desc
        """)
    List<Incident> findPendingForRecipient(
        @Param("statuses") List<String> statuses,
        @Param("role") String role,
        @Param("subjectId") Long subjectId
    );

    long countByStatusIn(List<String> statuses);
    long countByStatus(String status);

    /** True if the responder has another incident in this status besides the given one. */
    boolean existsByAssignedResponder_IdAndStatusAndIdNot(Long responderId, String status, Long id);
}
