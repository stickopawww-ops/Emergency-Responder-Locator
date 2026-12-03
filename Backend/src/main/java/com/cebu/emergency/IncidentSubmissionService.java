package com.cebu.emergency;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Map;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@Service
class IncidentSubmissionService {
    private static final String CLAIM_SQL = """
        INSERT INTO incident_submissions (request_id, payload_hash)
        VALUES (?, ?)
        ON CONFLICT (request_id) DO NOTHING
        """;
    private static final String FIND_SQL = """
        SELECT payload_hash, incident_id
        FROM incident_submissions
        WHERE request_id = ?
        """;
    private static final String COMPLETE_SQL = """
        UPDATE incident_submissions
        SET incident_id = ?
        WHERE request_id = ?
        """;

    private final JdbcTemplate jdbc;
    private final IncidentRepository incidents;

    IncidentSubmissionService(JdbcTemplate jdbc, IncidentRepository incidents) {
        this.jdbc = jdbc;
        this.incidents = incidents;
    }

    @Transactional
    Submission submit(String requestId, Incident incident) {
        if (requestId == null) {
            return new Submission(incidents.save(incident), true);
        }

        String payloadHash = payloadHash(incident);
        int claimed = jdbc.update(CLAIM_SQL, requestId, payloadHash);
        if (claimed == 0) {
            Map<String, Object> existing = jdbc.queryForMap(FIND_SQL, requestId);
            if (!payloadHash.equals(existing.get("payload_hash"))) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This request ID was already used for a different incident.");
            }
            Object incidentIdValue = existing.get("incident_id");
            if (!(incidentIdValue instanceof Number incidentId)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This incident request is still being processed. Retry it shortly.");
            }
            Incident savedIncident = incidents.findById(incidentId.longValue())
                .orElseThrow(() -> new IllegalStateException(
                    "An incident submission references a missing incident."));
            return new Submission(savedIncident, false);
        }

        Incident savedIncident = incidents.save(incident);
        int completed = jdbc.update(COMPLETE_SQL, savedIncident.id, requestId);
        if (completed != 1) {
            throw new IllegalStateException("Could not complete the incident request record.");
        }
        return new Submission(savedIncident, true);
    }

    private static String payloadHash(Incident incident) {
        StringBuilder payload = new StringBuilder();
        append(payload, incident.clientId);
        append(payload, incident.category);
        append(payload, incident.description);
        append(payload, incident.requesterPhone);
        append(payload, incident.priority);
        append(payload, incident.latitude == null ? null : Double.toHexString(incident.latitude));
        append(payload, incident.longitude == null ? null : Double.toHexString(incident.longitude));
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(payload.toString().getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable.", exception);
        }
    }

    private static void append(StringBuilder target, String value) {
        if (value == null) {
            target.append("-1:");
            return;
        }
        target.append(value.length()).append(':').append(value);
    }

    record Submission(Incident incident, boolean created) {
        Submission {
            Objects.requireNonNull(incident);
        }
    }
}
