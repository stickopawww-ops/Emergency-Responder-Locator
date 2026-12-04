Cebu Emergency Finder

Static HTML, CSS, and JavaScript frontend connected to the companion Spring Boot backend.

Run locally
1. Start the backend as described in the [Backend README](Backend/README.md). Configure an admin bootstrap account before starting it.
2. In VS Code, serve this repository with Live Server on port 5500 and open `index.html`. The entry page checks the public responder API and opens role selection when the backend responds; if it is unavailable, you can retry or continue to the app.
3. Development OTP codes appear in the backend terminal. Responder accounts remain pending until an admin approves them from the Admin Approval page.

Backend connection

The frontend communicates with the Spring Boot backend at http://localhost:8080, configured in api-client.js.

The backend handles responder registration, authentication, OTP verification, password reset, admin approvals, responder management, incident records, and dashboard operations using persisted database records.

Integration boundary

The API does not automatically place phone calls or notify emergency services. External dispatch integration and production SMS credentials are not yet configured. Authorized responder GPS tracking and protected history endpoints are available; see [Backend/API.md](Backend/API.md).

Direct tel:911 remains the immediate emergency-call path.

## Ginatilan nearest-responder maps

The five nearest-responder screens use a locally bundled Leaflet map with OpenStreetMap roads and NAMRIA/PSA municipal and barangay boundaries. The map data and zoom levels 9–16 are cached by a service worker after the first successful load, so the basemap is available offline. Serve the app over HTTP (such as Live Server on port 5500); service workers do not run from `file://`.

Each nearest-responder screen can use the device Geolocation API while offline. Allow location access to see your live position, calculate straight-line Haversine distances, and sort responders nearest first; use **Center on me** to recenter the map. GPS availability depends on the device, browser permission, and signal. If the GPS signal is lost, the map retains the last known position; denied permission is reported on the map.

The nearest-responder maps and admin Live Map default to the bundled offline street layer and include Satellite and Hybrid choices. Satellite uses Esri World Imagery; previously viewed tiles are cached only inside Ginatilan's municipal bounding box, up to 200 MiB with least-recently-used eviction. If imagery is unavailable offline, the map returns to Street. Change the tile URL and attribution in [map-layer-config.js](map-layer-config.js); a self-hosted MBTiles/PMTiles source must be exposed as an XYZ-compatible tile endpoint.

## Offline responder tracking

Approved responders can consent to location tracking on their **Today** screen and explicitly start or stop it. Readings with accuracy worse than 50 m are ignored; new records are saved to IndexedDB on the device, then uploaded in batches of up to 50 when connectivity returns. The client skips stationary points within 10 m and applies a minimum 15-second capture interval. Sync retries use exponential backoff; the server deduplicates client UUIDs and deletes GPS records older than 30 days by default.

The PWA and local Ginatilan basemap require the app to be served over HTTPS or localhost. Device location permission is required, and browsers may suspend GPS callbacks when the PWA is backgrounded or closed; IndexedDB preserves captured and pending records across refreshes and restarts. Public nearest-responder maps continue to use location ephemerally in memory only; those positions are never added to the responder tracking queue or uploaded. Admins can view last-known timestamps and a selected worker's movement trail from the Live Map.

On a phone, serve the frontend and backend from reachable HTTPS origins. The API client defaults to the same hostname on port 8080; set `window.EMERGENCY_API_BASE_URL` before loading `api-client.js` when the backend uses another origin, and configure `CORS_ALLOWED_ORIGINS` for the frontend origin. GPS upload is unavailable until the backend can be reached.

Responder markers require latitude and longitude on the responder record. Admins can add or update those coordinates from Admin → Team; records without a location remain in the list but do not get a marker. Map data sources and attribution are documented in [Citizen/map-data/README.md](Citizen/map-data/README.md).