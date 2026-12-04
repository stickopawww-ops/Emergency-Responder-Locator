
let currentFilter = "All";

if (!sessionStorage.getItem("adminAuthToken")) {
  window.location.replace("admin-signin.html");
}

function matchesFilter(responder) {
  if (currentFilter === "All") return true;
  if (currentFilter === "Off") return responder.availability === "OFF_DUTY";
  return responder.availability === currentFilter.toUpperCase();
}

async function render() {
  const list = document.getElementById("teamList");
  list.replaceChildren();

  try {
    const team = await EmergencyApi.request("/api/admin/responders", {
      role: "admin"
    });

    const filtered = team.filter(matchesFilter);

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "empty";

      const heading = document.createElement("h3");
      heading.textContent = "No units";

      const message = document.createElement("p");
      message.textContent = "Nobody matches this filter.";

      empty.append(heading, message);
      list.append(empty);
      return;
    }

    filtered.forEach((responder) => {
      const card = document.createElement("div");
      card.className = "card";

      const heading = document.createElement("h3");
      heading.textContent = responder.unitName || responder.fullName;

      const location = document.createElement("p");
      location.textContent = `${responder.unitType || "Responder"} · ${responder.baseStation || "No base station"}`;

      const badge = document.createElement("span");
      const availability = responder.availability || "OFF_DUTY";
      badge.className = `badge ${availability.toLowerCase()}`;
      badge.textContent = availability.replace("_", " ");
      const accountStatus = document.createElement("span");
      accountStatus.className = `badge ${responder.accountStatus.toLowerCase()}-account`;
      accountStatus.textContent = responder.accountStatus;
      card.append(heading, location, badge, accountStatus);
      const locationButton = document.createElement("button");
      locationButton.type = "button";
      locationButton.className = "location-btn";
      locationButton.textContent = responder.latitude == null || responder.longitude == null
        ? "Set map location"
        : "Update map location";
      locationButton.addEventListener("click", () => editMapLocation(responder));
      card.append(locationButton);
      if (!responder.active) {
        const reactivateButton = document.createElement("button");
        reactivateButton.type = "button";
        reactivateButton.className = "reactivate-btn";
        reactivateButton.textContent = "Reactivate";
        reactivateButton.addEventListener("click", async () => {
          reactivateButton.disabled = true;
          try {
            await EmergencyApi.request(`/api/admin/responders/${responder.id}/reactivate`, {
              method: "PATCH",
              role: "admin"
            });
            await render();
          } catch (error) {
            window.alert(error.message);
            reactivateButton.disabled = false;
          }
        });
        card.append(reactivateButton);
      }
      list.append(card);
    });

  } catch (error) {
    list.textContent = error.message;
  }
}

function filterTeam(status, button) {
  currentFilter = status;

  document.querySelectorAll(".filter").forEach((filter) => {
    filter.classList.remove("active");
  });

  button.classList.add("active");
  render();
}

async function editMapLocation(responder) {
  const currentLocation = responder.latitude == null || responder.longitude == null
    ? ""
    : `${responder.latitude}, ${responder.longitude}`;
  const value = window.prompt(
    "Map coordinates (latitude, longitude). Leave empty to remove the location:",
    currentLocation
  );
  if (value === null) return;

  let latitude = null;
  let longitude = null;
  if (value.trim()) {
    const coordinates = value.split(",").map((coordinate) => coordinate.trim());
    if (coordinates.length !== 2 || coordinates.some((coordinate) => !coordinate)) {
      window.alert("Enter coordinates as latitude, longitude.");
      return;
    }

    [latitude, longitude] = coordinates.map(Number);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      window.alert("Enter valid latitude and longitude values.");
      return;
    }
  }

  try {
    await EmergencyApi.request(`/api/admin/responders/${responder.id}/location`, {
      method: "PATCH",
      role: "admin",
      body: { latitude, longitude }
    });
    await render();
  } catch (error) {
    window.alert(error.message);
  }
}

async function addResponder() {
  const fullName = window.prompt("Responder contact name:");
  if (!fullName) return;

  const unitType = window.prompt("Unit type (for example Fire, Police, Medical):");
  if (!unitType) return;

  const unitName = window.prompt("Unit name:");
  if (!unitName) return;

  const baseStation = window.prompt("Base station:");
  if (!baseStation) return;

  const coordinatesInput = window.prompt(
    "Map coordinates (latitude, longitude; optional):",
    ""
  );
  if (coordinatesInput === null) return;

  let latitude = null;
  let longitude = null;
  if (coordinatesInput.trim()) {
    const coordinates = coordinatesInput.split(",").map((coordinate) => coordinate.trim());
    if (coordinates.length !== 2 || coordinates.some((coordinate) => !coordinate)) {
      window.alert("Enter coordinates as latitude, longitude.");
      return;
    }

    [latitude, longitude] = coordinates.map(Number);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      window.alert("Enter valid latitude and longitude values.");
      return;
    }
  }

  try {
    await EmergencyApi.request("/api/admin/responders", {
      method: "POST",
      role: "admin",
      body: {
        fullName,
        unitType,
        unitName,
        baseStation,
        latitude,
        longitude,
        availability: "OFF_DUTY"
      }
    });

    await render();

  } catch (error) {
    window.alert(error.message);
  }
}

// Load responders when the page opens
render();
