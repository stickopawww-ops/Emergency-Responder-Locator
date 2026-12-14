(function () {
  const baseUrl = "http://localhost:8080";
  const tokenKeys = {
    admin: "adminAuthToken",
    responder: "responderAuthToken"
  };

  // Offline support: last-seen data is kept on the device; responder status changes are queued.
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
  const queueable = /^\/api\/responder\/(availability|incidents\/\d+\/resolve)$/;
  function forget() {
    Object.keys(localStorage).filter((k) => k.startsWith("cache:")).forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem("savedResponderToken");
    localStorage.removeItem("pendingWrites");
  }
  // Keep the responder signed in after the app is closed, so it still opens without a connection.
  const live = sessionStorage.getItem(tokenKeys.responder);
  const saved = localStorage.getItem("savedResponderToken");
  if (live) localStorage.setItem("savedResponderToken", live);
  else if (saved) sessionStorage.setItem(tokenKeys.responder, saved);

  function applyLocally(path, body) {
    const me = read("cache:responder:/api/responder/me");
    const list = read("cache:responder:/api/responder/incidents");
    if (path.endsWith("/availability") && me) {
      write("cache:responder:/api/responder/me", { ...me, ...body });
    } else if (list) {
      const id = Number(path.split("/")[4]);
      write("cache:responder:/api/responder/incidents",
        list.map((i) => i.id === id ? { ...i, status: "RESOLVED", updatedAt: new Date().toISOString() } : i));
    }
  }

  async function flushWrites() {
    let item;
    while ((item = (read("pendingWrites") || [])[0])) {
      const token = sessionStorage.getItem(tokenKeys.responder);
      if (!token) return;
      try {
        const response = await fetch(`${baseUrl}${item.path}`, { method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: item.body ? JSON.stringify(item.body) : undefined });
        if (response.status >= 500) return;
      } catch { return; }
      write("pendingWrites", (read("pendingWrites") || []).slice(1));
    }
  }
  addEventListener("online", flushWrites);
  flushWrites();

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

    const method = options.method || "GET";
    const cacheKey = `cache:${role}:${path}`;
    const cacheable = method === "GET" && (token || path === "/api/responders");
    if (cacheable) await flushWrites();

    let response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method: options.method || "GET",
        headers,
        body,
        signal: options.signal
      });
    } catch (error) {
      if (cacheable && read(cacheKey) !== null) return read(cacheKey);
      if (queueable.test(path)) {
        write("pendingWrites", [...(read("pendingWrites") || []), { path, body: options.body }]);
        applyLocally(path, options.body);
        return null;
      }
      throw new Error("No connection. This action needs the server; try again when you are online.");
    }

    if (response.status === 204) {
      if (path.endsWith("/logout")) forget();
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
      if (response.status === 401 && token) forget();
      throw error;
    }
    if (path.endsWith("/logout")) forget();
    if (cacheable) write(cacheKey, payload);
    return payload;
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
})();
