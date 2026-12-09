package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class ResponderIncidentLifecycleTest {
    @Test
    void acceptsIncidentLifecycleInOrder() {
        assertEquals("ACCEPTED", ResponderIncidentLifecycle.transition("ASSIGNED", "ACCEPTED"));
        assertEquals("EN_ROUTE", ResponderIncidentLifecycle.transition("ACCEPTED", "EN_ROUTE"));
        assertEquals("ON_SCENE", ResponderIncidentLifecycle.transition("EN_ROUTE", "ON_SCENE"));
        assertEquals("RESOLVED", ResponderIncidentLifecycle.transition("ON_SCENE", "RESOLVED"));
    }

    @Test
    void rejectsSkippingLifecycleStatesAndIsIdempotentAtCurrentState() {
        assertThrows(ResponseStatusException.class,
            () -> ResponderIncidentLifecycle.transition("ASSIGNED", "ON_SCENE"));
        assertThrows(ResponseStatusException.class,
            () -> ResponderIncidentLifecycle.transition("RESOLVED", "EN_ROUTE"));
        assertEquals("EN_ROUTE", ResponderIncidentLifecycle.transition("EN_ROUTE", "EN_ROUTE"));
    }
}
