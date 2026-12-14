
let currentFilter = "All";
let locationPickerMap;
let locationPickerMarker;
let locationResponder;
let selectedLocation;
let locationWasCleared = false;
let locationChanged = false;

const locationDialog = document.getElementById("locationDialog");
const locationMapElement = document.getElementById("locationPickerMap");
const locationCoordinatesElement = document.getElementById("locationPickerCoordinates");
const locationSaveButton = document.getElementById("locationSaveButton");
const locationClearButton = document.getElementById("locationClearButton");

if (!sessionStorage.getItem("adminAuthToken")) {
  window.location.replace("../Sign-In/Screens/responder-sign-in/sign-in.html");
}

function matchesFilter(responder) {
  if (currentFilter === "All") return true;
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
      const availability = responder.availability || "BUSY";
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
  if (!window.L || !window.GINATILAN_MAP_CONFIG || !locationDialog) {
    window.alert("The map location picker could not be loaded.");
    return;
  }

  locationResponder = responder;
  selectedLocation = responder.latitude == null || responder.longitude == null
    ? null
    : { latitude: Number(responder.latitude), longitude: Number(responder.longitude) };
  locationWasCleared = false;
  locationChanged = false;
  locationClearButton.disabled = selectedLocation == null;
  locationSaveButton.disabled = true;
  initializeLocationPicker();
  updateLocationPickerSelection();
  locationDialog.showModal();
  window.requestAnimationFrame(() => locationPickerMap.invalidateSize());
}

function updateLocationPickerSelection() {
  if (selectedLocation) {
    const point = [selectedLocation.latitude, selectedLocation.longitude];
    if (locationPickerMarker) locationPickerMarker.setLatLng(point);
    else locationPickerMarker = L.marker(point).addTo(locationPickerMap);
    locationCoordinatesElement.textContent =
      `Selected base location: ${selectedLocation.latitude.toFixed(6)}, ${selectedLocation.longitude.toFixed(6)}`;
    locationPickerMap.setView(point, Math.max(locationPickerMap.getZoom(), 16));
  } else {
    if (locationPickerMarker) {
      locationPickerMap.removeLayer(locationPickerMarker);
      locationPickerMarker = null;
    }
    locationCoordinatesElement.textContent = locationWasCleared
      ? "The responder location will be removed."
      : "Click the map to select a location.";
  }
}

function initializeLocationPicker() {
  if (locationPickerMap) return;
  locationPickerMap = L.map(locationMapElement, {
    scrollWheelZoom: false,
    minZoom: 10,
    maxZoom: 18
  }).setView([9.5699, 123.3124], 13);
  const onlineLayer = L.tileLayer(window.GINATILAN_MAP_CONFIG.openStreetMapTileUrl, {
    minZoom: 10,
    maxZoom: 18,
    maxNativeZoom: 19,
    attribution: window.GINATILAN_MAP_CONFIG.openStreetMapAttribution
  });
  const offlineLayer = L.tileLayer(window.GINATILAN_MAP_CONFIG.offlineStreetTileUrl, {
    minZoom: 9,
    maxZoom: 18,
    maxNativeZoom: 16,
    attribution: window.GINATILAN_MAP_CONFIG.offlineStreetAttribution
  });
  const satelliteLayer = L.tileLayer(window.GINATILAN_MAP_CONFIG.satelliteTileUrl, {
    minZoom: 10,
    maxZoom: 18,
    crossOrigin: true,
    attribution: window.GINATILAN_MAP_CONFIG.satelliteAttribution
  });
  const streetMapLayer = L.layerGroup();
  let activeStreetTileLayer = null;
  let currentBaseLayer = null;
  const setStreetTileLayer = (layer) => {
    if (activeStreetTileLayer === layer) return;
    if (activeStreetTileLayer && streetMapLayer.hasLayer(activeStreetTileLayer)) {
      streetMapLayer.removeLayer(activeStreetTileLayer);
    }
    activeStreetTileLayer = layer;
    streetMapLayer.addLayer(layer);
  };
  const activateBaseLayer = (layer) => {
    if (currentBaseLayer && locationPickerMap.hasLayer(currentBaseLayer)) {
      locationPickerMap.removeLayer(currentBaseLayer);
    }
    currentBaseLayer = layer;
    layer.addTo(locationPickerMap);
  };
  const selectStreetMap = () => {
    setStreetTileLayer(navigator.onLine ? onlineLayer : offlineLayer);
    activateBaseLayer(streetMapLayer);
  };
  onlineLayer.on("tileerror", () => {
    if (navigator.onLine && currentBaseLayer === streetMapLayer &&
        activeStreetTileLayer === onlineLayer) {
      setStreetTileLayer(offlineLayer);
    }
  });
  satelliteLayer.on("tileerror", () => {
    if (!navigator.onLine) {
      setStreetTileLayer(offlineLayer);
      activateBaseLayer(streetMapLayer);
    }
  });
  window.addEventListener("online", selectStreetMap);
  window.addEventListener("offline", selectStreetMap);
  selectStreetMap();
  L.control.layers({
    "Street Map": streetMapLayer,
    "Satellite Map": satelliteLayer
  }, null, { collapsed: false }).addTo(locationPickerMap);
  locationPickerMap.on("baselayerchange", (event) => {
    currentBaseLayer = event.layer;
  });
  if (window.MapMobileLayout) window.MapMobileLayout.attach(locationPickerMap, locationMapElement);
  locationPickerMap.on("click", (event) => {
    selectedLocation = {
      latitude: event.latlng.lat,
      longitude: event.latlng.lng
    };
    locationWasCleared = false;
    locationChanged = true;
    locationClearButton.disabled = false;
    locationSaveButton.disabled = false;
    updateLocationPickerSelection();
  });
  locationClearButton.addEventListener("click", () => {
    selectedLocation = null;
    locationWasCleared = true;
    locationChanged = true;
    locationClearButton.disabled = true;
    locationSaveButton.disabled = false;
    updateLocationPickerSelection();
  });
  document.getElementById("locationCancelButton").addEventListener("click", () => {
    locationDialog.close();
  });
  locationDialog.addEventListener("click", (event) => {
    if (event.target === locationDialog) locationDialog.close();
  });
  locationSaveButton.addEventListener("click", saveMapLocation);
}

async function saveMapLocation() {
  if (!locationResponder || !locationChanged || (!selectedLocation && !locationWasCleared)) return;
  locationSaveButton.disabled = true;
  try {
    await EmergencyApi.request(`/api/admin/responders/${locationResponder.id}/location`, {
      method: "PATCH",
      role: "admin",
      body: {
        latitude: selectedLocation ? selectedLocation.latitude : null,
        longitude: selectedLocation ? selectedLocation.longitude : null
      }
    });
    locationDialog.close();
    await render();
  } catch (error) {
    window.alert(error.message);
    locationSaveButton.disabled = false;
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
        availability: "BUSY"
      }
    });

    await render();

  } catch (error) {
    window.alert(error.message);
  }
}

// Load responders when the page opens
render();
