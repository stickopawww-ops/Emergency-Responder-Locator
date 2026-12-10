Cebu Emergency Finder backend
Spring Boot 4.2.0 / Java 25 backend for the static HTML/CSS/JavaScript frontend in the adjacent `Emergency-Responder-Locator` directory.
Local setup
Requirements: Java 25+ and Maven 3.9+.
From PowerShell, run from the repository root:
```powershell
cd .\Backend
$env:BOOTSTRAP_ADMIN_ENABLED = "true"
$env:BOOTSTRAP_ADMIN_EMAIL = "admin@example.gov"
$env:BOOTSTRAP_ADMIN_PASSWORD = "replace-with-a-unique-12-character-password"
$env:BOOTSTRAP_ADMIN_NAME = "Dispatch Administrator"
$env:BOOTSTRAP_ADMIN_PHONE = "+639171234567"
$env:CORS_ALLOWED_ORIGINS = "http://127.0.0.1:5500,http://localhost:5500"
mvn spring-boot:run
```
`mvn spring-boot:run` starts the `dev` profile automatically. Development uses the persistent SQLite database `Backend/emergency-app.db`, created from `src/main/resources/db/sqlite/schema.sql` at startup. The database is local and Git-ignored; it keeps incident and responder data between restarts. Sample responder units are added on first run. No admin credentials or fixed OTPs are seeded. In `dev`, one-time codes are printed to the backend terminal; use a Philippine number format for accounts.
The dev profile uses Hibernate's `update` mode for additive schema changes to an existing local database. Production continues to use Flyway migrations and schema validation.

A packaged jar requires `SPRING_PROFILES_ACTIVE=dev` or `prod` to be set explicitly.
Open `http://localhost:8080/` in a browser. Spring Boot serves the frontend and API from the same origin; the entry page checks backend availability before opening the app. Do not open frontend files through `file://`.
Production configuration
Use the `prod` profile with PostgreSQL, a unique bootstrap admin password, HTTPS, and a real SMS provider. Set the required variables from `.env.example` in the hosting environment; Spring does not automatically load `.env` files. Production does not seed sample responders and refuses to use console OTP delivery.
API reference
See API.md for request/response shapes, authorization, and error responses.
Tests
```powershell
mvn test
```
Besides the unit tests, `DispatchFlowIntegrationTest` boots the whole application against an in-memory H2 database and exercises assignment, resolution, auto-assignment, client IDs, responder code resend and optimistic locking through the real HTTP layer.
Flyway migrations are in `src/main/resources/db/migration`. Application source and the companion frontend are maintained in separate Git repositories.