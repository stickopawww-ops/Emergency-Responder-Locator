package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class ClientIdValidationTest {
    @Test
    void acceptsCanonicalVersionFourIdsAndNormalizesCase() {
        String clientId = UUID.randomUUID().toString();

        assertEquals(clientId, ApiController.canonicalClientId(clientId.toUpperCase()));
    }

    @Test
    void rejectsNonCanonicalOrNonVersionFourIds() {
        String versionThreeId = UUID.nameUUIDFromBytes("client".getBytes(StandardCharsets.UTF_8)).toString();

        assertThrows(ResponseStatusException.class, () -> ApiController.canonicalClientId("1-1-1-1-1"));
        assertThrows(ResponseStatusException.class, () -> ApiController.canonicalClientId(versionThreeId));
        assertThrows(ResponseStatusException.class, () -> ApiController.canonicalClientId(null));
    }
}
