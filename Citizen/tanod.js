
// BACK BUTTON
function goBack() {
  window.history.back();
}

// NAVIGATION
function goToPage(page) {
  window.location.href = page;
}

// CALL TANOD
function callTanod(name) {
  const confirmCall = confirm("Do you want to call " + name + "?");

  if (confirmCall) {
    alert("You selected " + name + ".");
  }
}

// TANOD OFFLINE CACHE
const TANOD_CACHE_KEY = "Tanod";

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

// CHECK TANOD AVAILABILITY
function getTanodStatus(availability) {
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

// EXTRACT RESPONDER RECORDS
function getTanodList(data) {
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

// DISPLAY TANOD CARDS
function displayTanodStations(stations, source, savedAt) {
  const tanodList = document.querySelector(".tanod-list");

  if (!tanodList) {
    console.error("Tanod list container was not found.");
    return;
  }

  tanodList.innerHTML = "";

  const statusMessage = document.createElement("p");
  statusMessage.className = "tanod-data-status";

  statusMessage.textContent =
    source === "offline"
      ? "SAVED OFFLINE DATA"
      : "LIVE DATA";

  if (source === "offline" && savedAt) {
    statusMessage.textContent +=
      " — Last saved: " + new Date(savedAt).toLocaleString();
  }

  tanodList.appendChild(statusMessage);

  if (!stations.length) {
    const message = document.createElement("p");
    message.textContent = "No Barangay Tanod records are currently available.";
    tanodList.appendChild(message);
    return;
  }

  stations.forEach((station, index) => {
    const name =
      station.unitName ||
      station.fullName ||
      `Barangay Tanod ${index + 1}`;

    const location =
      station.baseStation ||
      station.location ||
      "Location not provided";

    const status = getTanodStatus(station.availability);

    const distance =
      typeof station.distanceKm === "number"
        ? `${station.distanceKm.toFixed(1)} km`
        : "Distance unavailable";

    const card = document.createElement("div");
    card.className = "tanod-card";

    card.innerHTML = `
      <div class="icon-wrap">
        <i class="fa-solid fa-user-shield" aria-hidden="true"></i>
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

      <button class="call-btn" type="button">Call</button>
    `;

    card.querySelector(".call-btn").addEventListener("click", () => {
      callTanod(name);
    });

    tanodList.appendChild(card);
  });
}

// LOAD TANOD DATA
async function loadTanodStations() {
  try {
    const response = await EmergencyApi.request(
      "/api/responders",
      { auth: false }
    );

    const allResponders = getTanodList(response);

    const tanodStations = allResponders.filter(station => {
      const type = String(station.unitType || "").toLowerCase();
      const name = String(station.unitName || "").toLowerCase();

      return (
        type.includes("tanod") ||
        name.includes("tanod") ||
        type.includes("barangay")
      );
    });

    await OfflineStorage.saveResponders(
      TANOD_CACHE_KEY,
      tanodStations
    );

    displayTanodStations(tanodStations, "live");

  } catch (error) {
    console.error("Unable to load live Tanod data:", error);

    try {
      const cachedData = await OfflineStorage.getResponders(
        TANOD_CACHE_KEY
      );

      if (cachedData && Array.isArray(cachedData.responders)) {
        displayTanodStations(
          cachedData.responders,
          "offline",
          cachedData.savedAt
        );
      } else {
        displayTanodStations([], "offline");
      }

    } catch (offlineError) {
      console.error("Unable to load saved Tanod data:", offlineError);

      displayTanodStations([], "offline");
    }
  }
}

// START
document.addEventListener("DOMContentLoaded", loadTanodStations);
