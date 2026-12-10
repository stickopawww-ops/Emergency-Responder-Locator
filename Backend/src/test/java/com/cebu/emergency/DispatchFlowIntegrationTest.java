package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.*;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * End-to-end checks of the dispatch flow against an in-memory H2 database (real Flyway migrations, real
 * Hibernate, real controllers). Every MockMvc call is its own transaction, exactly like production, which is
 * what exposes lazy-loading and concurrency problems that plain unit tests cannot see.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:dispatch-test;DB_CLOSE_DELAY=-1;MODE=PostgreSQL",
    "app.bootstrap-admin.enabled=false"
})
class DispatchFlowIntegrationTest {
    private static final String AUTH = "Authorization";
    private static final MediaType JSON = MediaType.APPLICATION_JSON;
    private static final String CLIENT_A = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";

    /** Captures SMS text so tests can read OTP codes. */
    static class CapturingSms implements SmsDelivery {
        final List<String> messages = new CopyOnWriteArrayList<>();

        @Override
        public void send(String phone, String message) {
            messages.add(message);
        }
    }

    @TestConfiguration
    static class Config {
        @Bean
        @Primary
        CapturingSms capturingSms() {
            return new CapturingSms();
        }
    }

    @Autowired MockMvc mvc;
    @Autowired CapturingSms sms;
    @Autowired ResponderRepository responders;
    @Autowired IncidentRepository incidents;
    @Autowired AdminUserRepository admins;
    @Autowired AuthSessionRepository sessions;
    @Autowired OtpChallengeRepository challenges;
    @Autowired AuditEventRepository auditEvents;

    private String adminAuth;

