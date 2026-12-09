package com.cebu.emergency;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Component;

@Component
class IdempotentEmergencyReportWriter {
    private final EmergencyReportInsertTransaction inserts;
    private final EmergencyReportRepository reports;

    IdempotentEmergencyReportWriter(
        EmergencyReportInsertTransaction inserts,
        EmergencyReportRepository reports
    ) {
        this.inserts = inserts;
        this.reports = reports;
    }

    boolean insertIfMissing(EmergencyReport report) {
        try {
            return inserts.insertIfMissing(report);
        } catch (DataIntegrityViolationException exception) {
            if (reports.existsById(report.id)) return false;
            throw exception;
        }
    }
}
