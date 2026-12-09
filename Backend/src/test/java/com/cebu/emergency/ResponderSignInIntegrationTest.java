package com.cebu.emergency;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:responder-signin-test;DB_CLOSE_DELAY=-1;MODE=PostgreSQL",
    "app.dev-responder.phone=+639991112222",
    "app.dev-responder.password=ResponderDemo2026!"
})
@SuppressWarnings("null")
class ResponderSignInIntegrationTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private WorkerGpsRecordRepository workerGpsRecords;

    @Test
    void healthCheckIsAvailableWithoutAuthentication() throws Exception {
        mockMvc.perform(get("/api/health"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void seededResponderCanSignInAndUseTheReturnedToken() throws Exception {
        String response = mockMvc.perform(post("/api/auth/responders/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"phone":"9991112222","password":"ResponderDemo2026!"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.responder.phone").value("+639991112222"))
            .andExpect(jsonPath("$.responder.approvalStatus").value("APPROVED"))
            .andReturn()
            .getResponse()
            .getContentAsString();
        String token = objectMapper.readTree(response).path("token").asText();

        mockMvc.perform(get("/api/responder/me")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.phone").value("+639991112222"));
    }

    @Test
    void rejectsIncorrectResponderPassword() throws Exception {
        mockMvc.perform(post("/api/auth/responders/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"phone":"9991112222","password":"not-the-password"}
                    """))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.message").value("Invalid mobile number or password."));
    }

    @Test
    void approvedResponderCanSubmitAndReadOnlyTheirGpsHistory() throws Exception {
        String loginResponse = mockMvc.perform(post("/api/auth/responders/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"phone":"9991112222","password":"ResponderDemo2026!"}
                    """))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
        var login = objectMapper.readTree(loginResponse);
        String token = login.path("token").asText();
        long workerId = login.path("responder").path("id").asLong();
        String timestamp = Instant.now().minusSeconds(10).toString();
        String olderTimestamp = Instant.parse(timestamp).minusSeconds(30).toString();
        String batch = objectMapper.writeValueAsString(Map.of(
            "records", List.of(
                Map.of(
                    "workerId", workerId,
                    "latitude", 9.5699,
                    "longitude", 123.3124,
                    "accuracy", 8.5,
                    "timestamp", timestamp
                ),
                Map.of(
                    "workerId", workerId,
                    "latitude", 9.6,
                    "longitude", 123.4,
                    "accuracy", 11.0,
                    "timestamp", olderTimestamp
                )
            )
        ));

        mockMvc.perform(post("/api/responder/gps/batch")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(batch))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.workerId").value(workerId))
            .andExpect(jsonPath("$.acceptedCount").value(2))
            .andExpect(jsonPath("$.records[0].latitude").value(9.5699));

        mockMvc.perform(get("/api/responder/gps/latest")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.position.workerId").value(workerId))
            .andExpect(jsonPath("$.position.longitude").value(123.3124));

        mockMvc.perform(get("/api/responder/gps/history")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].workerId").value(workerId))
            .andExpect(jsonPath("$[0].latitude").value(9.5699))
            .andExpect(jsonPath("$[1].latitude").value(9.6));

        mockMvc.perform(get("/api/admin/gps/latest")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/responder/gps/history"))
            .andExpect(status().isUnauthorized());

        org.junit.jupiter.api.Assertions.assertTrue(workerGpsRecords.findLatestByWorker().stream()
            .anyMatch(record -> record.workerId.equals(workerId)));
    }

    @Test
    void responderCannotSubmitGpsForAnotherWorker() throws Exception {
        String loginResponse = mockMvc.perform(post("/api/auth/responders/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"phone":"9991112222","password":"ResponderDemo2026!"}
                    """))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
        var login = objectMapper.readTree(loginResponse);
        String token = login.path("token").asText();
        long workerId = login.path("responder").path("id").asLong();
        String batch = objectMapper.writeValueAsString(Map.of(
            "records", List.of(Map.of(
                "workerId", workerId + 1,
                "latitude", 9.5699,
                "longitude", 123.3124,
                "accuracy", 8.5,
                "timestamp", Instant.now().toString()
            ))
        ));

        mockMvc.perform(post("/api/responder/gps/batch")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(batch))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.message").value("Responders can only submit their own GPS records."));
    }

    @Test
    @Transactional
    void approvedResponderCanUploadOfflineTrackingIdempotently() throws Exception {
        String loginResponse = mockMvc.perform(post("/api/auth/responders/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"phone":"9991112222","password":"ResponderDemo2026!"}
                    """))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
        var login = objectMapper.readTree(loginResponse);
        String token = login.path("token").asText();
        long workerId = login.path("responder").path("id").asLong();
        String clientId = java.util.UUID.randomUUID().toString();
        Instant timestamp = Instant.now().minusSeconds(10);
        String batch = objectMapper.writeValueAsString(Map.of(
            "records", List.of(Map.of(
                "clientId", clientId,
                "workerId", workerId,
                "latitude", 9.5699,
                "longitude", 123.3124,
                "accuracy", 8.5,
                "speed", 2.4,
                "heading", 180.0,
                "timestamp", timestamp.toString()
            ))
        ));

        mockMvc.perform(post("/api/tracking/locations")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(batch))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.acceptedCount").value(1))
            .andExpect(jsonPath("$.duplicateCount").value(0))
            .andExpect(jsonPath("$.records[0].clientId").value(clientId))
            .andExpect(jsonPath("$.records[0].speed").value(2.4))
            .andExpect(jsonPath("$.records[0].heading").value(180.0));

        mockMvc.perform(post("/api/tracking/locations")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(batch))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.acceptedCount").value(0))
            .andExpect(jsonPath("$.duplicateCount").value(1));

        var history = workerGpsRecords.findHistoryWithin(
            workerId, timestamp.minusSeconds(1), timestamp.plusSeconds(1),
            org.springframework.data.domain.PageRequest.of(0, 10));
        assertEquals(1, history.stream().filter(record -> clientId.equals(record.clientId)).count());
        var unfilteredHistory = workerGpsRecords.findHistoryWithin(
            workerId, null, null, org.springframework.data.domain.PageRequest.of(0, 10));
        assertEquals(1, unfilteredHistory.stream().filter(record -> clientId.equals(record.clientId)).count());

        mockMvc.perform(get("/api/tracking/workers/latest")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/tracking/workers/" + workerId + "/history")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isForbidden());
    }

    @Test
    @Transactional
    void gpsBatchEndpointAcknowledgesRetriesWithoutCreatingAnotherRow() throws Exception {
        String loginResponse = mockMvc.perform(post("/api/auth/responders/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"phone":"9991112222","password":"ResponderDemo2026!"}
                    """))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
        var login = objectMapper.readTree(loginResponse);
        String token = login.path("token").asText();
        long responderId = login.path("responder").path("id").asLong();
        String id = java.util.UUID.randomUUID().toString();
        String batch = objectMapper.writeValueAsString(Map.of(
            "records", List.of(Map.of(
                "id", id,
                "deviceId", "integration-test-device",
                "responderId", responderId,
                "lat", 9.5699,
                "lng", 123.3124,
                "accuracy", 8.5,
                "speed", 2.4,
                "heading", 180.0,
                "timestamp", Instant.now().minusSeconds(10).toString()
            ))
        ));

        mockMvc.perform(post("/api/gps/batch")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(batch))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.acceptedIds[0]").value(id))
            .andExpect(jsonPath("$.duplicateIds").isEmpty());

        mockMvc.perform(post("/api/gps/batch")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(batch))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.acceptedIds").isEmpty())
            .andExpect(jsonPath("$.duplicateIds[0]").value(id));

        assertEquals(1, workerGpsRecords.findAllByClientIdIn(List.of(id)).size());
    }
}
