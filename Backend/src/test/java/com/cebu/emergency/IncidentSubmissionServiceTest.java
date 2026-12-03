package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.core.io.ClassPathResource;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class IncidentSubmissionServiceTest {
    private static final String REQUEST_ID = "c2251c70-b3b4-4a2d-b6d1-80fdb7dd51e3";

    @Mock private IncidentRepository incidents;

    private SingleConnectionDataSource dataSource;
    private IncidentSubmissionService submissions;

    @BeforeEach
    void setUp() {
        dataSource = new SingleConnectionDataSource("jdbc:sqlite::memory:", true);
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        new ResourceDatabasePopulator(new ClassPathResource("db/sqlite/schema.sql")).execute(dataSource);
        submissions = new IncidentSubmissionService(jdbc, incidents);
    }

    @AfterEach
    void closeDatabase() {
        dataSource.destroy();
    }

    @Test
    void retryReturnsExistingIncidentInsteadOfCreatingADuplicate() {
        Incident incident = incident("Ambulance needed");
        when(incidents.save(any(Incident.class))).thenAnswer(invocation -> {
            Incident saved = invocation.getArgument(0);
            saved.id = 7L;
            return saved;
        });
        when(incidents.findById(7L)).thenReturn(Optional.of(incident));

        IncidentSubmissionService.Submission first = submissions.submit(REQUEST_ID, incident);
        IncidentSubmissionService.Submission retry = submissions.submit(REQUEST_ID, incident("Ambulance needed"));

        assertTrue(first.created());
        assertFalse(retry.created());
        assertSame(incident, retry.incident());
        verify(incidents).save(incident);
    }

    @Test
    void rejectsReusingRequestIdForDifferentIncidentData() {
        when(incidents.save(any(Incident.class))).thenAnswer(invocation -> {
            Incident saved = invocation.getArgument(0);
            saved.id = 7L;
            return saved;
        });
        submissions.submit(REQUEST_ID, incident("Ambulance needed"));

        ResponseStatusException exception = assertThrows(ResponseStatusException.class,
            () -> submissions.submit(REQUEST_ID, incident("Fire assistance needed")));

        assertEquals(409, exception.getStatusCode().value());
        verify(incidents).save(any(Incident.class));
    }

    private static Incident incident(String description) {
        Incident incident = new Incident();
        incident.clientId = "63b98af9-5b7c-4c8f-bddb-4efb0a7e91df";
        incident.category = "Medical";
        incident.description = description;
        incident.priority = "NORMAL";
        incident.status = "OPEN";
        return incident;
    }
}
