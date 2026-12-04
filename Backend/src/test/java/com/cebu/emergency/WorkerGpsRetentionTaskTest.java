package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

class WorkerGpsRetentionTaskTest {
    @Test
    void deletesRecordsOlderThanConfiguredRetentionPeriod() {
        WorkerGpsRecordRepository records = mock(WorkerGpsRecordRepository.class);
        WorkerGpsRetentionTask task = new WorkerGpsRetentionTask(records, 30);
        Instant beforeRun = Instant.now();

        task.deleteExpiredRecords();

        ArgumentCaptor<Instant> cutoff = ArgumentCaptor.forClass(Instant.class);
        verify(records).deleteOlderThan(cutoff.capture());
        Instant expectedCutoff = beforeRun.minusSeconds(30L * 24 * 60 * 60);
        assertTrue(Math.abs(cutoff.getValue().toEpochMilli() - expectedCutoff.toEpochMilli()) < 1000);
    }

    @Test
    void rejectsNonPositiveRetentionPeriods() {
        WorkerGpsRecordRepository records = mock(WorkerGpsRecordRepository.class);
        assertThrows(IllegalArgumentException.class, () -> new WorkerGpsRetentionTask(records, 0));
    }
}
