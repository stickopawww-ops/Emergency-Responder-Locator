package com.cebu.emergency;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

final class ResponderAssignment {
    private ResponderAssignment() {
    }

    static Responder chooseAvailable(List<Responder> candidates, String category) {
        List<Responder> matchingType = candidates.stream()
                .filter(responder -> responder.unitType != null && responder.unitType.equalsIgnoreCase(category))
                .toList();
        List<Responder> eligible = matchingType.isEmpty() ? candidates : matchingType;
        return eligible.stream()
                .filter(responder -> "AVAILABLE".equals(responder.availability))
                .findFirst()
                .orElseThrow(() -> conflict(matchingType.isEmpty()
                        ? "No responders are currently available."
                        : "No responders matching this incident category are currently available."));
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }
}
