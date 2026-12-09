package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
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

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:citizen-location-test;DB_CLOSE_DELAY=-1;MODE=PostgreSQL",
    "app.dev-responder.phone=+639991112222",
    "app.dev-responder.password=ResponderDemo2026!"
})
@SuppressWarnings("null")
class CitizenLocationApiIntegrationTest {
    private static final String SHARING_SESSION_ID = "70edc73a-55ea-4e31-bd99-2d60ba6358fe";
    private static final String RECORD_ID = "824dc970-8a4e-4d34-a66f-c183f59bcb67";

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private CitizenLocationRecordRepository records;

    @Test
    void citizenBatchSyncIsAuthorizedAndIdempotent() throws Exception {
        String sessionResponse = mockMvc.perform(post("/api/citizen/location-sessions")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("sharingSessionId", SHARING_SESSION_ID))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.sharingSessionId").value(SHARING_SESSION_ID))
            .andReturn()
            .getResponse()
            .getContentAsString();
        JsonNode session = objectMapper.readTree(sessionResponse);
        String token = session.path("token").asText();
        String requestBody = objectMapper.writeValueAsString(Map.of(
            "records", List.of(Map.of(
                "recordId", RECORD_ID,
                "sharingSessionId", SHARING_SESSION_ID,
                "latitude", 9.5699,
                "longitude", 123.3124,
                "accuracy", 8.5,
                "timestamp", Instant.now().minusSeconds(10).toString()
            ))
        ));

        mockMvc.perform(post("/api/citizen/locations/sync")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(requestBody))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.acceptedCount").value(1))
            .andExpect(jsonPath("$.duplicateCount").value(0))
            .andExpect(jsonPath("$.acceptedRecordIds[0]").value(RECORD_ID));

        mockMvc.perform(post("/api/citizen/locations/sync")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(requestBody))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.acceptedCount").value(1))
            .andExpect(jsonPath("$.duplicateCount").value(1));

        assertEquals(1, records.count());
    }

    @Test
    void syncEndpointRejectsRequestsWithoutCitizenUploadToken() throws Exception {
        String requestBody = objectMapper.writeValueAsString(Map.of(
            "records", List.of(Map.of(
                "recordId", RECORD_ID,
                "sharingSessionId", SHARING_SESSION_ID,
                "latitude", 9.5699,
                "longitude", 123.3124,
                "accuracy", 8.5,
                "timestamp", Instant.now().minusSeconds(10).toString()
            ))
        ));
        mockMvc.perform(post("/api/citizen/locations/sync")
                .contentType(MediaType.APPLICATION_JSON)
                .content(requestBody))
            .andExpect(status().isUnauthorized());
    }
}
