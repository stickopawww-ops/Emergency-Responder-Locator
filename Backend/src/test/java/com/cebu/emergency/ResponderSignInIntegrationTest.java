package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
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
    "spring.datasource.url=jdbc:h2:mem:responder-signin-test;DB_CLOSE_DELAY=-1;MODE=PostgreSQL",
    "app.dev-responder.phone=+639991112222",
    "app.dev-responder.password=ResponderDemo2026!"
})
class ResponderSignInIntegrationTest {
    @Value("${app.dev-responder.phone}")
    private String responderPhone;

    @Value("${app.dev-responder.password}")
    private String responderPassword;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ResponderRepository responders;

    @Autowired
    private IncidentRepository incidents;

    @Test
    void seededResponderMustVerifyLoginCodeBeforeUsingSession() throws Exception {
        String response = mockMvc.perform(post("/api/auth/responders/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(
                    Map.of("phone", responderPhone, "password", responderPassword))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.challengeId").isNotEmpty())
            .andExpect(jsonPath("$.token").doesNotExist())
            .andReturn()
            .getResponse()
            .getContentAsString();
        String challengeId = objectMapper.readTree(response).path("challengeId").asText();
        String code = objectMapper.readTree(response).path("developmentCode").asText();
        assertTrue(code.matches("\\d{6}"));

        String verifiedResponse = mockMvc.perform(post("/api/auth/responders/login/verify")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("challengeId", challengeId, "code", code))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.responder.phone").value(responderPhone))
            .andExpect(jsonPath("$.responder.approvalStatus").value("APPROVED"))
            .andReturn()
            .getResponse()
            .getContentAsString();
        String token = objectMapper.readTree(verifiedResponse).path("token").asText();

        mockMvc.perform(get("/api/responder/me")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.phone").value(responderPhone));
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
    void responderIncidentMustFollowOrderedStatusTransitions() throws Exception {
        String token = responderToken();
        Responder responder = responders.findByPhoneAndActiveTrue(responderPhone).orElseThrow();
        responder.availability = "BUSY";
        responders.save(responder);
        Incident incident = incidents.save(assignedIncident(responder));

        mockMvc.perform(post("/api/responder/incidents/{id}/accept", incident.id)
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("ACCEPTED"));

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                    "/api/responder/incidents/{id}/status", incident.id)
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"status":"ON_SCENE"}
                    """))
            .andExpect(status().isConflict());

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                    "/api/responder/incidents/{id}/status", incident.id)
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"status":"EN_ROUTE"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("EN_ROUTE"));

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                    "/api/responder/incidents/{id}/status", incident.id)
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"status":"ON_SCENE"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("ON_SCENE"));

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch(
                    "/api/responder/incidents/{id}/status", incident.id)
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"status":"RESOLVED"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("RESOLVED"));

        assertEquals("AVAILABLE", responders.findById(responder.id).orElseThrow().availability);
    }

    @Test
    void decliningAssignmentReopensIncidentAndReleasesResponder() throws Exception {
        String token = responderToken();
        Responder responder = responders.findByPhoneAndActiveTrue(responderPhone).orElseThrow();
        responder.availability = "BUSY";
        responders.save(responder);
        Incident incident = incidents.save(assignedIncident(responder));

        mockMvc.perform(post("/api/responder/incidents/{id}/decline", incident.id)
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("OPEN"))
            .andExpect(jsonPath("$.assignedResponderId").doesNotExist());

        assertEquals("AVAILABLE", responders.findById(responder.id).orElseThrow().availability);
    }

    private String responderToken() throws Exception {
        String response = mockMvc.perform(post("/api/auth/responders/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(
                    Map.of("phone", responderPhone, "password", responderPassword))))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
        String challengeId = objectMapper.readTree(response).path("challengeId").asText();
        String code = objectMapper.readTree(response).path("developmentCode").asText();
        String verifiedResponse = mockMvc.perform(post("/api/auth/responders/login/verify")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("challengeId", challengeId, "code", code))))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
        return objectMapper.readTree(verifiedResponse).path("token").asText();
    }

    private static Incident assignedIncident(Responder responder) {
        Incident incident = new Incident();
        incident.clientId = UUID.randomUUID().toString();
        incident.category = "Medical";
        incident.status = "ASSIGNED";
        incident.assignedResponder = responder;
        return incident;
    }
}
