package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
@SuppressWarnings("null")
class EmergencyAlertDeliveryTest {
    private static final String CLIENT_ID = "cdb455fa-42e5-4db4-b0cc-a09b2a7f00a1";
    private static final String REQUEST_ID = "e320d334-65ab-49ae-87c3-a9a8b508c311";
    private static final String TOKEN = "test-responder-session";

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

    private ApiController controller;

    @BeforeEach
    void setUp() {
        controller = new ApiController(
            responders, incidents, acknowledgements, workerGpsRecords, admins, sessions, challenges,
            auditEvents, passwords, sms, eventPublisher, new StandardEnvironment());
    }

    @Test
    void createsOneIncidentAndReturnsTheExistingIncidentForAnIdempotentRetry() {
        when(incidents.findByRequestId(REQUEST_ID)).thenReturn(Optional.empty());
        when(incidents.save(any(Incident.class))).thenAnswer(invocation -> {
            Incident incident = invocation.getArgument(0);
            incident.id = 73L;
            return incident;
        });

        var created = controller.createIncident(incidentRequest(CLIENT_ID));
        assertEquals(201, created.getStatusCode().value());
        assertEquals(73L, created.getBody().get("id"));
        assertEquals("Citizen", created.getBody().get("requesterName"));
        assertEquals(9.56, created.getBody().get("latitude"));

        IncidentAlertEvent createdEvent = captureEvent();
        assertEquals("CREATED", createdEvent.action());
        assertEquals(73L, createdEvent.incident().get("id"));

        Incident existing = new Incident();
        existing.id = 73L;
        existing.clientId = CLIENT_ID;
        existing.requestId = REQUEST_ID;
        existing.category = "Medical";
        existing.status = "OPEN";
        when(incidents.findByRequestId(REQUEST_ID)).thenReturn(Optional.of(existing));

        var retried = controller.createIncident(incidentRequest(CLIENT_ID));
        assertEquals(200, retried.getStatusCode().value());
        assertEquals(73L, retried.getBody().get("id"));
        verify(incidents, org.mockito.Mockito.times(1)).save(any(Incident.class));
        verify(eventPublisher, org.mockito.Mockito.times(1)).publishEvent(any(IncidentAlertEvent.class));
    }

    @Test
    void rejectsReuseOfAnAlertRequestIdByAnotherClient() {
        Incident existing = new Incident();
        existing.clientId = CLIENT_ID;
        when(incidents.findByRequestId(REQUEST_ID)).thenReturn(Optional.of(existing));

        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> controller.createIncident(incidentRequest("239df971-9f2d-46df-99ac-c86bbf8d4a9d")));

        assertEquals(409, error.getStatusCode().value());
        verify(incidents, never()).save(any(Incident.class));
        verify(eventPublisher, never()).publishEvent(any(IncidentAlertEvent.class));
    }

    @Test
    void assignedResponderAcknowledgementIsRecipientScopedAndPersisted() {
        Responder responder = new Responder();
        responder.id = 42L;
        responder.active = true;
        responder.approvalStatus = "APPROVED";
        Incident incident = new Incident();
        incident.id = 73L;
        incident.clientId = CLIENT_ID;
        incident.category = "Medical";
        incident.description = "Need assistance";
        incident.status = "ASSIGNED";
        incident.assignedResponder = responder;
        incident.createdAt = Instant.parse("2026-12-03T08:00:00Z");
        incident.updatedAt = incident.createdAt;

        AuthSession session = new AuthSession();
        session.role = "RESPONDER";
        session.subjectId = responder.id;
        session.expiresAt = Instant.now().plusSeconds(600);
        when(sessions.findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(
            eq(SessionTokenHasher.sha256(TOKEN)), any(Instant.class)))
            .thenReturn(Optional.of(session));
        when(incidents.findById(73L)).thenReturn(Optional.of(incident));
        when(responders.findById(42L)).thenReturn(Optional.of(responder));
        when(acknowledgements.findByIncident_IdAndRoleAndSubjectId(73L, "RESPONDER", 42L))
            .thenReturn(Optional.empty());
        when(acknowledgements.save(any(IncidentAcknowledgement.class)))
            .thenAnswer(invocation -> invocation.getArgument(0));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + TOKEN);
        Map<String, Object> response = controller.acknowledgeIncident(request, 73L);

        assertEquals(true, response.get("acknowledged"));
        ArgumentCaptor<IncidentAcknowledgement> acknowledgement =
            ArgumentCaptor.forClass(IncidentAcknowledgement.class);
        verify(acknowledgements).save(acknowledgement.capture());
        assertEquals(incident, acknowledgement.getValue().incident);
        assertEquals("RESPONDER", acknowledgement.getValue().role);
        assertEquals(42L, acknowledgement.getValue().subjectId);

        IncidentAlertEvent event = captureEvent();
        assertEquals("ACKNOWLEDGED", event.action());
        assertEquals("RESPONDER", event.targetRole());
        assertEquals(42L, event.targetSubjectId());
        assertTrue(event.incident().containsKey("createdAt"));
    }

    @Test
    void responderCannotAcknowledgeAnIncidentAssignedToAnotherUnit() {
        Responder authenticatedResponder = new Responder();
        authenticatedResponder.id = 42L;
        authenticatedResponder.active = true;
        authenticatedResponder.approvalStatus = "APPROVED";
        Responder assignedResponder = new Responder();
        assignedResponder.id = 84L;
        Incident incident = new Incident();
        incident.id = 73L;
        incident.status = "ASSIGNED";
        incident.assignedResponder = assignedResponder;

        AuthSession session = new AuthSession();
        session.role = "RESPONDER";
        session.subjectId = authenticatedResponder.id;
        when(sessions.findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(
            eq(SessionTokenHasher.sha256(TOKEN)), any(Instant.class)))
            .thenReturn(Optional.of(session));
        when(incidents.findById(73L)).thenReturn(Optional.of(incident));
        when(responders.findById(42L)).thenReturn(Optional.of(authenticatedResponder));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + TOKEN);
        ResponseStatusException error = assertThrows(ResponseStatusException.class,
            () -> controller.acknowledgeIncident(request, 73L));

        assertEquals(403, error.getStatusCode().value());
        verify(acknowledgements, never()).save(any(IncidentAcknowledgement.class));
        verify(eventPublisher, never()).publishEvent(any(IncidentAlertEvent.class));
    }

    private IncidentAlertEvent captureEvent() {
        ArgumentCaptor<Object> event = ArgumentCaptor.forClass(Object.class);
        verify(eventPublisher).publishEvent(event.capture());
        return assertInstanceOf(IncidentAlertEvent.class, event.getValue());
    }

    private ApiController.IncidentRequest incidentRequest(String clientId) {
        return new ApiController.IncidentRequest(
            clientId, REQUEST_ID, null, null, "Medical", "Need assistance", null,
            "HIGH", 9.56, 123.31);
    }
}
