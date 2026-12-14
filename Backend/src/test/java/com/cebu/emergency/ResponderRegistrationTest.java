package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.ResponseEntity;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
@SuppressWarnings("null")
class ResponderRegistrationTest {
    private static final String PHONE = "+639916542601";

    @Mock private ResponderRepository responders;
    @Mock private IncidentRepository incidents;
    @Mock private IncidentAcknowledgementRepository acknowledgements;
    @Mock private WorkerGpsRecordRepository workerGpsRecords;
    @Mock private AdminUserRepository admins;
    @Mock private AuthSessionRepository sessions;
    @Mock private OtpChallengeRepository challenges;
    @Mock private AuditEventRepository auditEvents;
    @Mock private PasswordEncoder passwords;
    @Mock private SmsDelivery sms;
    @Mock private ApplicationEventPublisher eventPublisher;
    @Mock private Environment environment;

    private ApiController controller;

    @BeforeEach
    void setUp() {
        controller = new ApiController(
            responders, incidents, acknowledgements, workerGpsRecords, admins, sessions, challenges,
            auditEvents, passwords, sms, eventPublisher, environment);
    }

    @Test
    void allowsRejectedResponderToReapplyAndSendsSixDigitCode() {
        Responder rejected = new Responder();
        rejected.id = 42L;
        rejected.phone = PHONE;
        rejected.active = true;
        rejected.phoneVerified = true;
        rejected.approvalStatus = "REJECTED";
        rejected.rejectionReason = "Please provide a valid unit name.";

        OtpChallenge oldChallenge = new OtpChallenge();
        oldChallenge.expiresAt = Instant.now().plusSeconds(300);

        when(responders.findByPhone(PHONE)).thenReturn(Optional.of(rejected));
        when(environment.acceptsProfiles(any(Profiles.class))).thenReturn(false);
        when(passwords.encode(anyString())).thenAnswer(invocation -> "hashed:" + invocation.getArgument(0));
        when(challenges.findBySubjectIdAndPurpose(42L, "RESPONDER_VERIFY"))
            .thenReturn(List.of(oldChallenge));
        when(sessions.findByRoleAndSubjectIdAndRevokedAtIsNull("RESPONDER", 42L)).thenReturn(List.of());
        when(sessions.findByRoleAndSubjectIdAndRevokedAtIsNull("PASSWORD_RESET", 42L)).thenReturn(List.of());
        when(responders.save(any(Responder.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(challenges.save(any(OtpChallenge.class))).thenAnswer(invocation -> invocation.getArgument(0));

        ResponseEntity<?> response = controller.registerResponder(new ApiController.RegisterRequest(
            "Juan Dela Cruz", PHONE, "safe-password-123", "Ambulance", "Unit 1", "Cebu City"));

        assertEquals(201, response.getStatusCode().value());
        assertEquals("PENDING", rejected.approvalStatus);
        assertNull(rejected.rejectionReason);
        assertFalse(rejected.phoneVerified);
        assertTrue(rejected.active);
        assertTrue(oldChallenge.expiresAt.isBefore(Instant.now()));

        ArgumentCaptor<String> message = ArgumentCaptor.forClass(String.class);
        verify(sms).send(eq(PHONE), message.capture());
        assertTrue(message.getValue().matches(
            "Your Cebu Emergency Finder verification code is \\d{6}\\."));
        Map<?, ?> challengeResponse = (Map<?, ?>) response.getBody();
        assertTrue(challengeResponse.containsKey("challengeId"));
    }

    @Test
    void blocksReapplicationForDeactivatedResponder() {
        Responder deactivated = new Responder();
        deactivated.id = 42L;
        deactivated.phone = PHONE;
        deactivated.active = false;
        deactivated.approvalStatus = "REJECTED";
        when(responders.findByPhone(PHONE)).thenReturn(Optional.of(deactivated));

        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
            () -> controller.registerResponder(new ApiController.RegisterRequest(
                "Juan Dela Cruz", PHONE, "safe-password-123", "Ambulance", "Unit 1", "Cebu City")));

        assertEquals(409, exception.getStatusCode().value());
        verifyNoInteractions(challenges, sms);
    }

    @Test
    void publicResponderDirectoryIncludesCoordinatesForMappedUnits() {
        Responder responder = new Responder();
        responder.id = 7L;
        responder.fullName = "Responder";
        responder.unitType = "Police";
        responder.unitName = "Ginatilan Police";
        responder.approvalStatus = "APPROVED";
        responder.availability = "AVAILABLE";
        responder.phoneVerified = true;
        responder.passwordHash = "hashed-password";
        responder.active = true;
        responder.latitude = 9.5699;
        responder.longitude = 123.3124;
        when(responders.findByActiveTrueOrderByIdAsc()).thenReturn(List.of(responder));

        List<Map<String, Object>> directory = controller.directory(null, null, null, null);

        assertEquals(9.5699, directory.get(0).get("latitude"));
        assertEquals(123.3124, directory.get(0).get("longitude"));
    }
}
