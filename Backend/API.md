# API reference

Base URL: `http://localhost:8080`. JSON is used unless noted. Authenticated requests send `Authorization: Bearer <token>`. Protected resources require the matching admin or responder role. Timestamps are ISO-8601 UTC.

## GPS tracking and batch reports

- `GET /api/health` — unauthenticated lightweight health check returning `{ "status": "UP" }`; used by clients to verify connectivity.
- `POST /api/gps/batch` — approved responders upload 1–100 GPS records. Each record is `{ "id": "<UUID v4>", "deviceId": "...", "responderId": 123, "lat": 9.57, "lng": 123.31, "accuracy": 8.5, "speed": 2.4, "heading": 180, "timestamp": "2026-12-03T05:00:00Z" }`; speed and heading may be null. `responderId` must match the authenticated responder. Returns `{ "acceptedIds": [...], "duplicateIds": [...] }`; retries with the same ID do not create a second row.
- `POST /api/reports/batch` — authenticated active admins or approved responders upload 1–100 reports. Each record is `{ "id": "<UUID v4>", "type": "FIRE", "description": "...", "lat": 9.57, "lng": 123.31, "accuracy": 8.5, "timestamp": "2026-12-03T05:00:00Z" }`. Returns accepted and duplicate IDs with the same idempotency behavior.
- `GET /api/responders/latest` — admins receive the latest location for each active approved responder; an approved responder receives only their own latest location. Returns an empty list when no positions are available.

Batch requests are limited to 60 requests per minute per authenticated account on each backend instance. Production deployments with multiple instances should also enforce a shared limit at the API gateway.

## Authentication

### Admin

- `POST /api/admin/auth/login` — body `{ "email": "admin@example.gov", "password": "..." }`; returns `{ "challengeId", "maskedPhone", "expiresInSeconds" }`.
- `POST /api/admin/auth/verify` — body `{ "challengeId": "...", "code": "123456" }`; returns `{ "token", "admin": { "id", "email", "phoneSuffix", "fullName" } }`.
- `POST /api/admin/auth/resend` — body `{ "challengeId": "..." }`; returns a new challenge. Resends are throttled.
- `GET /api/admin/auth/me` — authenticated admin profile.
- `POST /api/admin/auth/logout` — revokes the current admin session; returns `204`.

### Responder

- `POST /api/auth/responders/register` — body `{ "fullName", "phone", "password", "unitType", "unitName", "baseStation" }`; `phone` is required and accepts Philippine mobile format such as `+639916542601` or `09916542601`; creates a pending account and sends a 6-digit verification code; returns `201` and a challenge.
- `POST /api/auth/responders/verify` — body `{ "challengeId", "code" }`; verifies the phone and returns `{ "token", "responder" }`. A pending responder can use this token to check approval status.
- `POST /api/auth/responders/resend` — body `{ "challengeId" }`; sends a new verification code for an **unverified** account, even if the previous code has expired, and returns a new challenge (use the new `challengeId` from now on). The old challenge stops working. Throttled to one code per 60 seconds per account (`409` otherwise).
- `POST /api/auth/responders/verification/request` — body `{ "phone", "password" }`; same as `resend` for a user who no longer has the `challengeId` (closed tab, new device). The password must be correct (`401` otherwise) and no SMS is sent on failure. `409` if the number is already verified or a code was sent in the last 60 seconds.
- `POST /api/auth/responders/login` — body `{ "phone", "password" }`; `phone` is required and uses the same Philippine mobile-number normalization; only verified and approved responder accounts can sign in.
- `POST /api/auth/responders/password-reset/request` — body `{ "phone" }`; requests a reset code without disclosing whether the account exists.
- `POST /api/auth/responders/password-reset/verify` — body `{ "challengeId", "code" }`; returns a short-lived reset token.
- `POST /api/auth/responders/password-reset/complete` — body `{ "resetToken", "newPassword" }`; updates the password; returns `204`.
- `GET /api/responder/me` — authenticated responder profile and approval/availability status.
- `PATCH /api/responder/availability` — body `{ "availability": "AVAILABLE|BUSY|BREAK|OFF_DUTY" }`.
- `GET /api/responder/incidents` — incident history assigned to the responder.
- `PATCH /api/responder/incidents/{id}/resolve` — resolves an incident assigned to the responder (`403` if it belongs to another unit, `409` if it is not currently `ASSIGNED`).
- `POST /api/tracking/locations` — accepts `{ "records": [{ "clientId": "<UUID>", "workerId": 123, "latitude": 10.3, "longitude": 123.9, "accuracy": 8.5, "speed": 2.4, "heading": 180, "timestamp": "2026-12-03T05:00:00Z" }] }`; only an approved responder can submit, and each record's worker ID must match the authenticated responder. Batches contain 1–50 records. Client IDs are unique and repeat uploads are acknowledged as duplicates without creating another row. Speed and heading may be null.
- `POST /api/responder/gps/batch` — accepts `{ "records": [{ "workerId": 123, "latitude": 10.3, "longitude": 123.9, "accuracy": 8.5, "timestamp": "2026-12-03T05:00:00Z" }] }`; only an approved responder can submit, and every record must match that responder's ID. Batches must contain 1–500 records. Coordinates must be valid, accuracy non-negative, and timestamps cannot be more than five minutes in the future. Returns `201` with the accepted records.
- `GET /api/responder/gps/latest` — latest recorded position for the authenticated responder, or `{ "workerId": 123, "position": null }` when none has been received.
- `GET /api/responder/gps/history?limit=100` — that responder's records, newest first; `limit` is 1–500.
- `POST /api/responder/logout` — revokes the current session; returns `204`.

