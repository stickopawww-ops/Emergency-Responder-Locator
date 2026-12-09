(function () {
  const configuredBaseUrl = document.querySelector('meta[name="api-base-url"]')?.content.trim();
  const baseUrl = (
    window.EMERGENCY_API_BASE_URL ||
    configuredBaseUrl ||
    `${window.location.protocol}//${window.location.hostname}:8080`
  ).replace(/\/+$/, "");
  const tokenKeys = {
    admin: "adminAuthToken",
    responder: "responderAuthToken"
  };
  const OUTBOX_DB_NAME = "emergency-alert-outbox";
  const OUTBOX_DB_VERSION = 1;
  const OUTBOX_STORE_NAME = "alerts";
  const OUTBOX_RETRY_MAX_MS = 5 * 60 * 1000;
  let outboxDatabasePromise;
  let flushingOutbox = false;
  let outboxRetryCount = 0;
  let outboxRetryTimer;

  function createUuid() {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
    if (typeof crypto.getRandomValues !== "function") {
      throw new Error("Secure random IDs are unavailable in this browser.");
    }
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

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
    } catch (error) {
      const networkError = new Error("Cannot connect to the server. Check that the backend is running.");
      networkError.code = "NETWORK_UNAVAILABLE";
      throw networkError;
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
    return payload;
  }

  function getClientId() {
    let clientId = localStorage.getItem("emergencyClientId");
    if (!clientId) {
      clientId = createUuid();
      localStorage.setItem("emergencyClientId", clientId);
    }
    return clientId;
  }

  function getCurrentPosition() {
    if (!navigator.geolocation) return Promise.resolve(null);
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (position) => resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude
        }),
        () => resolve(null),
        { enableHighAccuracy: true, maximumAge: 30000, timeout: 5000 }
      );
    });
  }

  function openOutboxDatabase() {
    if (outboxDatabasePromise) return outboxDatabasePromise;
    outboxDatabasePromise = new Promise((resolve, reject) => {
      const openRequest = indexedDB.open(OUTBOX_DB_NAME, OUTBOX_DB_VERSION);
      openRequest.onupgradeneeded = () => {
        openRequest.result.createObjectStore(OUTBOX_STORE_NAME, { keyPath: "requestId" });
      };
      openRequest.onsuccess = () => {
        const database = openRequest.result;
        database.onversionchange = () => database.close();
        resolve(database);
      };
      openRequest.onerror = () => {
        outboxDatabasePromise = null;
        reject(openRequest.error || new Error("Unable to open the emergency alert outbox."));
      };
    });
    return outboxDatabasePromise;
  }

  function transactionResult(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(
        transaction.error || new Error("An emergency alert outbox operation failed.")
      );
      transaction.onabort = () => reject(
        transaction.error || new Error("An emergency alert outbox operation was aborted.")
      );
    });
  }

  async function queueIncident(payload) {
    const database = await openOutboxDatabase();
    const transaction = database.transaction(OUTBOX_STORE_NAME, "readwrite");
    const completed = transactionResult(transaction);
    transaction.objectStore(OUTBOX_STORE_NAME).put({
      requestId: payload.requestId,
      queuedAt: Date.now(),
      payload
    });
    await completed;
    void refreshOutboxNotice();
  }

  async function getQueuedIncidents() {
    const database = await openOutboxDatabase();
    const transaction = database.transaction(OUTBOX_STORE_NAME, "readonly");
    const completed = transactionResult(transaction);
    const request = transaction.objectStore(OUTBOX_STORE_NAME).getAll();
    const records = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(
        request.error || new Error("Unable to read saved emergency alerts.")
      );
    });
    await completed;
    return records.sort((first, second) => first.queuedAt - second.queuedAt);
  }

  async function removeQueuedIncident(requestId) {
    const database = await openOutboxDatabase();
    const transaction = database.transaction(OUTBOX_STORE_NAME, "readwrite");
    const completed = transactionResult(transaction);
    transaction.objectStore(OUTBOX_STORE_NAME).delete(requestId);
    await completed;
  }

  async function flushOutbox() {
    if (flushingOutbox || !navigator.onLine || !("indexedDB" in window)) return;
    window.clearTimeout(outboxRetryTimer);
    outboxRetryTimer = undefined;
    flushingOutbox = true;
    let retryableFailure = false;
    try {
      const queuedIncidents = await getQueuedIncidents();
      for (const queued of queuedIncidents) {
        try {
          const incident = await request("/api/incidents", {
            method: "POST",
            auth: false,
            body: queued.payload
          });
          await removeQueuedIncident(queued.requestId);
          outboxRetryCount = 0;
          window.dispatchEvent(new CustomEvent("emergency-alert-delivered", {
            detail: { requestId: queued.requestId, incident }
          }));
        } catch (error) {
          if (error.code === "NETWORK_UNAVAILABLE" || error.status >= 500) {
            retryableFailure = true;
          } else {
            console.error(`Saved emergency alert ${queued.requestId} was not delivered:`, error);
          }
          break;
        }
      }
    } catch (error) {
      console.error("Saved emergency alerts could not be checked:", error);
    } finally {
      flushingOutbox = false;
      void refreshOutboxNotice();
      if (retryableFailure && navigator.onLine) {
        outboxRetryCount += 1;
        const delay = Math.min(OUTBOX_RETRY_MAX_MS, 1000 * (2 ** Math.min(outboxRetryCount - 1, 8)));
        outboxRetryTimer = window.setTimeout(flushOutbox, delay);
      }
    }
  }

  async function refreshOutboxNotice() {
    if (!("indexedDB" in window)) return;
    try {
      const queuedIncidents = await getQueuedIncidents();
      const update = () => {
        let notice = document.getElementById("emergency-outbox-status");
        if (!queuedIncidents.length) {
          if (notice) notice.remove();
          return;
        }
        if (!document.querySelector("[data-emergency-alerts-style]")) {
          const stylesheet = document.createElement("link");
          stylesheet.rel = "stylesheet";
          stylesheet.href = "/emergency-alerts.css";
          stylesheet.dataset.emergencyAlertsStyle = "true";
          document.head.append(stylesheet);
        }
        if (!notice) {
          notice = document.createElement("p");
          notice.id = "emergency-outbox-status";
          notice.className = "emergency-outbox-status";
          notice.setAttribute("role", "status");
          document.body.append(notice);
        }
        const count = queuedIncidents.length;
        notice.textContent = `${count} emergency alert${count === 1 ? "" : "s"} saved on this device and NOT delivered to dispatch. They retry when this app is open and online.`;
      };
      if (document.body) update();
      else document.addEventListener("DOMContentLoaded", update, { once: true });
    } catch (error) {
      console.error("The emergency alert outbox status could not be updated:", error);
    }
  }

  async function createIncident(category, description) {
    const canQueueOffline = "indexedDB" in window;
    if (!canQueueOffline && !navigator.onLine) {
      throw new Error("This browser cannot save an emergency alert for offline delivery.");
    }
    const requestId = createUuid();
    const position = await getCurrentPosition();
    const payload = {
      clientId: getClientId(),
      requestId,
      requesterName: "Citizen",
      category,
      description,
      priority: "NORMAL",
      latitude: position && position.latitude,
      longitude: position && position.longitude
    };

    if (!navigator.onLine) {
      await queueIncident(payload);
      return { queued: true, requestId };
    }
    try {
      return await request("/api/incidents", {
        method: "POST",
        auth: false,
        body: payload
      });
    } catch (error) {
      if (error.code !== "NETWORK_UNAVAILABLE") throw error;
      if (!canQueueOffline) throw error;
      await queueIncident(payload);
      return { queued: true, requestId };
    }
  }

  function websocketUrl() {
    const url = new URL(`${baseUrl}/ws/emergency-alerts`);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return url.toString();
  }

  window.EmergencyApi = {
    request,
    createIncident,
    async reportCall(button, category, description, feedback) {
      button.disabled = true;
      try {
        const incident = await this.createIncident(category, description);
        feedback.textContent = incident.queued
          ? "Alert saved on this device; it has NOT been delivered to dispatch. It will retry when this app is online. Call 911 directly for immediate emergencies."
          : `Emergency alert #${incident.id} saved by the dispatch server. This does not confirm that a dispatcher has seen it; a responder is notified after assignment. Call 911 directly for immediate emergencies.`;
      } catch (error) {
        feedback.textContent = error.message;
      } finally {
        feedback.hidden = false;
        button.disabled = false;
      }
    },
    getClientId,
    flushOutbox,
    websocketUrl,
    tokenKey(role) {
      return tokenKeys[role];
    }
  };

  window.addEventListener("online", flushOutbox);
  window.addEventListener("load", flushOutbox, { once: true });
  void refreshOutboxNotice();
  void flushOutbox();
})();
