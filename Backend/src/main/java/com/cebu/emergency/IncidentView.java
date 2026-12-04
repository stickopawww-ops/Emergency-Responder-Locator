package com.cebu.emergency;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

final class IncidentView {
    private IncidentView() {}

    static Map<String, Object> from(Incident incident) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", incident.id);
        view.put("requestId", incident.requestId);
        view.put("clientId", incident.clientId);
        view.put("requesterName", incident.requesterName);
        view.put("locationDescription", incident.locationDescription);
        view.put("category", incident.category);
        view.put("description", incident.description);
        view.put("requesterPhone", incident.requesterPhone);
        view.put("priority", incident.priority);
        view.put("latitude", incident.latitude);
        view.put("longitude", incident.longitude);
        view.put("status", incident.status);
        view.put("assignedResponderId",
            incident.assignedResponder == null ? null : incident.assignedResponder.id);
        view.put("assignedResponderName", incident.assignedResponder == null ? null
            : Optional.ofNullable(incident.assignedResponder.unitName)
                .orElse(incident.assignedResponder.fullName));
        view.put("createdAt", incident.createdAt);
        view.put("updatedAt", incident.updatedAt);
        return view;
    }
}
