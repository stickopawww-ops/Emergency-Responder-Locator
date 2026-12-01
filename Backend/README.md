Cebu Emergency Finder backend
Spring Boot 3.5 / Java 25 backend for the static HTML/CSS/JavaScript frontend in the adjacent `Emergency-Responder-Locator` directory.
Local setup
Requirements: Java 25+ and Maven 3.9+.
From PowerShell:
```powershell
cd C:\Users\catherine.emia\Desktop\Backend
$env:BOOTSTRAP_ADMIN_ENABLED = "true"
$env:BOOTSTRAP_ADMIN_EMAIL = "admin@example.gov"
$env:BOOTSTRAP_ADMIN_PASSWORD = "replace-with-a-unique-12-character-password"
$env:BOOTSTRAP_ADMIN_NAME = "Dispatch Administrator"
$env:BOOTSTRAP_ADMIN_PHONE = "+639171234567"
$env:CORS_ALLOWED_ORIGINS = "http://127.0.0.1:5500,http://localhost:5500"
mvn spring-boot:run
```
<<<<<<< HEAD
`mvn spring-boot:run` starts the `dev` profile automatically. A packaged jar does not: there is no default profile any more, so a deployment that forgets `SPRING_PROFILES_ACTIVE` fails to start instead of silently running with console OTPs and a throw-away database. For a jar, set `SPRING_PROFILES_ACTIVE=dev` or `prod` explicitly.
The development profile uses a file-backed H2 database (`emergency-db`) and runs schema migrations automatically. Development responder sample records are seeded once into that database. There are no default admin credentials or fixed OTPs. In `dev`, one-time codes are printed to the backend terminal; use a Philippine number format for accounts.
=======

The development profile uses a file-backed H2 database (`emergency-db`) and runs schema migrations automatically. It seeds sample responder records, including available and busy ambulance units, when missing. There are no default admin credentials or fixed OTPs. In `dev`, one-time codes are printed to the backend terminal; use a Philippine number format for accounts.

>>>>>>> ede7a1c0828b5727c7481f5e1fac63791f3add87
Serve `Emergency-Responder-Locator` with VS Code Live Server on port 5500 and open `index.html`. The frontend calls `http://localhost:8080`; change `baseUrl` in its `api-client.js` when using a different backend address. Do not open the frontend through `file://`.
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