(function () {
  const developmentPorts = new Set(["5500", "5501"]);
  const baseUrl = developmentPorts.has(window.location.port)
    ? "http://localhost:8080"
    : window.location.origin;
  const tokenKeys = {
    admin: "adminAuthToken",
    responder: "responderAuthToken"
  };
  const databaseName = "emergency-responder-locator";
  const incidentStoreName = "pendingIncidents";
  let databasePromise;
  let syncPromise;
  let retryTimer;

  async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    let body = options.body;

    if (body !== undefined && !(body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(body);
    }

    const role = options.role || "responder";
    const token = options.auth === false ? null : sessionStorage.getItem(tokenKeys[role]);
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    let response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method: options.method || "GET",
        headers,
        body,
        signal: options.signal
      });
    } catch (cause) {
      const error = new Error("Cannot connect to the server. Check that the backend is running.");
      error.code = "NETWORK_UNAVAILABLE";
      throw error;
    }

    if (response.status === 204) {
      return null;
    }

    const contentType = response.headers.get("content-type") || "";
    let payload;
    try {
      payload = contentType.includes("application/json")
        ? await response.json()
        : await response.text();
    } catch (cause) {
      const error = new Error("The server returned an invalid response.");
      error.code = "INVALID_SERVER_RESPONSE";
      throw error;
    }

    if (!response.ok) {
      const error = new Error(payload && payload.message
        ? payload.message
        : "The request could not be completed.");
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  function openOfflineDatabase() {
    if (!window.indexedDB) {
      return Promise.reject(new Error("This browser does not support offline incident storage."));
    }
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const opening = window.indexedDB.open(databaseName, 1);
        opening.onupgradeneeded = () => {
          const database = opening.result;
          if (!database.objectStoreNames.contains(incidentStoreName)) {
            database.createObjectStore(incidentStoreName, { keyPath: "requestId" });
          }
        };
        opening.onsuccess = () => {
          const database = opening.result;
          database.onversionchange = () => database.close();
          resolve(database);
        };
        opening.onerror = () => reject(opening.error || new Error("Could not open offline storage."));
        opening.onblocked = () => reject(new Error("Offline storage is blocked by another open app tab."));
      }).catch((error) => {
        databasePromise = null;
        throw error;
      });
    }
    return databasePromise;
  }

  async function storeRequest(mode, operation) {
    const database = await openOfflineDatabase();
    return new Promise((resolve, reject) => {
      let result;
      let settled = false;
      const transaction = database.transaction(incidentStoreName, mode);
      const request = operation(transaction.objectStore(incidentStoreName));
      request.onsuccess = () => {
        result = request.result;
      };
      request.onerror = () => {
        if (!settled) {
          settled = true;
          reject(request.error || new Error("Could not access offline incident storage."));
        }
      };
      transaction.oncomplete = () => {
        if (!settled) {
          settled = true;
          resolve(result);
        }
      };
      transaction.onerror = () => {
        if (!settled) {
          settled = true;
          reject(transaction.error || new Error("Offline incident storage failed."));
        }
      };
      transaction.onabort = () => {
        if (!settled) {
          settled = true;
          reject(transaction.error || new Error("Offline incident storage was interrupted."));
        }
      };
    });
  }

  function savePendingIncident(record) {
    return storeRequest("readwrite", (store) => store.put(record));
  }

  function readPendingIncidents() {
    return storeRequest("readonly", (store) => store.getAll());
  }

  function deletePendingIncident(requestId) {
    return storeRequest("readwrite", (store) => store.delete(requestId));
  }

  function shouldRetry(error) {
    return error.code === "NETWORK_UNAVAILABLE"
      || error.code === "INVALID_SERVER_RESPONSE"
      || error.status >= 500;
  }

  function scheduleIncidentRetry() {
    if (retryTimer) return;
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      syncPendingIncidents().catch((error) => {
        console.error("Could not sync offline incidents.", error);
      });
    }, 30000);
  }

  function announceIncidentUpdate() {
    window.dispatchEvent(new CustomEvent("emergency-incidents-updated"));
  }

  function syncPendingIncidents() {
    if (syncPromise) return syncPromise;
    syncPromise = (async () => {
      const records = (await readPendingIncidents())
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
      let synced = 0;

      for (const record of records) {
        if (record.syncState === "NEEDS_ATTENTION") continue;
        try {
          await request("/api/incidents", {
            method: "POST",
            auth: false,
            body: record.payload
          });
        } catch (error) {
          record.syncError = error.message;
          if (shouldRetry(error)) {
            await savePendingIncident(record);
            scheduleIncidentRetry();
            break;
          }
          record.syncState = "NEEDS_ATTENTION";
          await savePendingIncident(record);
          continue;
        }
        await deletePendingIncident(record.requestId);
        synced++;
      }

      if (synced > 0) announceIncidentUpdate();
      const remaining = await readPendingIncidents();
      if (remaining.some((record) => record.syncState !== "NEEDS_ATTENTION")) {
        scheduleIncidentRetry();
      }
      return synced;
    })().finally(() => {
      syncPromise = null;
    });
    return syncPromise;
  }

  function getClientId() {
    let clientId = localStorage.getItem("emergencyClientId");
    if (!clientId) {
      clientId = crypto.randomUUID();
      localStorage.setItem("emergencyClientId", clientId);
    }
    return clientId;
  }

  function toLocalIncident(record) {
    return {
      id: `local-${record.requestId}`,
      requestId: record.requestId,
      clientId: record.payload.clientId,
      category: record.payload.category,
      description: record.payload.description,
      priority: record.payload.priority,
      status: record.syncState === "NEEDS_ATTENTION" ? "NOT_SENT" : "PENDING_SYNC",
      syncState: record.syncState,
      syncError: record.syncError || null,
      createdAt: record.createdAt,
      localOnly: true
    };
  }

  async function createIncident(category, description) {
    const requestId = crypto.randomUUID();
    const payload = {
      clientId: getClientId(),
      category,
      description,
      priority: "NORMAL",
      requestId
    };

    try {
      return await request("/api/incidents", {
        method: "POST",
        auth: false,
        body: payload
      });
    } catch (error) {
      if (!shouldRetry(error)) throw error;
      const record = {
        requestId,
        payload,
        createdAt: new Date().toISOString(),
        syncState: "PENDING_SYNC",
        syncError: error.message
      };
      try {
        await savePendingIncident(record);
      } catch (storageError) {
        throw new Error(
          `The backend is unavailable, and this device could not save the incident offline: ${storageError.message}`
        );
      }
      scheduleIncidentRetry();
      announceIncidentUpdate();
      return toLocalIncident(record);
    }
  }

  async function getIncidentHistory() {
    try {
      await syncPendingIncidents();
    } catch (error) {
      console.error("Could not check the offline incident queue.", error);
    }

    const clientId = getClientId();
    const localRecords = (await readPendingIncidents())
      .filter((record) => record.payload.clientId === clientId)
      .map(toLocalIncident);

    try {
      const remoteRecords = await request(
        `/api/incidents/by-client/${encodeURIComponent(clientId)}`,
        { auth: false }
      );
      return {
        incidents: [...localRecords, ...remoteRecords]
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
        serverAvailable: true
      };
    } catch (error) {
      if (localRecords.length === 0) throw error;
      return { incidents: localRecords, serverAvailable: false };
    }
  }

  async function removePendingIncident(requestId) {
    await deletePendingIncident(requestId);
    announceIncidentUpdate();
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/service-worker.js").catch((error) => {
        console.error("Offline app-shell caching could not be enabled.", error);
      });
    });
  }

  window.addEventListener("online", () => {
    syncPendingIncidents().catch((error) => {
      console.error("Could not sync offline incidents.", error);
    });
  });
  syncPendingIncidents().catch((error) => {
    console.error("Could not check the offline incident queue.", error);
  });

  window.EmergencyApi = {
    request,
    checkBackend: () => request("/api/message", { auth: false }),
    createIncident,
    async reportCall(button, category, description, feedback) {
      button.disabled = true;
      try {
        const incident = await createIncident(category, description);
        feedback.textContent = incident.localOnly
          ? "Saved on this device, but not sent to responders. It will sync when the backend is available. Call 911 directly for immediate emergencies."
          : `Incident #${incident.id} recorded. This does not place a phone call or notify dispatch. Call 911 directly for immediate emergencies.`;
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        feedback.hidden = false;
        button.disabled = false;
      }
    },
    getIncidentHistory,
    getClientId,
    removePendingIncident,
    tokenKey(role) {
      return tokenKeys[role];
    }
  };
})();
