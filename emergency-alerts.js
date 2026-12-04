(() => {
  let role;
  let socket;
  let activeToken;
  let reconnectTimer;
  let reconnectAttempts = 0;
  let callbacks = {};
  let root;
  let statusElement;
  let card;
  let currentAlert;
  const alertQueue = [];
  const queuedIds = new Set();
  const acknowledgedIds = new Set();

  function ensureUi() {
    if (root) return;
    root = document.createElement("div");
    root.className = "emergency-alerts-root";
    root.setAttribute("aria-live", "assertive");
    root.setAttribute("aria-relevant", "additions text");
    statusElement = document.createElement("p");
    statusElement.className = "emergency-alerts-connection";
    statusElement.setAttribute("role", "status");
    statusElement.hidden = true;
    root.append(statusElement);
    document.body.append(root);
  }

  function setConnectionStatus(message) {
    ensureUi();
    statusElement.textContent = message;
    statusElement.hidden = !message;
  }

  function validCoordinates(incident) {
    const latitude = Number(incident.latitude);
    const longitude = Number(incident.longitude);
    if (incident.latitude == null || incident.longitude == null ||
        !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return null;
    }
    return { latitude, longitude };
  }

  function createDetail(label, value) {
    const detail = document.createElement("div");
    detail.className = "emergency-alert-detail";
    const heading = document.createElement("span");
    heading.textContent = label;
    const content = document.createElement("strong");
    content.textContent = value;
    detail.append(heading, content);
    return detail;
  }

  function showNextAlert() {
    ensureUi();
    if (currentAlert || !alertQueue.length) return;
    currentAlert = alertQueue.shift();
    card = document.createElement("section");
    card.className = "emergency-alert-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "false");
    card.setAttribute("aria-labelledby", "emergency-alert-title");

    const header = document.createElement("header");
    header.className = "emergency-alert-header";
    const title = document.createElement("h2");
    title.id = "emergency-alert-title";
    title.textContent = `Emergency alert #${currentAlert.id}`;
    const category = document.createElement("span");
    category.textContent = currentAlert.category || "Emergency";
    header.append(title, category);

    const message = document.createElement("p");
    message.className = "emergency-alert-message";
    message.textContent = currentAlert.description || "No additional message provided.";

    const details = document.createElement("div");
    details.className = "emergency-alert-details";
    details.append(createDetail("Name", currentAlert.requesterName || "Citizen"));
    const coordinates = validCoordinates(currentAlert);
    details.append(createDetail("GPS", coordinates
      ? `${coordinates.latitude.toFixed(6)}, ${coordinates.longitude.toFixed(6)}`
      : "Not available"));
    details.append(createDetail("Location", currentAlert.locationDescription || "Not provided"));
    details.append(createDetail("Date and time", currentAlert.createdAt
      ? new Date(currentAlert.createdAt).toLocaleString()
      : "Not available"));

    const feedback = document.createElement("p");
    feedback.className = "emergency-alert-feedback";
    feedback.setAttribute("role", "status");
    feedback.hidden = true;

    const actions = document.createElement("div");
    actions.className = "emergency-alert-actions";
    const viewLocation = document.createElement("button");
    viewLocation.type = "button";
    viewLocation.className = "emergency-alert-view";
    viewLocation.textContent = "View Location";
    viewLocation.disabled = !coordinates;
    viewLocation.addEventListener("click", () => {
      if (!coordinates) return;
      const path = role === "admin" ? "/Admin(Responder)/map.html" : "/Citizen/nearest.html";
      const destination = new URL(path, window.location.origin);
      destination.searchParams.set("lat", String(coordinates.latitude));
      destination.searchParams.set("lng", String(coordinates.longitude));
      destination.searchParams.set("incidentId", String(currentAlert.id));
      window.location.assign(destination.toString());
    });

    const acknowledge = document.createElement("button");
    acknowledge.type = "button";
    acknowledge.className = "emergency-alert-acknowledge";
    acknowledge.textContent = "Acknowledge Alert";
    acknowledge.addEventListener("click", async () => {
      const alert = currentAlert;
      const alertCard = card;
      if (!alert || !alertCard) return;
      acknowledge.disabled = true;
      feedback.hidden = false;
      feedback.textContent = "Saving acknowledgement…";
      try {
        await window.EmergencyApi.request(
          `/api/incidents/${encodeURIComponent(alert.id)}/acknowledge`,
          { method: "POST", role }
        );
        acknowledgedIds.add(String(alert.id));
        queuedIds.delete(String(alert.id));
        if (currentAlert && String(currentAlert.id) === String(alert.id)) {
          currentAlert = null;
          alertCard.remove();
          card = null;
        }
        feedback.hidden = true;
        showNextAlert();
      } catch (error) {
        feedback.textContent = `Could not acknowledge this alert: ${error.message}`;
        acknowledge.disabled = false;
      }
    });
    actions.append(viewLocation, acknowledge);
    card.append(header, message, details, feedback, actions);
    root.append(card);
    acknowledge.focus({ preventScroll: true });
  }

  function present(incident) {
    if (!incident || incident.id == null) return;
    const id = String(incident.id);
    if (queuedIds.has(id) || acknowledgedIds.has(id)) return;
    queuedIds.add(id);
    alertQueue.push(incident);
    showNextAlert();
  }

  function acknowledgeFromServer(incident) {
    if (!incident || incident.id == null) return;
    const id = String(incident.id);
    acknowledgedIds.add(id);
    queuedIds.delete(id);
    const index = alertQueue.findIndex((alert) => String(alert.id) === id);
    if (index >= 0) alertQueue.splice(index, 1);
    if (currentAlert && String(currentAlert.id) === id) {
      currentAlert = null;
      card.remove();
      card = null;
      showNextAlert();
    }
  }

  function handleMessage(event) {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch (error) {
      console.error("The emergency alert service sent an invalid message.", error);
      return;
    }
    if (message.type === "ready") {
      reconnectAttempts = 0;
      setConnectionStatus("");
      return;
    }
    if (message.type === "emergency-alert") {
      present(message.incident);
      if (callbacks.onEmergencyAlert) callbacks.onEmergencyAlert(message.incident);
      return;
    }
    if (message.type === "incident-updated") {
      if (callbacks.onIncidentUpdated) callbacks.onIncidentUpdated(message.incident);
      return;
    }
    if (message.type === "incident-acknowledged") {
      acknowledgeFromServer(message.incident);
    }
  }

  function scheduleReconnect() {
    if (!role || reconnectTimer) return;
    const delay = Math.min(30000, 1000 * (2 ** Math.min(reconnectAttempts, 5)));
    reconnectAttempts += 1;
    setConnectionStatus("Live alerts disconnected. Reconnecting…");
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connect(role, callbacks);
    }, delay);
  }

  function connect(nextRole, nextCallbacks = {}) {
    const tokenKey = window.EmergencyApi.tokenKey(nextRole);
    const token = sessionStorage.getItem(tokenKey);
    role = nextRole;
    callbacks = nextCallbacks;
    if (!token) {
      setConnectionStatus("Sign in to receive live emergency alerts.");
      return;
    }
    if (socket && activeToken === token &&
        (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN)) {
      return;
    }
    if (reconnectTimer) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (socket) socket.close();
    activeToken = token;
    setConnectionStatus("Connecting to live emergency alerts…");
    try {
      const connection = new WebSocket(window.EmergencyApi.websocketUrl());
      socket = connection;
      connection.addEventListener("open", () => {
        if (connection.readyState !== WebSocket.OPEN) return;
        connection.send(JSON.stringify({ type: "authenticate", token }));
      });
      connection.addEventListener("message", handleMessage);
      connection.addEventListener("close", (event) => {
        if (socket !== connection) return;
        socket = null;
        if (event.code === 1008) {
          setConnectionStatus("Live alerts require a valid sign-in. Please sign in again.");
          return;
        }
        scheduleReconnect();
      });
      connection.addEventListener("error", () => {
        if (socket === connection) {
          setConnectionStatus("Live alerts connection interrupted. Reconnecting…");
        }
      });
    } catch (error) {
      console.error("The emergency alert WebSocket could not be opened.", error);
      scheduleReconnect();
    }
  }

  window.EmergencyAlerts = { connect };
})();
