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

Responder offline mode

The responder pages use a service worker to cache their screens and IndexedDB to retain the last loaded profile and incident list. Availability and incident status changes made offline are queued in order and sent when the browser reconnects. A visible banner reports offline state, pending changes, and sync conflicts. Grant location permission to sort active incidents by distance; each incident also has an external map link.

To try it, start the backend and Live Server, sign in while online, and visit Today, Profile, and History once so their data is cached. Then use the browser's developer tools to switch the network to Offline and reload a responder page. Make a status change, restore the network, and use the banner's Sync now button if a queued change remains. Service workers require Live Server on localhost; opening the HTML through `file://` does not enable offline support. External map links need internet access.