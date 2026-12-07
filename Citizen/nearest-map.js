(() => {
  const categoryColors = {
    ambulance: "#18a68c",
    fire: "#e58a34",
    tanod: "#8984dc",
    police: "#426cba"
  };
  const icons = {
    ambulance: "fa-truck-medical",
    fire: "fa-fire",
    tanod: "fa-user-shield",
    police: "fa-shield-halved"
  };

  let map;
  let responderLayer;
  let responderMarkers = new Map();
  let responders = [];
  let responderOrder = new Map();
  let mapBounds;
  let listElement;
  let feedbackElement;
  let callFeedbackElement;
  let locationStatusElement;
  let locationLayer;
  let alertLocationLayer;
  let streetLayer;
  let satelliteLayer;
  let hybridLayer;
  let currentBaseLayer;
  let layerNoticeElement;
  let centerControlButton;
  let userPosition;
  let watchId;
  let locationPermissionDenied = false;
  let selectedId;

  function categoryOf(responder) {
    const text = `${responder.unitType || ""} ${responder.unitName || ""}`.toLowerCase();
    if (/ambulance|medical/.test(text)) return "ambulance";
    if (/fire/.test(text)) return "fire";
    if (/tanod|barangay/.test(text)) return "tanod";
    if (/police/.test(text)) return "police";
    return null;
  }

  function reportCall(button, responder, categoryOverride) {
    const categoryNames = {
      ambulance: "Medical",
      fire: "Fire",
      tanod: "Barangay Tanod",
      police: "Police"
    };
    const category = categoryOverride || categoryNames[categoryOf(responder)];
    if (!category || !callFeedbackElement) {
      console.error("The emergency request could not be connected to this responder.");
      return;
    }
    const name = responder.unitName || responder.fullName || "responder";
    window.EmergencyApi.reportCall(
      button,
      category,
      `Citizen requested ${name}.`,
      callFeedbackElement
    );
  }

  function setFeedback(message) {
    if (!feedbackElement) return;
    feedbackElement.textContent = message;
    feedbackElement.hidden = !message;
  }

  function setLocationStatus(message) {
    if (!locationStatusElement) return;
    locationStatusElement.textContent = message;
    locationStatusElement.hidden = !message;
  }

  function setLayerNotice(message) {
    if (!layerNoticeElement) return;
    layerNoticeElement.textContent = message;
    layerNoticeElement.hidden = !message;
  }

  function savedBaseLayer() {
    try {
      const saved = localStorage.getItem(window.GINATILAN_MAP_CONFIG.baseLayerStorageKey);
      return ["street", "satellite", "hybrid"].includes(saved) ? saved : "street";
    } catch (error) {
      console.warn("The map layer preference could not be read:", error);
      return "street";
    }
  }

  function saveBaseLayer(mode) {
    try {
      localStorage.setItem(window.GINATILAN_MAP_CONFIG.baseLayerStorageKey, mode);
    } catch (error) {
      console.warn("The map layer preference could not be saved:", error);
    }
  }

  function returnToStreet(message) {
    if (!currentBaseLayer) return;
    if (currentBaseLayer !== streetLayer) {
      map.removeLayer(currentBaseLayer);
      currentBaseLayer = streetLayer;
      map.addLayer(streetLayer);
    }
    setLayerNotice(message);
  }

  function handleSatelliteTileError() {
    if (!currentBaseLayer || currentBaseLayer === streetLayer) return;
    returnToStreet(navigator.onLine
      ? "Satellite imagery unavailable. Switched to the offline street map."
      : "Satellite not available offline.");
  }

  function addMapSizeControl(mapElement) {
    let displayState = "normal";
    let maximizeButton;
    let minimizeButton;
    let restoreButton;
    const control = L.control({ position: "topright" });

    function invalidateMapSize() {
      window.requestAnimationFrame(() => map.invalidateSize());
      window.setTimeout(() => map.invalidateSize(), 250);
    }

    function setDisplayState(nextState) {
      displayState = nextState;
      mapElement.classList.toggle("map-is-maximized", nextState === "maximized");
      mapElement.classList.toggle("map-is-minimized", nextState === "minimized");
      document.body.classList.toggle("map-size-panel-open", nextState !== "normal");
      document.body.classList.toggle("map-size-panel-maximized", nextState === "maximized");
      maximizeButton.hidden = nextState === "maximized";
      minimizeButton.hidden = nextState !== "maximized";
      restoreButton.hidden = nextState === "normal";
      invalidateMapSize();
    }

    control.onAdd = () => {
      const container = L.DomUtil.create("div", "leaflet-bar map-size-control");
      const createButton = (label, text, action) => {
        const button = L.DomUtil.create("button", "map-size-button", container);
        button.type = "button";
        button.textContent = text;
        button.setAttribute("aria-label", label);
        button.title = label;
        button.addEventListener("click", action);
        return button;
      };

      maximizeButton = createButton("Maximize map", "⛶", () => setDisplayState("maximized"));
      minimizeButton = createButton("Minimize map", "−", () => setDisplayState("minimized"));
      restoreButton = createButton("Restore map size", "↙", () => setDisplayState("normal"));
      minimizeButton.hidden = true;
      restoreButton.hidden = true;
      L.DomEvent.disableClickPropagation(container);
      L.DomEvent.disableScrollPropagation(container);
      return container;
    };

    control.addTo(map);
    mapElement.addEventListener("transitionend", (event) => {
      if (event.target === mapElement) map.invalidateSize();
    });
    window.addEventListener("resize", () => {
      if (displayState !== "normal") invalidateMapSize();
    });
    window.addEventListener("orientationchange", invalidateMapSize);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", invalidateMapSize);
    }
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && displayState !== "normal") setDisplayState("normal");
    });
  }

  function haversineDistanceKm(from, to) {
    const radians = (degrees) => degrees * Math.PI / 180;
    const latitudeDelta = radians(to.latitude - from.latitude);
    const longitudeDelta = radians(to.longitude - from.longitude);
    const fromLatitude = radians(from.latitude);
    const toLatitude = radians(to.latitude);
    const haversine = Math.sin(latitudeDelta / 2) ** 2 +
      Math.cos(fromLatitude) * Math.cos(toLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;
    const boundedHaversine = Math.min(1, Math.max(0, haversine));
    return 6371.0088 * 2 * Math.atan2(
      Math.sqrt(boundedHaversine),
      Math.sqrt(1 - boundedHaversine)
    );
  }

  function responderCoordinates(responder) {
    if (responder.latitude == null || responder.longitude == null) return null;
    const latitude = Number(responder.latitude);
    const longitude = Number(responder.longitude);
    if (!mapBounds || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        !mapBounds.contains([latitude, longitude])) {
      return null;
    }
    return { latitude, longitude };
  }

  function formatDistance(distanceKm) {
    return distanceKm < 1
      ? `${Math.round(distanceKm * 1000)} m away`
      : `${distanceKm.toFixed(1)} km away`;
  }

  function updateDistancesAndOrder() {
    const sortedResponders = responders.map((responder) => {
      const coordinates = responderCoordinates(responder);
      return {
        ...responder,
        distanceKm: userPosition && coordinates
          ? haversineDistanceKm(userPosition, coordinates)
          : null
      };
    });

    if (userPosition) {
      sortedResponders.sort((first, second) => {
        if (first.distanceKm == null) return second.distanceKm == null ? 0 : 1;
        if (second.distanceKm == null) return -1;
        const distanceDifference = first.distanceKm - second.distanceKm;
        return distanceDifference ||
          responderOrder.get(String(first.id)) - responderOrder.get(String(second.id));
      });
    } else {
      sortedResponders.sort((first, second) =>
        responderOrder.get(String(first.id)) - responderOrder.get(String(second.id))
      );
    }

    if (!listElement) return;
    const cards = new Map(
      Array.from(listElement.querySelectorAll("[data-responder-id]"))
        .map((card) => [card.dataset.responderId, card])
    );
    sortedResponders.forEach((responder) => {
      const card = cards.get(String(responder.id));
      if (!card) return;

      let distance = card.querySelector(".distance");
      if (!distance && responder.distanceKm != null) {
        const statusRow = card.querySelector(".status-row");
        if (statusRow) {
          distance = document.createElement("small");
          distance.className = "distance";
          statusRow.append(distance);
        }
      }
      if (distance) {
        distance.textContent = responder.distanceKm == null
          ? ""
          : formatDistance(responder.distanceKm);
        distance.hidden = responder.distanceKm == null;
      }
      listElement.append(card);
    });
  }

  function centerOnUser() {
    if (!userPosition) {
      setLocationStatus(locationPermissionDenied
        ? "Location access is blocked. Enable it in browser settings."
        : "Waiting for a GPS location fix...");
      return;
    }
    map.setView(
      [userPosition.latitude, userPosition.longitude],
      Math.min(16, Math.max(map.getZoom(), 14)),
      { animate: false }
    );
  }

  function handleLocationError(error) {
    if (error.code === error.PERMISSION_DENIED) {
      locationPermissionDenied = true;
      userPosition = null;
      if (locationLayer) locationLayer.clearLayers();
      updateDistancesAndOrder();
      setLocationStatus("Location permission denied. Enable it in browser settings to show your position.");
      return;
    }

    const hasLastKnownPosition = userPosition !== undefined && userPosition !== null;
    if (error.code === error.POSITION_UNAVAILABLE) {
      setLocationStatus(hasLastKnownPosition
        ? "GPS signal unavailable. Showing your last known location."
        : "GPS signal unavailable. Move to an area with a clearer view of the sky.");
    } else if (error.code === error.TIMEOUT) {
      setLocationStatus(hasLastKnownPosition
        ? "GPS update timed out. Showing your last known location."
        : "Waiting for GPS signal. Try moving outdoors.");
    } else {
      console.error("Unable to read the device location:", error);
      setLocationStatus("Unable to determine your location.");
    }
  }

  function startLocationTracking() {
    if (!navigator.geolocation) {
      setLocationStatus("Live location is not available in this browser.");
      if (centerControlButton) centerControlButton.disabled = true;
      return;
    }

    setLocationStatus("Getting your GPS location...");
    watchId = navigator.geolocation.watchPosition(
      (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          setLocationStatus("The GPS returned an invalid location.");
          return;
        }

        locationPermissionDenied = false;
        userPosition = { latitude, longitude };
        const latLng = [latitude, longitude];
        locationLayer.clearLayers();
        if (Number.isFinite(position.coords.accuracy) && position.coords.accuracy > 0) {
          L.circle(latLng, {
            pane: "markerPane",
            radius: position.coords.accuracy,
            color: "#2563eb",
            fillColor: "#3b82f6",
            fillOpacity: 0.12,
            weight: 1
          }).addTo(locationLayer);
        }
        L.circleMarker(latLng, {
          pane: "markerPane",
          color: "#ffffff",
          fillColor: "#2563eb",
          fillOpacity: 1,
          radius: 7,
          weight: 3
        })
          .bindTooltip("Your current location")
          .addTo(locationLayer);
        updateDistancesAndOrder();
        setLocationStatus("");
      },
      handleLocationError,
      {
        enableHighAccuracy: true,
        maximumAge: 10000,
        timeout: 20000
      }
    );
  }

  async function loadGeoJson(path) {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`Unable to load map data (${response.status}): ${path}`);
    }
    return response.json();
  }

  function addBarangayLabels(feature, layer) {
    const label = document.createElement("span");
    label.textContent = feature.properties.name;
    L.tooltip({
      permanent: true,
      direction: "center",
      className: "map-brgy-label",
      pane: "labelPane"
    })
      .setLatLng(layer.getBounds().getCenter())
      .setContent(label)
      .addTo(map);
  }

  function restoreMarkerStyle(id) {
    const marker = responderMarkers.get(id);
    const responder = responders.find((item) => String(item.id) === id);
    if (!marker || !responder) return;
    const category = categoryOf(responder);
    marker.setStyle({
      color: "#ffffff",
      fillColor: categoryColors[category] || "#14124f",
      radius: 6,
      weight: 2
    });
  }

  function selectResponder(id) {
    const marker = responderMarkers.get(id);
    if (!marker) {
      setFeedback("This responder has no map location. Set coordinates in Admin > Team.");
      return;
    }

    if (selectedId) restoreMarkerStyle(selectedId);
    selectedId = id;
    marker.setStyle({
      color: "#14124f",
      fillColor: "#ffffff",
      radius: 9,
      weight: 3
    });
    map.setView(marker.getLatLng(), Math.max(map.getZoom(), 14), { animate: false });

    if (listElement) {
      listElement.querySelectorAll(".map-selected-card").forEach((card) => {
        card.classList.remove("map-selected-card");
      });
      const card = Array.from(listElement.querySelectorAll("[data-responder-id]"))
        .find((element) => element.dataset.responderId === id);
      if (card) card.classList.add("map-selected-card");
    }
    setFeedback("");
  }

  function setResponders(nextResponders) {
    responders = nextResponders;
    responderOrder = new Map(
      responders.map((responder, index) => [String(responder.id), index])
    );
    selectedId = null;
    if (!map || !responderLayer) return;

    responderLayer.clearLayers();
    responderMarkers = new Map();
    if (listElement) {
      listElement.querySelectorAll(".map-selected-card").forEach((card) => {
        card.classList.remove("map-selected-card");
      });
    }

    let withoutLocation = 0;
    responders.forEach((responder) => {
      const coordinates = responderCoordinates(responder);
      if (!coordinates) {
        withoutLocation += 1;
        return;
      }

      const id = String(responder.id);
      const category = categoryOf(responder);
      const marker = L.circleMarker([coordinates.latitude, coordinates.longitude], {
        pane: "markerPane",
        color: "#ffffff",
        fillColor: categoryColors[category] || "#14124f",
        fillOpacity: 1,
        radius: 6,
        weight: 2
      }).bindTooltip(responder.unitName || responder.fullName || "Responder");
      marker.on("click", () => selectResponder(id));
      responderLayer.addLayer(marker);
      responderMarkers.set(id, marker);
    });
    updateDistancesAndOrder();

    if (responders.length && withoutLocation === responders.length) {
      setFeedback("Set responder coordinates in Admin > Team to show map markers.");
    } else if (withoutLocation) {
      setFeedback(`${withoutLocation} responder location(s) are not set or outside Ginatilan.`);
    } else {
      setFeedback("");
    }
  }

  async function initialize({ listId }) {
    const mapElement = document.getElementById("responderMap");
    listElement = document.getElementById(listId);
    feedbackElement = document.getElementById("mapLocationFeedback");
    if (!mapElement || !listElement) {
      throw new Error("The responder map or list container is missing.");
    }

    if (!window.GINATILAN_MAP_CONFIG) {
      throw new Error("The shared map layer configuration is missing.");
    }
    callFeedbackElement = document.createElement("p");
    callFeedbackElement.className = "emergency-call-feedback";
    callFeedbackElement.setAttribute("role", "status");
    callFeedbackElement.setAttribute("aria-live", "polite");
    callFeedbackElement.hidden = true;
    listElement.before(callFeedbackElement);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("../map-service-worker.js")
        .catch((error) => console.error("Offline map caching could not start:", error));
    }

    map = L.map(mapElement, {
      scrollWheelZoom: false,
      zoomControl: true,
      minZoom: 10,
      maxZoom: 18,
      maxBoundsViscosity: 1
    }).setView([9.5699, 123.3124], 11);
    addMapSizeControl(mapElement);
    map.createPane("roadsPane").style.zIndex = "350";
    map.createPane("boundaryPane").style.zIndex = "450";
    map.createPane("trailPane").style.zIndex = "560";
    map.createPane("labelPane").style.zIndex = "620";
    map.createPane("markerPane").style.zIndex = "680";
    const centerControl = L.control({ position: "topright" });
    centerControl.onAdd = () => {
      const container = L.DomUtil.create("div", "leaflet-bar map-center-control");
      centerControlButton = L.DomUtil.create("button", "", container);
      centerControlButton.type = "button";
      centerControlButton.textContent = "Center on me";
      centerControlButton.setAttribute("aria-label", "Center map on my location");
      centerControlButton.addEventListener("click", centerOnUser);
      L.DomEvent.disableClickPropagation(container);
      return container;
    };
    centerControl.addTo(map);

    streetLayer = L.tileLayer("map-data/tiles/{z}/{x}/{y}.svg", {
      minZoom: 10,
      maxZoom: 18,
      maxNativeZoom: 16,
      pane: "tilePane",
      attribution:
        '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · ' +
        '<a href="https://github.com/bendlikeabamboo/barangay-boundaries-repository">NAMRIA/PSA boundaries</a>'
    });
    satelliteLayer = L.tileLayer(window.GINATILAN_MAP_CONFIG.satelliteTileUrl, {
      minZoom: 10,
      maxZoom: 18,
      crossOrigin: true,
      pane: "tilePane",
      attribution: window.GINATILAN_MAP_CONFIG.satelliteAttribution
    });
    satelliteLayer.on("tileerror", handleSatelliteTileError);
    layerNoticeElement = document.createElement("p");
    layerNoticeElement.className = "map-layer-notice";
    layerNoticeElement.setAttribute("role", "status");
    layerNoticeElement.setAttribute("aria-live", "polite");
    layerNoticeElement.hidden = true;
    mapElement.append(layerNoticeElement);

    responderLayer = L.layerGroup().addTo(map);
    locationLayer = L.layerGroup().addTo(map);
    alertLocationLayer = L.layerGroup().addTo(map);
    locationStatusElement = document.createElement("p");
    locationStatusElement.className = "map-location-status";
    locationStatusElement.setAttribute("aria-live", "polite");
    locationStatusElement.hidden = true;
    mapElement.append(locationStatusElement);
    listElement.addEventListener("click", (event) => {
      const card = event.target.closest("[data-responder-id]");
      if (card && listElement.contains(card)) {
        selectResponder(card.dataset.responderId);
      }
    });

    try {
      const [municipality, barangays] = await Promise.all([
        loadGeoJson("map-data/municipality.geojson"),
        loadGeoJson("map-data/barangays.geojson")
      ]);
      const municipalityLayer = L.geoJSON(municipality, {
        interactive: false,
        style: {
          opacity: 0,
          fillOpacity: 0,
          weight: 0,
          pane: "boundaryPane"
        }
      }).addTo(map);
      const barangayLayer = L.geoJSON(barangays, {
        interactive: false,
        onEachFeature: addBarangayLabels,
        style: {
          opacity: 0,
          fillOpacity: 0,
          weight: 0,
          pane: "boundaryPane"
        }
      }).addTo(map);
      mapBounds = municipalityLayer.getBounds();
      map.setMaxBounds(mapBounds);
      map.fitBounds(mapBounds, { padding: [5, 5], maxZoom: 12 });
      const locationQuery = new URLSearchParams(window.location.search);
      const alertLatitude = Number(locationQuery.get("lat"));
      const alertLongitude = Number(locationQuery.get("lng"));
      const alertCoordinates = [alertLatitude, alertLongitude];
      if (locationQuery.has("lat") && locationQuery.has("lng") &&
          Number.isFinite(alertLatitude) && Number.isFinite(alertLongitude) &&
          mapBounds.contains(alertCoordinates)) {
        const label = document.createElement("span");
        const incidentId = locationQuery.get("incidentId");
        label.textContent = incidentId
          ? `Emergency alert #${incidentId}`
          : "Emergency location";
        L.circleMarker(alertCoordinates, {
          pane: "markerPane",
          color: "#ffffff",
          fillColor: "#bd2025",
          fillOpacity: 1,
          radius: 9,
          weight: 3
        }).bindPopup(label).addTo(alertLocationLayer);
        map.setView(alertCoordinates, 16, { animate: false });
      }

      const roads = await loadGeoJson("map-data/roads.geojson");
      const roadsLayer = L.geoJSON(roads, {
        pane: "roadsPane",
        style: (feature) => {
          const highway = String(feature.properties && feature.properties.highway || "");
          const majorRoad = /^(motorway|trunk|primary|secondary|tertiary)$/.test(highway);
          return {
            color: majorRoad ? "#fff3a6" : "#ffffff",
            opacity: majorRoad ? 0.95 : 0.78,
            weight: majorRoad ? 2 : 1
          };
        }
      });
      hybridLayer = L.layerGroup([satelliteLayer, roadsLayer]);

      const baseLayers = {
        Street: streetLayer,
        Satellite: satelliteLayer,
        Hybrid: hybridLayer
      };
      L.control.layers(baseLayers, null, {
        collapsed: true,
        position: "topleft"
      }).addTo(map);

      const layerModes = new Map([
        [streetLayer, "street"],
        [satelliteLayer, "satellite"],
        [hybridLayer, "hybrid"]
      ]);
      map.on("baselayerchange", (event) => {
        currentBaseLayer = event.layer;
        const mode = layerModes.get(event.layer);
        if (mode) saveBaseLayer(mode);
        setLayerNotice("");
      });
      const initialMode = savedBaseLayer();
      currentBaseLayer = initialMode === "hybrid"
        ? hybridLayer
        : initialMode === "satellite"
          ? satelliteLayer
          : streetLayer;
      map.addLayer(currentBaseLayer);

      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.addEventListener("message", (event) => {
          if (event.data && event.data.type === "SATELLITE_TILE_UNAVAILABLE_OFFLINE") {
            returnToStreet("Satellite not available offline.");
          }
        });
      }

      setResponders(responders);
      startLocationTracking();
      window.setTimeout(() => map.invalidateSize(), 0);
    } catch (error) {
      console.error("Failed to load the Ginatilan map:", error);
      setFeedback("Map data could not be loaded. Reconnect and reload the page.");
    }
  }

  function renderCards(items, container, cardClass, onCall) {
    container.replaceChildren();
    if (!items.length) {
      container.textContent = "No matching responders are currently available.";
      setResponders([]);
      return;
    }

    items.forEach((responder) => {
      const category = categoryOf(responder);
      const nameText = responder.unitName || responder.fullName || "Responder";
      const card = document.createElement("div");
      card.className = cardClass;
      card.dataset.responderId = responder.id;

      const iconWrap = document.createElement("div");
      iconWrap.className = "icon-wrap";
      const icon = document.createElement("i");
      icon.className = `fa-solid ${icons[category] || "fa-location-dot"}`;
      icon.setAttribute("aria-hidden", "true");
      iconWrap.append(icon);

      const cardText = document.createElement("div");
      cardText.className = "card-text";
      const name = document.createElement("h3");
      name.textContent = nameText;
      const location = document.createElement("span");
      location.textContent = responder.baseStation || "Location not provided";
      const statusRow = document.createElement("div");
      statusRow.className = "status-row";
      const availability = responder.availability || "UNKNOWN";
      const status = document.createElement("span");
      status.className = `status ${availability.toLowerCase()}`;
      const statusIcon = document.createElement("i");
      statusIcon.className = "fa-solid fa-circle";
      statusIcon.setAttribute("aria-hidden", "true");
      status.append(statusIcon, document.createTextNode(
        availability.charAt(0) + availability.slice(1).toLowerCase().replace("_", " ")
      ));
      statusRow.append(status);
      if (responder.distanceKm != null && Number.isFinite(Number(responder.distanceKm))) {
        const distance = document.createElement("small");
        distance.className = "distance";
        distance.textContent = formatDistance(Number(responder.distanceKm));
        statusRow.append(distance);
      }
      cardText.append(name, location, statusRow);

      const callButton = document.createElement("button");
      callButton.type = "button";
      callButton.className = "call-btn";
      callButton.textContent = "Call";
      callButton.addEventListener("click", () => onCall(nameText, responder, callButton));
      card.append(iconWrap, cardText, callButton);
      container.append(card);
    });
    setResponders(items);
  }

  window.NearestMap = {
    categoryOf,
    haversineDistanceKm,
    initialize,
    renderCards,
    reportCall,
    setResponders
  };
})();
