# Cebu Emergency Finder backend
Spring Boot 3.5 / Java 25 backend for the static HTML/CSS/JavaScript frontend in the adjacent `Emergency-Responder-Locator` directory.

## Local setup
Requirements: Java 25+ and Maven 3.9+.

From PowerShell at the repository root:

```powershell
Set-Location .\Backend
$env:BOOTSTRAP_ADMIN_ENABLED = "true"
$env:BOOTSTRAP_ADMIN_EMAIL = "admin@example.gov"
$env:BOOTSTRAP_ADMIN_PASSWORD = "replace-with-a-unique-12-character-password"
$env:BOOTSTRAP_ADMIN_NAME = "Dispatch Administrator"
$env:BOOTSTRAP_ADMIN_PHONE = "+639171234567"
$env:CORS_ALLOWED_ORIGINS = "http://127.0.0.1:5500,http://localhost:5500"
mvn spring-boot:run
```
<<<<<<< HEAD
`mvn spring-boot:run` starts the `dev` profile automatically. The application also defaults to `dev` when no profile is set, including when running a packaged jar. Always set `SPRING_PROFILES_ACTIVE=prod` for production so it uses PostgreSQL and the configured SMS provider.
The development profile uses a file-backed H2 database (`emergency-db`) and runs schema migrations automatically. It seeds sample responder records, including available and busy ambulance units, when missing. There are no default admin credentials or fixed OTPs. In `dev`, one-time codes are printed to the backend terminal; use a Philippine number format for accounts.
=======

`mvn spring-boot:run` uses the `dev` profile. The application defaults to `dev`; set `SPRING_PROFILES_ACTIVE=prod` when running a packaged jar in production.

The development profile uses a file-backed H2 database (`emergency-db`) and runs schema migrations automatically. It seeds sample responder records, including available and busy ambulance units, when missing. Existing development records are updated to the current Ginatilan ambulance units. There are no default admin credentials or fixed OTPs. In `dev`, one-time codes are printed to the backend terminal; use a Philippine number format for accounts.

For local sign-in testing, `dev` also seeds one approved, verified responder account:

- Mobile number: `9991112222` (or `+639991112222`)
- Password: `ResponderDemo2026!`

These are development-only credentials. Override them with `DEV_RESPONDER_PHONE` and `DEV_RESPONDER_PASSWORD`; never use them in production.

>>>>>>> aecc147d55261dd9c1c404e79c88195aed444a80
Serve `Emergency-Responder-Locator` with VS Code Live Server on port 5500 and open `index.html`. The frontend calls `http://localhost:8080`; change `baseUrl` in its `api-client.js` when using a different backend address. Do not open the frontend through `file://`.

## Production configuration
Use the `prod` profile with PostgreSQL, a unique bootstrap admin password, HTTPS, and a real SMS provider. Set the required variables from `.env.example` in the hosting environment; Spring does not automatically load `.env` files. Production does not seed sample responders and refuses to use console OTP delivery.

## API reference
See API.md for request/response shapes, authorization, and error responses.

## Tests
```powershell
mvn test
```
Besides the unit tests, `DispatchFlowIntegrationTest` boots the whole application against an in-memory H2 database and exercises assignment, resolution, auto-assignment, client IDs, responder code resend and optimistic locking through the real HTTP layer.
Flyway migrations are in `src/main/resources/db/migration`. Application source and the companion frontend are maintained in separate Git repositories.