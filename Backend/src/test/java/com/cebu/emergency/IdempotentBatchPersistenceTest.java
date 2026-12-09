package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@DataJpaTest
@Import({
    WorkerGpsInsertTransaction.class,
    IdempotentWorkerGpsWriter.class,
    EmergencyReportInsertTransaction.class,
    IdempotentEmergencyReportWriter.class
})
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class IdempotentBatchPersistenceTest {
    @Autowired private ResponderRepository responders;
    @Autowired private WorkerGpsRecordRepository gpsRecords;
    @Autowired private IdempotentWorkerGpsWriter gpsWriter;
    @Autowired private EmergencyReportRepository reports;
    @Autowired private IdempotentEmergencyReportWriter reportWriter;

    @BeforeEach
    void createApprovedResponder() {
        Responder responder = new Responder();
        responder.fullName = "Test Responder";
        responder.unitType = "Medical";
        responder.approvalStatus = "APPROVED";
        responder.availability = "AVAILABLE";
        responder.active = true;
        responder.phoneVerified = true;
        responder = responders.saveAndFlush(responder);

        gpsRecord = new WorkerGpsRecord();
        gpsRecord.clientId = "d74b9ed4-ece7-4b13-9065-8a77c887b806";
        gpsRecord.deviceId = "test-device";
        gpsRecord.workerId = responder.id;
        gpsRecord.latitude = 9.57;
        gpsRecord.longitude = 123.31;
        gpsRecord.accuracy = 5.0;
        gpsRecord.timestamp = Instant.parse("2026-12-03T05:00:00Z");
        gpsRecord.receivedAt = gpsRecord.timestamp;
    }

    private WorkerGpsRecord gpsRecord;

    @Test
    void repeatedGpsBatchIdIsPersistedExactlyOnce() {
        assertTrue(gpsWriter.insertIfMissing(gpsRecord));
        assertFalse(gpsWriter.insertIfMissing(gpsRecord));
        assertEquals(1, gpsRecords.count());
    }

    @Test
    void repeatedReportIdIsPersistedExactlyOnce() {
        EmergencyReport report = new EmergencyReport();
        report.id = "628e87b6-6b0c-4c7a-9b90-64b63a7c6751";
        report.type = "FIRE";
        report.description = "Smoke reported";
        report.latitude = 9.57;
        report.longitude = 123.31;
        report.accuracy = 5.0;
        report.timestamp = Instant.parse("2026-12-03T05:00:00Z");
        report.reporterRole = "RESPONDER";
        report.reporterId = 42L;
        report.receivedAt = report.timestamp;

        assertTrue(reportWriter.insertIfMissing(report));
        assertFalse(reportWriter.insertIfMissing(report));
        assertEquals(1, reports.count());
    }
}
