
document.addEventListener("DOMContentLoaded", () => {
  loadFireStations();
});

async function loadFireStations() {
  const stationList = document.getElementById("firestationList");

  if (!stationList) return;

  stationList.textContent = "Loading fire stations...";

  try {
    const stations = await EmergencyApi.request(
      "/api/responders?type=Fire",
      { auth: false }
    );

    if (!Array.isArray(stations)) {
      throw new Error("Invalid responder data received.");
    }

    await OfflineStorage.saveResponders("Fire", stations);

    displayFireStations(stations, "LIVE DATA");

  } catch (error) {
    console.error("Failed to load live fire stations:", error);

    try {
      const savedData = await OfflineStorage.getResponders("Fire");

      if (savedData && Array.isArray(savedData.responders)) {
        displayFireStations(
          savedData.responders,
          "SAVED OFFLINE DATA",
          savedData.savedAt
        );
      } else {
        stationList.textContent =
          "No saved fire station information is available. " +
          "Reconnect to the backend to load responders.";
      }

    } catch (storageError) {
      console.error("Offline storage error:", storageError);

      stationList.textContent =
        "Unable to load fire stations or saved offline information.";
    }
  }
}

function displayFireStations(stations, dataStatus, savedAt = null) {
  const stationList = document.getElementById("firestationList");

  stationList.replaceChildren();

  const information = document.createElement("p");
  information.className = "offline-data-status";
  information.textContent = dataStatus;

  if (savedAt) {
    const lastUpdated = new Date(savedAt).toLocaleString();
    information.textContent += " — Last updated: " + lastUpdated;
  }

  stationList.appendChild(information);

  if (stations.length === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.textContent =
      "No approved fire responders are currently listed.";

    stationList.appendChild(emptyMessage);
    return;
  }

  stations.forEach((station) => {
    const card = document.createElement("div");
    card.className = "firestation-card";

    const iconWrap = document.createElement("div");
    iconWrap.className = "icon-wrap";

    const icon = document.createElement("i");
    icon.className = "fa-solid fa-fire";
    icon.setAttribute("aria-hidden", "true");
    iconWrap.appendChild(icon);

    const cardText = document.createElement("div");
    cardText.className = "card-text";

    const name = document.createElement("h3");
    name.textContent =
      station.unitName || station.fullName || "Fire Station";

    const location = document.createElement("span");
    location.textContent =
      station.baseStation || "Location not provided";

    const statusRow = document.createElement("div");
    statusRow.className = "status-row";

    const status = document.createElement("span");
    const availability = station.availability || "UNKNOWN";

    status.className = "status";

    if (availability === "AVAILABLE") {
      status.classList.add("available");
    } else if (availability === "BUSY") {
      status.classList.add("busy");
    }

    const statusIcon = document.createElement("i");
    statusIcon.className = "fa-solid fa-circle";
    statusIcon.setAttribute("aria-hidden", "true");

    const statusText = document.createTextNode(
      availability.charAt(0) +
      availability.slice(1).toLowerCase()
    );

    status.append(statusIcon, statusText);
    statusRow.appendChild(status);

    cardText.append(name, location, statusRow);

    const callButton = document.createElement("button");
    callButton.className = "call-btn";
    callButton.type = "button";
    callButton.textContent = "Call";

    callButton.addEventListener("click", () => {
      callFireStation(name.textContent);
    });

    card.append(iconWrap, cardText, callButton);
    stationList.appendChild(card);
  });
}

function goBack() {
  window.history.back();
}

function goToPage(page) {
  window.location.href = page;
}

function callFireStation(name) {
  const confirmCall = confirm(
    "Do you want to request assistance from " + name + "?"
  );

  if (confirmCall) {
    alert(
      "This selection does not place a phone call or notify dispatch. " +
      "For immediate emergencies, contact 911 directly."
    );
  }
}
