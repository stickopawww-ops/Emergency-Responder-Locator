package com.cebu.emergency;

import java.util.List;
import java.util.Optional;

/**
 * Picks a unit for automatic assignment.
 *
 * If the system has any approved unit of the incident's category (for example a "Medical" incident and
 * "Medical" units), only units of that type are eligible. We deliberately do NOT fall back to another type
 * when none of them is free: dispatching a tanod unit to a medical emergency is worse than telling the admin
 * to choose manually. Categories with no matching unit type at all (such as "Power outage") keep the old
 * behaviour of taking the first available unit.
 */
final class ResponderMatcher {
    private ResponderMatcher() {}

    static Optional<Responder> pickAvailable(List<Responder> candidates, String category) {
        List<Responder> approved = candidates.stream()
            .filter(r -> r.active && "APPROVED".equals(r.approvalStatus))
            .toList();
        boolean categoryHasUnits = approved.stream().anyMatch(r -> sameType(r, category));
        return approved.stream()
            .filter(r -> "AVAILABLE".equals(r.availability))
            .filter(r -> !categoryHasUnits || sameType(r, category))
            .findFirst();
    }

    private static boolean sameType(Responder responder, String category) {
        return responder.unitType != null && category != null
            && responder.unitType.trim().equalsIgnoreCase(category.trim());
    }
}
