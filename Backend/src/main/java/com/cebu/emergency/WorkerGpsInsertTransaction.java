package com.cebu.emergency;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Component
class WorkerGpsInsertTransaction {
    private final WorkerGpsRecordRepository records;

    WorkerGpsInsertTransaction(WorkerGpsRecordRepository records) {
        this.records = records;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    boolean insertIfMissing(WorkerGpsRecord record) {
        if (records.existsByClientId(record.clientId)) return false;
        records.saveAndFlush(record);
        return true;
    }
}
