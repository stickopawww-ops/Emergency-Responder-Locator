package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
@SuppressWarnings("null")
class CitizenLocationServiceTest {
    private static final String SESSION_ID = "70edc73a-55ea-4e31-bd99-2d60ba6358fe";
    private static final String RECORD_ID = "824dc970-8a4e-4d34-a66f-c183f59bcb67";

    @Mock private CitizenLocationSessionRepository sessions;
    @Mock private CitizenLocationRecordRepository records;

    private CitizenLocationService service;

    @BeforeEach
    void setUp() {
        service = new CitizenLocationService(sessions, records);
    }

    @Test
    void issuesAnUploadTokenAndStoresOnlyItsHash() {
        when(sessions.findById(SESSION_ID)).thenReturn(Optional.empty());
        when(sessions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

        var response = service.createOrRenewSession(SESSION_ID);
        String token = (String) response.get("token");

        assertEquals(SESSION_ID, response.get("sharingSessionId"));
        assertNotEquals(SessionTokenHasher.sha256(token), token);
        ArgumentCaptor<CitizenLocationSession> savedSession =
            ArgumentCaptor.forClass(CitizenLocationSession.class);
        verify(sessions).save(savedSession.capture());
        assertEquals(SessionTokenHasher.sha256(token), savedSession.getValue().tokenHash);
        assertFalse(response.containsValue(savedSession.getValue().tokenHash));
    }

    @Test
    void acceptsNewAndPreviouslyUploadedRecordsIdempotently() {
        when(sessions.findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(
            any(), any(Instant.class))).thenReturn(Optional.of(authorizedSession()));
        when(records.findAllById(anyCollection())).thenReturn(List.of());
        when(records.saveAll(any())).thenAnswer(invocation -> invocation.getArgument(0));

        var response = service.synchronize("upload-token", List.of(location()));

        assertEquals(1, response.get("acceptedCount"));
        assertEquals(0, response.get("duplicateCount"));
        assertEquals(List.of(RECORD_ID), response.get("acceptedRecordIds"));
        verify(records).saveAll(any());
    }

    @Test
    void rejectsExpiredOrUnknownUploadTokens() {
        when(sessions.findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(
            any(), any(Instant.class))).thenReturn(Optional.empty());

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.synchronize("invalid-token", List.of(location())));

        assertEquals(401, error.getStatusCode().value());
        verify(records, never()).saveAll(any());
    }

    @Test
    void refusesRecordsForAnotherSharingSession() {
        when(sessions.findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(
            any(), any(Instant.class))).thenReturn(Optional.of(authorizedSession()));
        CitizenLocationController.LocationRecordRequest foreignLocation =
            new CitizenLocationController.LocationRecordRequest(
                RECORD_ID,
                "8348dc66-b885-47fe-879b-e6bfcd6e1344",
                9.5,
                123.3,
                8.0,
                Instant.now()
            );

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> service.synchronize("upload-token", List.of(foreignLocation)));

        assertEquals(403, error.getStatusCode().value());
        verify(records, never()).saveAll(any());
    }

    private CitizenLocationSession authorizedSession() {
        CitizenLocationSession session = new CitizenLocationSession();
        session.sharingSessionId = SESSION_ID;
        session.tokenHash = SessionTokenHasher.sha256("upload-token");
        session.expiresAt = Instant.now().plusSeconds(600);
        return session;
    }

    private static CitizenLocationController.LocationRecordRequest location() {
        return new CitizenLocationController.LocationRecordRequest(
            RECORD_ID, SESSION_ID, 9.5, 123.3, 8.0, Instant.now());
    }
}
