package com.cebu.emergency;

import java.util.Arrays;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
@SuppressWarnings("null")
class EmergencyAlertWebSocketConfig implements WebSocketConfigurer {
    private final EmergencyAlertWebSocketHandler handler;
    private final String allowedOrigins;
    private final String allowedOriginPatterns;

    EmergencyAlertWebSocketConfig(
        EmergencyAlertWebSocketHandler handler,
        @Value("${app.cors.allowed-origins:http://localhost:5500,http://127.0.0.1:5500}") String allowedOrigins,
        @Value("${app.cors.allowed-origin-patterns:http://192.168.*:*,http://10.*:*,http://172.*:*,https://192.168.*:*,https://10.*:*,https://172.*:*}") String allowedOriginPatterns
    ) {
        this.handler = handler;
        this.allowedOrigins = allowedOrigins;
        this.allowedOriginPatterns = allowedOriginPatterns;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        String[] origins = Arrays.stream(allowedOrigins.split(","))
            .map(String::trim)
            .filter(origin -> !origin.isEmpty())
            .toArray(String[]::new);
        String[] originPatterns = Arrays.stream(allowedOriginPatterns.split(","))
            .map(String::trim)
            .filter(origin -> !origin.isEmpty())
            .toArray(String[]::new);
        registry.addHandler(handler, "/ws/emergency-alerts")
            .setAllowedOrigins(origins)
            .setAllowedOriginPatterns(originPatterns);
    }
}
