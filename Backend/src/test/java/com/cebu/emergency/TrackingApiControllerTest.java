package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
@SuppressWarnings("null")
class TrackingApiControllerTest {
    @Mock private SessionRequestAuthenticator authenticator;
    @Mock private BatchRateLimiter rateLimiter;
    @Mock private WorkerGpsRecordRepository gpsRecords;
    @Mock private IdempotentWorkerGpsWriter gpsWriter;
    @Mock private IdempotentEmergencyReportWriter reportWriter;
    @Mock private ResponderRepository responders;

    private TrackingApiController controller;
    private MockHttpServletRequest request;

    @BeforeEach
    void setUp() {
        controller = new TrackingApiController(
            authenticator, rateLimiter, gpsRecords, gpsWriter, reportWriter, responders);
        request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer test-token");
    }

    @Test
    void gpsBatchReturnsAcceptedAndDuplicateIdsAndWritesOnlyAsAuthenticatedResponder() {
        Responder responder = approvedResponder(42L);
        when(authenticator.requireApprovedResponder(request)).thenReturn(responder);
        when(gpsWriter.insertIfMissing(any())).thenReturn(true, false);
        String firstId = "d74b9ed4-ece7-4b13-9065-8a77c887b806";
        String duplicateId = "628e87b6-6b0c-4c7a-9b90-64b63a7c6751";
        var body = new TrackingApiController.GpsBatchRequest(List.of(
            gpsRecord(firstId, 42L),
            gpsRecord(duplicateId, 42L)));

        var response = controller.receiveGpsBatch(request, body);

        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        assertEquals(List.of(firstId), response.getBody().get("acceptedIds"));
        assertEquals(List.of(duplicateId), response.getBody().get("duplicateIds"));
        verify(rateLimiter).check("RESPONDER:42");
    }

    @Test
    void gpsBatchRejectsAnotherRespondersIdBeforeWritingAnyRecord() {
        when(authenticator.requireApprovedResponder(request)).thenReturn(approvedResponder(42L));
        var body = new TrackingApiController.GpsBatchRequest(List.of(gpsRecord(
            "d74b9ed4-ece7-4b13-9065-8a77c887b806", 99L)));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> controller.receiveGpsBatch(request, body));

        assertEquals(HttpStatus.FORBIDDEN, error.getStatusCode());
        verify(gpsWriter, never()).insertIfMissing(any());
    }

    @Test
    void rejectsFutureGpsTimestampsBeforeWriting() {
        when(authenticator.requireApprovedResponder(request)).thenReturn(approvedResponder(42L));
        var record = new TrackingApiController.GpsRecordRequest(
            "d74b9ed4-ece7-4b13-9065-8a77c887b806", "device-1", 42L, 9.57, 123.31,
            4.0, null, null, Instant.now().plusSeconds(301));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> controller.receiveGpsBatch(request,
                new TrackingApiController.GpsBatchRequest(List.of(record))));

        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
        verify(gpsWriter, never()).insertIfMissing(any());
    }

    @Test
    void emergencyReportsAreIdempotentForAuthenticatedUsers() {
        AuthSession session = new AuthSession();
        session.role = "ADMIN";
        session.subjectId = 7L;
        when(authenticator.authenticate(request, "ADMIN", "RESPONDER")).thenReturn(session);
        when(reportWriter.insertIfMissing(any())).thenReturn(false);
        String reportId = "d74b9ed4-ece7-4b13-9065-8a77c887b806";
        var body = new TrackingApiController.ReportBatchRequest(List.of(
            new TrackingApiController.ReportRequest(
                reportId, "FIRE", "House fire", 9.57, 123.31, 5.0, Instant.now())));

        var response = controller.receiveEmergencyReports(request, body);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(List.of(), response.getBody().get("acceptedIds"));
        assertEquals(List.of(reportId), response.getBody().get("duplicateIds"));
        verify(authenticator).requireActiveAdmin(session);
        verify(reportWriter).insertIfMissing(any());
    }

    @Test
    void latestLocationsAreRestrictedToTheAuthenticatedResponder() {
        AuthSession session = new AuthSession();
        session.role = "RESPONDER";
        session.subjectId = 42L;
        when(authenticator.authenticate(request, "ADMIN", "RESPONDER")).thenReturn(session);
        when(authenticator.requireApprovedResponder(request)).thenReturn(approvedResponder(42L));
        WorkerGpsRecord gps = new WorkerGpsRecord();
        gps.workerId = 42L;
        gps.latitude = 9.57;
        gps.longitude = 123.31;
        gps.timestamp = Instant.now();
        Responder responder = approvedResponder(42L);
        responder.fullName = "Responder";
        when(gpsRecords.findLatestByWorker()).thenReturn(List.of(gps));
        when(responders.findAllById(List.of(42L))).thenReturn(List.of(responder));

        List<Map<String, Object>> locations = controller.latestResponderLocations(request);

        assertEquals(1, locations.size());
        assertEquals(42L, locations.get(0).get("responderId"));
        assertEquals(9.57, locations.get(0).get("lat"));
    }

    @Test
    void batchRateLimiterReturnsTooManyRequestsAfterItsPerAccountLimit() {
        BatchRateLimiter limiter = new BatchRateLimiter();
        for (int requestNumber = 0; requestNumber < 60; requestNumber++) {
            limiter.check("RESPONDER:42");
        }

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> limiter.check("RESPONDER:42"));

        assertEquals(HttpStatus.TOO_MANY_REQUESTS, error.getStatusCode());
    }

    private static Responder approvedResponder(Long id) {
        Responder responder = new Responder();
        responder.id = id;
        responder.active = true;
        responder.approvalStatus = "APPROVED";
        return responder;
    }

    private static TrackingApiController.GpsRecordRequest gpsRecord(String id, Long responderId) {
        return new TrackingApiController.GpsRecordRequest(
            id, "device-1", responderId, 9.57, 123.31, 4.0, 0.5, 180.0, Instant.now());
    }
}
