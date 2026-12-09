package com.cebu.emergency;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Component;

@Component
class IdempotentWorkerGpsWriter {
    private final WorkerGpsInsertTransaction inserts;
    private final WorkerGpsRecordRepository records;

    IdempotentWorkerGpsWriter(
        WorkerGpsInsertTransaction inserts,
        WorkerGpsRecordRepository records
    ) {
        this.inserts = inserts;
        this.records = records;
    }

    boolean insertIfMissing(WorkerGpsRecord record) {
        try {
            return inserts.insertIfMissing(record);
        } catch (DataIntegrityViolationException exception) {
            if (records.existsByClientId(record.clientId)) return false;
            throw exception;
        }
    }
}
