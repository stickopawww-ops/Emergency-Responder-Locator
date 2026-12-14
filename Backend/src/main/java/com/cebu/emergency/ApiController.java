package com.cebu.emergency;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;

@RestController
@RequestMapping("/api")
@SuppressWarnings("null")
class ApiController {
    private final ResponderRepository responders;
    private final IncidentRepository incidents;
    private final IncidentAcknowledgementRepository acknowledgements;
    private final WorkerGpsRecordRepository workerGpsRecords;
    private final AdminUserRepository admins;
    private final AuthSessionRepository sessions;
    private final OtpChallengeRepository challenges;
    private final AuditEventRepository auditEvents;
    private final PasswordEncoder passwords;
    private final SmsDelivery sms;
    private final ApplicationEventPublisher eventPublisher;
    private final SecureRandom random = new SecureRandom();
    private final Environment environment;

    ApiController(
        ResponderRepository responders,
        IncidentRepository incidents,
        IncidentAcknowledgementRepository acknowledgements,
        WorkerGpsRecordRepository workerGpsRecords,
        AdminUserRepository admins,
        AuthSessionRepository sessions,
        OtpChallengeRepository challenges,
        AuditEventRepository auditEvents,
        PasswordEncoder passwords,
        SmsDelivery sms,
        ApplicationEventPublisher eventPublisher,
        Environment environment
    ) {
        this.responders = responders;
        this.incidents = incidents;
        this.acknowledgements = acknowledgements;
        this.workerGpsRecords = workerGpsRecords;
        this.admins = admins;
        this.sessions = sessions;
        this.challenges = challenges;
        this.auditEvents = auditEvents;
        this.passwords = passwords;
        this.sms = sms;
        this.eventPublisher = eventPublisher;
        this.environment = environment;
    }

    @GetMapping("/message")
    Map<String, String> backendMessage() {
        return Map.of("message", "Emergency Responder Backend Connected Successfully!");
    }

    @PostMapping("/auth/responders/register")
    @Transactional
    ResponseEntity<?> registerResponder(@Valid @RequestBody RegisterRequest body) {
        String phone = PhoneNumbers.normalizeRequired(body.phone());
        Responder responder = responders.findByPhone(phone).orElse(null);
        if (responder != null) {
            if (!responder.active) {
                throw conflict("This mobile number belongs to a deactivated account. Contact an administrator to reactivate it.");
            }
            if (!"REJECTED".equals(responder.approvalStatus)) {
                throw conflict("That mobile number is already registered.");
            }
            expireChallenges(responder.id, "RESPONDER_VERIFY");
            revokeSessions("RESPONDER", responder.id);
            revokeSessions("PASSWORD_RESET", responder.id);
        } else {
            responder = new Responder();
        }
        responder.fullName = body.fullName().trim();
        responder.phone = phone;
        responder.passwordHash = passwords.encode(body.password());
        responder.unitType = body.unitType().trim();
        responder.unitName = clean(body.unitName());
        responder.baseStation = clean(body.baseStation());
        responder.approvalStatus = "PENDING";
        responder.rejectionReason = null;
        responder.availability = "BUSY";
        responder.phoneVerified = false;
        responder.active = true;
        responders.save(responder);
        OtpChallenge challenge = newChallenge("RESPONDER_VERIFY", responder.id, phone,
                "Your Cebu Emergency Finder verification code is ");
        return ResponseEntity.status(HttpStatus.CREATED).body(challengeResponse(challenge, null));
    }

    @PostMapping("/auth/responders/verify")
    @Transactional(noRollbackFor = ResponseStatusException.class)
    Map<String, Object> verifyResponder(@Valid @RequestBody VerifyRequest body) {
        OtpChallenge challenge = verifyCode(body.challengeId(), body.code(), "RESPONDER_VERIFY");
        Responder responder = responders.findById(requiredSubject(challenge))
                .orElseThrow(() -> badRequest("Verification challenge is no longer valid."));
        responder.phoneVerified = true;
        return Map.of("token", createSession("RESPONDER", responder.id),
                "responder", responderView(responder));
    }

    @PostMapping("/auth/responders/resend")
    @Transactional
    Map<String, Object> resendResponderCode(@Valid @RequestBody ChallengeRequest body) {
        OtpChallenge previous = challenges.findById(body.challengeId())
                .orElseThrow(() -> badRequest("Verification challenge is invalid or expired."));
        if (!Set.of("RESPONDER_VERIFY", "RESPONDER_LOGIN", "PASSWORD_RESET").contains(previous.purpose))
            throw badRequest("Verification challenge is invalid or expired.");
        // A password reset for an unknown number has no subject; answer the same way but send nothing.
        Responder responder = previous.subjectId == null ? null
                : responders.findById(previous.subjectId).filter(r -> r.active).orElse(null);
        // An unverified account may resend even after expiry; other codes must still be live.
        boolean unverified = "RESPONDER_VERIFY".equals(previous.purpose)
                && responder != null && !responder.phoneVerified;
        if (!unverified && previous.expiresAt.isBefore(Instant.now()))
            throw badRequest("The code has expired. Go back and start again.");
        Instant lastSent = previous.subjectId == null ? previous.lastSentAt
                : challenges.findBySubjectIdAndPurpose(previous.subjectId, previous.purpose).stream()
                        .map(c -> c.lastSentAt).max(Instant::compareTo).orElse(previous.lastSentAt);
        if (Duration.between(lastSent, Instant.now()).compareTo(Duration.ofSeconds(60)) < 0)
            throw conflict("Please wait before requesting another code.");
        String phone = responder == null
                || ("PASSWORD_RESET".equals(previous.purpose) && !responder.phoneVerified) ? null : responder.phone;
        if (previous.subjectId != null)
            expireChallenges(previous.subjectId, previous.purpose);
        OtpChallenge next = newChallenge(previous.purpose, previous.subjectId, phone,
                "Your Cebu Emergency Finder verification code is ");
        previous.expiresAt = Instant.now();
        return challengeResponse(next, null);
    }

