package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.mockito.ArgumentCaptor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
@SuppressWarnings("null")
class WorkerGpsApiTest {
    @Mock private ResponderRepository responders;
    @Mock private IncidentRepository incidents;
    @Mock private IncidentAcknowledgementRepository acknowledgements;
    @Mock private WorkerGpsRecordRepository workerGpsRecords;
    @Mock private AdminUserRepository admins;
    @Mock private AuthSessionRepository sessions;
    @Mock private OtpChallengeRepository challenges;
    @Mock private AuditEventRepository auditEvents;
    @Mock private org.springframework.security.crypto.password.PasswordEncoder passwords;
    @Mock private SmsDelivery sms;
    @Mock private ApplicationEventPublisher eventPublisher;

    private ApiController controller;

    @BeforeEach
    void setUp() {
        controller = new ApiController(
            responders, incidents, acknowledgements, workerGpsRecords, admins, sessions, challenges,
            auditEvents, passwords, sms, eventPublisher, new StandardEnvironment());
    }

    @Test
    void rejectsGpsBatchWithoutResponderAuthentication() {
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> controller.receiveWorkerGpsBatch(new MockHttpServletRequest(),
                batch(record(42L, 9.5, 123.3, 5.0, Instant.now()))));

        assertEquals(401, error.getStatusCode().value());
        verifyNoInteractions(responders, workerGpsRecords);
    }

    @Test
    void rejectsOfflineTrackingWithoutResponderAuthentication() {
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> controller.receiveTrackingLocations(new MockHttpServletRequest(),
                new ApiController.TrackingBatchRequest(List.of(trackingRecord(
                    "d74b9ed4-ece7-4b13-9065-8a77c887b806", 42L, 9.5, 123.3, 5.0, null, null)))));

        assertEquals(401, error.getStatusCode().value());
        verifyNoInteractions(responders, workerGpsRecords);
    }

    @Test
    void savesBatchForTheAuthenticatedApprovedResponder() {
        Responder worker = approvedResponder(42L);
        authenticate("RESPONDER", 42L);
        when(responders.findById(42L)).thenReturn(Optional.of(worker));
        when(workerGpsRecords.saveAll(any())).thenAnswer(invocation -> invocation.getArgument(0));
        Instant timestamp = Instant.parse("2026-12-03T05:00:00Z");

        var response = controller.receiveWorkerGpsBatch(
            authenticatedRequest(), batch(record(42L, 9.5699, 123.3124, 8.5, timestamp)));

        assertEquals(201, response.getStatusCode().value());
        assertEquals(1, response.getBody().get("acceptedCount"));
        List<?> saved = (List<?>) response.getBody().get("records");
        Map<?, ?> firstRecord = (Map<?, ?>) saved.get(0);
        assertEquals(42L, firstRecord.get("workerId"));
        assertEquals(9.5699, firstRecord.get("latitude"));
        assertEquals(timestamp, firstRecord.get("timestamp"));
        verify(workerGpsRecords).saveAll(any());
    }

    @Test
    void rejectsAnotherWorkersGpsRecordsWithoutSavingAnyOfTheBatch() {
        Responder worker = approvedResponder(42L);
        authenticate("RESPONDER", 42L);
        when(responders.findById(42L)).thenReturn(Optional.of(worker));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> controller.receiveWorkerGpsBatch(authenticatedRequest(), batch(
                record(42L, 9.5, 123.3, 5.0, Instant.now()),
                record(99L, 9.6, 123.4, 7.0, Instant.now()))));

        assertEquals(403, error.getStatusCode().value());
        verifyNoInteractions(workerGpsRecords);
    }

    @Test
    void rejectsLocationsOutsideValidRanges() {
        Responder worker = approvedResponder(42L);
        authenticate("RESPONDER", 42L);
        when(responders.findById(42L)).thenReturn(Optional.of(worker));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> controller.receiveWorkerGpsBatch(authenticatedRequest(),
                batch(record(42L, 91.0, 123.3, 5.0, Instant.now()))));

        assertEquals(400, error.getStatusCode().value());
        verifyNoInteractions(workerGpsRecords);
    }

    @Test
    void acceptsTrackingBatchWithClientIdSpeedAndHeading() {
        authenticate("RESPONDER", 42L);
        when(responders.findById(42L)).thenReturn(Optional.of(approvedResponder(42L)));
        when(workerGpsRecords.findAllByClientIdIn(anyCollection())).thenReturn(List.of());
        when(workerGpsRecords.saveAll(any())).thenAnswer(invocation -> invocation.getArgument(0));
        ApiController.TrackingLocationRequest location = trackingRecord(
            "d74b9ed4-ece7-4b13-9065-8a77c887b806", 42L, 9.5699, 123.3124, 8.5, 2.4, 180.0);

        var response = controller.receiveTrackingLocations(
            authenticatedRequest(), new ApiController.TrackingBatchRequest(List.of(location)));

        assertEquals(201, response.getStatusCode().value());
        assertEquals(1, response.getBody().get("acceptedCount"));
        assertEquals(0, response.getBody().get("duplicateCount"));
        List<?> saved = (List<?>) response.getBody().get("records");
        Map<?, ?> firstRecord = (Map<?, ?>) saved.get(0);
        assertEquals(location.clientId(), firstRecord.get("clientId"));
        assertEquals(2.4, firstRecord.get("speed"));
        assertEquals(180.0, firstRecord.get("heading"));
    }

    @Test
    void publishesLatestAcceptedLocationForLiveAdminTracking() {
        Responder worker = approvedResponder(42L);
        worker.fullName = "Responder Name";
        worker.unitName = "Ginatilan Ambulance";
        worker.unitType = "Ambulance";
        authenticate("RESPONDER", 42L);
        when(responders.findById(42L)).thenReturn(Optional.of(worker));
        when(workerGpsRecords.findAllByClientIdIn(anyCollection())).thenReturn(List.of());
        when(workerGpsRecords.saveAll(any())).thenAnswer(invocation -> invocation.getArgument(0));
        WorkerGpsRecord latest = new WorkerGpsRecord();
        latest.workerId = 42L;
        latest.latitude = 9.5699;
        latest.longitude = 123.3124;
        latest.accuracy = 8.5;
        latest.timestamp = Instant.now();
        when(workerGpsRecords.findFirstByWorkerIdOrderByTimestampDescIdDesc(42L))
            .thenReturn(Optional.of(latest));

        controller.receiveTrackingLocations(authenticatedRequest(),
            new ApiController.TrackingBatchRequest(List.of(trackingRecord(
                "d74b9ed4-ece7-4b13-9065-8a77c887b806", 42L, 9.5699, 123.3124, 8.5, null, null))));

        ArgumentCaptor<Object> event = ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher).publishEvent(event.capture());
        ResponderLocationEvent locationEvent =
            assertInstanceOf(ResponderLocationEvent.class, event.getValue());
        assertEquals(42L, locationEvent.location().get("workerId"));
        assertEquals("Ginatilan Ambulance", locationEvent.location().get("unitName"));
    }

    @Test
    void treatsPreviouslyUploadedTrackingIdsAsSuccessfulDuplicates() {
        authenticate("RESPONDER", 42L);
        when(responders.findById(42L)).thenReturn(Optional.of(approvedResponder(42L)));
        WorkerGpsRecord existing = new WorkerGpsRecord();
        existing.clientId = "d74b9ed4-ece7-4b13-9065-8a77c887b806";
        when(workerGpsRecords.findAllByClientIdIn(anyCollection())).thenReturn(List.of(existing));

        var response = controller.receiveTrackingLocations(authenticatedRequest(),
            new ApiController.TrackingBatchRequest(List.of(trackingRecord(
                existing.clientId, 42L, 9.5699, 123.3124, 8.5, null, null))));

        assertEquals(200, response.getStatusCode().value());
        assertEquals(0, response.getBody().get("acceptedCount"));
        assertEquals(1, response.getBody().get("duplicateCount"));
        verify(workerGpsRecords, never()).saveAll(any());
    }

    @Test
    void trackingUploadsRequireApprovedResponderAndRejectForeignWorkerIds() {
        authenticate("RESPONDER", 42L);
        when(responders.findById(42L)).thenReturn(Optional.of(approvedResponder(42L)));
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> controller.receiveTrackingLocations(authenticatedRequest(),
                new ApiController.TrackingBatchRequest(List.of(trackingRecord(
                    "d74b9ed4-ece7-4b13-9065-8a77c887b806", 99L, 9.5, 123.3, 5.0, null, null)))));

        assertEquals(403, error.getStatusCode().value());
        verifyNoInteractions(workerGpsRecords);
    }

    @Test
    void rejectsNonCanonicalTrackingIds() {
        authenticate("RESPONDER", 42L);
        when(responders.findById(42L)).thenReturn(Optional.of(approvedResponder(42L)));
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> controller.receiveTrackingLocations(authenticatedRequest(),
                new ApiController.TrackingBatchRequest(List.of(trackingRecord(
                    "not-a-uuid", 42L, 9.5, 123.3, 5.0, null, null)))));

        assertEquals(400, error.getStatusCode().value());
        verifyNoInteractions(workerGpsRecords);
    }

    @Test
    void adminCanReadLatestPositionsWithWorkerIdentity() {
        authenticate("ADMIN", 7L);
        AdminUser admin = new AdminUser();
        admin.id = 7L;
        admin.active = true;
        when(admins.findById(7L)).thenReturn(Optional.of(admin));

        Responder worker = approvedResponder(42L);
        worker.fullName = "Responder Name";
        worker.unitName = "Ginatilan Ambulance";
        worker.unitType = "Ambulance";
        when(responders.findAllById(any())).thenReturn(List.of(worker));

        WorkerGpsRecord latest = new WorkerGpsRecord();
        latest.id = 9L;
        latest.workerId = 42L;
        latest.latitude = 9.5699;
        latest.longitude = 123.3124;
        latest.accuracy = 8.5;
        latest.timestamp = Instant.parse("2026-12-03T05:00:00Z");
        latest.receivedAt = latest.timestamp;
        when(workerGpsRecords.findLatestByWorker()).thenReturn(List.of(latest));

        List<Map<String, Object>> positions = controller.adminLatestGps(authenticatedRequest());

        assertEquals(1, positions.size());
        assertEquals("Responder Name", positions.get(0).get("workerName"));
        assertEquals(42L, positions.get(0).get("workerId"));
        verify(responders).findAllById(eq(List.of(42L)));
    }

    private void authenticate(String role, Long subjectId) {
        AuthSession session = new AuthSession();
        session.role = role;
        session.subjectId = subjectId;
        when(sessions.findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(
            anyString(), any(Instant.class))).thenReturn(Optional.of(session));
    }

    private static Responder approvedResponder(Long id) {
        Responder responder = new Responder();
        responder.id = id;
        responder.active = true;
        responder.approvalStatus = "APPROVED";
        return responder;
    }

    private static MockHttpServletRequest authenticatedRequest() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer test-token");
        return request;
    }

    private static ApiController.GpsBatchRequest batch(ApiController.GpsRecordRequest... records) {
        return new ApiController.GpsBatchRequest(List.of(records));
    }

    private static ApiController.GpsRecordRequest record(
        Long workerId,
        Double latitude,
        Double longitude,
        Double accuracy,
        Instant timestamp
    ) {
        return new ApiController.GpsRecordRequest(workerId, latitude, longitude, accuracy, timestamp);
    }

    private static ApiController.TrackingLocationRequest trackingRecord(
        String clientId,
        Long workerId,
        Double latitude,
        Double longitude,
        Double accuracy,
        Double speed,
        Double heading
    ) {
        return new ApiController.TrackingLocationRequest(
            clientId, workerId, latitude, longitude, accuracy, speed, heading, Instant.now());
    }
}
