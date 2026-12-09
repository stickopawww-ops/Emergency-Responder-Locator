package com.cebu.emergency.mobile;

import android.content.Context;

import androidx.room.Database;
import androidx.room.Room;
import androidx.room.RoomDatabase;
import androidx.room.migration.Migration;
import androidx.sqlite.db.SupportSQLiteDatabase;

@Database(
        entities = {
                EmergencyReport.class,
                CachedResponder.class,
                PendingRegistration.class,
                CachedResponderUnit.class
        },
        version = 2,
        exportSchema = false)
abstract class MobileDatabase extends RoomDatabase {
    private static final Migration MIGRATION_1_2 = new Migration(1, 2) {
        @Override
        public void migrate(SupportSQLiteDatabase database) {
            database.execSQL(
                    "CREATE TABLE IF NOT EXISTS `pending_registrations` "
                            + "(`phone` TEXT NOT NULL, `fullName` TEXT NOT NULL, "
                            + "`unitType` TEXT NOT NULL, `unitName` TEXT, `baseStation` TEXT, "
                            + "`createdAtMillis` INTEGER NOT NULL, PRIMARY KEY(`phone`))");
            database.execSQL(
                    "CREATE TABLE IF NOT EXISTS `cached_responder_units` "
                            + "(`responderId` INTEGER NOT NULL, `fullName` TEXT NOT NULL, "
                            + "`unitType` TEXT, `unitName` TEXT, `baseStation` TEXT, "
                            + "`availability` TEXT, `cachedAtMillis` INTEGER NOT NULL, "
                            + "PRIMARY KEY(`responderId`))");
        }
    };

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
                            .addMigrations(MIGRATION_1_2)
                            .build();
                    instance = result;
                }
            }
        }
        return result;
    }
}
