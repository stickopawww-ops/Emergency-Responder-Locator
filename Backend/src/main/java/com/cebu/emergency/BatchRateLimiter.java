package com.cebu.emergency;

import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
class BatchRateLimiter {
    private static final long WINDOW_MILLIS = 60_000;
    private static final int REQUESTS_PER_WINDOW = 60;
    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();

    void check(String key) {
        long now = System.currentTimeMillis();
        Window current = windows.compute(key, (ignored, existing) ->
            existing == null || now - existing.startedAt >= WINDOW_MILLIS
                ? new Window(now, 1)
                : new Window(existing.startedAt, existing.requests + 1));
        if (current.requests > REQUESTS_PER_WINDOW) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                "Batch upload rate limit exceeded. Please retry later.");
        }
        if (windows.size() > 1000) {
            windows.entrySet().removeIf(entry -> now - entry.getValue().startedAt >= WINDOW_MILLIS);
        }
    }

    private record Window(long startedAt, int requests) {}
}
