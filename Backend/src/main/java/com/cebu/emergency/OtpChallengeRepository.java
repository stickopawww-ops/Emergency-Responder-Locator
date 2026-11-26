package com.cebu.emergency;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface OtpChallengeRepository extends JpaRepository<OtpChallenge, String> {
    Optional<OtpChallenge> findFirstBySubjectIdAndPurposeOrderByLastSentAtDesc(Long subjectId, String purpose);
}
