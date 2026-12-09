package com.cebu.emergency;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.Arrays;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
class SessionRequestAuthenticator {
    private final AuthSessionRepository sessions;
    private final AdminUserRepository admins;
    private final ResponderRepository responders;

    SessionRequestAuthenticator(
        AuthSessionRepository sessions,
        AdminUserRepository admins,
        ResponderRepository responders
    ) {
        this.sessions = sessions;
        this.admins = admins;
        this.responders = responders;
    }

    AuthSession authenticate(HttpServletRequest request, String... allowedRoles) {
        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ") || header.substring(7).isBlank()) {
            throw unauthorized("Authentication is required.");
        }
        AuthSession session = sessions.findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(
                SessionTokenHasher.sha256(header.substring(7)), Instant.now())
            .orElseThrow(() -> unauthorized("Session is invalid or expired."));
        if (Arrays.stream(allowedRoles).noneMatch(session.role::equals)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                "This account cannot access that resource.");
        }
        return session;
    }

    Responder requireApprovedResponder(HttpServletRequest request) {
        AuthSession session = authenticate(request, "RESPONDER");
        Responder responder = responders.findById(session.subjectId).filter(value -> value.active)
            .orElseThrow(() -> unauthorized("Responder account is unavailable."));
        if (!"APPROVED".equals(responder.approvalStatus)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                "Your responder account has not been approved.");
        }
        return responder;
    }

    void requireActiveAdmin(AuthSession session) {
        if (!"ADMIN".equals(session.role) ||
            admins.findById(session.subjectId).filter(value -> value.active).isEmpty()) {
            throw unauthorized("Admin account is unavailable.");
        }
    }

    private static ResponseStatusException unauthorized(String message) {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, message);
    }
}
