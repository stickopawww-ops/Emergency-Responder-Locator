Cebu Emergency Finder

Static HTML, CSS, and JavaScript frontend connected to the companion Spring Boot backend.

Run locally
1. Start the backend as described in the [Backend README](Backend/README.md). Configure an admin bootstrap account before starting it.
2. In VS Code, serve this repository with Live Server on port 5500 and open `http://localhost:5500/`. Browsers treat localhost as a secure context, so device GPS can be used without installing a test certificate. This address is for the computer running the server; it does not work from a phone. The entry page checks the public responder API and opens role selection when the backend responds; if it is unavailable, you can retry or continue to the app.
3. Development OTP codes appear in the backend terminal. Responder accounts remain pending until an admin approves them from the Admin Approval page.

## Test on a phone over HTTPS

Connect the phone and development computer to the same Wi-Fi. With the Spring Boot backend running on port 8080, start the HTTPS frontend from PowerShell:

```powershell
.\scripts\start-phone-test-https.ps1 -IpAddress 192.168.3.30
```

Replace the example address with the computer's current LAN IPv4 address. Open `https://<computer-ip>:5500/` on the phone. Before visiting the app, download `http://<computer-ip>:5501/phone-test-ca.cer` and install the local test CA:

- **Android:** install the downloaded certificate as a CA certificate in Security settings.
- **iPhone:** install the downloaded profile in Settings, then enable full trust for it under Settings → General → About → Certificate Trust Settings.

The script creates a local certificate for the selected IP, serves the frontend over HTTPS, and proxies API and WebSocket requests to `http://localhost:8080`. This is for trusted local development only. The test CA is trusted on devices only after you explicitly install it; remove that trust profile when testing is finished. Do not use this development certificate or server for public deployment.

Backend connection

The frontend communicates with the Spring Boot backend at http://localhost:8080, configured in api-client.js.

The backend handles responder registration, authentication, OTP verification, password reset, admin approvals, responder management, incident records, and dashboard operations using persisted database records.

Integration boundary

The API does not automatically place phone calls or notify emergency services. External dispatch integration and production SMS credentials are not yet configured. Authorized responder GPS tracking and protected history endpoints are available; see [Backend/API.md](Backend/API.md).

Direct tel:911 remains the immediate emergency-call path.

## Ginatilan nearest-responder maps

The nearest-responder screens, responder tracking map, and Admin Live Map use real OpenStreetMap tiles while online. When the connection is unavailable or the tile service fails, they automatically use the locally bundled Ginatilan street map, built from OpenStreetMap data. Map attribution is displayed on each layer. The standard public OpenStreetMap tile server is only used for normal online viewing; the app does not bulk-download or cache its tiles.

Use **Prepare offline map** on the map to cache the bundled Ginatilan map files and tiles on the device. Core map data is also pre-cached by the service worker. Satellite imagery remains an optional online layer and is not stored for offline use because its provider does not permit offline tile export. The imagery tile service does not expose a verified acquisition date; the UI makes no acquisition-date claim.

Nearest-responder maps use `watchPosition()` for a real device GPS fix, show the current position and accuracy radius, and keep GPS status separate from Internet status. GPS permission and a secure context (HTTPS or localhost) are required. Emergency reports are queued in IndexedDB when needed and are removed only after the backend confirms receipt; locally queued alerts are not delivered until synchronization succeeds.

## Offline responder tracking

Approved responders can consent to location tracking on their **Today** screen and explicitly start or stop it. Readings with accuracy worse than 50 m are ignored; accepted records, including a unique record ID, device ID, GPS accuracy, and timestamp, are first saved to IndexedDB and uploaded in batches of up to 50. The client skips stationary points within 10 m and applies a minimum 15-second capture interval. Sync retries use exponential backoff; the server deduplicates client UUIDs and deletes GPS records older than 30 days by default. Admin Live Map receives accepted responder locations over the authenticated WebSocket, with periodic refresh as a fallback.

The PWA and local Ginatilan basemap require the app to be served over HTTPS or localhost. Device location permission is required, and browsers may suspend GPS callbacks when the PWA is backgrounded or closed; IndexedDB preserves captured and pending records across refreshes and restarts. Public nearest-responder maps continue to use location ephemerally in memory only; those positions are never added to the responder tracking queue or uploaded. Admins can view last-known timestamps and a selected worker's movement trail from the Live Map.

On a phone, serve the frontend and backend from reachable HTTPS origins. The API client defaults to the same hostname on port 8080; set `window.EMERGENCY_API_BASE_URL` before loading `api-client.js` when the backend uses another origin, and configure `CORS_ALLOWED_ORIGINS` for the frontend origin. GPS upload is unavailable until the backend can be reached.

Responder markers require latitude and longitude on the responder record. The development seed uses the OpenStreetMap-mapped Ginatilan Rural Health Unit location for the Ambulance 1 base station only when its coordinates are unset; other records stay unlocated until an Admin chooses their real base station on the map picker in Admin → Team. Map data sources and attribution are documented in [Citizen/map-data/README.md](Citizen/map-data/README.md).