package com.cebu.emergency;

import java.time.Duration;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
class WorkerGpsRetentionTask {
    private static final Logger logger = LoggerFactory.getLogger(WorkerGpsRetentionTask.class);

    private final WorkerGpsRecordRepository records;
    private final long retentionDays;

    WorkerGpsRetentionTask(
        WorkerGpsRecordRepository records,
        @Value("${app.tracking.retention-days:30}") long retentionDays
    ) {
        if (retentionDays < 1) {
            throw new IllegalArgumentException("Tracking retention must be at least one day.");
        }
        this.records = records;
        this.retentionDays = retentionDays;
    }

    @Scheduled(cron = "${app.tracking.retention-cron:0 0 3 * * *}")
    @Transactional
    void deleteExpiredRecords() {
        int deleted = records.deleteOlderThan(Instant.now().minus(Duration.ofDays(retentionDays)));
        if (deleted > 0) {
            logger.info("Deleted {} responder GPS record(s) older than {} days.", deleted, retentionDays);
        }
    }
}