## Responder directory and incidents

- `GET /api/responders?type=Fire&availability=AVAILABLE&latitude=10.3&longitude=123.9` — public directory; all query values are optional. Distance is omitted if coordinates are not available.
- `POST /api/incidents` — records a citizen emergency request. Body: `{ "clientId": "<UUID v4>", "requestId": "<UUID>", "requesterName": "Citizen", "locationDescription": "...", "category": "Police", "description": "...", "requesterPhone": "+639...", "priority": "NORMAL|HIGH", "latitude": 10.3, "longitude": 123.9 }`. `requestId` makes retries idempotent; `requesterName`, `locationDescription`, phone, priority, and coordinates are optional. Returns `201` for a new alert or `200` with the existing incident when that request ID is retried by the same client. It stores one incident, then publishes an Admin notification after the database transaction commits. The response confirms server storage, not that a person has seen the alert.
- `GET /api/incidents/by-client/{clientId}` — history for the browser's client UUID.
- `POST /api/incidents/{id}/acknowledge` — authenticated Admin or assigned approved Responder acknowledges the active incident. Acknowledgements are tracked per account, so an Admin acknowledgement does not suppress the assigned Responder's notification. Returns the incident view with `"acknowledged": true`.

### Real-time emergency alerts

- Connect to `ws://localhost:8080/ws/emergency-alerts` (use `wss://` when the backend uses HTTPS). The first client message must be `{ "type": "authenticate", "token": "<session token>" }`; the token is sent in the message rather than the URL. Only active Admins and approved Responders are authorized.
- On authentication, the server sends `{ "type": "ready" }` and any active incidents not yet acknowledged by that account. New incident creation sends an `emergency-alert` message to Admin dashboards. Manual Admin assignment sends the same incident to the assigned Responder and an `incident-updated` message to Admin dashboards. Messages contain the complete incident view, including alert ID, description, category, GPS coordinates, requester name, location description, and timestamps.
- `incident-acknowledged` is sent to the acknowledging account's open dashboard connection. If a dashboard is disconnected, its unacknowledged active incidents are returned when it reconnects.
- On each successfully persisted responder GPS batch, connected Admin dashboards receive `{ "type": "responder-location", "location": { ... } }` with the latest location, timestamp, accuracy, and responder/unit labels. The event is published after the database transaction commits; authorized Admin dashboards reconnect automatically and can refresh from `GET /api/tracking/workers/latest`.
- Citizen browsers keep offline submissions in IndexedDB and retry them when the app is open and connectivity returns. The UI explicitly identifies locally queued alerts as **not delivered**. Delivery to a responder occurs only after an Admin assigns the incident; this feature does not place a phone call or replace calling emergency services.
- For phones/tablets using the app over a private LAN, the default CORS/WebSocket origin patterns include common private IPv4 ranges. Configure `CORS_ALLOWED_ORIGINS` and `CORS_ALLOWED_ORIGIN_PATTERNS` to match the actual frontend origins when deploying; do not expose the backend directly to the public internet without HTTPS and network access controls.

