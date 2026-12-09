package com.cebu.emergency;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

final class ResponderIncidentLifecycle {
    static final List<String> ACTIVE_STATUSES = List.of("ASSIGNED", "ACCEPTED", "EN_ROUTE", "ON_SCENE");

    private ResponderIncidentLifecycle() {}

    static String transition(String currentStatus, String targetStatus) {
        if (currentStatus.equals(targetStatus)) {
            return currentStatus;
        }

        boolean allowed = switch (targetStatus) {
            case "ACCEPTED" -> currentStatus.equals("ASSIGNED");
            case "EN_ROUTE" -> currentStatus.equals("ACCEPTED");
            case "ON_SCENE" -> currentStatus.equals("EN_ROUTE");
            case "RESOLVED" -> currentStatus.equals("ON_SCENE");
            default -> false;
        };
        if (!allowed) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "The incident status has changed. Refresh and try again.");
        }
        return targetStatus;
    }

    static boolean isActive(String status) {
        return ACTIVE_STATUSES.contains(status);
    }
}
