package com.cebu.emergency;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "emergency_reports")
public class EmergencyReport {
    @Id
    @Column(length = 36)
    String id;

    @Column(nullable = false, length = 80)
    String type;

    @Column(nullable = false, length = 2000)
    String description;

    @Column(nullable = false)
    Double latitude;

    @Column(nullable = false)
    Double longitude;

    @Column(nullable = false)
    Double accuracy;

    @Column(name = "reported_at", nullable = false)
    Instant timestamp;

    @Column(name = "reporter_role", nullable = false, length = 30)
    String reporterRole;

    @Column(name = "reporter_id", nullable = false)
    Long reporterId;

    @Column(name = "received_at", nullable = false)
    Instant receivedAt;

    protected EmergencyReport() {}
}
