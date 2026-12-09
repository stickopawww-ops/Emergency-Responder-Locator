package com.cebu.emergency;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class TrackingApiController {
    private final SessionRequestAuthenticator authenticator;
    private final BatchRateLimiter rateLimiter;
    private final WorkerGpsRecordRepository gpsRecords;
    private final IdempotentWorkerGpsWriter gpsWriter;
    private final IdempotentEmergencyReportWriter reportWriter;
    private final ResponderRepository responders;

    TrackingApiController(
        SessionRequestAuthenticator authenticator,
        BatchRateLimiter rateLimiter,
        WorkerGpsRecordRepository gpsRecords,
        IdempotentWorkerGpsWriter gpsWriter,
        IdempotentEmergencyReportWriter reportWriter,
        ResponderRepository responders
    ) {
        this.authenticator = authenticator;
        this.rateLimiter = rateLimiter;
        this.gpsRecords = gpsRecords;
        this.gpsWriter = gpsWriter;
        this.reportWriter = reportWriter;
        this.responders = responders;
    }

    @PostMapping("/gps/batch")
    ResponseEntity<Map<String, List<String>>> receiveGpsBatch(
        HttpServletRequest request,
        @Valid @RequestBody GpsBatchRequest body
    ) {
        Responder responder = authenticator.requireApprovedResponder(request);
        rateLimiter.check("RESPONDER:" + responder.id);

        Instant receivedAt = Instant.now();
        List<WorkerGpsRecord> records = new ArrayList<>(body.records().size());
        for (GpsRecordRequest item : body.records()) {
            if (!responder.id.equals(item.responderId())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Responders can only submit their own GPS records.");
            }
            String id = canonicalUuidV4(item.id());
            validateCoordinates(item.lat(), item.lng());
            if (!Double.isFinite(item.accuracy()) || item.accuracy() < 0 ||
                (item.speed() != null && (!Double.isFinite(item.speed()) || item.speed() < 0)) ||
                (item.heading() != null && (!Double.isFinite(item.heading()) ||
                    item.heading() < 0 || item.heading() > 360))) {
                throw badRequest("GPS accuracy, speed, or heading is invalid.");
            }
            validateTimestamp(item.timestamp(), receivedAt);

            WorkerGpsRecord record = new WorkerGpsRecord();
            record.clientId = id;
            record.deviceId = item.deviceId();
            record.workerId = responder.id;
            record.latitude = item.lat();
            record.longitude = item.lng();
            record.accuracy = item.accuracy();
            record.speed = item.speed();
            record.heading = item.heading();
            record.timestamp = item.timestamp();
            record.receivedAt = receivedAt;
            records.add(record);
        }

        List<String> acceptedIds = new ArrayList<>();
        List<String> duplicateIds = new ArrayList<>();
        for (WorkerGpsRecord record : records) {
            if (gpsWriter.insertIfMissing(record)) acceptedIds.add(record.clientId);
            else duplicateIds.add(record.clientId);
        }
        Map<String, List<String>> response = new LinkedHashMap<>();
        response.put("acceptedIds", acceptedIds);
        response.put("duplicateIds", duplicateIds);
        return ResponseEntity.status(acceptedIds.isEmpty() ? HttpStatus.OK : HttpStatus.CREATED)
            .body(response);
    }

    @PostMapping("/reports/batch")
    ResponseEntity<Map<String, List<String>>> receiveEmergencyReports(
        HttpServletRequest request,
        @Valid @RequestBody ReportBatchRequest body
    ) {
        AuthSession session = authenticator.authenticate(request, "ADMIN", "RESPONDER");
        if ("ADMIN".equals(session.role)) authenticator.requireActiveAdmin(session);
        else authenticator.requireApprovedResponder(request);
        rateLimiter.check(session.role + ":" + session.subjectId);

        Instant receivedAt = Instant.now();
        List<EmergencyReport> reportsToStore = new ArrayList<>(body.records().size());
        for (ReportRequest item : body.records()) {
            String id = canonicalUuidV4(item.id());
            validateCoordinates(item.lat(), item.lng());
            if (!Double.isFinite(item.accuracy()) || item.accuracy() < 0) {
                throw badRequest("Report accuracy must be a non-negative number.");
            }
            validateTimestamp(item.timestamp(), receivedAt);

            EmergencyReport report = new EmergencyReport();
            report.id = id;
            report.type = item.type().trim();
            report.description = item.description().trim();
            report.latitude = item.lat();
            report.longitude = item.lng();
            report.accuracy = item.accuracy();
            report.timestamp = item.timestamp();
            report.reporterRole = session.role;
            report.reporterId = session.subjectId;
            report.receivedAt = receivedAt;
            reportsToStore.add(report);
        }

        List<String> acceptedIds = new ArrayList<>();
        List<String> duplicateIds = new ArrayList<>();
        for (EmergencyReport report : reportsToStore) {
            if (reportWriter.insertIfMissing(report)) acceptedIds.add(report.id);
            else duplicateIds.add(report.id);
        }
        Map<String, List<String>> response = new LinkedHashMap<>();
        response.put("acceptedIds", acceptedIds);
        response.put("duplicateIds", duplicateIds);
        return ResponseEntity.status(acceptedIds.isEmpty() ? HttpStatus.OK : HttpStatus.CREATED)
            .body(response);
    }

    @GetMapping("/responders/latest")
    List<Map<String, Object>> latestResponderLocations(HttpServletRequest request) {
        AuthSession session = authenticator.authenticate(request, "ADMIN", "RESPONDER");
        boolean admin = "ADMIN".equals(session.role);
        if (admin) authenticator.requireActiveAdmin(session);
        Long ownResponderId = admin ? null : authenticator.requireApprovedResponder(request).id;

        List<WorkerGpsRecord> latest = gpsRecords.findLatestByWorker();
        List<WorkerGpsRecord> authorized = latest.stream()
            .filter(record -> ownResponderId == null || record.workerId.equals(ownResponderId))
            .toList();
        Map<Long, Responder> workersById = responders.findAllById(
                authorized.stream().map(record -> record.workerId).distinct().toList())
            .stream().filter(worker -> worker.active && "APPROVED".equals(worker.approvalStatus))
            .collect(java.util.stream.Collectors.toMap(worker -> worker.id, worker -> worker));
        return authorized.stream().filter(record -> workersById.containsKey(record.workerId)).map(record -> {
            Responder worker = workersById.get(record.workerId);
            Map<String, Object> position = new LinkedHashMap<>();
            position.put("responderId", worker.id);
            position.put("fullName", worker.fullName);
            position.put("unitName", worker.unitName);
            position.put("unitType", worker.unitType);
            position.put("deviceId", record.deviceId);
            position.put("lat", record.latitude);
            position.put("lng", record.longitude);
            position.put("accuracy", record.accuracy);
            position.put("speed", record.speed);
            position.put("heading", record.heading);
            position.put("timestamp", record.timestamp);
            return position;
        }).toList();
    }

    private static String canonicalUuidV4(String value) {
        try {
            UUID uuid = UUID.fromString(value);
            if (uuid.version() != 4 ||
                !uuid.toString().equals(value.toLowerCase(Locale.ROOT))) {
                throw badRequest("Record IDs must be canonical UUID version 4 values.");
            }
            return uuid.toString();
        } catch (IllegalArgumentException exception) {
            throw badRequest("Record IDs must be canonical UUID version 4 values.");
        }
    }

    private static void validateCoordinates(double latitude, double longitude) {
        if (!Double.isFinite(latitude) || latitude < -90 || latitude > 90 ||
            !Double.isFinite(longitude) || longitude < -180 || longitude > 180) {
            throw badRequest("GPS coordinates are outside valid latitude or longitude ranges.");
        }
    }

    private static void validateTimestamp(Instant timestamp, Instant now) {
        if (timestamp.isAfter(now.plusSeconds(300))) {
            throw badRequest("Timestamps cannot be more than five minutes in the future.");
        }
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    record GpsBatchRequest(@NotEmpty @Size(max = 100) List<@Valid GpsRecordRequest> records) {}

    record GpsRecordRequest(
        @NotBlank @Size(max = 36) String id,
        @NotBlank @Size(max = 128) String deviceId,
        @NotNull @Positive Long responderId,
        @NotNull @DecimalMin("-90.0") @DecimalMax("90.0") Double lat,
        @NotNull @DecimalMin("-180.0") @DecimalMax("180.0") Double lng,
        @NotNull @PositiveOrZero Double accuracy,
        @PositiveOrZero Double speed,
        @DecimalMin("0.0") @DecimalMax("360.0") Double heading,
        @NotNull Instant timestamp
    ) {}

    record ReportBatchRequest(@NotEmpty @Size(max = 100) List<@Valid ReportRequest> records) {}

    record ReportRequest(
        @NotBlank @Size(max = 36) String id,
        @NotBlank @Size(max = 80) String type,
        @NotBlank @Size(max = 2000) String description,
        @NotNull @DecimalMin("-90.0") @DecimalMax("90.0") Double lat,
        @NotNull @DecimalMin("-180.0") @DecimalMax("180.0") Double lng,
        @NotNull @PositiveOrZero Double accuracy,
        @NotNull Instant timestamp
    ) {}
}
