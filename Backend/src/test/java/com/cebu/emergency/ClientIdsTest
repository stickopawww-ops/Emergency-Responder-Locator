package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;

class ClientIdsTest {
    @Test
    void acceptsAVersion4UuidAndStoresItLowerCase() {
        assertEquals("a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
            ClientIds.normalize("A1B2C3D4-E5F6-4A7B-8C9D-0E1F2A3B4C5D"));
        assertEquals("a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
            ClientIds.normalize("  a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d "));
    }

    @Test
    void rejectsTheShortIdsThatUuidFromStringWouldAccept() {
        for (String bad : new String[] {"1-1-1-1-1", "0-0-0-0-0", "A-B-C-D-E"}) {
            assertDoesNotThrow(() -> java.util.UUID.fromString(bad), "premise: the JDK accepts " + bad);
            assertThrows(IllegalArgumentException.class, () -> ClientIds.normalize(bad), bad);
        }
    }

    @Test
    void rejectsNilAndNonVersion4Ids() {
        assertThrows(IllegalArgumentException.class,
            () -> ClientIds.normalize("00000000-0000-0000-0000-000000000000"));
        assertThrows(IllegalArgumentException.class,
            () -> ClientIds.normalize("123e4567-e89b-12d3-a456-426614174000")); // version 1
    }

    @Test
    void rejectsGarbageAndNull() {
        for (String bad : new String[] {null, "", "   ", "not-a-uuid", "a1b2c3d4e5f64a7b8c9d0e1f2a3b4c5d",
                "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d-extra", "g1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d"}) {
            assertThrows(IllegalArgumentException.class, () -> ClientIds.normalize(bad), String.valueOf(bad));
        }
    }
}
