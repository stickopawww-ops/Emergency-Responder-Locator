Cebu Emergency Finder

Static HTML, CSS, and JavaScript frontend connected to the companion Spring Boot backend.

Run locally

1. Configure an admin bootstrap account as described in the [Backend README](Backend/README.md).
2. Run `npm start` from the repository root, then open http://localhost:8080/. Spring Boot serves both the frontend and API from the same origin.
3. The entry page checks the backend before opening role selection. If the backend is unavailable, retry the connection or continue to cached/offline features.
4. Development OTP codes appear in the backend terminal. Responder accounts remain pending until an admin approves them from the Admin Approval page.

Backend connection

When served by Spring Boot, the frontend uses the same origin for API requests. For compatibility with VS Code Live Server on ports 5500/5501, `api-client.js` points those pages to `http://localhost:8080`.

The backend handles responder registration, authentication, OTP verification, password reset, admin approvals, responder management, incident records, and dashboard operations using persisted database records.

The `Admin/` pages are the canonical backend-connected admin interface. The duplicate approval/team pages under `Admin(Responder)/` redirect to them; its map remains a schematic demo. Citizen police, tanod, utility, and nearest-responder pages are also static demonstrations: the backend does not provide their external agency listings, phone numbers, or live GPS data.

Testing

Run `npm test` from the repository root to execute the backend Maven test suite. This requires Java 25 and Maven 3.9 or later.

Offline support

The app and citizen help-directory pages are cached after the first visit from `http://localhost:8080/`, so the saved directory can be explored offline. Responder locations and availability may be stale. Citizen incident requests made while the backend is unreachable are stored in that browser's IndexedDB and retried when connectivity returns or the app is reopened; they are not dispatched while offline. The `tel:911` link opens the phone dialer and uses cellular voice service rather than mobile data. Whether it works without prepaid credit depends on the carrier and local network, and cellular coverage is still required. The app cannot place or verify calls. Other agency phone numbers are not currently included in the directory.

Integration boundary

The API does not automatically place phone calls or notify emergency services. External dispatch integration, production SMS credentials, and a verified GPS feed are not yet configured.

Direct tel:911 remains the immediate emergency-call path.