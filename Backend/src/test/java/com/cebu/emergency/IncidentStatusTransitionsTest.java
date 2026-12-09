package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class IncidentStatusTransitionsTest {
    @Test
    void responderMustFollowTheIncidentLifecycleInOrder() {
        assertTrue(IncidentStatusTransitions.canResponderTransition("ACCEPTED", "EN_ROUTE"));
        assertTrue(IncidentStatusTransitions.canResponderTransition("EN_ROUTE", "ON_SCENE"));
        assertTrue(IncidentStatusTransitions.canResponderTransition("ON_SCENE", "RESOLVED"));

        assertFalse(IncidentStatusTransitions.canResponderTransition("ASSIGNED", "EN_ROUTE"));
        assertFalse(IncidentStatusTransitions.canResponderTransition("ACCEPTED", "ON_SCENE"));
        assertFalse(IncidentStatusTransitions.canResponderTransition("RESOLVED", "ON_SCENE"));
    }

    @Test
    void administratorsCanOnlyMakeDocumentedIncidentTransitions() {
        assertTrue(IncidentStatusTransitions.canAdminTransition("OPEN", "CANCELLED"));
        assertTrue(IncidentStatusTransitions.canAdminTransition("ASSIGNED", "OPEN"));
        assertTrue(IncidentStatusTransitions.canAdminTransition("ASSIGNED", "RESOLVED"));
        assertTrue(IncidentStatusTransitions.canAdminTransition("EN_ROUTE", "CANCELLED"));

        assertFalse(IncidentStatusTransitions.canAdminTransition("OPEN", "RESOLVED"));
        assertFalse(IncidentStatusTransitions.canAdminTransition("RESOLVED", "OPEN"));
        assertFalse(IncidentStatusTransitions.canAdminTransition("CANCELLED", "ASSIGNED"));
    }

    @Test
    void activeResponderStatusesAreRecognized() {
        assertTrue(IncidentStatusTransitions.isActive("ASSIGNED"));
        assertTrue(IncidentStatusTransitions.isActive("ON_SCENE"));
        assertFalse(IncidentStatusTransitions.isActive("OPEN"));
        assertFalse(IncidentStatusTransitions.isActive("RESOLVED"));
    }
}
