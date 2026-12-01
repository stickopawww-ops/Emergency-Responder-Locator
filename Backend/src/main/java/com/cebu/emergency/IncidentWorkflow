package com.cebu.emergency;

import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * The incident life cycle. Pure logic with no Spring or JPA dependencies so it can be unit tested directly.
 *
 * OPEN -> ASSIGNED happens only through the assign endpoint (it needs a responder), so it is not an
 * admin "status change". RESOLVED and CANCELLED are final.
 */
final class IncidentWorkflow {
    static final String OPEN = "OPEN";
    static final String ASSIGNED = "ASSIGNED";
    static final String RESOLVED = "RESOLVED";
    static final String CANCELLED = "CANCELLED";

    private static final Set<String> KNOWN = Set.of(OPEN, ASSIGNED, RESOLVED, CANCELLED);

    /** Status changes an admin may request through PATCH /api/admin/incidents/{id}/status. */
    private static final Map<String, Set<String>> ADMIN_TRANSITIONS = Map.of(
        OPEN, Set.of(CANCELLED),
        ASSIGNED, Set.of(OPEN, RESOLVED, CANCELLED),
        RESOLVED, Set.of(),
        CANCELLED, Set.of()
    );

    private IncidentWorkflow() {}

    static String normalize(String status) {
        return status == null ? "" : status.trim().toUpperCase(Locale.ROOT);
    }

    static boolean isKnown(String status) {
        return KNOWN.contains(status);
    }

    static boolean isTerminal(String status) {
        return RESOLVED.equals(status) || CANCELLED.equals(status);
    }

    static boolean adminMayChange(String from, String to) {
        return ADMIN_TRANSITIONS.getOrDefault(from, Set.of()).contains(to);
    }
}
