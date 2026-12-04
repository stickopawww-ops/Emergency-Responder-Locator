package com.cebu.emergency;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(
    name = "incident_acknowledgements",
    uniqueConstraints = @UniqueConstraint(
        name = "uq_incident_ack_recipient",
        columnNames = {"incident_id", "role", "subject_id"}
    )
)
public class IncidentAcknowledgement {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "incident_id", nullable = false)
    Incident incident;

    @Column(nullable = false, length = 30)
    String role;

    @Column(nullable = false)
    Long subjectId;

    @Column(nullable = false)
    Instant acknowledgedAt;

    protected IncidentAcknowledgement() {}
}
