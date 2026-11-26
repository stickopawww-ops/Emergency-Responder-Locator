package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.*;
import java.util.List;
import org.junit.jupiter.api.Test;

class ResponderMatcherTest {
    private static Responder unit(long id, String type, String availability) {
        Responder r = new Responder();
        r.id = id;
        r.unitType = type;
        r.unitName = type + " " + id;
        r.approvalStatus = "APPROVED";
        r.availability = availability;
        r.active = true;
        return r;
    }

    @Test
    void picksTheMatchingTypeEvenWhenAnotherTypeComesFirst() {
        List<Responder> pool = List.of(unit(1, "Fire", "AVAILABLE"), unit(2, "Medical", "AVAILABLE"));
        assertEquals(2L, ResponderMatcher.pickAvailable(pool, "Medical").orElseThrow().id);
        assertEquals(2L, ResponderMatcher.pickAvailable(pool, "medical ").orElseThrow().id);
    }

    @Test
    void neverDispatchesTheWrongTypeWhenTheRightOnesAreBusy() {
        List<Responder> pool = List.of(unit(1, "Fire", "AVAILABLE"), unit(2, "Medical", "BUSY"));
        assertTrue(ResponderMatcher.pickAvailable(pool, "Medical").isEmpty());
    }

    @Test
    void categoriesWithNoMatchingUnitTypeFallBackToAnyAvailableUnit() {
        List<Responder> pool = List.of(unit(1, "Fire", "BUSY"), unit(2, "Police", "AVAILABLE"));
        assertEquals(2L, ResponderMatcher.pickAvailable(pool, "Power outage").orElseThrow().id);
        assertEquals(2L, ResponderMatcher.pickAvailable(pool, "Responder request").orElseThrow().id);
    }

    @Test
    void ignoresUnapprovedAndInactiveUnits() {
        Responder pending = unit(1, "Medical", "AVAILABLE");
        pending.approvalStatus = "PENDING";
        Responder inactive = unit(2, "Medical", "AVAILABLE");
        inactive.active = false;
        assertTrue(ResponderMatcher.pickAvailable(List.of(pending, inactive), "Medical").isEmpty());
        assertTrue(ResponderMatcher.pickAvailable(List.of(), "Medical").isEmpty());
    }
}
