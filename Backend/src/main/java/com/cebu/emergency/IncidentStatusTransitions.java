package com.cebu.emergency;

import java.util.List;
import java.util.Set;

final class IncidentStatusTransitions {
    private static final List<String> ACTIVE_STATUSES = List.of("ASSIGNED", "ACCEPTED", "EN_ROUTE", "ON_SCENE");

    private IncidentStatusTransitions() {
    }

    static boolean canResponderTransition(String current, String next) {
        return switch (current) {
            case "ACCEPTED" -> "EN_ROUTE".equals(next);
            case "EN_ROUTE" -> "ON_SCENE".equals(next);
            case "ON_SCENE" -> "RESOLVED".equals(next);
            default -> false;
        };
    }

    static boolean canAdminTransition(String current, String next) {
        return switch (current) {
            case "OPEN" -> "CANCELLED".equals(next);
            case "ASSIGNED" -> Set.of("OPEN", "RESOLVED", "CANCELLED").contains(next);
            case "ACCEPTED", "EN_ROUTE", "ON_SCENE" -> Set.of("RESOLVED", "CANCELLED").contains(next);
            default -> false;
        };
    }

    static boolean isActive(String status) {
        return ACTIVE_STATUSES.contains(status);
    }

    static List<String> activeStatuses() {
        return ACTIVE_STATUSES;
    }
}
