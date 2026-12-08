
// BACK BUTTON
function goBack() {
  window.history.back();
}

// NAVIGATION
function goToPage(page) {
  window.location.href = page;
}

// CALL POLICE STATION
function callPolice(name) {
  const confirmCall = confirm(
    "Do you want to call " + name + "?"
  );

  if (confirmCall) {
    alert("You selected " + name + ".");
  }
}

// POLICE RESPONDER DATA
const POLICE_CACHE_KEY = "Police";

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    };

    return entities[character];
  });
}

function getPoliceStatus(availability) {
  const value = String(availability ?? "").toLowerCase();

  if (value.includes("available")) {
    return {
      label: "Available",
      className: "available"
    };
  }

  if (value.includes("busy") || value.includes("unavailable")) {
    return {
      label: "Busy",
      className: "busy"
    };
  }

  return {
    label: availability || "Unknown",
    className: "busy"
  };
}

function getPoliceList(data) {
  if (Array.isArray(data)) {
    return data;
  }

  if (Array.isArray(data?.responders)) {
    return data.responders;
  }

  if (Array.isArray(data?.data)) {
    return data.data;
  }

  return [];
}

function displayPoliceStations(stations, source, savedAt) {
  const policeList = document.querySelector(".police-list");

  if (!policeList) {
    console.error("Police list container was not found.");
    return;
  }

  const statusMessage = document.createElement("p");
  statusMessage.className = "police-data-status";
  statusMessage.textContent =
    source === "offline"
      ? "SAVED OFFLINE DATA"
      : "LIVE DATA";

  if (source === "offline" && savedAt) {
    statusMessage.textContent +=
      " — Last saved: " + new Date(savedAt).toLocaleString();
  }

  policeList.innerHTML = "";
  policeList.appendChild(statusMessage);

  if (!stations.length) {
    const message = document.createElement("p");
    message.textContent = "No police stations are currently available.";
    policeList.appendChild(message);
    return;
  }

  stations.forEach((station, index) => {
    const name =
      station.unitName ||
      station.fullName ||
      `Police Station ${index + 1}`;

    const location =
      station.baseStation ||
      station.location ||
      "Location not provided";

    const status = getPoliceStatus(station.availability);

    const distance =
      typeof station.distanceKm === "number"
        ? `${station.distanceKm.toFixed(1)} km`
        : "Distance unavailable";

    const card = document.createElement("div");
    card.className = "police-card";

    card.innerHTML = `
      <div class="icon-wrap">
        <i class="fa-solid fa-shield-halved"
           aria-hidden="true"></i>
      </div>

      <div class="card-text">
        <h3>${escapeHTML(name)}</h3>
        <span>${escapeHTML(location)}</span>

        <div class="status-row">
          <span class="status ${status.className}">
            <i class="fa-solid fa-circle"></i>
            ${escapeHTML(status.label)}
          </span>
          <small>${escapeHTML(distance)}</small>
        </div>
      </div>

      <button class="call-btn" type="button">
        Call
      </button>
    `;

    card.querySelector(".call-btn").addEventListener("click", () => {
      callPolice(name);
    });

    policeList.appendChild(card);
  });
}

// LOAD POLICE DATA
async function loadPoliceStations() {
  try {
    const response = await EmergencyApi.request(
      "/api/responders?type=Police",
      { auth: false }
    );

    const allResponders = getPoliceList(response);

    const policeStations = allResponders.filter(station => {
      const type = String(station.unitType || "").toLowerCase();
      const name = String(station.unitName || "").toLowerCase();

      return type.includes("police") || name.includes("police");
    });

    await OfflineStorage.saveResponders(
      POLICE_CACHE_KEY,
      policeStations
    );

    displayPoliceStations(policeStations, "live");

  } catch (error) {
    console.error("Unable to load live police data:", error);

    try {
      const cachedData = await OfflineStorage.getResponders(
        POLICE_CACHE_KEY
      );

      if (cachedData && Array.isArray(cachedData.responders)) {
        displayPoliceStations(
          cachedData.responders,
          "offline",
          cachedData.savedAt
        );
      } else {
        displayPoliceStations([], "offline");
      }

    } catch (offlineError) {
      console.error("Unable to load saved police data:", offlineError);

      displayPoliceStations([], "offline");
    }
  }
}

// START
document.addEventListener("DOMContentLoaded", loadPoliceStations);
