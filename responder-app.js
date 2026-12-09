(function () {
  let loading = false;
  let previousAssignedIds = null;
  let responderLocation = null;
  let latestIncidents = null;

  function incidentDistanceKm(incident) {
    if (!responderLocation || incident.latitude == null || incident.longitude == null) return null;
    const latitude = Number(incident.latitude);
    const longitude = Number(incident.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
      || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;

    const radians = (degrees) => degrees * Math.PI / 180;
    const latitudeDelta = radians(latitude - responderLocation.latitude);
    const longitudeDelta = radians(longitude - responderLocation.longitude);
    const rawHaversine = Math.sin(latitudeDelta / 2) ** 2
      + Math.cos(radians(responderLocation.latitude)) * Math.cos(radians(latitude))
      * Math.sin(longitudeDelta / 2) ** 2;
    const haversine = Math.min(1, Math.max(0, rawHaversine));
    return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
  }

  function renderLocationStatus(message) {
    const status = document.querySelector(".map small");
    if (status) status.textContent = message;
  }

  async function updateResponderLocation() {
    try {
      const fix = await window.EmergencyApi.getResponderLocation();
      const latitude = Number(fix.latitude);
      const longitude = Number(fix.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
        || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        throw new Error("The saved location is invalid.");
      }
      responderLocation = { latitude, longitude };
      renderLocationStatus("Your position is saved. Active calls are sorted by distance.");
      const list = document.getElementById("activeIncidents");
      if (list && latestIncidents) renderIncidents(latestIncidents, list, false);
    } catch (error) {
      responderLocation = null;
      renderLocationStatus("Location unavailable. Active calls remain listed with map links.");
    }
  }

  function redirectToSignIn() {
    sessionStorage.removeItem("responderAuthToken");
    window.location.replace("../../Sign-In/Screens/responder-sign-in/sign-in.html");
  }

  function showDashboardNotice(titleText, descriptionText, role) {
    const main = document.querySelector("main");
    if (!main) return;

    let notice = document.getElementById("dashboardNotice");
    if (!notice) {
      notice = document.createElement("section");
      notice.id = "dashboardNotice";
      notice.className = "empty";
      notice.setAttribute("role", role || "status");
      notice.setAttribute("aria-live", role === "alert" ? "assertive" : "polite");
      const heading = main.querySelector(".head");
      if (heading && heading.nextSibling) {
        main.insertBefore(notice, heading.nextSibling);
      } else {
        main.prepend(notice);
      }
    }

    notice.setAttribute("role", role || "status");
    notice.setAttribute("aria-live", role === "alert" ? "assertive" : "polite");
    notice.replaceChildren();
    const heading = document.createElement("h2");
    heading.textContent = titleText;
    const description = document.createElement("p");
    description.textContent = descriptionText;
    notice.append(heading, description);
    notice.dataset.kind = role === "alert" ? "alert" : "status";
  }

  function clearDashboardNotice(force = false) {
    const notice = document.getElementById("dashboardNotice");
    if (notice && (force || notice.dataset.kind !== "alert")) notice.remove();
  }

  function renderListState(target, headingText, descriptionText) {
    target.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "empty";
    const heading = document.createElement("h2");
    heading.textContent = headingText;
    const description = document.createElement("p");
    description.textContent = descriptionText;
    empty.append(heading, description);
    target.append(empty);
  }

  function addIncidentAction(actions, label, endpoint, method, body) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn";
    button.textContent = label;
    button.addEventListener("click", async () => {
      const buttons = actions.querySelectorAll("button");
      buttons.forEach((action) => {
        action.disabled = true;
      });
      showDashboardNotice("Saving incident update", "Sending the status change to dispatch.");
      try {
        await window.EmergencyApi.request(endpoint, { method, body });
        clearDashboardNotice(true);
        await load();
      } catch (error) {
        showDashboardNotice("Incident update failed", error.message);
        if (error.status === 401 || error.message === "Authentication is required."
          || error.message === "Session is invalid or expired.") {
          redirectToSignIn();
        }
        buttons.forEach((action) => {
          action.disabled = false;
        });
      }
    });
    actions.append(button);
  }

  function renderIncidents(incidents, target, historyMode) {
    target.replaceChildren();
    const items = historyMode
      ? incidents.filter((incident) => incident.status === "RESOLVED")
      : incidents.filter((incident) =>
        ["ASSIGNED", "ACCEPTED", "EN_ROUTE", "ON_SCENE"].includes(incident.status)
      );
    if (!historyMode && responderLocation) {
      items.sort((left, right) => {
        const leftDistance = incidentDistanceKm(left);
        const rightDistance = incidentDistanceKm(right);
        if (leftDistance === null) return rightDistance === null ? 0 : 1;
        if (rightDistance === null) return -1;
        return leftDistance - rightDistance;
      });
    }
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
      status.className = `badge ${incident.status === "RESOLVED" ? "available" : "busy"}`;
      status.textContent = incident.status.replace(/_/g, " ");
      card.append(title, description, status);
      if (incident.createdAt) {
        const reported = new Date(incident.createdAt);
        if (!Number.isNaN(reported.getTime())) {
          const timestamp = document.createElement("p");
          timestamp.textContent = `Reported: ${reported.toLocaleString()}`;
          card.append(timestamp);
        }
      }

      if (incident.latitude != null && incident.longitude != null) {
        const location = document.createElement("p");
        const distance = incidentDistanceKm(incident);
        const distanceText = distance === null ? "" : ` · ${distance.toFixed(1)} km away`;
        location.textContent = `Citizen location: ${incident.latitude}, ${incident.longitude}${distanceText}`;
        const mapLink = document.createElement("a");
        mapLink.className = "btn";
        mapLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          `${incident.latitude},${incident.longitude}`
        )}`;
        mapLink.target = "_blank";
        mapLink.rel = "noopener noreferrer";
        mapLink.textContent = "Open location in maps";
        card.append(location, mapLink);
      } else {
        const location = document.createElement("p");
        location.textContent = "Citizen location was not provided.";
        card.append(location);
      }

      if (!historyMode) {
        const actions = document.createElement("div");
        actions.className = "row";
        const endpoint = `/api/responder/incidents/${incident.id}`;
        if (incident.status === "ASSIGNED") {
          addIncidentAction(actions, "Accept", `${endpoint}/accept`, "POST");
          addIncidentAction(actions, "Decline", `${endpoint}/decline`, "POST");
        } else if (incident.status === "ACCEPTED") {
          addIncidentAction(actions, "Mark en route", `${endpoint}/status`, "PATCH", {
            status: "EN_ROUTE"
          });
        } else if (incident.status === "EN_ROUTE") {
          addIncidentAction(actions, "Mark on scene", `${endpoint}/status`, "PATCH", {
            status: "ON_SCENE"
          });
        } else if (incident.status === "ON_SCENE") {
          addIncidentAction(actions, "Mark resolved", `${endpoint}/status`, "PATCH", {
            status: "RESOLVED"
          });
        }
        if (actions.childElementCount) card.append(actions);
      }
      target.append(card);
    });
  }

  async function load(options = {}) {
    if (!sessionStorage.getItem("responderAuthToken")) {
      redirectToSignIn();
      return null;
    }
    if (loading) return null;

    loading = true;
    const dashboard = Boolean(document.querySelector(".tabs"));
    const historyList = document.getElementById("incidentList");
    const profileMessage = document.getElementById("profileMessage");
    if (dashboard && !options.background && previousAssignedIds === null) {
      showDashboardNotice("Loading today's calls", "Refreshing your responder dashboard.");
    }
    if (historyList && !options.background) {
      renderListState(historyList, "Loading history", "Fetching completed incidents.");
    }
    if (profileMessage && !options.background) {
      profileMessage.textContent = "Loading profile...";
    }

    try {
      const [profile, incidents] = await Promise.all([
        window.EmergencyApi.request("/api/responder/me"),
        window.EmergencyApi.request("/api/responder/incidents")
      ]);
      latestIncidents = incidents;
      const unit = document.querySelector(".unit");
      if (unit) unit.textContent = `${profile.unitName || profile.unitType} · ${profile.fullName}`;
      document.querySelectorAll(".head .badge").forEach((badge) => {
        badge.textContent = profile.availability.replace("_", " ");
        badge.className = `badge ${profile.availability.toLowerCase()}`;
      });

      const profileValues = {
        profileName: profile.fullName,
        profileAgencyId: profile.agencyId,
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
      if (stats[1]) stats[1].textContent = "—";
      if (stats[2]) stats[2].textContent = "—";

      if (historyList) {
        renderIncidents(incidents, historyList, true);
      } else if (dashboard) {
        const assigned = incidents.filter((incident) =>
          ["ASSIGNED", "ACCEPTED", "EN_ROUTE", "ON_SCENE"].includes(incident.status)
        );
        const awaitingResponse = assigned.filter((incident) => incident.status === "ASSIGNED");
        const assignedIds = assigned.map((incident) => String(incident.id));
        if (previousAssignedIds === null && awaitingResponse.length) {
          showDashboardNotice(
            "New assignment",
            `You have ${awaitingResponse.length} incident${awaitingResponse.length === 1 ? "" : "s"} awaiting your response.`,
            "alert"
          );
        } else if (previousAssignedIds !== null) {
          const newAssignments = awaitingResponse.filter(
            (incident) => !previousAssignedIds.includes(String(incident.id))
          );
          if (newAssignments.length) {
            showDashboardNotice(
              "New assignment",
              `${newAssignments.length} new incident${newAssignments.length === 1 ? "" : "s"} assigned.`,
              "alert"
            );
          } else {
            clearDashboardNotice();
          }
        } else {
          clearDashboardNotice();
        }
        previousAssignedIds = assignedIds;

        const main = document.querySelector("main");
        const placeholders = main.querySelectorAll(".empty:not(#dashboardNotice)");
        placeholders.forEach((placeholder) => placeholder.remove());
        const container = document.getElementById("activeIncidents") || document.createElement("section");
        container.id = "activeIncidents";
        if (!container.isConnected) main.append(container);
        renderIncidents(incidents, container, false);
      }
      if (profileMessage) profileMessage.textContent = "";
      return profile;
    } catch (error) {
      if (dashboard) {
        showDashboardNotice("Could not refresh calls", error.message);
      } else if (historyList) {
        renderListState(historyList, "History could not be loaded", error.message);
      } else if (profileMessage) {
        profileMessage.textContent = `Profile could not be loaded: ${error.message}`;
      } else {
        window.alert(error.message);
      }
      if (error.status === 401 || error.message === "Authentication is required."
        || error.message === "Session is invalid or expired.") {
        redirectToSignIn();
      }
      return null;
    } finally {
      loading = false;
    }
  }

  async function selectAvailability(status, destination) {
    const buttons = document.querySelectorAll(".tabs .tab");
    buttons.forEach((button) => {
      button.disabled = true;
    });
    showDashboardNotice("Saving availability", "Updating your status.");
    try {
      await window.EmergencyApi.request("/api/responder/availability", {
        method: "PATCH",
        body: { availability: status }
      });
      window.location.href = destination;
    } catch (error) {
      showDashboardNotice("Availability was not updated", error.message);
    } finally {
      buttons.forEach((button) => {
        button.disabled = false;
      });
    }
  }

  window.ResponderApp = { load, selectAvailability };

  if (document.querySelector(".tabs")) {
    updateResponderLocation();
    window.setInterval(updateResponderLocation, 5 * 60 * 1000);
    window.setInterval(() => {
      if (!document.hidden) load({ background: true });
    }, 15000);
  }
})();
