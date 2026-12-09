package com.cebu.emergency.mobile;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "pending_registrations")
final class PendingRegistration {
    @PrimaryKey
    @NonNull
    String phone;

    @NonNull
    String fullName;

    @NonNull
    String unitType;

    String unitName;
    String baseStation;
    long createdAtMillis;

    PendingRegistration(
            @NonNull String phone,
            @NonNull String fullName,
            @NonNull String unitType,
            String unitName,
            String baseStation,
            long createdAtMillis) {
        this.phone = phone;
        this.fullName = fullName;
        this.unitType = unitType;
        this.unitName = unitName;
        this.baseStation = baseStation;
        this.createdAtMillis = createdAtMillis;
    }
}
