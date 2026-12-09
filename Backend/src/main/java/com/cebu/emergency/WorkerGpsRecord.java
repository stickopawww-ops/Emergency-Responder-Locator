package com.cebu.emergency;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "worker_gps_records")
public class WorkerGpsRecord {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @Column(name = "worker_id", nullable = false)
    Long workerId;

    @Column(nullable = false)
    Double latitude;

    @Column(nullable = false)
    Double longitude;

    @Column(nullable = false)
    Double accuracy;

    @Column(name = "client_id", unique = true, length = 36)
    String clientId;

    @Column(name = "device_id", length = 128)
    String deviceId;

    @Column
    Double speed;

    @Column
    Double heading;

    @Column(name = "recorded_at", nullable = false)
    Instant timestamp;

    @Column(name = "received_at", nullable = false)
    Instant receivedAt;

    protected WorkerGpsRecord() {}
}
