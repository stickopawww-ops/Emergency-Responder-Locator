package com.cebu.emergency;

import java.util.Map;

record IncidentAlertEvent(
    String action,
    Map<String, Object> incident,
    String targetRole,
    Long targetSubjectId
) {}
