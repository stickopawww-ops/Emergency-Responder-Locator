package com.cebu.emergency;

import java.time.Instant;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CitizenLocationSessionRepository extends JpaRepository<CitizenLocationSession, String> {
    Optional<CitizenLocationSession> findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(
        String tokenHash,
        Instant now
    );
}
