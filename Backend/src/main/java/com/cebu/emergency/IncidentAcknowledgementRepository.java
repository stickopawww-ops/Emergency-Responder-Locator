package com.cebu.emergency;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface IncidentAcknowledgementRepository extends JpaRepository<IncidentAcknowledgement, Long> {
    Optional<IncidentAcknowledgement> findByIncident_IdAndRoleAndSubjectId(
        Long incidentId,
        String role,
        Long subjectId
    );
}
