package com.cebu.emergency.mobile;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "cached_responders")
final class CachedResponder {
    @PrimaryKey
    long responderId;

    @NonNull
    String fullName = "";

    String unitType;
    String unitName;
    String baseStation;
    String approvalStatus;
    String availability;
    long cachedAtMillis;
}