    @Test
    void servesFrontendAndApiFromTheSameOrigin() throws Exception {
        mvc.perform(get("/"))
            .andExpect(status().isOk());

        mvc.perform(get("/index.html"))
            .andExpect(status().isOk())
            .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_HTML))
            .andExpect(content().string(containsString("Cebu Emergency Finder")));

        mvc.perform(get("/Admin/admin-signin.html"))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("Admin Sign In")));

        mvc.perform(get("/api/message"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.message").value("Emergency Responder Backend Connected Successfully!"));
    }

    @BeforeEach
    void cleanDatabase() {
        auditEvents.deleteAll();
        incidents.deleteAll();
        sessions.deleteAll();
        challenges.deleteAll();
        responders.deleteAll();
        admins.deleteAll();
        sms.messages.clear();

        AdminUser admin = new AdminUser();
        admin.email = "admin@example.gov";
        admin.passwordHash = "not-used-in-these-tests";
        admin.fullName = "Test Admin";
        admin.phone = "+639171234567";
        admins.save(admin);
        adminAuth = tokenFor("ADMIN", admin.id);
    }

    // ---------------------------------------------------------------- the lazy-proxy bugs

    @Test
    void assignedUnitIsVisibleToTheAdminAndTheCitizen() throws Exception {
        Responder unit = newResponder("+639171110001", "Medical", "AVAILABLE");
        long incident = reportIncident(CLIENT_A, "Medical");

        assign(incident, unit.id).andExpect(status().isOk());

        for (String url : List.of("/api/admin/incidents", "/api/incidents/by-client/" + CLIENT_A)) {
            ResultActions list = adminGet(url);
            list.andExpect(status().isOk())
                .andExpect(jsonPath("$[0].assignedResponderId").value(unit.id.intValue()))
                .andExpect(jsonPath("$[0].assignedResponderName").value(unit.unitName));
        }
    }

    @Test
    void resolvingAnIncidentFreesItsUnit() throws Exception {
        Responder unit = newResponder("+639171110001", "Medical", "AVAILABLE");
        long incident = reportIncident(CLIENT_A, "Medical");
        assign(incident, unit.id).andExpect(status().isOk());
        assertEquals("BUSY", availabilityOf(unit));

        setStatus(incident, "RESOLVED").andExpect(status().isOk());

        assertEquals("AVAILABLE", availabilityOf(unit));
    }

    @Test
    void aResponderCannotResolveAnotherUnitsIncident() throws Exception {
        Responder owner = newResponder("+639171110001", "Medical", "AVAILABLE");
        Responder other = newResponder("+639171110002", "Medical", "AVAILABLE");
        long incident = reportIncident(CLIENT_A, "Medical");
        assign(incident, owner.id).andExpect(status().isOk());

        mvc.perform(patch("/api/responder/incidents/" + incident + "/resolve")
                .header(AUTH, tokenFor("RESPONDER", other.id)))
            .andExpect(status().isForbidden());   // used to be a 500 (NullPointerException on the proxy)
    }

    // ---------------------------------------------------------------- state machine

    @Test
    void resolvingAnOldIncidentAgainDoesNotFreeAUnitThatIsOnANewJob() throws Exception {
        Responder unit = newResponder("+639171110001", "Medical", "AVAILABLE");
        String auth = tokenFor("RESPONDER", unit.id);
        long first = reportIncident(CLIENT_A, "Medical");
        assign(first, unit.id).andExpect(status().isOk());
        mvc.perform(patch("/api/responder/incidents/" + first + "/resolve").header(AUTH, auth))
            .andExpect(status().isOk());

        long second = reportIncident(CLIENT_A, "Medical");
        assign(second, unit.id).andExpect(status().isOk());
        assertEquals("BUSY", availabilityOf(unit));

        mvc.perform(patch("/api/responder/incidents/" + first + "/resolve").header(AUTH, auth))
            .andExpect(status().isConflict());
        assertEquals("BUSY", availabilityOf(unit));
    }

    @Test
    void impossibleStatusChangesAreRejected() throws Exception {
        Responder unit = newResponder("+639171110001", "Medical", "AVAILABLE");
        long incident = reportIncident(CLIENT_A, "Medical");

        setStatus(incident, "ASSIGNED").andExpect(status().isBadRequest());   // must use the assign endpoint
        setStatus(incident, "RESOLVED").andExpect(status().isConflict());     // nothing to resolve yet
        setStatus(incident, "DONE").andExpect(status().isBadRequest());

        assign(incident, unit.id).andExpect(status().isOk());
        setStatus(incident, "CANCELLED").andExpect(status().isOk());
        setStatus(incident, "RESOLVED").andExpect(status().isConflict());     // finished is final
        setStatus(incident, "OPEN").andExpect(status().isConflict());
    }

    @Test
    void sendingAnAssignedIncidentBackToOpenReleasesTheUnit() throws Exception {
        Responder unit = newResponder("+639171110001", "Medical", "AVAILABLE");
        long incident = reportIncident(CLIENT_A, "Medical");
        assign(incident, unit.id).andExpect(status().isOk());

        setStatus(incident, "OPEN").andExpect(status().isOk())
            .andExpect(jsonPath("$.assignedResponderId").doesNotExist());
        assertEquals("AVAILABLE", availabilityOf(unit));

        assign(incident, unit.id).andExpect(status().isOk());   // and it can be assigned again
    }

    @Test
    void aUnitThatWentOffDutyIsNotPulledBackToAvailable() throws Exception {
        Responder unit = newResponder("+639171110001", "Medical", "AVAILABLE");
        long incident = reportIncident(CLIENT_A, "Medical");
        assign(incident, unit.id).andExpect(status().isOk());
        Responder reloaded = responders.findById(unit.id).orElseThrow();
        reloaded.availability = "OFF_DUTY";
        responders.save(reloaded);

        setStatus(incident, "RESOLVED").andExpect(status().isOk());

        assertEquals("OFF_DUTY", availabilityOf(unit));
    }

    // ---------------------------------------------------------------- auto-assignment

    @Test
    void autoAssignPicksTheUnitTypeThatMatchesTheCategory() throws Exception {
        newResponder("+639171110001", "Fire", "AVAILABLE");
        Responder medical = newResponder("+639171110002", "Medical", "AVAILABLE");
        long incident = reportIncident(CLIENT_A, "Medical");

        assign(incident, null).andExpect(status().isOk())
            .andExpect(jsonPath("$.assignedResponderId").value(medical.id.intValue()));
    }

    @Test
    void autoAssignRefusesToSendTheWrongTypeWhenTheRightOnesAreBusy() throws Exception {
        newResponder("+639171110001", "Fire", "AVAILABLE");
        newResponder("+639171110002", "Medical", "BUSY");
        long incident = reportIncident(CLIENT_A, "Medical");

        assign(incident, null).andExpect(status().isConflict());
    }

    // ---------------------------------------------------------------- client ids

    @Test
    void clientIdMustBeACanonicalVersion4Uuid() throws Exception {
        for (String bad : List.of("1-1-1-1-1", "00000000-0000-0000-0000-000000000000", "not-a-uuid")) {
            mvc.perform(post("/api/incidents").contentType(JSON)
                    .content("{\"clientId\":\"" + bad + "\",\"category\":\"Police\"}"))
                .andExpect(status().isBadRequest());
            mvc.perform(get("/api/incidents/by-client/" + bad)).andExpect(status().isBadRequest());
        }
    }

    @Test
    void upperCaseClientIdsShareOneHistoryWithTheLowerCaseForm() throws Exception {
        reportIncident(CLIENT_A.toUpperCase(), "Police");

        mvc.perform(get("/api/incidents/by-client/" + CLIENT_A))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].clientId").value(CLIENT_A));
    }

    // ---------------------------------------------------------------- responder verification

    @Test
    void anUnverifiedResponderWhoseCodeExpiredCanGetANewOne() throws Exception {
        String firstId = register("09171234567");
        assertEquals(1, sms.messages.size());

        // Requesting again straight away is throttled.
        mvc.perform(post("/api/auth/responders/resend").contentType(JSON)
                .content("{\"challengeId\":\"" + firstId + "\"}"))
            .andExpect(status().isConflict());

        // Five minutes later the code has expired and the cooldown has passed.
        OtpChallenge old = challenges.findById(firstId).orElseThrow();
        old.lastSentAt = Instant.now().minusSeconds(120);
        old.expiresAt = Instant.now().minusSeconds(60);
        challenges.save(old);

        String body = mvc.perform(post("/api/auth/responders/resend").contentType(JSON)
                .content("{\"challengeId\":\"" + firstId + "\"}"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String secondId = JsonPath.read(body, "$.challengeId");
        assertNotEquals(firstId, secondId);
        assertEquals(2, sms.messages.size());

        mvc.perform(post("/api/auth/responders/verify").contentType(JSON)
                .content("{\"challengeId\":\"" + secondId + "\",\"code\":\"" + lastSmsCode() + "\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.token").isNotEmpty());
    }

    @Test
    void aResponderWhoLostTheChallengeCanRequestACodeWithThePassword() throws Exception {
        String firstId = register("09171234567");
        OtpChallenge old = challenges.findById(firstId).orElseThrow();
        old.lastSentAt = Instant.now().minusSeconds(120);
        challenges.save(old);

        mvc.perform(post("/api/auth/responders/verification/request").contentType(JSON)
                .content("{\"phone\":\"09171234567\",\"password\":\"wrong-password\"}"))
            .andExpect(status().isUnauthorized());
        assertEquals(1, sms.messages.size());   // a wrong password must not trigger an SMS

        mvc.perform(post("/api/auth/responders/verification/request").contentType(JSON)
                .content("{\"phone\":\"09171234567\",\"password\":\"password1\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.challengeId").isNotEmpty());
        assertEquals(2, sms.messages.size());
    }

    // ---------------------------------------------------------------- concurrency

    @Test
    void aStaleUpdateIsRejectedInsteadOfSilentlyOverwriting() {
        Responder saved = newResponder("+639171110001", "Medical", "AVAILABLE");
        Responder adminsCopy = responders.findById(saved.id).orElseThrow();
        Responder respondersCopy = responders.findById(saved.id).orElseThrow();

        adminsCopy.availability = "BUSY";
        responders.save(adminsCopy);

        respondersCopy.availability = "BREAK";
        assertThrows(ObjectOptimisticLockingFailureException.class, () -> responders.save(respondersCopy));
    }

    // ---------------------------------------------------------------- helpers

    private Responder newResponder(String phone, String type, String availability) {
        Responder r = new Responder();
        r.fullName = type + " " + phone;
        r.phone = phone;
        r.unitType = type;
        r.unitName = type + " Unit " + phone.substring(phone.length() - 4);
        r.approvalStatus = "APPROVED";
        r.availability = availability;
        r.phoneVerified = true;
        r.active = true;
        return responders.save(r);
    }

    private String availabilityOf(Responder r) {
        return responders.findById(r.id).orElseThrow().availability;
    }

    private String tokenFor(String role, Long subjectId) {
        String token = UUID.randomUUID().toString();
        AuthSession session = new AuthSession();
        session.tokenHash = sha256(token);
        session.role = role;
        session.subjectId = subjectId;
        session.expiresAt = Instant.now().plus(Duration.ofHours(1));
        sessions.save(session);
        return "Bearer " + token;
    }

    private long reportIncident(String clientId, String category) throws Exception {
        String body = mvc.perform(post("/api/incidents").contentType(JSON)
                .content("{\"clientId\":\"" + clientId + "\",\"category\":\"" + category + "\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        Number id = JsonPath.read(body, "$.id");
        return id.longValue();
    }

    private ResultActions assign(long incidentId, Long responderId) throws Exception {
        String json = responderId == null ? "{}" : "{\"responderId\":" + responderId + "}";
        return mvc.perform(post("/api/admin/incidents/" + incidentId + "/assign")
            .header(AUTH, adminAuth).contentType(JSON).content(json));
    }

    private ResultActions setStatus(long incidentId, String status) throws Exception {
        return mvc.perform(patch("/api/admin/incidents/" + incidentId + "/status")
            .header(AUTH, adminAuth).contentType(JSON).content("{\"status\":\"" + status + "\"}"));
    }

    private ResultActions adminGet(String url) throws Exception {
        return mvc.perform(get(url).header(AUTH, adminAuth));
    }

    private String register(String phone) throws Exception {
        String body = mvc.perform(post("/api/auth/responders/register").contentType(JSON)
                .content("{\"fullName\":\"Ana Cruz\",\"phone\":\"" + phone
                    + "\",\"password\":\"password1\",\"unitType\":\"Medical\"}"))
            .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.challengeId");
    }

    private String lastSmsCode() {
        Matcher matcher = Pattern.compile("(\\d{6})").matcher(sms.messages.get(sms.messages.size() - 1));
        assertTrue(matcher.find(), "no 6-digit code in the SMS");
        return matcher.group(1);
    }

    private static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }
}
