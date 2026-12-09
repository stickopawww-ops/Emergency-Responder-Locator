package com.cebu.emergency;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@SuppressWarnings("null")
class CitizenLocationService {
    private static final Duration SESSION_LIFETIME = Duration.ofDays(30);
    private static final int MAX_BATCH_SIZE = 50;

    private final CitizenLocationSessionRepository sessions;
    private final CitizenLocationRecordRepository records;
    private final SecureRandom secureRandom = new SecureRandom();

    CitizenLocationService(
        CitizenLocationSessionRepository sessions,
        CitizenLocationRecordRepository records
    ) {
        this.sessions = sessions;
        this.records = records;
    }

    @Transactional
    Map<String, Object> createOrRenewSession(String sharingSessionId) {
        validateUuid(sharingSessionId, "A canonical sharing session ID is required.");
        Instant now = Instant.now();
        CitizenLocationSession session = sessions.findById(sharingSessionId)
            .orElseGet(CitizenLocationSession::new);
        if (session.createdAt == null) {
            session.sharingSessionId = sharingSessionId;
            session.createdAt = now;
        }

        String token = createToken();
        session.tokenHash = SessionTokenHasher.sha256(token);
        session.expiresAt = now.plus(SESSION_LIFETIME);
        session.revokedAt = null;
        sessions.save(session);

        return Map.of(
            "sharingSessionId", sharingSessionId,
            "token", token,
            "expiresAt", session.expiresAt
        );
    }

    @Transactional
    Map<String, Object> synchronize(
        String token,
        List<CitizenLocationController.LocationRecordRequest> requestedRecords
    ) {
        Instant now = Instant.now();
        CitizenLocationSession session = sessions.findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(
                SessionTokenHasher.sha256(token), now)
            .orElseThrow(() -> new ResponseStatusException(
                HttpStatus.UNAUTHORIZED, "The citizen sharing session is invalid or expired."));
        if (requestedRecords == null || requestedRecords.isEmpty() ||
            requestedRecords.size() > MAX_BATCH_SIZE) {
            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST, "A location batch must contain between 1 and 50 records.");
        }

        Map<String, CitizenLocationController.LocationRecordRequest> uniqueRecords = new LinkedHashMap<>();
        for (CitizenLocationController.LocationRecordRequest item : requestedRecords) {
            validateRecord(item, session.sharingSessionId, now);
            if (uniqueRecords.putIfAbsent(item.recordId(), item) != null) {
                throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "A location batch cannot contain duplicate record IDs.");
            }
        }

        Map<String, CitizenLocationRecord> existingById = new LinkedHashMap<>();
        records.findAllById(uniqueRecords.keySet())
            .forEach(record -> existingById.put(record.recordId, record));
        for (CitizenLocationRecord existing : existingById.values()) {
            if (!session.sharingSessionId.equals(existing.sharingSessionId)) {
                throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "A location record ID is already associated with another session.");
            }
        }

        Instant receivedAt = Instant.now();
        List<CitizenLocationRecord> newRecords = new ArrayList<>();
        for (CitizenLocationController.LocationRecordRequest item : uniqueRecords.values()) {
            if (existingById.containsKey(item.recordId())) continue;
            CitizenLocationRecord record = new CitizenLocationRecord();
            record.recordId = item.recordId();
            record.sharingSessionId = session.sharingSessionId;
            record.latitude = item.latitude();
            record.longitude = item.longitude();
            record.accuracy = item.accuracy();
            record.timestamp = item.timestamp();
            record.receivedAt = receivedAt;
            newRecords.add(record);
        }
        if (!newRecords.isEmpty()) records.saveAll(newRecords);

        List<String> acceptedRecordIds = List.copyOf(uniqueRecords.keySet());
        return Map.of(
            "sharingSessionId", session.sharingSessionId,
            "acceptedCount", acceptedRecordIds.size(),
            "duplicateCount", existingById.size(),
            "acceptedRecordIds", acceptedRecordIds
        );
    }

    private String createToken() {
        byte[] bytes = new byte[32];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static void validateRecord(
        CitizenLocationController.LocationRecordRequest item,
        String authorizedSessionId,
        Instant receivedAt
    ) {
        validateUuid(item.recordId(), "Location record IDs must be canonical UUIDs.");
        validateUuid(item.sharingSessionId(), "Location sharing session IDs must be canonical UUIDs.");
        if (!authorizedSessionId.equals(item.sharingSessionId())) {
            throw new ResponseStatusException(
                HttpStatus.FORBIDDEN, "A sharing session can only upload its own location records.");
        }
        if (item.latitude() == null || item.longitude() == null ||
            !Double.isFinite(item.latitude()) || !Double.isFinite(item.longitude()) ||
            item.latitude() < -90 || item.latitude() > 90 ||
            item.longitude() < -180 || item.longitude() > 180) {
            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST, "Coordinates are outside the valid range.");
        }
        if (item.accuracy() == null || !Double.isFinite(item.accuracy()) || item.accuracy() < 0) {
            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST, "GPS accuracy must be a non-negative number.");
        }
        if (item.timestamp() == null || item.timestamp().isAfter(receivedAt.plusSeconds(300))) {
            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST, "GPS timestamps are required and cannot be more than five minutes in the future.");
        }
    }

    private static void validateUuid(String value, String message) {
        try {
            if (value == null || !UUID.fromString(value).toString().equals(value)) {
                throw new IllegalArgumentException(message);
            }
        } catch (IllegalArgumentException error) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
        }
    }
}
