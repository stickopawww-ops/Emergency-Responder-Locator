(() => {
  const DATABASE_NAME = "cebu-citizen-gps";
  const DATABASE_VERSION = 2;
  const STORE_NAME = "locations";
  const METADATA_STORE_NAME = "metadata";
  const UPLOAD_BATCH_SIZE = 50;
  const MAX_RETRY_DELAY_MS = 15 * 60 * 1000;
  const SHARING_SESSION_KEY = "citizenGpsSharingSessionId";

  const consentCheckbox = document.getElementById("citizenGpsConsent");
  const startButton = document.getElementById("citizenGpsStart");
  const stopButton = document.getElementById("citizenGpsStop");
  const statusElement = document.getElementById("citizenGpsStatus");
  const connectionElement = document.getElementById("citizenGpsConnection");
  const latitudeElement = document.getElementById("citizenGpsLatitude");
  const longitudeElement = document.getElementById("citizenGpsLongitude");
  const accuracyElement = document.getElementById("citizenGpsAccuracy");
  const updatedAtElement = document.getElementById("citizenGpsUpdatedAt");
  const networkElement = document.getElementById("citizenGpsNetwork");
  const pendingElement = document.getElementById("citizenGpsPending");
  const syncedElement = document.getElementById("citizenGpsSynced");
  const lastSyncElement = document.getElementById("citizenGpsLastSync");
  const syncStatusElement = document.getElementById("citizenGpsSyncStatus");

  let databasePromise;
  let watchId;
  let tracking = false;
  let starting = false;
  let synchronizing = false;
  let storageWriteFailed = false;
  let retryTimer;
  let locationWriteQueue = Promise.resolve();

  function setStatus(message, kind) {
    statusElement.textContent = message;
    statusElement.dataset.kind = kind || "info";
  }

  function updateControls() {
    startButton.disabled = tracking || starting || !consentCheckbox.checked;
    stopButton.disabled = !tracking;
    consentCheckbox.disabled = tracking || starting;
  }

  function updateNetworkStatus() {
    networkElement.textContent = navigator.onLine ? "Online" : "Offline";
  }

  function openDatabase() {
    if (databasePromise) return databasePromise;
    databasePromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error("This browser does not support local GPS storage."));
        return;
      }

      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME, { keyPath: "recordId" });
        }
        if (!database.objectStoreNames.contains(METADATA_STORE_NAME)) {
          database.createObjectStore(METADATA_STORE_NAME, { keyPath: "key" });
        }
      };
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          databasePromise = null;
        };
        resolve(database);
      };
      request.onerror = () => {
        databasePromise = null;
        reject(request.error || new Error("Unable to open local GPS storage."));
      };
      request.onblocked = () => {
        reject(new Error("Local GPS storage is blocked by another open app tab."));
      };
    });
    return databasePromise;
  }

  async function getAllRecords() {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(
        request.error || new Error("Unable to read saved GPS readings.")
      );
      transaction.onerror = () => reject(
        transaction.error || new Error("Unable to read local GPS storage.")
      );
    });
  }

  async function getMetadata(key) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(METADATA_STORE_NAME, "readonly");
      const request = transaction.objectStore(METADATA_STORE_NAME).get(key);
      request.onsuccess = () => resolve(request.result ? request.result.value : null);
      request.onerror = () => reject(
        request.error || new Error("Unable to read GPS synchronization metadata.")
      );
    });
  }

  async function saveMetadata(key, value) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(METADATA_STORE_NAME, "readwrite");
      transaction.objectStore(METADATA_STORE_NAME).put({ key, value });
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(
        transaction.error || new Error("Unable to save GPS synchronization metadata.")
      );
      transaction.onabort = () => reject(
        transaction.error || new Error("Saving GPS synchronization metadata was aborted.")
      );
    });
  }

  async function saveRecord(record) {
    const database = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(record);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(
        transaction.error || new Error("Unable to update a saved GPS reading.")
      );
      transaction.onabort = () => reject(
        transaction.error || new Error("Updating a saved GPS reading was aborted.")
      );
    });
  }

  async function refreshSyncCounts() {
    try {
      const records = await getAllRecords();
      pendingElement.textContent = String(
        records.filter((record) => record.syncStatus !== "synced").length
      );
      syncedElement.textContent = String(
        records.filter((record) => record.syncStatus === "synced").length
      );
      const lastSync = await getMetadata("lastSyncAt");
      lastSyncElement.textContent = lastSync ? new Date(lastSync).toLocaleString() : "—";
      scheduleRetry(records);
    } catch (error) {
      pendingElement.textContent = "Unavailable";
      syncedElement.textContent = "Unavailable";
      syncStatusElement.textContent = error.message;
      setStatus(error.message, "error");
    }
  }

  function createUuid() {
    if (window.crypto && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    if (!window.crypto || typeof crypto.getRandomValues !== "function") {
      throw new Error("Secure random IDs are unavailable; GPS tracking cannot start.");
    }
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  function getSharingSessionId() {
    let sharingSessionId = localStorage.getItem(SHARING_SESSION_KEY);
    if (!sharingSessionId) {
      sharingSessionId = createUuid();
      localStorage.setItem(SHARING_SESSION_KEY, sharingSessionId);
    }
    return sharingSessionId;
  }

  async function getUploadSession(sharingSessionId, forceRefresh) {
    const savedSession = forceRefresh ? null : await getMetadata("uploadSession");
    const expiry = savedSession && Date.parse(savedSession.expiresAt);
    if (savedSession && savedSession.sharingSessionId === sharingSessionId &&
        savedSession.token && Number.isFinite(expiry) && expiry > Date.now() + 60000) {
      return savedSession;
    }
    if (!window.EmergencyApi || typeof window.EmergencyApi.request !== "function") {
      throw new Error("The Spring Boot API client is unavailable.");
    }

    const session = await window.EmergencyApi.request("/api/citizen/location-sessions", {
      method: "POST",
      auth: false,
      body: { sharingSessionId }
    });
    if (!session || session.sharingSessionId !== sharingSessionId ||
        typeof session.token !== "string" || !session.token ||
        !Number.isFinite(Date.parse(session.expiresAt))) {
      throw new Error("The server returned an invalid citizen sharing session.");
    }
    const credential = {
      sharingSessionId,
      token: session.token,
      expiresAt: session.expiresAt
    };
    await saveMetadata("uploadSession", credential);
    return credential;
  }

  async function uploadBatch(sharingSessionId, batch) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const session = await getUploadSession(sharingSessionId, attempt > 0);
      let response;
      try {
        response = await window.EmergencyApi.request("/api/citizen/locations/sync", {
          method: "POST",
          auth: false,
          headers: { Authorization: `Bearer ${session.token}` },
          body: {
            records: batch.map((record) => ({
              recordId: record.recordId,
              sharingSessionId: record.sharingSessionId,
              latitude: record.latitude,
              longitude: record.longitude,
              accuracy: record.accuracy,
              timestamp: record.timestamp
            }))
          }
        });
      } catch (error) {
        if ((error.status === 401 || error.status === 403) && attempt === 0) {
          await saveMetadata("uploadSession", null);
          continue;
        }
        throw error;
      }

      const acceptedIds = response && response.acceptedRecordIds;
      if (!Array.isArray(acceptedIds) ||
          !batch.every((record) => acceptedIds.includes(record.recordId))) {
        throw new Error("The server did not confirm every GPS record in the batch.");
      }
      return response;
    }
    throw new Error("The citizen sharing token could not be renewed.");
  }

  function scheduleRetry(records) {
    window.clearTimeout(retryTimer);
    if (!navigator.onLine) return;
    const retryTimes = records
      .filter((record) => record.syncStatus !== "synced" && record.retryAt)
      .map((record) => Number(record.retryAt))
      .filter(Number.isFinite);
    if (retryTimes.length) {
      retryTimer = window.setTimeout(
        () => { void syncPending(false); },
        Math.max(1000, Math.min(...retryTimes) - Date.now())
      );
    }
  }

  async function syncPending(force) {
    if (synchronizing) return;
    if (!navigator.onLine) {
      syncStatusElement.textContent = "Offline. Saved GPS records are queued on this device.";
      return;
    }

    synchronizing = true;
    syncStatusElement.textContent = "Checking the Spring Boot server for pending GPS records…";
    try {
      let records = await getAllRecords();
      records = records
        .filter((record) => record.syncStatus !== "synced")
        .filter((record) => force || !record.retryAt || Number(record.retryAt) <= Date.now())
        .sort((first, second) => Date.parse(first.timestamp) - Date.parse(second.timestamp));

      if (!records.length) {
        syncStatusElement.textContent = "No pending GPS records.";
        return;
      }

      const groupedRecords = new Map();
      for (const record of records) {
        const group = groupedRecords.get(record.sharingSessionId) || [];
        group.push(record);
        groupedRecords.set(record.sharingSessionId, group);
      }

      let synchronizedCount = 0;
      let failedBatch = false;
      for (const [sharingSessionId, sessionRecords] of groupedRecords) {
        while (sessionRecords.length) {
          const batch = sessionRecords.splice(0, UPLOAD_BATCH_SIZE);
          try {
            await uploadBatch(sharingSessionId, batch);
            const syncedAt = new Date().toISOString();
            for (const record of batch) {
              record.syncStatus = "synced";
              record.syncedAt = syncedAt;
              record.retryAt = null;
              record.lastSyncError = null;
              await saveRecord(record);
            }
            await saveMetadata("lastSyncAt", syncedAt);
            synchronizedCount += batch.length;
          } catch (error) {
            for (const record of batch) {
              record.syncStatus = "failed";
              record.retryCount = (record.retryCount || 0) + 1;
              record.retryAt = Date.now() + Math.min(
                MAX_RETRY_DELAY_MS,
                1000 * (2 ** Math.min(record.retryCount - 1, 10))
              );
              record.lastSyncError = String(error.message || error).slice(0, 200);
              await saveRecord(record);
            }
            syncStatusElement.textContent =
              `Sync failed: ${error.message}. Saved records will retry automatically.`;
            console.warn("Citizen GPS records remain queued for synchronization.", error);
            failedBatch = true;
            break;
          }
        }
        if (failedBatch) break;
      }

      if (synchronizedCount) {
        syncStatusElement.textContent = failedBatch
          ? `Server confirmed ${synchronizedCount} GPS record(s); remaining records are queued for retry.`
          : `Server confirmed ${synchronizedCount} GPS record(s).`;
      } else if (records.length && !failedBatch) {
        syncStatusElement.textContent =
          "GPS records are queued and will retry when the server is reachable.";
      }
    } catch (error) {
      syncStatusElement.textContent =
        `Sync unavailable: ${error.message}. Saved records will retry automatically.`;
      console.warn("Citizen GPS synchronization could not run.", error);
    } finally {
      synchronizing = false;
      await refreshSyncCounts();
    }
  }

  async function saveLocation(position) {
    const { latitude, longitude, accuracy } = position.coords;
    if (![latitude, longitude, accuracy].every(Number.isFinite) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 ||
        accuracy < 0) {
      throw new Error("GPS returned invalid coordinates or accuracy.");
    }

    const positionTime = Number.isFinite(position.timestamp) && position.timestamp > 0
      ? position.timestamp
      : Date.now();
    const record = {
      recordId: createUuid(),
      sharingSessionId: getSharingSessionId(),
      latitude,
      longitude,
      accuracy,
      timestamp: new Date(positionTime).toISOString(),
      syncStatus: "pending",
      retryCount: 0,
      retryAt: null,
      lastSyncError: null
    };
    const database = await openDatabase();
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).add(record);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(
        transaction.error || new Error("Unable to save this GPS reading locally.")
      );
      transaction.onabort = () => reject(
        transaction.error || new Error("Saving this GPS reading was aborted.")
      );
    });
    await refreshSyncCounts();
    if (navigator.onLine) void syncPending(false);
  }

  function showPosition(position) {
    if (!tracking || !position || !position.coords) return;
    const { latitude, longitude, accuracy } = position.coords;
    if (![latitude, longitude, accuracy].every(Number.isFinite) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 ||
        accuracy < 0) {
      setStatus("GPS returned an invalid reading. Waiting for the next fix.", "warning");
      return;
    }

    const timestamp = Number.isFinite(position.timestamp) && position.timestamp > 0
      ? position.timestamp
      : Date.now();
    latitudeElement.textContent = latitude.toFixed(6);
    longitudeElement.textContent = longitude.toFixed(6);
    accuracyElement.textContent = `±${Math.round(accuracy)} m`;
    updatedAtElement.textContent = new Date(timestamp).toLocaleString();
    connectionElement.textContent = "GPS fix received";

    locationWriteQueue = locationWriteQueue.then(async () => {
      if (storageWriteFailed) return;
      await saveLocation(position);
      setStatus(
        navigator.onLine
          ? "GPS reading saved locally; synchronization is queued."
          : "Offline: GPS reading saved on this device for later synchronization.",
        "success"
      );
    }).catch((error) => {
      storageWriteFailed = true;
      setStatus(`${error.message} Tracking stopped to avoid losing further readings.`, "error");
      stopTracking(false);
    });
  }

  function handlePositionError(error) {
    if (!tracking) return;
    if (error.code === error.PERMISSION_DENIED) {
      setStatus("Location permission was denied. Allow location access in device settings and try again.", "error");
      stopTracking(false);
      return;
    }
    if (error.code === error.POSITION_UNAVAILABLE) {
      connectionElement.textContent = "GPS signal unavailable";
      setStatus("GPS signal is unavailable or location is turned off. Saved readings remain on this device.", "warning");
      return;
    }
    if (error.code === error.TIMEOUT) {
      connectionElement.textContent = "Waiting for GPS";
      setStatus("GPS timed out waiting for a fix. Move outdoors and keep tracking active.", "warning");
      return;
    }
    setStatus("Unable to read GPS location. Check device location settings.", "error");
  }

  async function startTracking() {
    if (tracking) return;
    if (!consentCheckbox.checked) {
      setStatus("Check the consent box before starting GPS tracking.", "warning");
      return;
    }
    if (!window.isSecureContext) {
      setStatus("GPS requires HTTPS or localhost. Open this page from a secure origin.", "error");
      return;
    }
    if (!navigator.geolocation) {
      setStatus("Geolocation is not supported by this browser or device.", "error");
      return;
    }

    starting = true;
    updateControls();
    connectionElement.textContent = "Requesting location permission";
    setStatus("Allow location access when your browser or device asks. Tracking will begin after permission is granted.");
    try {
      await openDatabase();
      getSharingSessionId();
      storageWriteFailed = false;
      tracking = true;
      updateControls();
      watchId = navigator.geolocation.watchPosition(
        showPosition,
        handlePositionError,
        { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 }
      );
      connectionElement.textContent = "Waiting for GPS fix";
      setStatus("Tracking is active. GPS readings are queued locally and synchronized when the server is reachable.");
    } catch (error) {
      tracking = false;
      connectionElement.textContent = "Not tracking";
      setStatus(error.message, "error");
    } finally {
      starting = false;
      updateControls();
    }
  }

  function stopTracking(updateStatus) {
    if (watchId !== undefined && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
    }
    watchId = undefined;
    tracking = false;
    connectionElement.textContent = "Tracking stopped";
    updateControls();
    if (updateStatus !== false) {
      setStatus("Tracking stopped. Any unsent readings remain queued and will continue synchronizing.");
    }
  }

  consentCheckbox.addEventListener("change", updateControls);
  startButton.addEventListener("click", () => { void startTracking(); });
  stopButton.addEventListener("click", () => stopTracking(true));
  window.addEventListener("online", () => {
    updateNetworkStatus();
    void syncPending(true);
  });
  window.addEventListener("offline", () => {
    updateNetworkStatus();
    syncStatusElement.textContent = "Offline. Saved GPS records are queued on this device.";
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && navigator.onLine) {
      void syncPending(false);
    }
  });
  window.setInterval(() => {
    if (navigator.onLine) void syncPending(false);
  }, 30000);

  updateNetworkStatus();
  updateControls();
  void refreshSyncCounts().then(() => {
    if (navigator.onLine) void syncPending(false);
  });
})();
