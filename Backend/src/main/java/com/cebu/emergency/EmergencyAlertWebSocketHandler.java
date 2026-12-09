package com.cebu.emergency;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@Component
@SuppressWarnings("null")
class EmergencyAlertWebSocketHandler extends TextWebSocketHandler {
    private static final Logger logger = LoggerFactory.getLogger(EmergencyAlertWebSocketHandler.class);
    private static final List<String> ACTIVE_STATUSES = List.of("OPEN", "ASSIGNED");

    private final ObjectMapper objectMapper;
    private final AuthSessionRepository sessions;
    private final AdminUserRepository admins;
    private final ResponderRepository responders;
    private final IncidentRepository incidents;
    private final ConcurrentHashMap<String, DashboardConnection> connections = new ConcurrentHashMap<>();

    EmergencyAlertWebSocketHandler(
        ObjectMapper objectMapper,
        AuthSessionRepository sessions,
        AdminUserRepository admins,
        ResponderRepository responders,
        IncidentRepository incidents
    ) {
        this.objectMapper = objectMapper;
        this.sessions = sessions;
        this.admins = admins;
        this.responders = responders;
        this.incidents = incidents;
    }

    @Override
    public void handleTextMessage(WebSocketSession session, TextMessage message) throws IOException {
        if (message.getPayloadLength() > 2048) {
            session.close(CloseStatus.TOO_BIG_TO_PROCESS);
            return;
        }
        JsonNode request;
        try {
            request = objectMapper.readTree(message.getPayload());
        } catch (IOException exception) {
            session.close(CloseStatus.BAD_DATA);
            return;
        }
        if (request == null) {
            session.close(CloseStatus.BAD_DATA);
            return;
        }

        DashboardConnection connection = connections.get(session.getId());
        if (connection == null) {
            authenticate(session, request);
            return;
        }
        if ("ping".equals(request.path("type").asText())) send(session, Map.of("type", "pong"));
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        connections.remove(session.getId());
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) throws IOException {
        connections.remove(session.getId());
        logger.warn("Emergency-alert WebSocket transport failed for session {}.", session.getId(), exception);
        if (session.isOpen()) session.close(CloseStatus.SERVER_ERROR);
    }

    private void authenticate(WebSocketSession socket, JsonNode request) throws IOException {
        if (!"authenticate".equals(request.path("type").asText())) {
            socket.close(CloseStatus.POLICY_VIOLATION);
            return;
        }
        String token = request.path("token").asText();
        if (token.isBlank()) {
            socket.close(CloseStatus.POLICY_VIOLATION);
            return;
        }

        String tokenHash = SessionTokenHasher.sha256(token);
        AuthSession auth = sessions.findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(tokenHash, Instant.now())
            .orElse(null);
        if (auth == null || !authorizedAccount(auth)) {
            socket.close(CloseStatus.POLICY_VIOLATION);
            return;
        }

        DashboardConnection connection = new DashboardConnection(
            socket, tokenHash, auth.role, auth.subjectId);
        connections.put(socket.getId(), connection);
        send(socket, Map.of("type", "ready"));
        incidents.findPendingForRecipient(ACTIVE_STATUSES, auth.role, auth.subjectId)
            .forEach(incident -> sendIncident(socket, "emergency-alert", IncidentView.from(incident)));
    }

    private boolean authorizedAccount(AuthSession auth) {
        return authorizedAccount(auth.role, auth.subjectId);
    }

    private boolean authorizedAccount(String role, Long subjectId) {
        if ("ADMIN".equals(role)) {
            return admins.findById(subjectId).map(admin -> admin.active).orElse(false);
        }
        if ("RESPONDER".equals(role)) {
            return responders.findById(subjectId)
                .map(responder -> responder.active && "APPROVED".equals(responder.approvalStatus))
                .orElse(false);
        }
        return false;
    }

    void handleIncidentEvent(IncidentAlertEvent event) {
        switch (event.action()) {
            case "CREATED" -> sendToRole("ADMIN", null, "emergency-alert", event.incident());
            case "ASSIGNED" -> {
                sendToRole("ADMIN", null, "incident-updated", event.incident());
                sendToRole(event.targetRole(), event.targetSubjectId(), "emergency-alert", event.incident());
            }
            case "ACKNOWLEDGED" -> sendToRole(
                event.targetRole(), event.targetSubjectId(), "incident-acknowledged", event.incident());
            default -> logger.warn("Ignoring unknown emergency alert event action {}.", event.action());
        }
    }

    void handleResponderLocationEvent(ResponderLocationEvent event) {
        connections.values().stream()
            .filter(connection -> "ADMIN".equals(connection.role()))
            .forEach(connection -> sendLocation(connection, event.location()));
    }

    private void sendToRole(
        String role,
        Long subjectId,
        String messageType,
        Map<String, Object> incident
    ) {
        connections.values().stream()
            .filter(connection -> role.equals(connection.role()))
            .filter(connection -> subjectId == null || subjectId.equals(connection.subjectId()))
            .forEach(connection -> sendIncident(connection.session(), messageType, incident));
    }

    private void sendIncident(WebSocketSession session, String messageType, Map<String, Object> incident) {
        DashboardConnection connection = connections.get(session.getId());
        if (connection == null || !session.isOpen()) return;
        boolean validSession = sessions.findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(
            connection.tokenHash(), Instant.now()).isPresent();
        if (!validSession || !authorizedAccount(connection.role(), connection.subjectId())) {
            closeSession(session, CloseStatus.POLICY_VIOLATION);
            return;
        }
        send(session, Map.of("type", messageType, "incident", incident));
    }

    private void sendLocation(DashboardConnection connection, Map<String, Object> location) {
        WebSocketSession session = connection.session();
        if (!session.isOpen()) {
            connections.remove(session.getId());
            return;
        }
        boolean validSession = sessions.findByTokenHashAndRevokedAtIsNullAndExpiresAtAfter(
            connection.tokenHash(), Instant.now()).isPresent();
        if (!validSession || !authorizedAccount(connection.role(), connection.subjectId())) {
            closeSession(session, CloseStatus.POLICY_VIOLATION);
            return;
        }
        send(session, Map.of("type", "responder-location", "location", location));
    }

    private void send(WebSocketSession session, Map<String, Object> message) {
        if (!session.isOpen()) {
            connections.remove(session.getId());
            return;
        }
        try {
            synchronized (session) {
                if (session.isOpen()) session.sendMessage(new TextMessage(objectMapper.writeValueAsString(message)));
            }
        } catch (IOException exception) {
            logger.warn("Unable to deliver emergency notification to WebSocket session {}.", session.getId(), exception);
            closeSession(session, CloseStatus.SERVER_ERROR);
        }
    }

    private void closeSession(WebSocketSession session, CloseStatus status) {
        connections.remove(session.getId());
        try {
            if (session.isOpen()) session.close(status);
        } catch (IOException exception) {
            logger.warn("Unable to close WebSocket session {}.", session.getId(), exception);
        }
    }

    private record DashboardConnection(
        WebSocketSession session,
        String tokenHash,
        String role,
        Long subjectId
    ) {}
}
