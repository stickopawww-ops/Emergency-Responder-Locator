(function () {
  function redirectToSignIn() {
    if (window.ResponderTracking) window.ResponderTracking.stopForSignOut();
    sessionStorage.removeItem("responderAuthToken");
    localStorage.removeItem("responderTrackingWorkerId");
    window.location.replace("../../Sign-In/Screens/responder-sign-in/sign-in.html");
  }

  function registerOfflineApp() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("../../map-service-worker.js")
        .then((registration) => registration.update())
        .catch((error) => console.error("Offline responder app could not be installed:", error));
    }
  }

  function loadMapLayerConfig() {
    if (window.GINATILAN_MAP_CONFIG) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/map-layer-config.js";
      script.onload = resolve;
      script.onerror = () => reject(new Error("Map layer configuration could not be loaded."));
      document.head.append(script);
    });
  }

  function connectEmergencyAlerts() {
    if (!sessionStorage.getItem("responderAuthToken")) return;
    if (!document.querySelector('link[data-emergency-alerts-style]')) {
      const stylesheet = document.createElement("link");
      stylesheet.rel = "stylesheet";
      stylesheet.href = "/emergency-alerts.css";
      stylesheet.dataset.emergencyAlertsStyle = "true";
      document.head.append(stylesheet);
    }

    const connect = () => window.EmergencyAlerts.connect("responder", {
      onEmergencyAlert: load
    });
    if (window.EmergencyAlerts) {
      connect();
      return;
    }
    if (window.emergencyAlertsScriptLoading) return;
    window.emergencyAlertsScriptLoading = true;
    const script = document.createElement("script");
    script.src = "/emergency-alerts.js";
    script.onload = connect;
    script.onerror = () => {
      console.error("Responder emergency alerts could not be loaded.");
      window.emergencyAlertsScriptLoading = false;
    };
    document.body.append(script);
  }

  function renderIncidents(incidents, target, historyMode) {
    target.replaceChildren();
    const items = historyMode
      ? incidents
      : incidents.filter((incident) => incident.status === "ASSIGNED");
    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      const heading = document.createElement("h2");
      heading.textContent = historyMode ? "No incident history" : "No active calls";
      const description = document.createElement("p");
      description.textContent = historyMode
        ? "Completed responder incidents will appear here."
        : "Dispatch will let you know when you are assigned.";
      empty.append(heading, description);
      target.append(empty);
      return;
    }

    items.forEach((incident) => {
      const card = document.createElement("article");
      card.className = "card";
      const title = document.createElement("h3");
      title.textContent = incident.category;
      const description = document.createElement("p");
      description.textContent = incident.description || "No details provided.";
      const status = document.createElement("span");
      status.className = `badge ${incident.status.toLowerCase()}`;
      status.textContent = incident.status;
      card.append(title, description, status);
      if (incident.latitude != null && incident.longitude != null) {
        const map = document.createElement("a");
        map.href = `https://www.google.com/maps/dir/?api=1&destination=${incident.latitude},${incident.longitude}`;
        map.target = "_blank";
        map.rel = "noopener";
        map.textContent = "Open caller location";
        map.style.cssText = "display:block;margin-top:8px;font-weight:600";
        card.append(map);
      }
      if (!historyMode && incident.status === "ASSIGNED") {
        const resolve = document.createElement("button");
        resolve.type = "button";
        resolve.className = "btn";
        resolve.textContent = "Mark resolved";
        resolve.addEventListener("click", async () => {
          resolve.disabled = true;
          try {
            await window.EmergencyApi.request(`/api/responder/incidents/${incident.id}/resolve`, {
              method: "PATCH"
            });
            await load();
          } catch (error) {
            window.alert(error.message);
            resolve.disabled = false;
          }
        });
        card.append(resolve);
      }
      target.append(card);
    });
  }

  async function load() {
    if (!sessionStorage.getItem("responderAuthToken")) {
      redirectToSignIn();
      return;
    }
    connectEmergencyAlerts();
    registerOfflineApp();
    try {
      let profile;
      try {
        profile = await window.EmergencyApi.request("/api/responder/me");
        localStorage.setItem("responderTrackingProfile", JSON.stringify({
          id: profile.id,
          active: profile.active,
          approvalStatus: profile.approvalStatus,
          fullName: profile.fullName,
          unitName: profile.unitName,
          unitType: profile.unitType,
          baseStation: profile.baseStation,
          availability: profile.availability
        }));
      } catch (error) {
        const cachedProfile = localStorage.getItem("responderTrackingProfile");
        if (!cachedProfile || error.status === 401 || error.status === 403) throw error;
        try {
          profile = JSON.parse(cachedProfile);
        } catch (parseError) {
          localStorage.removeItem("responderTrackingProfile");
          throw new Error("Saved responder profile data is invalid. Reconnect and sign in again.");
        }
        if (!profile.active || profile.approvalStatus !== "APPROVED") throw error;
      }

      if (window.ResponderTracking) {
        await loadMapLayerConfig();
        await window.ResponderTracking.mount(profile);
      }
      let incidents = [];
      try {
        incidents = await window.EmergencyApi.request("/api/responder/incidents");
      } catch (error) {
        if (error.status === 401 || error.status === 403) throw error;
        const main = document.querySelector("main");
        if (main) {
          const offlineMessage = document.createElement("p");
          offlineMessage.className = "tracking-message";
          offlineMessage.textContent = `Incident data is unavailable offline: ${error.message}`;
          main.append(offlineMessage);
        }
      }
      const unit = document.querySelector(".unit");
      if (unit) unit.textContent = `${profile.unitName || profile.unitType} · ${profile.fullName}`;
      document.querySelectorAll(".head .badge").forEach((badge) => {
        const availability = profile.availability || "UNKNOWN";
        badge.textContent = availability.replace("_", " ");
        badge.className = `badge ${availability.toLowerCase()}`;
      });

      const profileValues = {
        profileName: profile.fullName,
        profileUnit: profile.unitName || profile.unitType,
        profileStation: profile.baseStation,
        profilePhone: profile.phone,
        profileApproval: profile.approvalStatus
      };
      Object.entries(profileValues).forEach(([id, value]) => {
        const element = document.getElementById(id);
        if (element) element.textContent = value || "";
      });

      const today = new Date().toDateString();
      const todayCount = incidents.filter((incident) => new Date(incident.createdAt).toDateString() === today).length;
      const stats = document.querySelectorAll(".stat b");
      if (stats[0]) stats[0].textContent = String(todayCount);
      // Average minutes from report to resolved.
      const resolved = incidents.filter((incident) => incident.status === "RESOLVED");
      if (stats[1]) stats[1].textContent = resolved.length
        ? String(Math.round(resolved.reduce((sum, i) => sum + (new Date(i.updatedAt) - new Date(i.createdAt)), 0)
          / resolved.length / 60000))
        : "—";
      if (stats[2]) {
        const minutes = profile.dutySince ? Math.max(0, Math.floor((Date.now() - new Date(profile.dutySince)) / 60000)) : null;
        stats[2].textContent = minutes === null ? "—" : `${Math.floor(minutes / 60)}h ${minutes % 60}min`;
      }

      const historyList = document.getElementById("incidentList");
      if (historyList) {
        renderIncidents(incidents, historyList, true);
      } else {
        const main = document.querySelector("main");
        const placeholders = main.querySelectorAll(".empty");
        placeholders.forEach((placeholder) => placeholder.remove());
        const container = document.getElementById("activeIncidents") || document.createElement("section");
        container.id = "activeIncidents";
        if (!container.isConnected) main.append(container);
        renderIncidents(incidents, container, false);
      }
    } catch (error) {
      window.alert(error.message);
      if (error.status === 401 || error.message === "Authentication is required."
        || error.message === "Session is invalid or expired.") {
        redirectToSignIn();
      }
    }
  }

  async function selectAvailability(status, destination) {
    try {
      await window.EmergencyApi.request("/api/responder/availability", {
        method: "PATCH",
        body: { availability: status }
      });
      window.location.href = destination;
    } catch (error) {
      window.alert(error.message);
    }
  }

  window.ResponderApp = { load, selectAvailability };
})();
