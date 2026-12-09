(function () {
  const baseUrl = "http://localhost:8080";
  const tokenKeys = {
    admin: "adminAuthToken",
    responder: "responderAuthToken"
  };
  const offlineDatabaseName = "cebu-responder-offline";
  let offlineDatabase;
  let responderBanner;
  let syncingQueue = false;
  let networkUnavailable = false;
  let storageError = "";
  let syncMessage = "";

  function emit(name, detail = {}) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }

  function openOfflineDatabase() {
    if (!window.indexedDB) {
      return Promise.reject(new Error("IndexedDB is unavailable in this browser."));
    }
    if (!offlineDatabase) {
      offlineDatabase = new Promise((resolve, reject) => {
        const opening = window.indexedDB.open(offlineDatabaseName, 1);
        opening.onupgradeneeded = () => {
          const database = opening.result;
          if (!database.objectStoreNames.contains("cache")) {
            database.createObjectStore("cache", { keyPath: "key" });
          }
          if (!database.objectStoreNames.contains("queue")) {
            database.createObjectStore("queue", { keyPath: "id", autoIncrement: true });
          }
        };
        opening.onsuccess = () => resolve(opening.result);
        opening.onerror = () => reject(opening.error || new Error("Could not open offline storage."));
      });
    }
    return offlineDatabase;
  }

  async function storeRequest(storeName, mode, action) {
    const database = await openOfflineDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      let request;
      try {
        request = action(transaction.objectStore(storeName));
      } catch (error) {
        reject(error);
        return;
      }
      let result;
      request.onsuccess = () => {
        result = request.result;
      };
      request.onerror = () => reject(request.error || new Error("Offline storage request failed."));
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error || new Error("Offline storage transaction failed."));
      transaction.onabort = () => reject(transaction.error || new Error("Offline storage transaction failed."));
    });
  }

  async function getCachedValue(key) {
    const entry = await storeRequest("cache", "readonly", (store) => store.get(key));
    return entry ? entry.value : undefined;
  }

  async function saveCachedValue(key, value) {
    const result = await storeRequest("cache", "readwrite", (store) => store.put({
      key,
      value,
      updatedAt: new Date().toISOString()
    }));
    storageError = "";
    return result;
  }

  function getQueuedChanges() {
    return storeRequest("queue", "readonly", (store) => store.getAll())
      .then((items) => items.sort((left, right) => left.id - right.id));
  }

  function enqueueChange(item) {
    return storeRequest("queue", "readwrite", (store) => store.add(item));
  }

  function removeQueuedChange(id) {
    return storeRequest("queue", "readwrite", (store) => store.delete(id));
  }

  async function updateQueuedChange(id, failure) {
    const database = await openOfflineDatabase();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction("queue", "readwrite");
      const store = transaction.objectStore("queue");
      const reading = store.get(id);
      reading.onsuccess = () => {
        if (reading.result) {
          reading.result.failure = failure;
          store.put(reading.result);
        }
      };
      reading.onerror = () => reject(reading.error);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error || new Error("Could not update the sync queue."));
    });
  }

  function isResponderCachePath(path, method) {
    return method === "GET" && (
      path === "/api/responder/me" || path === "/api/responder/incidents"
    );
  }

  function isQueueableChange(path, method) {
    return (
      method === "PATCH" && (
        path === "/api/responder/availability" ||
        /^\/api\/responder\/incidents\/\d+\/status$/.test(path)
      )
    ) || (
      method === "POST" && /^\/api\/responder\/incidents\/\d+\/(accept|decline)$/.test(path)
    );
  }

  async function cacheServerResponse(path, payload) {
    if (!isResponderCachePath(path, "GET")) return;
    await saveCachedValue(path, payload);
  }

  async function updateCachedIncidents(path, payload, body) {
    const incidents = await getCachedValue("/api/responder/incidents");
    if (!Array.isArray(incidents)) return;
    const idMatch = path.match(/^\/api\/responder\/incidents\/(\d+)\//);
    if (!idMatch) return;
    const incidentId = Number(idMatch[1]);
    const index = incidents.findIndex((incident) => incident.id === incidentId);
    if (path.endsWith("/decline") || (payload && payload.status === "OPEN" && payload.assignedResponderId == null)) {
      if (index >= 0) incidents.splice(index, 1);
    } else if (payload && payload.id != null) {
      if (index >= 0) incidents[index] = payload;
      else incidents.push(payload);
    } else if (index >= 0 && body && body.status) {
      incidents[index] = { ...incidents[index], status: body.status };
    } else if (index >= 0 && path.endsWith("/accept")) {
      incidents[index] = { ...incidents[index], status: "ACCEPTED" };
    }
    await saveCachedValue("/api/responder/incidents", incidents);
  }

  async function updateOfflineCache(path, method, body, payload) {
    if (path === "/api/responder/me" && method === "PATCH" && payload) {
      await saveCachedValue("/api/responder/me", payload);
      return;
    }
    if (path === "/api/responder/availability" && method === "PATCH") {
      if (payload && typeof payload === "object") {
        await saveCachedValue("/api/responder/me", payload);
        return;
      }
      const profile = await getCachedValue("/api/responder/me");
      if (profile) {
        profile.availability = body.availability;
        await saveCachedValue("/api/responder/me", profile);
      }
      return;
    }
    if (path.startsWith("/api/responder/incidents/")) {
      await updateCachedIncidents(path, payload, body);
    }
  }

  function handleStorageError(error) {
    storageError = error instanceof Error ? error.message : String(error);
    emit("emergency-storage-error", { message: storageError });
    refreshResponderBanner();
  }

  async function queueOfflineChange(path, method, body) {
    let id;
    try {
      id = await enqueueChange({
        path,
        method,
        body: body === undefined ? null : body,
        createdAt: new Date().toISOString(),
        failure: null
      });
    } catch (error) {
      handleStorageError(error);
      throw new Error(`Could not save this change for later sync: ${error.message}`);
    }

    try {
      await updateOfflineCache(path, method, body, null);
    } catch (error) {
      handleStorageError(error);
    }
    emit("emergency-queue-change", { id });
    await refreshResponderBanner();
    return { queued: true, queueId: id };
  }

  function responderPage() {
    const path = decodeURIComponent(window.location.pathname).toLowerCase();
    return path.includes("/sign-in/screens/") || path.includes("responder today");
  }

  function registerResponderPwa() {
    const apiScript = [...document.scripts].find((script) => script.src.endsWith("/api-client.js"));
    if (!apiScript) return;
    const appRoot = new URL("./", apiScript.src);
    const manifest = document.createElement("link");
    manifest.rel = "manifest";
    manifest.href = new URL("manifest.webmanifest", appRoot).href;
    document.head.append(manifest);

    if (responderPage() && "serviceWorker" in navigator && window.location.protocol !== "file:") {
      navigator.serviceWorker.register(new URL("service-worker.js", appRoot))
        .catch((error) => console.error("Responder offline support could not start:", error));
    }
  }

  async function refreshResponderBanner() {
    if (!responderBanner) return;
    let queued = [];
    try {
      queued = await getQueuedChanges();
    } catch (error) {
      storageError = error instanceof Error ? error.message : String(error);
    }
    const failed = queued.find((item) => item.failure);
    const offline = !navigator.onLine || networkUnavailable;
    if (!offline && !queued.length && !storageError) {
      responderBanner.hidden = true;
      return;
    }
    responderBanner.hidden = false;
    const message = responderBanner.querySelector(".offline-message");
    if (storageError) {
      message.textContent = `Offline storage issue: ${storageError}`;
    } else if (failed) {
      message.textContent = `Sync paused: ${failed.failure.message}. Pending changes were kept.`;
    } else if (offline && queued.length) {
      message.textContent = `Offline — showing saved data. ${queued.length} change${queued.length === 1 ? "" : "s"} queued for sync.`;
    } else if (offline) {
      message.textContent = "Offline — showing the last saved responder data.";
    } else if (syncingQueue) {
      message.textContent = `Syncing ${queued.length} pending change${queued.length === 1 ? "" : "s"}…`;
    } else if (syncMessage) {
      message.textContent = syncMessage;
    } else {
      message.textContent = `${queued.length} change${queued.length === 1 ? "" : "s"} waiting to sync.`;
    }
    const retry = responderBanner.querySelector(".offline-retry");
    retry.hidden = offline || !queued.length || syncingQueue;
  }

  function setupResponderOfflineUi() {
    if (!responderPage() || !document.body) return;
    const style = document.createElement("style");
    style.textContent = `
      #responderOfflineBanner{position:fixed;top:0;left:0;right:0;z-index:1000;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;background:#1d2a44;color:#fff;font:600 13px/1.35 system-ui,sans-serif}
      #responderOfflineBanner[hidden]{display:none}
      #responderOfflineBanner .offline-retry{border:1px solid #fff;border-radius:6px;padding:6px 10px;background:transparent;color:#fff;font:inherit;white-space:nowrap}
      #responderOfflineBanner .offline-retry[hidden]{display:none}
    `;
    document.head.append(style);
    responderBanner = document.createElement("div");
    responderBanner.id = "responderOfflineBanner";
    responderBanner.setAttribute("role", "status");
    responderBanner.setAttribute("aria-live", "polite");
    const message = document.createElement("span");
    message.className = "offline-message";
    const retry = document.createElement("button");
    retry.className = "offline-retry";
    retry.type = "button";
    retry.textContent = "Sync now";
    retry.addEventListener("click", syncQueuedChanges);
    responderBanner.append(message, retry);
    document.body.prepend(responderBanner);
    window.addEventListener("online", () => {
      networkUnavailable = false;
      refreshResponderBanner();
      syncQueuedChanges();
    });
    window.addEventListener("offline", refreshResponderBanner);
    window.addEventListener("emergency-queue-change", refreshResponderBanner);
    window.addEventListener("emergency-sync-error", (event) => {
      syncMessage = event.detail.message;
      refreshResponderBanner();
    });
    window.addEventListener("emergency-storage-error", refreshResponderBanner);
    refreshResponderBanner();
    if (navigator.onLine) window.setTimeout(syncQueuedChanges, 0);
  }

  async function syncQueuedChanges() {
    if (syncingQueue || !navigator.onLine) return;
    syncingQueue = true;
    try {
      const queued = await getQueuedChanges();
      if (!queued.length) {
        syncMessage = "";
        return;
      }
      const token = sessionStorage.getItem(tokenKeys.responder);
      if (!token) {
        syncMessage = "Sign in to sync pending responder changes.";
        emit("emergency-sync-error", { message: syncMessage });
        return;
      }

      await refreshResponderBanner();
      for (const item of queued) {
        let response;
        try {
          const headers = new Headers({ Authorization: `Bearer ${token}` });
          let body;
          if (item.body !== null) {
            headers.set("Content-Type", "application/json");
            body = JSON.stringify(item.body);
          }
          response = await fetch(`${baseUrl}${item.path}`, {
            method: item.method,
            headers,
            body
          });
          networkUnavailable = false;
        } catch (error) {
          networkUnavailable = true;
          const failure = { status: null, message: "Could not connect to the server." };
          await updateQueuedChange(item.id, failure);
          syncMessage = failure.message;
          emit("emergency-sync-error", failure);
          return;
        }

        let payload = null;
        try {
          if (response.status !== 204) {
            const contentType = response.headers.get("content-type") || "";
            payload = contentType.includes("application/json")
              ? await response.json()
              : await response.text();
          }
        } catch (error) {
          const failure = { status: response.status, message: "The server returned an invalid response." };
          await updateQueuedChange(item.id, failure);
          syncMessage = failure.message;
          emit("emergency-sync-error", failure);
          return;
        }
        if (!response.ok) {
          const failure = {
            status: response.status,
            message: payload && payload.message ? payload.message : "The request could not be completed."
          };
          await updateQueuedChange(item.id, failure);
          syncMessage = failure.message;
          emit("emergency-sync-error", failure);
          return;
        }
        await updateOfflineCache(item.path, item.method, item.body, payload);
        await removeQueuedChange(item.id);
        syncMessage = "";
        emit("emergency-queue-change", { id: item.id, synced: true });
      }
    } catch (error) {
      if (error instanceof DOMException || error instanceof Error) handleStorageError(error);
      syncMessage = error instanceof Error ? error.message : String(error);
      emit("emergency-sync-error", { message: syncMessage });
    } finally {
      syncingQueue = false;
      await refreshResponderBanner();
    }
  }

  async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    let body = options.body;
    const method = options.method || "GET";
    const cacheable = isResponderCachePath(path, method);
    const queueable = isQueueableChange(path, method);

    if (body !== undefined && !(body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(body);
    }

    const role = options.role || "responder";
    const token = options.auth === false ? null : sessionStorage.getItem(tokenKeys[role]);
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    if (!navigator.onLine) {
      networkUnavailable = true;
      if (cacheable) {
        try {
          const cached = await getCachedValue(path);
          if (cached !== undefined) {
            refreshResponderBanner();
            return cached;
          }
        } catch (error) {
          handleStorageError(error);
        }
      }
      if (queueable) return queueOfflineChange(path, method, options.body);
      refreshResponderBanner();
      throw new Error("Cannot connect to the server. Check that the backend is running.");
    }

    let response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body
      });
    } catch (error) {
      networkUnavailable = true;
      if (cacheable) {
        try {
          const cached = await getCachedValue(path);
          if (cached !== undefined) {
            refreshResponderBanner();
            return cached;
          }
        } catch (storageFailure) {
          handleStorageError(storageFailure);
        }
      }
      if (queueable) return queueOfflineChange(path, method, options.body);
      refreshResponderBanner();
      throw new Error("Cannot connect to the server. Check that the backend is running.");
    }

    networkUnavailable = false;
    if (response.status === 204) {
      if (method !== "GET") {
        try {
          await updateOfflineCache(path, method, options.body, null);
        } catch (error) {
          handleStorageError(error);
        }
      }
      refreshResponderBanner();
      return null;
    }

    const contentType = response.headers.get("content-type") || "";
    let payload;
    try {
      payload = contentType.includes("application/json")
        ? await response.json()
        : await response.text();
    } catch (error) {
      throw new Error("The server returned an invalid response.");
    }

    if (!response.ok) {
      const error = new Error(payload && payload.message
        ? payload.message
        : "The request could not be completed.");
      error.status = response.status;
      throw error;
    }
    if (cacheable) {
      try {
        await cacheServerResponse(path, payload);
      } catch (error) {
        handleStorageError(error);
      }
    } else if (method !== "GET") {
      try {
        await updateOfflineCache(path, method, options.body, payload);
      } catch (error) {
        handleStorageError(error);
      }
    }
    refreshResponderBanner();
    return payload;
  }

  async function getResponderLocation() {
    function readLastFix() {
      return getCachedValue("responder-location");
    }

    try {
      if (!navigator.geolocation) throw new Error("Location services are unavailable.");
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          maximumAge: 60000,
          timeout: 10000
        });
      });
      const fix = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        capturedAt: new Date(position.timestamp).toISOString()
      };
      try {
        await saveCachedValue("responder-location", fix);
      } catch (storageFailure) {
        handleStorageError(storageFailure);
      }
      return fix;
    } catch (error) {
      try {
        const cached = await readLastFix();
        if (cached) return cached;
      } catch (storageFailure) {
        handleStorageError(storageFailure);
      }
      const message = error && error.message
        ? error.message
        : "Location access was denied or timed out.";
      throw new Error(`Responder location unavailable: ${message}`);
    }
  }

  function getClientId() {
    let clientId = localStorage.getItem("emergencyClientId");
    if (!clientId) {
      clientId = crypto.randomUUID();
      localStorage.setItem("emergencyClientId", clientId);
    }
    return clientId;
  }

  window.EmergencyApi = {
    request,
    getResponderLocation,
    syncQueuedChanges,
    createIncident(category, description) {
      return request("/api/incidents", {
        method: "POST",
        auth: false,
        body: {
          clientId: getClientId(),
          category,
          description,
          priority: "NORMAL"
        }
      });
    },
    async reportCall(button, category, description, feedback) {
      button.disabled = true;
      try {
        const incident = await this.createIncident(category, description);
        feedback.textContent = `Incident #${incident.id} recorded. This does not place a phone call or notify dispatch. Call 911 directly for immediate emergencies.`;
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        feedback.hidden = false;
        button.disabled = false;
      }
    },
    getClientId,
    tokenKey(role) {
      return tokenKeys[role];
    }
  };

  if (responderPage()) registerResponderPwa();
  setupResponderOfflineUi();
})();
