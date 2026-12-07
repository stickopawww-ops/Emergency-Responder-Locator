package com.cebu.emergency;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "citizen_location_records")
public class CitizenLocationRecord {
    @Id
    @Column(name = "record_id", length = 36)
    String recordId;

    @Column(name = "sharing_session_id", nullable = false, length = 36)
    String sharingSessionId;

    @Column(nullable = false)
    Double latitude;

    @Column(nullable = false)
    Double longitude;

    @Column(nullable = false)
    Double accuracy;

    @Column(name = "recorded_at", nullable = false)
    Instant timestamp;

    @Column(name = "received_at", nullable = false)
    Instant receivedAt;

    protected CitizenLocationRecord() {}
}
