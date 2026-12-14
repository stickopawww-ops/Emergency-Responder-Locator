package com.cebu.emergency.mobile;

import android.content.Context;

import androidx.room.Database;
import androidx.room.Room;
import androidx.room.RoomDatabase;

@Database(entities = {EmergencyReport.class, CachedResponder.class}, version = 1, exportSchema = false)
abstract class MobileDatabase extends RoomDatabase {
    private static volatile MobileDatabase instance;

    abstract MobileDao mobileDao();

    static MobileDatabase getInstance(Context context) {
        MobileDatabase result = instance;
        if (result == null) {
            synchronized (MobileDatabase.class) {
                result = instance;
                if (result == null) {
                    result = Room.databaseBuilder(
                                    context.getApplicationContext(),
                                    MobileDatabase.class,
                                    "emergency-responder-cache.db")
                            .build();
                    instance = result;
                }
            }
        }
        return result;
    }
}
