package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class ResponderLocationTest {
    @Test
    void acceptsValidOrUnsetCoordinatePairs() {
        assertDoesNotThrow(() -> ApiController.validateCoordinates(9.5699, 123.3124));
        assertDoesNotThrow(() -> ApiController.validateCoordinates(null, null));
    }

    @Test
    void rejectsIncompleteOrOutOfRangeCoordinatePairs() {
        ResponseStatusException incomplete = assertThrows(ResponseStatusException.class,
            () -> ApiController.validateCoordinates(9.5699, null));
        assertEquals(400, incomplete.getStatusCode().value());

        ResponseStatusException outOfRange = assertThrows(ResponseStatusException.class,
            () -> ApiController.validateCoordinates(91.0, 123.3124));
        assertEquals(400, outOfRange.getStatusCode().value());
    }
}
