(() => {
  const DATABASE_NAME = "cebu-responder-tracking";
  const DATABASE_VERSION = 1;
  const STORE_NAME = "locations";
  const POLICY_VERSION = "2026-06";
  const ACCURACY_LIMIT_METERS = 50;
  const MOVEMENT_THRESHOLD_METERS = 10;
  const UPLOAD_BATCH_SIZE = 50;
  const MAX_RETRY_DELAY_MS = 15 * 60 * 1000;
  const LOCAL_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

  let databasePromise;
  let workerId;
  let panel;
  let watchId;
  let active = false;
  let gpsAvailable = false;
  let starting = false;
  let writingPosition = false;
  let syncing = false;
  let authorizationBlocked = false;
  let transportAvailable = true;
  let retryTimer;
  let map;
  let userMarker;
  let lastRecordedPoint;
  let lastRecordedAt = 0;
  let statusMessage = "";
  let locationStatusElement;
  let coordinateElement;
  let trackingStatusElement;
  let networkStatusElement;
  let gpsStatusElement;
  let pendingElement;
  let lastSyncElement;
  let intervalSelect;
  let consentElement;
  let startButton;
  let stopButton;
  let syncButton;

  function idbError(message, error) {
    const detail = error && error.message ? ` ${error.message}` : "";
    return new Error(`${message}${detail}`);
  }

  function openDatabase() {
    if (databasePromise) return databasePromise;
    databasePromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error("This browser does not support offline tracking storage."));
        return;
      }

      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          const store = database.createObjectStore(STORE_NAME, { keyPath: "clientId" });
          store.createIndex("workerId", "workerId");
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(idbError("Unable to open offline tracking storage.", request.error));
      request.onblocked = () => reject(new Error("Offline tracking storage is blocked by another open app tab."));
    });
    return databasePromise;
  }

  async function getWorkerRecords() {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).index("workerId").getAll(IDBKeyRange.only(Number(workerId)));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(idbError("Unable to read saved tracking records.", request.error));
      transaction.onerror = () => reject(idbError("Unable to read saved tracking records.", transaction.error));
    });
  }

  async function saveRecord(record) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(idbError("Unable to save a GPS reading offline.", transaction.error));
      transaction.onabort = () => reject(idbError("Saving the GPS reading was cancelled.", transaction.error));
    });
  }

  async function deleteLocalRecord(clientId) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).delete(clientId);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(idbError("Unable to clean up old local tracking data.", transaction.error));
    });
  }

  function storageKey(suffix) {
    return `responder-tracking-${suffix}-${workerId}`;
  }

  function consentAccepted() {
    return localStorage.getItem(storageKey("consent")) === POLICY_VERSION;
  }

  function trackingWasStarted() {
    return localStorage.getItem(storageKey("active")) === "true";
  }

  function setStatus(message, kind) {
    statusMessage = message;
    if (!locationStatusElement) return;
    locationStatusElement.textContent = message;
    locationStatusElement.dataset.kind = kind || "info";
    locationStatusElement.hidden = !message;
  }

  function setCoordinates(latitude, longitude, accuracy, timestamp) {
    if (!coordinateElement) return;
    coordinateElement.textContent =
      `${latitude.toFixed(5)}, ${longitude.toFixed(5)} · ±${Math.round(accuracy)} m · ` +
      new Date(timestamp).toLocaleTimeString();
  }

  function updateControls() {
    if (!startButton || !stopButton) return;
    const approved = Boolean(workerId) && sessionStorage.getItem("responderAuthToken");
    startButton.hidden = active || !consentAccepted();
    startButton.disabled = !approved || starting || authorizationBlocked;
    stopButton.hidden = !active;
    stopButton.disabled = !active;
    if (consentElement) {
      consentElement.hidden = consentAccepted() || !approved;
    }
    if (trackingStatusElement) {
      trackingStatusElement.textContent = active ? "Tracking active" : "Tracking stopped";
      trackingStatusElement.dataset.active = String(active);
    }
    if (gpsStatusElement) {
      gpsStatusElement.textContent = gpsAvailable ? "GPS ACTIVE" : "GPS UNAVAILABLE";
      gpsStatusElement.dataset.gps = String(gpsAvailable);
    }
    if (syncButton) syncButton.disabled = syncing || !approved || authorizationBlocked;
  }

  function minimumIntervalMs() {
    const seconds = Number(intervalSelect && intervalSelect.value) || 15;
    return Math.max(10, Math.min(30, seconds)) * 1000;
  }

  async function removeExpiredLocalCopies(records) {
    const cutoff = Date.now() - LOCAL_RETENTION_MS;
    const expired = records.filter((record) =>
      record.syncStatus === "synced" && Date.parse(record.timestamp) < cutoff
    );
    for (const record of expired) {
      await deleteLocalRecord(record.clientId);
    }
    return records.filter((record) => !expired.includes(record));
  }

  async function renderSyncStatus() {
    if (!workerId || !panel) return;
    try {
      const records = await removeExpiredLocalCopies(await getWorkerRecords());
      const pendingCount = records.filter((record) => record.syncStatus !== "synced").length;
      if (pendingElement) pendingElement.textContent = String(pendingCount);
      if (networkStatusElement) {
        const online = navigator.onLine;
        networkStatusElement.textContent = !online
          ? "OFFLINE"
          : syncing
            ? "SYNCING"
            : !transportAvailable
              ? "CONNECTING"
              : pendingCount === 0 && localStorage.getItem(storageKey("last-sync"))
                ? "SYNC COMPLETE"
                : "ONLINE";
        networkStatusElement.dataset.online = String(online && transportAvailable);
      }
      if (lastSyncElement) {
        const lastSync = localStorage.getItem(storageKey("last-sync"));
        lastSyncElement.textContent = lastSync ? new Date(lastSync).toLocaleString() : "Not synced yet";
      }
      scheduleRetry(records);
    } catch (error) {
      setStatus(error.message, "error");
      if (startButton) startButton.disabled = true;
    }
    updateControls();
  }

  function scheduleRetry(records) {
    window.clearTimeout(retryTimer);
    const retryTimes = records
      .filter((record) => record.syncStatus === "failed" && record.retryAt)
      .map((record) => Number(record.retryAt))
      .filter((time) => Number.isFinite(time));
    if (!retryTimes.length || !navigator.onLine) return;
    retryTimer = window.setTimeout(
      () => syncPending(false),
      Math.max(1000, Math.min(...retryTimes) - Date.now())
    );
  }

  function haversineDistanceMeters(first, second) {
    const radians = (degrees) => degrees * Math.PI / 180;
    const latitudeDelta = radians(second.latitude - first.latitude);
    const longitudeDelta = radians(second.longitude - first.longitude);
    const firstLatitude = radians(first.latitude);
    const secondLatitude = radians(second.latitude);
    const haversine = Math.sin(latitudeDelta / 2) ** 2 +
      Math.cos(firstLatitude) * Math.cos(secondLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;
    return 6371008.8 * 2 * Math.atan2(
      Math.sqrt(Math.min(1, Math.max(0, haversine))),
      Math.sqrt(1 - Math.min(1, Math.max(0, haversine)))
    );
  }

  function updateMap(latitude, longitude) {
    if (!map || !window.L) return;
    const position = [latitude, longitude];
    if (!userMarker) {
      userMarker = L.circleMarker(position, {
        color: "#ffffff",
        fillColor: "#2563eb",
        fillOpacity: 1,
        radius: 7,
        weight: 3
      }).bindTooltip("You are here").addTo(map);
      map.setView(position, 15, { animate: false });
    } else {
      userMarker.setLatLng(position);
    }
  }

  function showPositionError(error) {
    gpsAvailable = false;
    updateControls();
    if (!error) {
      setStatus("The GPS could not determine your location.", "error");
    } else if (error.code === error.PERMISSION_DENIED) {
      setStatus("Location permission denied. Allow location access in browser settings, then start tracking again.", "error");
      active = false;
      localStorage.removeItem(storageKey("active"));
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
      watchId = undefined;
      updateControls();
    } else if (error.code === error.POSITION_UNAVAILABLE) {
      setStatus("Device location is unavailable. Check the device's location settings; saved records remain safe offline.", "warning");
    } else if (error.code === error.TIMEOUT) {
      setStatus("No location fix yet. Check device location settings; desktop PCs may need Wi-Fi location support or a GPS receiver. Keep tracking active to retry.", "warning");
    } else {
      setStatus("Unable to read GPS location. Your saved records remain safe.", "error");
    }
  }

  async function handlePosition(position) {
    if (!active || writingPosition || !position || !position.coords) return;
    const { latitude, longitude, accuracy, speed, heading } = position.coords;
    if (![latitude, longitude, accuracy].every(Number.isFinite) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      setStatus("GPS returned invalid coordinates. Waiting for the next reading.", "error");
      return;
    }
    if (accuracy > ACCURACY_LIMIT_METERS || accuracy < 0) {
      gpsAvailable = false;
      updateControls();
      setStatus(`GPS accuracy is ±${Math.round(accuracy)} m; waiting for a reading within 50 m.`, "warning");
      return;
    }

    gpsAvailable = true;
    updateControls();
    const timestamp = Number.isFinite(position.timestamp) && position.timestamp > 0
      ? position.timestamp
      : Date.now();
    const point = { latitude, longitude };
    updateMap(latitude, longitude);
    setCoordinates(latitude, longitude, accuracy, timestamp);

    if (lastRecordedPoint && timestamp - lastRecordedAt < minimumIntervalMs()) {
      return;
    }
    if (lastRecordedPoint &&
        haversineDistanceMeters(lastRecordedPoint, point) <= MOVEMENT_THRESHOLD_METERS) {
      setStatus("Tracking is active; stationary readings are being reduced.", "info");
      return;
    }

    writingPosition = true;
    try {
      const record = {
        clientId: createClientId(),
        deviceId: getDeviceId(),
        workerId: Number(workerId),
        latitude,
        longitude,
        accuracy,
        speed: Number.isFinite(speed) && speed >= 0 ? speed : null,
        heading: Number.isFinite(heading) && heading >= 0 && heading <= 360 ? heading : null,
        timestamp: new Date(timestamp).toISOString(),
        syncStatus: "pending",
        retryCount: 0,
        retryAt: null
      };
      await saveRecord(record);
      lastRecordedPoint = point;
      lastRecordedAt = timestamp;
      setStatus(navigator.onLine
        ? "GPS reading saved on this device; syncing now."
        : "Offline: GPS reading saved on this device and will sync later.", "info");
      await renderSyncStatus();
      if (navigator.onLine) void syncPending(false);
    } catch (error) {
      setStatus(error.message, "error");
    } finally {
      writingPosition = false;
    }
  }

  function createClientId() {
    if (window.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    if (!window.crypto || typeof crypto.getRandomValues !== "function") {
      throw new Error("Secure random IDs are unavailable; GPS tracking cannot safely start.");
    }
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  function getDeviceId() {
    let id = localStorage.getItem("responderTrackingDeviceId");
    if (!id) {
      id = createClientId();
      localStorage.setItem("responderTrackingDeviceId", id);
    }
    return id;
  }

  async function startTracking() {
    if (active || starting) return;
    if (!consentAccepted()) {
      setStatus("Review and accept the tracking notice before starting.", "warning");
      return;
    }
    if (authorizationBlocked || !sessionStorage.getItem("responderAuthToken") || !workerId) {
      setStatus("Sign in with an approved responder account before starting tracking.", "error");
      return;
    }
    if (!navigator.geolocation) {
      setStatus("GPS is not supported in this browser. Use a secure, up-to-date browser on your device.", "error");
      return;
    }
    if (!window.isSecureContext) {
      setStatus("GPS requires HTTPS or localhost. Open this app through a secure connection.", "error");
      return;
    }

    starting = true;
    updateControls();
    try {
      const records = await getWorkerRecords();
      const mostRecent = records
        .filter((record) => Number.isFinite(Date.parse(record.timestamp)))
        .sort((first, second) => Date.parse(second.timestamp) - Date.parse(first.timestamp))[0];
      if (mostRecent) {
        lastRecordedPoint = { latitude: mostRecent.latitude, longitude: mostRecent.longitude };
        lastRecordedAt = Date.parse(mostRecent.timestamp);
      }
      active = true;
      gpsAvailable = false;
      localStorage.setItem(storageKey("active"), "true");
      watchId = navigator.geolocation.watchPosition(
        (position) => { void handlePosition(position); },
        showPositionError,
        { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 }
      );
      setStatus("Tracking is active. GPS readings are saved on this device before syncing.", "info");
      updateControls();
    } catch (error) {
      active = false;
      localStorage.removeItem(storageKey("active"));
      setStatus(error.message, "error");
    } finally {
      starting = false;
      updateControls();
    }
  }

  function stopTracking(message) {
    if (watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(watchId);
    watchId = undefined;
    active = false;
    gpsAvailable = false;
    localStorage.removeItem(storageKey("active"));
    setStatus(message || "Tracking stopped. Saved records remain available for syncing.", "info");
    updateControls();
    void renderSyncStatus();
    if (navigator.onLine) void syncPending(true);
  }

  async function syncPending(force) {
    if (syncing || authorizationBlocked || !workerId || !sessionStorage.getItem("responderAuthToken")) return;
    if (!navigator.onLine) {
      transportAvailable = false;
      setStatus("Offline: pending records are safely stored on this device.", "warning");
      await renderSyncStatus();
      return;
    }

    syncing = true;
    transportAvailable = true;
    updateControls();
    try {
      let records = await getWorkerRecords();
      records = records
        .filter((record) => record.syncStatus !== "synced")
        .filter((record) => force || !record.retryAt || Number(record.retryAt) <= Date.now())
        .sort((first, second) => Date.parse(first.timestamp) - Date.parse(second.timestamp));

      while (records.length) {
        const batch = records.splice(0, UPLOAD_BATCH_SIZE);
        try {
          await window.EmergencyApi.request("/api/tracking/locations", {
            method: "POST",
            body: {
              records: batch.map((record) => ({
                clientId: record.clientId,
                workerId: record.workerId,
                latitude: record.latitude,
                longitude: record.longitude,
                accuracy: record.accuracy,
                speed: record.speed,
                heading: record.heading,
                timestamp: record.timestamp
              }))
            }
          });
          const syncedAt = new Date().toISOString();
          for (const record of batch) {
            record.syncStatus = "synced";
            record.syncedAt = syncedAt;
            record.retryAt = null;
            await saveRecord(record);
          }
          localStorage.setItem(storageKey("last-sync"), syncedAt);
          setStatus(`Synced ${batch.length} GPS record(s).`, "success");
        } catch (error) {
          transportAvailable = false;
          const authorizationError = error.status === 401 || error.status === 403;
          for (const record of batch) {
            record.syncStatus = "failed";
            record.retryCount = (record.retryCount || 0) + 1;
            const delay = Math.min(
              MAX_RETRY_DELAY_MS,
              1000 * (2 ** Math.min(record.retryCount - 1, 10))
            );
            record.retryAt = authorizationError ? null : Date.now() + delay;
            await saveRecord(record);
          }
          if (authorizationError) {
            authorizationBlocked = true;
            if (watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(watchId);
            watchId = undefined;
            active = false;
            localStorage.removeItem(storageKey("active"));
            setStatus("The responder session is no longer authorized. Tracking stopped; sign in again to sync saved records.", "error");
            updateControls();
          } else {
            setStatus(`Sync failed: ${error.message} Pending records will retry automatically.`, "warning");
          }
          break;
        }
      }
    } catch (error) {
      transportAvailable = false;
      setStatus(error.message, "error");
    } finally {
      syncing = false;
      updateControls();
      await renderSyncStatus();
      if (navigator.onLine && !authorizationBlocked) {
        try {
          const remaining = await getWorkerRecords();
          if (remaining.some((record) => record.syncStatus === "pending")) {
            window.setTimeout(() => syncPending(false), 0);
          }
        } catch (error) {
          setStatus(error.message, "error");
        }
      }
    }
  }

  async function initializeMap() {
    const mapElement = document.getElementById("responderTrackingMap");
    if (!mapElement || !window.L) return;

    map = L.map(mapElement, { scrollWheelZoom: false }).setView([9.5699, 123.3124], 11);
    const config = window.GINATILAN_MAP_CONFIG;
    const openStreetMapLayer = L.tileLayer(config.openStreetMapTileUrl, {
      minZoom: 10,
      maxZoom: 18,
      maxNativeZoom: 19,
      crossOrigin: true,
      attribution: config.openStreetMapAttribution
    });
    const offlineStreetLayer = L.tileLayer(config.offlineStreetTileUrl, {
      minZoom: 9,
      maxZoom: 18,
      maxNativeZoom: 16,
      attribution: config.offlineStreetAttribution
    });
    const satelliteLayer = L.tileLayer(config.satelliteTileUrl, {
      minZoom: 10,
      maxZoom: 18,
      crossOrigin: true,
      attribution: config.satelliteAttribution
    });
    const streetMapLayer = L.layerGroup();
    let activeBaseLayer = null;
    let activeStreetTileLayer = null;
    const activateBaseLayer = (layer) => {
      if (activeBaseLayer && map.hasLayer(activeBaseLayer)) map.removeLayer(activeBaseLayer);
      activeBaseLayer = layer;
      layer.addTo(map);
    };
    const setStreetTileLayer = (layer) => {
      if (activeStreetTileLayer === layer) return;
      if (activeStreetTileLayer && streetMapLayer.hasLayer(activeStreetTileLayer)) {
        streetMapLayer.removeLayer(activeStreetTileLayer);
      }
      activeStreetTileLayer = layer;
      streetMapLayer.addLayer(layer);
    };
    const selectBasemap = () => {
      const nextLayer = navigator.onLine ? openStreetMapLayer : offlineStreetLayer;
      setStreetTileLayer(nextLayer);
      activateBaseLayer(streetMapLayer);
    };
    openStreetMapLayer.on("tileerror", () => {
      if (navigator.onLine && activeBaseLayer === streetMapLayer &&
          activeStreetTileLayer === openStreetMapLayer) {
        setStreetTileLayer(offlineStreetLayer);
      }
    });
    satelliteLayer.on("tileerror", () => {
      if (!navigator.onLine) {
        setStreetTileLayer(offlineStreetLayer);
        activateBaseLayer(streetMapLayer);
      }
    });
    window.addEventListener("online", selectBasemap);
    window.addEventListener("offline", selectBasemap);
    selectBasemap();
    L.control.layers({
      "Street Map": streetMapLayer,
      "Satellite Map": satelliteLayer
    }, null, { collapsed: false }).addTo(map);
    map.on("baselayerchange", (event) => {
      activeBaseLayer = event.layer;
    });
    if (window.MapMobileLayout) window.MapMobileLayout.attach(map, mapElement);

    try {
      const [municipalityResponse, barangaysResponse] = await Promise.all([
        fetch("/Citizen/map-data/municipality.geojson"),
        fetch("/Citizen/map-data/barangays.geojson")
      ]);
      if (!municipalityResponse.ok || !barangaysResponse.ok) {
        throw new Error("Offline Ginatilan map boundaries could not be loaded.");
      }
      const [municipality, barangays] = await Promise.all([
        municipalityResponse.json(),
        barangaysResponse.json()
      ]);
      const municipalLayer = L.geoJSON(municipality, {
        interactive: false,
        style: { opacity: 0, weight: 0, fillOpacity: 0 }
      }).addTo(map);
      L.geoJSON(barangays, {
        interactive: false,
        style: { opacity: 0, weight: 0, fillOpacity: 0 },
        onEachFeature: (feature, layer) => {
          const label = document.createElement("span");
          label.textContent = feature.properties.name;
          L.tooltip({
            permanent: true,
            direction: "center",
            className: "tracking-map-label"
          }).setLatLng(layer.getBounds().getCenter()).setContent(label).addTo(map);
        }
      }).addTo(map);
      map.fitBounds(municipalLayer.getBounds(), { padding: [5, 5], maxZoom: 12 });
    } catch (error) {
      setStatus(error.message, "warning");
    }
    window.setTimeout(() => map.invalidateSize(), 0);
  }

  async function mount(profile) {
    if (!profile || !profile.id) return;
    if (!profile.active || profile.approvalStatus !== "APPROVED") {
      setStatus("Only active, approved responders can start location tracking.", "error");
      return;
    }
    if (String(workerId) === String(profile.id) && panel) {
      await renderSyncStatus();
      return;
    }

    workerId = Number(profile.id);
    localStorage.setItem("responderTrackingWorkerId", String(workerId));
    const main = document.querySelector("main");
    if (!main) return;
    panel = document.getElementById("responderTrackingPanel");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "responderTrackingPanel";
      panel.className = "tracking-panel";
      panel.setAttribute("aria-labelledby", "trackingTitle");
      panel.innerHTML = `
        <div class="tracking-heading">
          <div>
            <h2 id="trackingTitle">Field tracking</h2>
            <p id="trackingStatus" data-active="false">Tracking stopped</p>
          </div>
          <span id="trackingNetwork" data-online="false">Checking connection</span>
          <span id="trackingGpsStatus" data-gps="false">GPS UNAVAILABLE</span>
        </div>
        <div id="trackingConsent" class="tracking-consent">
          <p>With your consent, this device records your location, accuracy, speed, heading, and time, with a device ID for reliable local tracking. Authorized dispatch admins can view synced records. Server records are kept for up to the configured retention period (30 days by default); synced local copies are removed after 30 days, while unsynced records stay on this device until they sync. Stop tracking any time; stopping does not delete records already saved.</p>
          <button type="button" id="trackingConsentStart" class="btn">I consent &amp; Start Tracking</button>
        </div>
        <button type="button" id="trackingStart" class="btn" hidden>Start Tracking</button>
        <button type="button" id="trackingStop" class="btn" hidden>Stop Tracking</button>
        <p id="trackingCoordinates" class="tracking-coordinates" aria-live="polite">Live coordinates will appear after a GPS fix.</p>
        <p id="trackingLocationStatus" class="tracking-message" aria-live="polite" hidden></p>
        <div class="tracking-sync">
          <label class="tracking-interval" for="trackingInterval">Capture interval
            <select id="trackingInterval">
              <option value="10">10 sec</option>
              <option value="15" selected>15 sec</option>
              <option value="30">30 sec</option>
            </select>
          </label>
          <span>Pending records: <b id="trackingPending">0</b></span>
          <span>Last sync: <b id="trackingLastSync">Not synced yet</b></span>
          <button type="button" id="trackingSyncNow" class="btn">Sync now</button>
        </div>`;
      const tabs = main.querySelector(".tabs");
      if (tabs) tabs.insertAdjacentElement("afterend", panel);
      else main.prepend(panel);
    }

    locationStatusElement = panel.querySelector("#trackingLocationStatus");
    coordinateElement = panel.querySelector("#trackingCoordinates");
    trackingStatusElement = panel.querySelector("#trackingStatus");
    networkStatusElement = panel.querySelector("#trackingNetwork");
    gpsStatusElement = panel.querySelector("#trackingGpsStatus");
    pendingElement = panel.querySelector("#trackingPending");
    lastSyncElement = panel.querySelector("#trackingLastSync");
    intervalSelect = panel.querySelector("#trackingInterval");
    consentElement = panel.querySelector("#trackingConsent");
    startButton = panel.querySelector("#trackingStart");
    stopButton = panel.querySelector("#trackingStop");
    syncButton = panel.querySelector("#trackingSyncNow");
    const consentStartButton = panel.querySelector("#trackingConsentStart");
    const savedInterval = localStorage.getItem(storageKey("interval"));
    if (["10", "15", "30"].includes(savedInterval)) intervalSelect.value = savedInterval;
    intervalSelect.addEventListener("change", () => {
      localStorage.setItem(storageKey("interval"), intervalSelect.value);
    });

    consentStartButton.addEventListener("click", async () => {
      try {
        localStorage.setItem(storageKey("consent"), POLICY_VERSION);
        consentElement.hidden = true;
        await startTracking();
      } catch (error) {
        setStatus(`Consent could not be saved: ${error.message}`, "error");
      }
    });
    startButton.addEventListener("click", () => { void startTracking(); });
    stopButton.addEventListener("click", () => stopTracking());
    syncButton.addEventListener("click", () => { void syncPending(true); });

    await initializeMap();
    try {
      await openDatabase();
      await renderSyncStatus();
      if (consentAccepted() && trackingWasStarted()) await startTracking();
      if (navigator.onLine) void syncPending(false);
    } catch (error) {
      setStatus(error.message, "error");
      startButton.disabled = true;
    }
    updateControls();
  }

  function stopForSignOut() {
    if (!workerId) {
      const savedWorkerId = Number(localStorage.getItem("responderTrackingWorkerId"));
      if (Number.isFinite(savedWorkerId) && savedWorkerId > 0) workerId = savedWorkerId;
    }
    if (watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(watchId);
    watchId = undefined;
    active = false;
    gpsAvailable = false;
    localStorage.removeItem(storageKey("active"));
    setStatus("Tracking stopped because you signed out. Saved records stay on this device.", "info");
    updateControls();
    void renderSyncStatus();
  }

  window.addEventListener("online", () => {
    transportAvailable = true;
    setStatus("Connection restored. Syncing pending records.", "info");
    void syncPending(true);
  });
  window.addEventListener("offline", () => {
    transportAvailable = false;
    setStatus("Offline: GPS readings continue to save on this device.", "warning");
    void renderSyncStatus();
  });

  window.ResponderTracking = { mount, stopForSignOut, stopTracking };
})();
