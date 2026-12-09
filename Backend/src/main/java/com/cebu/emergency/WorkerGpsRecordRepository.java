package com.cebu.emergency;

import java.util.List;
import java.util.Optional;
import java.util.Collection;
import java.time.Instant;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface WorkerGpsRecordRepository extends JpaRepository<WorkerGpsRecord, Long> {
    Optional<WorkerGpsRecord> findFirstByWorkerIdOrderByTimestampDescIdDesc(Long workerId);

    List<WorkerGpsRecord> findByWorkerIdOrderByTimestampDescIdDesc(Long workerId, Pageable pageable);

    List<WorkerGpsRecord> findAllByClientIdIn(Collection<String> clientIds);

    boolean existsByClientId(String clientId);

    @Query("""
        select record from WorkerGpsRecord record
        where record.workerId = :workerId
            and (:fromTime is null or record.timestamp >= :fromTime)
            and (:toTime is null or record.timestamp <= :toTime)
        order by record.timestamp asc, record.id asc
        """)
    List<WorkerGpsRecord> findHistoryWithin(
        @Param("workerId") Long workerId,
        @Param("fromTime") Instant from,
        @Param("toTime") Instant to,
        Pageable pageable
    );

    @Query("""
        select record from WorkerGpsRecord record
        where record.timestamp = (
            select max(candidate.timestamp) from WorkerGpsRecord candidate
            where candidate.workerId = record.workerId
        )
        and record.id = (
            select max(tied.id) from WorkerGpsRecord tied
            where tied.workerId = record.workerId
                and tied.timestamp = record.timestamp
        )
        """)
    List<WorkerGpsRecord> findLatestByWorker();

    @Modifying
    @Transactional
    @Query("delete from WorkerGpsRecord record where record.timestamp < :cutoff")
    int deleteOlderThan(@Param("cutoff") Instant cutoff);
}
