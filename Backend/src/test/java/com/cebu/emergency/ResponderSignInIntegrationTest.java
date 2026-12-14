package com.cebu.emergency;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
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
    "spring.datasource.url=jdbc:h2:mem:responder-signin-test;DB_CLOSE_DELAY=-1;MODE=PostgreSQL",
    "app.dev-responder.phone=+639991112222",
    "app.dev-responder.password=ResponderDemo2026!"
})
class ResponderSignInIntegrationTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void seededResponderSignsInWithPasswordOnly() throws Exception {
        String verifiedResponse = mockMvc.perform(post("/api/auth/responders/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"phone":"9991112222","password":"ResponderDemo2026!"}
                    """))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.challengeId").doesNotExist())
            .andExpect(jsonPath("$.responder.phone").value("+639991112222"))
            .andExpect(jsonPath("$.responder.approvalStatus").value("APPROVED"))
            .andReturn()
            .getResponse()
            .getContentAsString();
        String token = objectMapper.readTree(verifiedResponse).path("token").asText();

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
}