    @PostMapping("/auth/responders/login")
    @Transactional
    Map<String, Object> responderLogin(@Valid @RequestBody LoginRequest body) {
        String phone = PhoneNumbers.normalizeRequired(body.phone());
        // Admins sign in through the same form; they get an ADMIN_LOGIN challenge.
        AdminUser admin = admins.findFirstByPhoneAndActiveTrue(phone).orElse(null);
        if (admin != null && passwords.matches(body.password(), admin.passwordHash)) {
            return Map.of("role", "ADMIN", "token", createSession("ADMIN", admin.id));
        }
        Responder responder = responders.findByPhoneAndActiveTrue(phone)
                .orElseThrow(() -> unauthorized("Invalid mobile number or password."));
        if (responder.passwordHash == null || !passwords.matches(body.password(), responder.passwordHash)) {
            throw unauthorized("Invalid mobile number or password.");
        }
        // OTP is only for sign-up: finish it here if it was never completed.
        if (!responder.phoneVerified) {
            expireChallenges(responder.id, "RESPONDER_VERIFY");
            OtpChallenge challenge = newChallenge("RESPONDER_VERIFY", responder.id, phone,
                    "Your Cebu Emergency Finder verification code is ");
            return challengeResponse(challenge, PhoneNumbers.mask(phone));
        }
        if (!"APPROVED".equals(responder.approvalStatus)) {
            throw forbidden("Your responder account has not been approved.");
        }
        return Map.of("token", createSession("RESPONDER", responder.id),
                "responder", responderView(responder));
    }

    @PostMapping("/auth/responders/login/verify")
    @Transactional(noRollbackFor = ResponseStatusException.class)
    Map<String, Object> verifyResponderLogin(@Valid @RequestBody VerifyRequest body) {
        OtpChallenge challenge = verifyCode(body.challengeId(), body.code(), "RESPONDER_LOGIN");
        Responder responder = responders.findById(requiredSubject(challenge))
                .filter(candidate -> candidate.active)
                .orElseThrow(() -> unauthorized("Responder account is unavailable."));
        if (!responder.phoneVerified)
            throw forbidden("Verify your mobile number before signing in.");
        if (!"APPROVED".equals(responder.approvalStatus)) {
            throw forbidden("Your responder account has not been approved.");
        }
        return Map.of("token", createSession("RESPONDER", responder.id),
                "responder", responderView(responder));
    }

    @PostMapping("/auth/responders/password-reset/request")
    @Transactional
    Map<String, Object> requestPasswordReset(@Valid @RequestBody PhoneRequest body) {
        String phone = PhoneNumbers.normalizeRequired(body.phone());
        Responder responder = responders.findByPhoneAndActiveTrue(phone).orElse(null);
        OtpChallenge challenge = newChallenge("PASSWORD_RESET", responder == null ? null : responder.id,
                responder != null && responder.phoneVerified ? phone : null,
                "Your Cebu Emergency Finder password reset code is ");
        return challengeResponse(challenge, null);
    }

    @PostMapping("/auth/responders/password-reset/verify")
    @Transactional(noRollbackFor = ResponseStatusException.class)
    Map<String, Object> verifyPasswordReset(@Valid @RequestBody VerifyRequest body) {
        OtpChallenge challenge = verifyCode(body.challengeId(), body.code(), "PASSWORD_RESET");
        if (challenge.subjectId == null)
            throw badRequest("The code is invalid or expired.");
        return Map.of("resetToken", createSession("PASSWORD_RESET", challenge.subjectId, Duration.ofMinutes(15)));
    }

