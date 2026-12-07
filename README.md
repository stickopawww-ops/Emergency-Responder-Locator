Cebu Emergency Finder

Static HTML, CSS, and JavaScript frontend connected to the companion Spring Boot backend.

Run locally
Requirements: Java 25+, Maven 3.9+, and the VS Code Live Server extension.

1. From the repository root, run `npm start` to start the Spring Boot API on port 8080.
2. In VS Code, use Live Server to serve this repository on port 5500.
3. Open `index.html` through Live Server, not through `file://`.

Configure the admin bootstrap account before starting the backend if this is a fresh database. See the Backend README for the required environment variables.

Development OTP codes appear in the backend terminal. Responder accounts remain pending until approved by an administrator through the Admin Approval page.

Backend connection

The frontend communicates with the Spring Boot backend at http://localhost:8080, configured in api-client.js.

The backend handles responder registration, authentication, OTP verification, password reset, admin approvals, responder management, incident records, and dashboard operations using persisted database records.

Integration boundary

The API does not automatically place phone calls or notify emergency services. External dispatch integration, production SMS credentials, and a verified GPS feed are not yet configured.

Direct tel:911 remains the immediate emergency-call path.