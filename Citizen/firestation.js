
document.addEventListener("DOMContentLoaded", () => {
  loadFireStations();
});

async function loadFireStations() {
  const stationList = document.getElementById("firestationList");

  if (!stationList) return;

  stationList.textContent = "Loading fire stations...";

  try {
    const stations = (await EmergencyApi.request("/api/responders", { auth: false }))
      .filter((unit) => /fire/i.test(unit.unitType || ""));

    if (!Array.isArray(stations) || stations.length === 0) {
      stationList.textContent =
        "No fire stations are currently available.";
      return;
    }

    stationList.replaceChildren();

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

      status.append(statusIcon, document.createTextNode(
        availability.charAt(0) + availability.slice(1).toLowerCase()
      ));

      statusRow.appendChild(status);

      if (station.distanceKm != null) {
        const distance = document.createElement("small");
        distance.textContent =
          `${Number(station.distanceKm).toFixed(1)} km`;
        statusRow.appendChild(distance);
      }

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

  } catch (error) {
    console.error("Failed to load fire stations:", error);
    stationList.textContent =
      "Unable to load fire stations. Please try again.";
  }
}

function goBack() {
  window.history.back();
}

function goToPage(page) {
  window.location.href = page;
}

function callFireStation(name) {
  const confirmCall = confirm(
    "Do you want to call " + name + "?"
  );

  if (confirmCall) {
    alert(
      "This selection does not place a phone call. " +
      "For immediate emergencies, call 911."
    );
  }
}