    @PostMapping("/auth/responders/password-reset/complete")
    @Transactional
    ResponseEntity<Void> completePasswordReset(@Valid @RequestBody CompleteResetRequest body) {
        AuthSession session = authenticate(body.resetToken(), "PASSWORD_RESET");
        Responder responder = responders.findById(session.subjectId)
                .orElseThrow(() -> unauthorized("Password reset session is invalid."));
        responder.passwordHash = passwords.encode(body.newPassword());
        session.revokedAt = Instant.now();
        revokeSessions("RESPONDER", responder.id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/admin/auth/login")
    @Transactional
    Map<String, Object> adminLogin(@Valid @RequestBody AdminLoginRequest body) {
        AdminUser admin = admins.findByEmailAndActiveTrue(body.email().trim().toLowerCase())
                .orElseThrow(() -> unauthorized("Invalid email or password."));
        if (!passwords.matches(body.password(), admin.passwordHash)) {
            throw unauthorized("Invalid email or password.");
        }
        OtpChallenge challenge = newChallenge("ADMIN_LOGIN", admin.id, admin.phone,
                "Your Cebu Emergency Finder admin code is ");
        return challengeResponse(challenge, PhoneNumbers.mask(admin.phone));
    }

    @PostMapping("/admin/auth/verify")
    @Transactional(noRollbackFor = ResponseStatusException.class)
    Map<String, Object> verifyAdmin(@Valid @RequestBody VerifyRequest body) {
        OtpChallenge challenge = verifyCode(body.challengeId(), body.code(), "ADMIN_LOGIN");
        AdminUser admin = admins.findById(requiredSubject(challenge))
                .orElseThrow(() -> unauthorized("Admin account is unavailable."));
        return Map.of("token", createSession("ADMIN", admin.id),
                "admin", Map.of("id", admin.id, "email", admin.email, "phoneSuffix",
                        admin.phone.substring(Math.max(0, admin.phone.length() - 4)), "fullName", admin.fullName));
    }

    @PostMapping("/admin/auth/resend")
    @Transactional
    Map<String, Object> resendAdminCode(@Valid @RequestBody ChallengeRequest body) {
        OtpChallenge previous = challenges.findById(body.challengeId())
                .orElseThrow(() -> badRequest("Verification challenge is invalid or expired."));
        if (!"ADMIN_LOGIN".equals(previous.purpose) || previous.expiresAt.isBefore(Instant.now())) {
            throw badRequest("Verification challenge is invalid or expired.");
        }
        if (Duration.between(previous.lastSentAt, Instant.now()).compareTo(Duration.ofSeconds(60)) < 0) {
            throw conflict("Please wait before requesting another code.");
        }
        AdminUser admin = admins.findById(requiredSubject(previous))
                .orElseThrow(() -> unauthorized("Admin account is unavailable."));
        OtpChallenge next = newChallenge("ADMIN_LOGIN", admin.id, admin.phone,
                "Your Cebu Emergency Finder admin code is ");
        previous.expiresAt = Instant.now();
        return challengeResponse(next, PhoneNumbers.mask(admin.phone));
    }

    @GetMapping("/admin/auth/me")
    Map<String, Object> adminMe(HttpServletRequest request) {
        AdminUser admin = requireAdmin(request);
        return Map.of("id", admin.id, "email", admin.email, "phoneSuffix",
                admin.phone.substring(Math.max(0, admin.phone.length() - 4)), "fullName", admin.fullName);
    }

    @RequestMapping(path = { "/admin/auth/logout", "/responder/logout" }, method = RequestMethod.POST)
    @Transactional
    ResponseEntity<Void> logout(HttpServletRequest request) {
        String role = request.getRequestURI().endsWith("/admin/auth/logout") ? "ADMIN" : "RESPONDER";
        AuthSession session = authenticatedRequest(request, role);
        session.revokedAt = Instant.now();
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/responders")
    List<Map<String, Object>> directory(
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String availability,
            @RequestParam(required = false) Double latitude,
            @RequestParam(required = false) Double longitude) {
        validateCoordinates(latitude, longitude);
        return responders.findByActiveTrueOrderByIdAsc().stream()
                .filter(r -> "APPROVED".equals(r.approvalStatus))
                .filter(r -> r.phoneVerified && r.passwordHash != null)
                .filter(r -> type == null || r.unitType.equalsIgnoreCase(type))
                .filter(r -> availability == null || r.availability.equalsIgnoreCase(availability))
                .map(this::publicResponderView).toList();
    }

    @PostMapping("/incidents")
    @Transactional
    ResponseEntity<Map<String, Object>> createIncident(@Valid @RequestBody IncidentRequest body) {
        try {
            UUID.fromString(body.clientId());
        } catch (IllegalArgumentException exception) {
            throw badRequest("A valid client ID is required.");
        }
        validateCoordinates(body.latitude(), body.longitude());
        String requestId = clean(body.requestId());
        if (requestId != null) {
            try {
                UUID.fromString(requestId);
            } catch (IllegalArgumentException exception) {
                throw badRequest("A valid alert request ID is required.");
            }
            Optional<Incident> existing = incidents.findByRequestId(requestId);
            if (existing.isPresent()) {
                if (!existing.get().clientId.equals(body.clientId())) {
                    throw conflict("This alert request ID has already been used.");
                }
                return ResponseEntity.ok(incidentView(existing.get()));
            }
        }
        String priority = body.priority() == null ? "NORMAL" : body.priority().toUpperCase();
        if (!Set.of("NORMAL", "HIGH").contains(priority))
            throw badRequest("Priority must be NORMAL or HIGH.");
        Incident incident = new Incident();
        incident.clientId = body.clientId();
        incident.requestId = requestId;
        incident.requesterName = clean(body.requesterName());
        if (incident.requesterName == null) incident.requesterName = "Citizen";
        incident.locationDescription = clean(body.locationDescription());
        incident.category = body.category().trim();
        incident.description = clean(body.description());
        incident.requesterPhone = body.requesterPhone() == null || body.requesterPhone().isBlank()
                ? null
                : PhoneNumbers.normalizeRequired(body.requesterPhone());
        incident.priority = priority;
        incident.latitude = body.latitude();
        incident.longitude = body.longitude();
        incident.status = "OPEN";
        // A direct call goes to the called responder if available; otherwise it stays open for the admin.
        if (body.responderId() != null) {
            responders.findById(body.responderId())
                    .filter(r -> r.active && "APPROVED".equals(r.approvalStatus))
                    .filter(r -> "AVAILABLE".equals(r.availability))
                    .ifPresent(r -> {
                        incident.assignedResponder = r;
                        incident.status = "ASSIGNED";
                    });
        }
        Incident saved = incidents.save(incident);
        publishIncidentEvent("CREATED", saved, null, null);
        return ResponseEntity.status(HttpStatus.CREATED).body(incidentView(saved));
    }

    @GetMapping("/incidents/by-client/{clientId}")
    @Transactional(readOnly = true)
    List<Map<String, Object>> clientIncidents(@PathVariable String clientId) {
        try {
            UUID.fromString(clientId);
        } catch (IllegalArgumentException exception) {
            throw badRequest("A valid client ID is required.");
        }
        return incidents.findByClientIdOrderByCreatedAtDesc(clientId).stream().map(this::incidentView).toList();
    }

    @GetMapping("/responder/me")
    Map<String, Object> responderMe(HttpServletRequest request) {
        return responderView(requireResponder(request));
    }

    @PatchMapping("/responder/availability")
    @Transactional
    Map<String, Object> responderAvailability(
            HttpServletRequest request,
            @Valid @RequestBody AvailabilityRequest body) {
        Responder responder = requireApprovedResponder(request);
        responder.availability = validateAvailability(body.availability());
        return responderView(responder);
    }

    @GetMapping("/responder/incidents")
    @Transactional(readOnly = true)
    List<Map<String, Object>> responderIncidents(HttpServletRequest request) {
        Responder responder = requireApprovedResponder(request);
        return incidents.findByAssignedResponder_IdOrderByCreatedAtDesc(responder.id)
                .stream().map(this::incidentView).toList();
    }

    @PostMapping("/responder/gps/batch")
    @Transactional
    ResponseEntity<Map<String, Object>> receiveWorkerGpsBatch(
        HttpServletRequest request,
        @Valid @RequestBody GpsBatchRequest body
    ) {
        Responder responder = requireApprovedResponder(request);
        if (body.records() == null || body.records().isEmpty() || body.records().size() > 500) {
            throw badRequest("A GPS batch must contain between 1 and 500 records.");
        }

        Instant receivedAt = Instant.now();
        List<WorkerGpsRecord> records = new ArrayList<>(body.records().size());
        for (GpsRecordRequest item : body.records()) {
            if (!responder.id.equals(item.workerId())) {
                throw forbidden("Responders can only submit their own GPS records.");
            }
            validateCoordinates(item.latitude(), item.longitude());
            if (item.accuracy() == null || !Double.isFinite(item.accuracy()) || item.accuracy() < 0) {
                throw badRequest("GPS accuracy must be a non-negative number.");
            }
            if (item.timestamp() == null || item.timestamp().isAfter(receivedAt.plusSeconds(300))) {
                throw badRequest("GPS timestamps are required and cannot be more than five minutes in the future.");
            }

            WorkerGpsRecord record = new WorkerGpsRecord();
            record.workerId = responder.id;
            record.latitude = item.latitude();
            record.longitude = item.longitude();
            record.accuracy = item.accuracy();
            record.timestamp = item.timestamp();
            record.receivedAt = receivedAt;
            records.add(record);
        }

        List<WorkerGpsRecord> saved = records.isEmpty() ? List.of() : workerGpsRecords.saveAll(records);
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("workerId", responder.id);
        response.put("acceptedCount", saved.size());
        response.put("records", saved.stream().map(this::workerGpsRecordView).toList());
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping("/responder/gps/latest")
    @Transactional(readOnly = true)
    Map<String, Object> responderLatestGps(HttpServletRequest request) {
        Responder responder = requireApprovedResponder(request);
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("workerId", responder.id);
        response.put("position", workerGpsRecords
            .findFirstByWorkerIdOrderByTimestampDescIdDesc(responder.id)
            .map(this::workerGpsRecordView)
            .orElse(null));
        return response;
    }

    @GetMapping("/responder/gps/history")
    @Transactional(readOnly = true)
    List<Map<String, Object>> responderGpsHistory(
        HttpServletRequest request,
        @RequestParam(defaultValue = "100") int limit
    ) {
        Responder responder = requireApprovedResponder(request);
        return workerGpsRecords.findByWorkerIdOrderByTimestampDescIdDesc(
                responder.id, PageRequest.of(0, validateGpsLimit(limit)))
            .stream().map(this::workerGpsRecordView).toList();
    }

    @GetMapping("/admin/gps/latest")
    @Transactional(readOnly = true)
    List<Map<String, Object>> adminLatestGps(HttpServletRequest request) {
        requireAdmin(request);
        List<WorkerGpsRecord> latest = workerGpsRecords.findLatestByWorker();
        Map<Long, Responder> workersById = responders.findAllById(
                latest.stream().map(record -> record.workerId).distinct().toList())
            .stream().collect(java.util.stream.Collectors.toMap(worker -> worker.id, worker -> worker));
        return latest.stream().map(record -> {
            Map<String, Object> view = workerGpsRecordView(record);
            Responder worker = workersById.get(record.workerId);
            view.put("workerName", worker == null ? null : worker.fullName);
            view.put("unitName", worker == null ? null : worker.unitName);
            view.put("unitType", worker == null ? null : worker.unitType);
            return view;
        }).toList();
    }

    @GetMapping("/admin/responders/{workerId}/gps/history")
    @Transactional(readOnly = true)
    List<Map<String, Object>> adminGpsHistory(
        HttpServletRequest request,
        @PathVariable Long workerId,
        @RequestParam(defaultValue = "100") int limit
    ) {
        requireAdmin(request);
        if (!responders.existsById(workerId)) throw notFound("Responder not found.");
        return workerGpsRecords.findByWorkerIdOrderByTimestampDescIdDesc(
                workerId, PageRequest.of(0, validateGpsLimit(limit)))
            .stream().map(this::workerGpsRecordView).toList();
    }

    @PostMapping("/tracking/locations")
    @Transactional
    ResponseEntity<Map<String, Object>> receiveTrackingLocations(
        HttpServletRequest request,
        @Valid @RequestBody TrackingBatchRequest body
    ) {
        Responder responder = requireApprovedResponder(request);
        Instant receivedAt = Instant.now();
        Map<String, TrackingLocationRequest> uniqueRecords = new LinkedHashMap<>();
        for (TrackingLocationRequest item : body.records()) {
            if (!responder.id.equals(item.workerId())) {
                throw forbidden("Responders can only submit their own GPS records.");
            }
            validateTrackingLocation(item, receivedAt);
            uniqueRecords.putIfAbsent(item.clientId(), item);
        }

        Set<String> existingClientIds = workerGpsRecords.findAllByClientIdIn(uniqueRecords.keySet())
            .stream().map(record -> record.clientId).collect(java.util.stream.Collectors.toSet());
        List<WorkerGpsRecord> records = uniqueRecords.values().stream()
            .filter(item -> !existingClientIds.contains(item.clientId()))
            .map(item -> {
                WorkerGpsRecord record = new WorkerGpsRecord();
                record.workerId = responder.id;
                record.clientId = item.clientId();
                record.latitude = item.latitude();
                record.longitude = item.longitude();
                record.accuracy = item.accuracy();
                record.speed = item.speed();
                record.heading = item.heading();
                record.timestamp = item.timestamp();
                record.receivedAt = receivedAt;
                return record;
            }).toList();
        List<WorkerGpsRecord> saved = records.isEmpty() ? List.of() : workerGpsRecords.saveAll(records);
        if (!saved.isEmpty()) {
            workerGpsRecords.findFirstByWorkerIdOrderByTimestampDescIdDesc(responder.id).ifPresent(latest -> {
                Map<String, Object> location = workerGpsRecordView(latest);
                location.put("workerName", responder.fullName);
                location.put("unitName", responder.unitName);
                location.put("unitType", responder.unitType);
                eventPublisher.publishEvent(new ResponderLocationEvent(location));
            });
        }
        int duplicateCount = body.records().size() - saved.size();
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("workerId", responder.id);
        response.put("acceptedCount", saved.size());
        response.put("duplicateCount", duplicateCount);
        response.put("records", saved.stream().map(this::workerGpsRecordView).toList());
        return ResponseEntity.status(saved.isEmpty() ? HttpStatus.OK : HttpStatus.CREATED).body(response);
    }

    @GetMapping("/tracking/workers/latest")
    @Transactional(readOnly = true)
    List<Map<String, Object>> trackingWorkersLatest(HttpServletRequest request) {
        requireAdmin(request);
        List<WorkerGpsRecord> latest = workerGpsRecords.findLatestByWorker();
        Map<Long, Responder> workersById = responders.findAllById(
                latest.stream().map(record -> record.workerId).distinct().toList())
            .stream().collect(java.util.stream.Collectors.toMap(worker -> worker.id, worker -> worker));
        return latest.stream().map(record -> {
            Map<String, Object> view = workerGpsRecordView(record);
            Responder worker = workersById.get(record.workerId);
            view.put("workerName", worker == null ? null : worker.fullName);
            view.put("unitName", worker == null ? null : worker.unitName);
            view.put("unitType", worker == null ? null : worker.unitType);
            return view;
        }).toList();
    }

    @GetMapping("/tracking/workers/{workerId}/history")
    @Transactional(readOnly = true)
    List<Map<String, Object>> trackingWorkerHistory(
        HttpServletRequest request,
        @PathVariable Long workerId,
        @RequestParam(required = false) Instant from,
        @RequestParam(required = false) Instant to
    ) {
        requireAdmin(request);
        if (!responders.existsById(workerId)) throw notFound("Responder not found.");
        if (from != null && to != null && from.isAfter(to)) {
            throw badRequest("The start of the date range must be before its end.");
        }
        return workerGpsRecords.findHistoryWithin(
                workerId, from, to, PageRequest.of(0, 5000))
            .stream().map(this::workerGpsRecordView).toList();
    }

    @PatchMapping("/responder/incidents/{id}/resolve")
    @Transactional
    Map<String, Object> resolveResponderIncident(HttpServletRequest request, @PathVariable Long id) {
        Responder responder = requireApprovedResponder(request);
        Incident incident = incidents.findById(id).orElseThrow(() -> notFound("Incident not found."));
        if (incident.assignedResponder == null || !incident.assignedResponder.id.equals(responder.id)) {
            throw forbidden("This incident is not assigned to your unit.");
        }
        if ("CANCELLED".equals(incident.status))
            throw conflict("Cancelled incidents cannot be resolved.");
        incident.status = "RESOLVED";
        incident.updatedAt = Instant.now();
        responder.availability = "AVAILABLE";
        return incidentView(incident);
    }

    @GetMapping("/admin/dashboard")
    Map<String, Object> dashboard(HttpServletRequest request) {
        requireAdmin(request);
        long available = responders.findByActiveTrueOrderByIdAsc().stream()
                .filter(r -> "AVAILABLE".equals(r.availability) && "APPROVED".equals(r.approvalStatus)).count();
        return Map.of(
                "openIncidents", incidents.countByStatusIn(List.of("OPEN", "ASSIGNED")),
                "unassignedIncidents", incidents.countByStatus("OPEN"),
                "availableResponders", available,
                "pendingApprovals", responders.findByActiveTrueAndApprovalStatusOrderByIdAsc("PENDING").size(),
                "totalResponders", responders.findByActiveTrueOrderByIdAsc().size());
    }

    @GetMapping("/admin/activity")
    List<Map<String, Object>> adminActivity(HttpServletRequest request) {
        requireAdmin(request);
        return auditEvents.findAll().stream()
                .sorted(Comparator.comparing((AuditEvent e) -> e.createdAt).reversed())
                .map(e -> Map.<String, Object>of("action", e.action, "entityType", e.entityType,
                        "createdAt", e.createdAt))
                .toList();
    }

    @GetMapping("/admin/incidents")
    @Transactional(readOnly = true)
    List<Map<String, Object>> adminIncidents(HttpServletRequest request) {
        requireAdmin(request);
        return incidents.findAllByOrderByCreatedAtDesc().stream().map(this::incidentView).toList();
    }

    @PostMapping("/admin/incidents/{id}/assign")
    @Transactional
    Map<String, Object> assignIncident(
            HttpServletRequest request,
            @PathVariable Long id,
            @RequestBody(required = false) AssignRequest body) {
        AdminUser admin = requireAdmin(request);
        Incident incident = incidents.findById(id).orElseThrow(() -> notFound("Incident not found."));
        if (!"OPEN".equals(incident.status))
            throw conflict("Only open incidents can be assigned.");
        Responder responder;
        if (body != null && body.responderId() != null) {
            responder = responders.findById(body.responderId())
                    .filter(r -> r.active && "APPROVED".equals(r.approvalStatus))
                    .orElseThrow(() -> notFound("Approved responder not found."));
            if (!"AVAILABLE".equals(responder.availability))
                throw conflict("That responder is not available.");
        } else {
            responder = responders.findByActiveTrueOrderByIdAsc().stream()
                    .filter(r -> "APPROVED".equals(r.approvalStatus))
                    .filter(r -> "AVAILABLE".equals(r.availability))
                    .findFirst().orElseThrow(() -> conflict("No responders are currently available."));
        }
        incident.assignedResponder = responder;
        incident.status = "ASSIGNED";
        incident.updatedAt = Instant.now();
        responder.availability = "BUSY";
        recordAudit(admin, "ASSIGN_INCIDENT", "INCIDENT", incident.id);
        publishIncidentEvent("ASSIGNED", incident, "RESPONDER", responder.id);
        return incidentView(incident);
    }

    @PostMapping("/incidents/{id}/acknowledge")
    @Transactional
    Map<String, Object> acknowledgeIncident(HttpServletRequest request, @PathVariable Long id) {
        AuthSession session = authenticatedRequest(request, null);
        Incident incident = incidents.findById(id).orElseThrow(() -> notFound("Incident not found."));
        if (!Set.of("OPEN", "ASSIGNED").contains(incident.status)) {
            throw conflict("Only active incidents can be acknowledged.");
        }

        if ("ADMIN".equals(session.role)) {
            admins.findById(session.subjectId).filter(admin -> admin.active)
                .orElseThrow(() -> unauthorized("Admin account is unavailable."));
        } else if ("RESPONDER".equals(session.role)) {
            Responder responder = requireApprovedResponder(request);
            if (incident.assignedResponder == null ||
                !incident.assignedResponder.id.equals(responder.id)) {
                throw forbidden("This incident is not assigned to your unit.");
            }
        } else {
            throw forbidden("This account cannot acknowledge emergency incidents.");
        }

        boolean newlyAcknowledged = acknowledgements
            .findByIncident_IdAndRoleAndSubjectId(incident.id, session.role, session.subjectId)
            .isEmpty();
        if (newlyAcknowledged) {
            IncidentAcknowledgement acknowledgement = new IncidentAcknowledgement();
            acknowledgement.incident = incident;
            acknowledgement.role = session.role;
            acknowledgement.subjectId = session.subjectId;
            acknowledgement.acknowledgedAt = Instant.now();
            acknowledgements.save(acknowledgement);
            publishIncidentEvent("ACKNOWLEDGED", incident, session.role, session.subjectId);
        }

        Map<String, Object> response = incidentView(incident);
        response.put("acknowledged", true);
        return response;
    }

    @PatchMapping("/admin/incidents/{id}/status")
    @Transactional
    Map<String, Object> changeIncidentStatus(
            HttpServletRequest request, @PathVariable Long id, @Valid @RequestBody StatusRequest body) {
        AdminUser admin = requireAdmin(request);
        Incident incident = incidents.findById(id).orElseThrow(() -> notFound("Incident not found."));
        String status = body.status().toUpperCase();
        if (!Set.of("OPEN", "ASSIGNED", "RESOLVED", "CANCELLED").contains(status)) {
            throw badRequest("Unsupported incident status.");
        }
        incident.status = status;
        incident.updatedAt = Instant.now();
        if (("RESOLVED".equals(status) || "CANCELLED".equals(status)) && incident.assignedResponder != null) {
            incident.assignedResponder.availability = "AVAILABLE";
        }
        recordAudit(admin, "UPDATE_INCIDENT_STATUS_" + status, "INCIDENT", incident.id);
        return incidentView(incident);
    }

    @GetMapping("/admin/responders")
    List<Map<String, Object>> adminResponders(HttpServletRequest request) {
        requireAdmin(request);
        return responders.findAllByOrderByIdAsc().stream().map(this::responderView).toList();
    }

    @PostMapping("/admin/responders")
    @Transactional
    ResponseEntity<Map<String, Object>> addResponderUnit(
            HttpServletRequest request, @Valid @RequestBody AdminResponderRequest body) {
        AdminUser admin = requireAdmin(request);
        Responder responder = new Responder();
        responder.fullName = body.fullName().trim();
        responder.phone = body.phone() == null || body.phone().isBlank()
                ? null
                : PhoneNumbers.normalizeRequired(body.phone());
        if (responder.phone != null && responders.existsByPhone(responder.phone)) {
            throw conflict("That mobile number is already registered.");
        }
        responder.unitType = body.unitType().trim();
        responder.unitName = clean(body.unitName());
        responder.baseStation = clean(body.baseStation());
        validateCoordinates(body.latitude(), body.longitude());
        responder.latitude = body.latitude();
        responder.longitude = body.longitude();
        responder.availability = body.availability() == null
                ? "BUSY"
                : validateAvailability(body.availability());
        responder.approvalStatus = "APPROVED";
        responder.phoneVerified = responder.phone != null;
        Responder saved = responders.save(responder);
        recordAudit(admin, "CREATE_RESPONDER", "RESPONDER", saved.id);
        return ResponseEntity.status(HttpStatus.CREATED).body(responderView(saved));
    }

    @PatchMapping("/admin/responders/{id}/location")
    @Transactional
    Map<String, Object> updateResponderLocation(
        HttpServletRequest request, @PathVariable Long id, @Valid @RequestBody ResponderLocationRequest body
    ) {
        AdminUser admin = requireAdmin(request);
        validateCoordinates(body.latitude(), body.longitude());
        Responder responder = responders.findById(id)
            .orElseThrow(() -> notFound("Responder not found."));
        responder.latitude = body.latitude();
        responder.longitude = body.longitude();
        recordAudit(admin, "UPDATE_RESPONDER_LOCATION", "RESPONDER", responder.id);
        return responderView(responder);
    }

    @GetMapping("/admin/approvals")
    List<Map<String, Object>> pendingApprovals(HttpServletRequest request) {
        requireAdmin(request);
        return responders.findByActiveTrueAndApprovalStatusOrderByIdAsc("PENDING")
                .stream().map(this::responderView).toList();
    }

    @PatchMapping("/admin/approvals/{id}")
    @Transactional
    Map<String, Object> updateApproval(
            HttpServletRequest request, @PathVariable Long id, @Valid @RequestBody ApprovalRequest body) {
        AdminUser admin = requireAdmin(request);
        Responder responder = responders.findById(id).orElseThrow(() -> notFound("Responder not found."));
        if (!responder.active || !"PENDING".equals(responder.approvalStatus)) {
            throw conflict("This application has already been reviewed.");
        }
        String status = body.status().toUpperCase();
        if (!Set.of("APPROVED", "REJECTED").contains(status)) {
            throw badRequest("Approval status must be APPROVED or REJECTED.");
        }
        String rejectionReason = clean(body.rejectionReason());
        if ("REJECTED".equals(status) && rejectionReason == null) {
            throw badRequest("A rejection reason is required.");
        }
        responder.approvalStatus = status;
        responder.rejectionReason = "REJECTED".equals(status) ? rejectionReason : null;
        recordAudit(admin, status + "_RESPONDER_APPLICATION", "RESPONDER", responder.id);
        return responderView(responder);
    }

    @PatchMapping("/admin/responders/{id}/availability")
    @Transactional
    Map<String, Object> adminAvailability(
            HttpServletRequest request, @PathVariable Long id, @Valid @RequestBody AvailabilityRequest body) {
        AdminUser admin = requireAdmin(request);
        Responder responder = responders.findById(id)
                .filter(r -> r.active).orElseThrow(() -> notFound("Responder not found."));
        responder.availability = validateAvailability(body.availability());
        recordAudit(admin, "UPDATE_RESPONDER_AVAILABILITY", "RESPONDER", responder.id);
        return responderView(responder);
    }

    @DeleteMapping("/admin/responders/{id}")
    @Transactional
    ResponseEntity<Void> deactivateResponder(HttpServletRequest request, @PathVariable Long id) {
        AdminUser admin = requireAdmin(request);
        Responder responder = responders.findById(id).orElseThrow(() -> notFound("Responder not found."));
        responder.active = false;
        responder.availability = "BUSY";
        revokeSessions("RESPONDER", responder.id);
        recordAudit(admin, "DEACTIVATE_RESPONDER", "RESPONDER", responder.id);
        return ResponseEntity.noContent().build();
    }

    @PatchMapping("/admin/responders/{id}/reactivate")
    @Transactional
    Map<String, Object> reactivateResponder(HttpServletRequest request, @PathVariable Long id) {
        AdminUser admin = requireAdmin(request);
        Responder responder = responders.findById(id).orElseThrow(() -> notFound("Responder not found."));
        if (responder.active)
            throw conflict("This responder account is already active.");
        responder.active = true;
        responder.availability = "BUSY";
        recordAudit(admin, "REACTIVATE_RESPONDER", "RESPONDER", responder.id);
        return responderView(responder);
    }

    private OtpChallenge newChallenge(String purpose, Long subjectId, String phone, String message) {
        OtpChallenge challenge = new OtpChallenge();
        challenge.id = UUID.randomUUID().toString();
        challenge.purpose = purpose;
        challenge.subjectId = subjectId;
        challenge.expiresAt = Instant.now().plus(Duration.ofMinutes(5));
        challenge.attempts = 0;
        challenge.lastSentAt = Instant.now();
        String code = String.format("%06d", random.nextInt(1_000_000));
        challenge.codeHash = passwords.encode(code);
        boolean developmentProfile = isDevelopmentProfile();
        if (developmentProfile) {
            challenge.developmentCode = code;
        }
        challenges.save(challenge);
        if (phone != null && !developmentProfile)
            sms.send(phone, message + code + ".");
        return challenge;
    }

    private void expireChallenges(Long subjectId, String purpose) {
        Instant now = Instant.now();
        challenges.findBySubjectIdAndPurpose(subjectId, purpose)
                .forEach(challenge -> challenge.expiresAt = now);
    }

    private OtpChallenge verifyCode(String id, String code, String purpose) {
        OtpChallenge challenge = challenges.findById(id)
                .orElseThrow(() -> badRequest("The code is invalid or expired."));
        if (!purpose.equals(challenge.purpose) || challenge.expiresAt.isBefore(Instant.now())
                || challenge.attempts >= 5) {
            throw badRequest("The code is invalid or expired.");
        }
        challenge.attempts++;
        if (!passwords.matches(code, challenge.codeHash))
            throw badRequest("The code is incorrect.");
        challenge.expiresAt = Instant.now();
        return challenge;
    }

    private Map<String, Object> challengeResponse(OtpChallenge challenge, String maskedPhone) {
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("challengeId", challenge.id);
        if (maskedPhone != null)
            response.put("maskedPhone", maskedPhone);
        response.put("expiresInSeconds", 300);
        if (isDevelopmentProfile() && challenge.developmentCode != null)
            response.put("developmentCode", challenge.developmentCode);
        return response;
    }

    private boolean isDevelopmentProfile() {
        return environment.acceptsProfiles(Profiles.of("dev"));
    }

    private String createSession(String role, Long subjectId) {
        return createSession(role, subjectId, Duration.ofHours(12));
    }

    private String createSession(String role, Long subjectId, Duration duration) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        AuthSession session = new AuthSession();
        session.tokenHash = SessionTokenHasher.sha256(token);
        session.role = role;
        session.subjectId = subjectId;
        session.expiresAt = Instant.now().plus(duration);
        sessions.save(session);
        return token;
    }

    private AuthSession authenticate(String token, String expectedRole) {
        if (token == null || token.isBlank()) throw unauthorized("Authentication is required.");
        AuthSession session = sessions.findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(
                SessionTokenHasher.sha256(token), Instant.now())
            .orElseThrow(() -> unauthorized("Session is invalid or expired."));
        if (expectedRole != null && !expectedRole.equals(session.role)) throw forbidden("This account cannot access that resource.");
        return session;
    }

    private AuthSession authenticatedRequest(HttpServletRequest request, String role) {
        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer "))
            throw unauthorized("Authentication is required.");
        return authenticate(header.substring(7), role);
    }

    private AdminUser requireAdmin(HttpServletRequest request) {
        AuthSession session = authenticatedRequest(request, "ADMIN");
        return admins.findById(session.subjectId).filter(a -> a.active)
                .orElseThrow(() -> unauthorized("Admin account is unavailable."));
    }

    private Responder requireResponder(HttpServletRequest request) {
        AuthSession session = authenticatedRequest(request, "RESPONDER");
        return responders.findById(session.subjectId).filter(r -> r.active)
                .orElseThrow(() -> unauthorized("Responder account is unavailable."));
    }

    private Responder requireApprovedResponder(HttpServletRequest request) {
        Responder responder = requireResponder(request);
        if (!"APPROVED".equals(responder.approvalStatus)) {
            throw forbidden("Your responder account has not been approved.");
        }
        return responder;
    }

    private void revokeSessions(String role, Long subjectId) {
        sessions.findByRoleAndSubjectIdAndRevokedAtIsNull(role, subjectId)
                .forEach(session -> session.revokedAt = Instant.now());
    }

    private void recordAudit(AdminUser admin, String action, String entityType, Long entityId) {
        AuditEvent event = new AuditEvent();
        event.adminId = admin.id;
        event.action = action;
        event.entityType = entityType;
        event.entityId = entityId;
        auditEvents.save(event);
    }

    private Map<String, Object> responderView(Responder responder) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", responder.id);
        view.put("fullName", responder.fullName);
        view.put("phone", responder.phone);
        view.put("unitType", responder.unitType);
        view.put("unitName", responder.unitName);
        view.put("baseStation", responder.baseStation);
        view.put("latitude", responder.latitude);
        view.put("longitude", responder.longitude);
        view.put("approvalStatus", responder.approvalStatus);
        view.put("rejectionReason", responder.rejectionReason);
        view.put("availability", responder.availability);
        view.put("dutySince", responder.dutySince);
        view.put("active", responder.active);
        view.put("accountStatus", !responder.active ? "DEACTIVATED"
                : "REJECTED".equals(responder.approvalStatus) ? "REJECTED"
                        : "PENDING".equals(responder.approvalStatus)
                                ? (responder.phoneVerified ? "VERIFIED" : "PENDING")
                                : "ACTIVE");
        return view;
    }

    private Map<String, Object> publicResponderView(Responder responder) {
        Map<String, Object> view = responderView(responder);
        // Approved duty numbers are public so citizens can call directly.
        return view;
    }

    private Map<String, Object> incidentView(Incident incident) {
        return IncidentView.from(incident);
    }

    private void publishIncidentEvent(
        String action,
        Incident incident,
        String targetRole,
        Long targetSubjectId
    ) {
        eventPublisher.publishEvent(new IncidentAlertEvent(
            action,
            incidentView(incident),
            targetRole,
            targetSubjectId
        ));
    }

    private Map<String, Object> workerGpsRecordView(WorkerGpsRecord record) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", record.id);
        view.put("clientId", record.clientId);
        view.put("workerId", record.workerId);
        view.put("latitude", record.latitude);
        view.put("longitude", record.longitude);
        view.put("accuracy", record.accuracy);
        view.put("speed", record.speed);
        view.put("heading", record.heading);
        view.put("timestamp", record.timestamp);
        view.put("receivedAt", record.receivedAt);
        return view;
    }

    private static void validateTrackingLocation(TrackingLocationRequest item, Instant receivedAt) {
        try {
            if (!UUID.fromString(item.clientId()).toString().equals(item.clientId())) {
                throw badRequest("Tracking record IDs must be canonical UUIDs.");
            }
        } catch (IllegalArgumentException error) {
            throw badRequest("Tracking record IDs must be canonical UUIDs.");
        }
        validateCoordinates(item.latitude(), item.longitude());
        if (item.accuracy() == null || !Double.isFinite(item.accuracy()) || item.accuracy() < 0) {
            throw badRequest("GPS accuracy must be a non-negative number.");
        }
        if (item.speed() != null && (!Double.isFinite(item.speed()) || item.speed() < 0)) {
            throw badRequest("GPS speed must be a non-negative number.");
        }
        if (item.heading() != null &&
            (!Double.isFinite(item.heading()) || item.heading() < 0 || item.heading() > 360)) {
            throw badRequest("GPS heading must be between 0 and 360 degrees.");
        }
        if (item.timestamp() == null || item.timestamp().isAfter(receivedAt.plusSeconds(300))) {
            throw badRequest("GPS timestamps are required and cannot be more than five minutes in the future.");
        }
    }

    private static int validateGpsLimit(int limit) {
        if (limit < 1 || limit > 500) throw badRequest("GPS history limit must be between 1 and 500.");
        return limit;
    }

    private static String validateAvailability(String value) {
        String status = value.toUpperCase();
        if (!Set.of("AVAILABLE", "BUSY").contains(status)) {
            throw badRequest("Availability must be AVAILABLE or BUSY.");
        }
        return status;
    }

    static void validateCoordinates(Double latitude, Double longitude) {
        if ((latitude == null) != (longitude == null))
            throw badRequest("Latitude and longitude must be provided together.");
        if (latitude != null && longitude != null) {
            double latitudeValue = latitude.doubleValue();
            double longitudeValue = longitude.doubleValue();
            if (!Double.isFinite(latitudeValue) || !Double.isFinite(longitudeValue)
                || latitudeValue < -90 || latitudeValue > 90
                || longitudeValue < -180 || longitudeValue > 180) {
                throw badRequest("Coordinates are outside the valid range.");
            }
        }
    }

    private static Long requiredSubject(OtpChallenge challenge) {
        if (challenge.subjectId == null)
            throw badRequest("The code is invalid or expired.");
        return challenge.subjectId;
    }

    private static String clean(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private static ResponseStatusException unauthorized(String message) {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, message);
    }

    private static ResponseStatusException forbidden(String message) {
        return new ResponseStatusException(HttpStatus.FORBIDDEN, message);
    }

    private static ResponseStatusException notFound(String message) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, message);
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    record RegisterRequest(
            @NotBlank @Size(max = 160) String fullName,
            @NotBlank String phone,
            @NotBlank @Size(min = 8, max = 100) String password,
            @NotBlank @Size(max = 80) String unitType,
            @Size(max = 160) String unitName,
            @Size(max = 240) String baseStation) {
    }