`clientId` must be a canonical version 4 UUID (`crypto.randomUUID()` produces one); anything else, including short forms such as `1-1-1-1-1`, gets `400`. IDs are stored lower-case, so upper- and lower-case spellings are the same history.

## Admin operations

- `GET /api/admin/dashboard` — counts of active/unassigned incidents, available responders, pending approvals, and total responders.
- `GET /api/admin/incidents` — incident history.
- `POST /api/admin/incidents/{id}/assign` — body `{ "responderId": 123 }`; only `OPEN` incidents can be assigned. If `responderId` is omitted/null, the first available unit **of the incident's category** is chosen (a `Medical` incident goes to a `Medical` unit). When the system has units of that type but none is free, the answer is `409` rather than a unit of the wrong type; categories with no matching unit type (for example `Power outage`) take the first available unit. `409` if nobody is available.
- `PATCH /api/admin/incidents/{id}/status` — body `{ "status": "OPEN|RESOLVED|CANCELLED" }`. Allowed changes: `OPEN → CANCELLED`; `ASSIGNED → OPEN | RESOLVED | CANCELLED`. `RESOLVED` and `CANCELLED` are final. Anything else is `409`; `ASSIGNED` can only be set through the assign endpoint (`400`). When an assigned incident ends or goes back to `OPEN`, its unit is set back to `AVAILABLE` only if it is still `BUSY` and has no other assigned incident.
- `GET /api/admin/responders` — responder accounts/units.
- `GET /api/admin/gps/latest` — latest recorded position per worker.
- `GET /api/admin/responders/{workerId}/gps/history?limit=100` — one worker's records, newest first; `limit` is 1–500.
- `GET /api/tracking/workers/latest` — each worker's latest recorded position, including responder/unit labels.
- `GET /api/tracking/workers/{workerId}/history?from=&to=` — one worker's ascending movement history, optionally bounded by ISO-8601 UTC timestamps. The endpoint requires an authenticated admin and returns at most 5,000 records.
- `POST /api/admin/responders` — adds a responder unit; body `{ "fullName", "phone", "unitType", "unitName", "baseStation", "availability" }`. `phone` is optional for manually managed units (the current admin screen does not collect it).
- `GET /api/admin/approvals` — pending registrations.
- `PATCH /api/admin/approvals/{id}` — body `{ "status": "APPROVED|REJECTED" }`.
- `PATCH /api/admin/responders/{id}/availability` — body `{ "availability": "AVAILABLE|BUSY|BREAK|OFF_DUTY" }`.
- `DELETE /api/admin/responders/{id}` — deactivates the unit; data is retained.

## Errors and security

Errors use `{ "message": "..." }` with an appropriate HTTP status. `409` is also returned when two people change the same incident or responder at the same moment (optimistic locking); reload and retry. Requests are validated; OTPs expire after five minutes and allow at most five guesses. Passwords and OTPs are BCrypt-hashed, bearer tokens are random and only their SHA-256 hashes are persisted, and successful logout revokes the session. Important admin actions are recorded in the audit table.

SMS delivery uses the console in `dev` only. Configure Twilio through environment variables to send real SMS. GPS history and admin position endpoints are role-protected; responders cannot submit records for another worker. A daily scheduled cleanup deletes GPS rows older than `app.tracking.retention-days` (default 30; override with `TRACKING_RETENTION_DAYS`). The backend does not include citizen accounts or utility/police/fire third-party integrations; incident creation is a durable server record, not confirmation that a dispatcher has seen it.
