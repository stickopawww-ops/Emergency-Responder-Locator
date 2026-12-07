package com.cebu.emergency;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/citizen")
class CitizenLocationController {
    private final CitizenLocationService locations;

    CitizenLocationController(CitizenLocationService locations) {
        this.locations = locations;
    }

    @PostMapping("/location-sessions")
    ResponseEntity<Map<String, Object>> createLocationSession(
        @Valid @RequestBody CreateLocationSessionRequest body
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(locations.createOrRenewSession(body.sharingSessionId()));
    }

    @PostMapping("/locations/sync")
    Map<String, Object> synchronizeLocations(
        HttpServletRequest request,
        @Valid @RequestBody LocationBatchRequest body
    ) {
        String authorization = request.getHeader("Authorization");
        if (authorization == null || !authorization.startsWith("Bearer ") ||
            authorization.substring(7).isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "A citizen sharing token is required.");
        }
        return locations.synchronize(authorization.substring(7), body.records());
    }

    record CreateLocationSessionRequest(
        @NotBlank @Size(max = 36) String sharingSessionId
    ) {}

    record LocationBatchRequest(
        @NotEmpty @Size(max = 50) List<@Valid LocationRecordRequest> records
    ) {}

    record LocationRecordRequest(
        @NotBlank @Size(max = 36) String recordId,
        @NotBlank @Size(max = 36) String sharingSessionId,
        @NotNull @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
        @NotNull @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
        @NotNull @DecimalMin("0.0") Double accuracy,
        @NotNull Instant timestamp
    ) {}
}
