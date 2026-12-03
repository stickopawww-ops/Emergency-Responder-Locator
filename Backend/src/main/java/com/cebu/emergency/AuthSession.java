package com.cebu.emergency;

import jakarta.persistence.*;
import java.time.Instant;
import org.jspecify.annotations.NonNull;

@Entity
@Table(name = "auth_sessions")
public class AuthSession {
    @Id
    @Column(length = 64)
    String tokenHash;

    @Column(nullable = false, length = 30)
    String role;

    @Column(nullable = false)
    @NonNull
    Long subjectId;

    @Column(nullable = false)
    Instant expiresAt;

    Instant revokedAt;

    protected AuthSession() {}
}
