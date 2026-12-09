package com.cebu.emergency;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Component
class EmergencyReportInsertTransaction {
    private final EmergencyReportRepository reports;

    EmergencyReportInsertTransaction(EmergencyReportRepository reports) {
        this.reports = reports;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    boolean insertIfMissing(EmergencyReport report) {
        if (reports.existsById(report.id)) return false;
        reports.saveAndFlush(report);
        return true;
    }
}
