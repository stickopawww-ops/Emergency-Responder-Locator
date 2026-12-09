package com.cebu.emergency.mobile;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "cached_responder_units")
final class CachedResponderUnit {
    @PrimaryKey
    long responderId;

    @NonNull
    String fullName = "";

    String unitType;
    String unitName;
    String baseStation;
    String availability;
    long cachedAtMillis;
}
