package com.cebu.emergency.mobile;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.Index;
import androidx.room.PrimaryKey;

@Entity(
        tableName = "emergency_reports",
        indices = {@Index("syncStatus"), @Index("createdAtMillis")})
final class EmergencyReport {
    static final String QUEUED = "QUEUED";
    static final String SYNCED = "SYNCED";
    static final String FAILED = "FAILED";

    @PrimaryKey
    @NonNull
    String clientId;

    @NonNull
    String category;

    String description;
    String requesterPhone;

    @NonNull
    String priority;

    Double latitude;
    Double longitude;

    @NonNull
    String syncStatus = QUEUED;

    Long serverIncidentId;
    String lastError;
    long createdAtMillis;

    EmergencyReport(
            @NonNull String clientId,
            @NonNull String category,
            String description,
            String requesterPhone,
            @NonNull String priority,
            long createdAtMillis) {
        this.clientId = clientId;
        this.category = category;
        this.description = description;
        this.requesterPhone = requesterPhone;
        this.priority = priority;
        this.createdAtMillis = createdAtMillis;
    }
}
