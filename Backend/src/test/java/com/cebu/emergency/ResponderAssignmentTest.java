package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class ResponderAssignmentTest {
    @Test
    void prefersAnAvailableUnitMatchingTheIncidentCategory() {
        Responder fire = responder("Fire", "AVAILABLE");
        Responder medical = responder("Medical", "AVAILABLE");

        assertEquals(medical, ResponderAssignment.chooseAvailable(List.of(fire, medical), "Medical"));
    }

    @Test
    void doesNotAssignAnotherCategoryWhenMatchingUnitsAreUnavailable() {
        Responder busyMedical = responder("Medical", "BUSY");
        Responder availableFire = responder("Fire", "AVAILABLE");

        assertThrows(ResponseStatusException.class,
                () -> ResponderAssignment.chooseAvailable(List.of(busyMedical, availableFire), "Medical"));
    }

    @Test
    void fallsBackToAnyAvailableUnitWhenTheCategoryHasNoMatchingType() {
        Responder fire = responder("Fire", "AVAILABLE");

        assertEquals(fire, ResponderAssignment.chooseAvailable(List.of(fire), "Power outage"));
    }

    private static Responder responder(String type, String availability) {
        Responder responder = new Responder();
        responder.unitType = type;
        responder.availability = availability;
        return responder;
    }
}
