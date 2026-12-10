package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;

class IncidentWorkflowTest {
    @Test
    void adminCanMoveAnAssignedIncidentToEveryNextState() {
        assertTrue(IncidentWorkflow.adminMayChange("ASSIGNED", "RESOLVED"));
        assertTrue(IncidentWorkflow.adminMayChange("ASSIGNED", "CANCELLED"));
        assertTrue(IncidentWorkflow.adminMayChange("ASSIGNED", "OPEN"));
    }

    @Test
    void anOpenIncidentCanOnlyBeCancelledNotResolved() {
        assertTrue(IncidentWorkflow.adminMayChange("OPEN", "CANCELLED"));
        assertFalse(IncidentWorkflow.adminMayChange("OPEN", "RESOLVED"));
        assertFalse(IncidentWorkflow.adminMayChange("OPEN", "OPEN"));
    }

    @Test
    void finishedIncidentsAreFinal() {
        for (String from : new String[] {"RESOLVED", "CANCELLED"}) {
            for (String to : new String[] {"OPEN", "ASSIGNED", "RESOLVED", "CANCELLED"}) {
                assertFalse(IncidentWorkflow.adminMayChange(from, to), from + " -> " + to);
            }
            assertTrue(IncidentWorkflow.isTerminal(from));
        }
    }

    @Test
    void assignedIsNeverReachableThroughTheStatusEndpoint() {
        for (String from : new String[] {"OPEN", "ASSIGNED", "RESOLVED", "CANCELLED"}) {
            assertFalse(IncidentWorkflow.adminMayChange(from, "ASSIGNED"), from);
        }
    }

    @Test
    void unknownStatusesAreRejected() {
        assertFalse(IncidentWorkflow.isKnown("DONE"));
        assertFalse(IncidentWorkflow.isKnown(""));
        assertFalse(IncidentWorkflow.adminMayChange("BOGUS", "OPEN"));
        assertEquals("RESOLVED", IncidentWorkflow.normalize("  resolved "));
        assertEquals("", IncidentWorkflow.normalize(null));
    }
}
