package com.cebu.emergency.mobile;

import androidx.room.Dao;
import androidx.room.Insert;
import androidx.room.OnConflictStrategy;
import androidx.room.Query;

import java.util.List;

@Dao
interface MobileDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void saveReport(EmergencyReport report);

    @Query("SELECT * FROM emergency_reports ORDER BY createdAtMillis DESC")
    List<EmergencyReport> allReports();

    @Query("SELECT * FROM emergency_reports WHERE syncStatus = 'QUEUED' ORDER BY createdAtMillis ASC")
    List<EmergencyReport> queuedReports();

    @Query("UPDATE emergency_reports SET syncStatus = :status, serverIncidentId = :serverId, lastError = :error WHERE clientId = :clientId")
    void updateReport(String clientId, String status, Long serverId, String error);

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void saveResponder(CachedResponder responder);

    @Query("SELECT * FROM cached_responders WHERE responderId = :id LIMIT 1")
    CachedResponder responder(long id);
}
