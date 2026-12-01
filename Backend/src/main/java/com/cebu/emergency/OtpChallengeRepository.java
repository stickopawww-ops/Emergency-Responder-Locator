package com.cebu.emergency;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OtpChallengeRepository extends JpaRepository<OtpChallenge, String> {
    Optional<OtpChallenge> findFirstBySubjectIdAndPurposeOrderByLastSentAtDesc(Long subjectId, String purpose);
    List<OtpChallenge> findBySubjectIdAndPurpose(Long subjectId, String purpose);
}