    record VerifyRequest(@NotBlank String challengeId, @NotBlank @Pattern(regexp = "\\d{6}") String code) {
    }

    record ChallengeRequest(@NotBlank String challengeId) {
    }

    record LoginRequest(@NotBlank String phone, @NotBlank String password) {
    }

    record PhoneRequest(@NotBlank String phone) {
    }

    record CompleteResetRequest(
            @NotBlank String resetToken,
            @NotBlank @Size(min = 8, max = 100) @Pattern(regexp = ".*\\d.*") String newPassword) {
    }

    record AdminLoginRequest(@NotBlank @Email String email, @NotBlank String password) {
    }

    record IncidentRequest(
        @NotBlank @Size(max = 100) String clientId,
        @Size(max = 36) String requestId,
        @Size(max = 160) String requesterName,
        @Size(max = 240) String locationDescription,
        @NotBlank @Size(max = 100) String category,
        @Size(max = 2000) String description,
        String requesterPhone,
        String priority,
        @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
        @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
        Long responderId
    ) {
        IncidentRequest(
            String clientId,
            String requestId,
            String requesterName,
            String locationDescription,
            String category,
            String description,
            String requesterPhone,
            String priority,
            Double latitude,
            Double longitude
        ) {
            this(clientId, requestId, requesterName, locationDescription, category, description,
                requesterPhone, priority, latitude, longitude, null);
        }
    }
    record AvailabilityRequest(@NotBlank String availability) {}
    record AssignRequest(Long responderId) {}
    record StatusRequest(@NotBlank String status) {}
    record AdminResponderRequest(
        @NotBlank @Size(max = 160) String fullName,
        String phone,
        @NotBlank @Size(max = 80) String unitType,
        @Size(max = 160) String unitName,
        @Size(max = 240) String baseStation,
        String availability,
        @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
        @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude
    ) {}
    record ResponderLocationRequest(
        @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
        @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude
    ) {}
    record GpsBatchRequest(@NotEmpty @Size(max = 500) List<@Valid GpsRecordRequest> records) {}
    record GpsRecordRequest(
        @NotNull @Positive Long workerId,
        @NotNull @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
        @NotNull @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
        @NotNull @PositiveOrZero Double accuracy,
        @NotNull Instant timestamp
    ) {}
    record TrackingBatchRequest(@NotEmpty @Size(max = 50) List<@Valid TrackingLocationRequest> records) {}
    record TrackingLocationRequest(
        @NotBlank @Size(max = 36) String clientId,
        @NotNull @Positive Long workerId,
        @NotNull @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
        @NotNull @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
        @NotNull @PositiveOrZero Double accuracy,
        @PositiveOrZero Double speed,
        @DecimalMin("0.0") @DecimalMax("360.0") Double heading,
        @NotNull Instant timestamp
    ) {}
    record ApprovalRequest(@NotBlank String status, @Size(max = 500) String rejectionReason) {}
}
