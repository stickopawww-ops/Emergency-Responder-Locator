(() => {
  const mapElement = document.getElementById("liveGpsMap");
  const mapStatus = document.getElementById("mapStatus");
  const workerFilter = document.getElementById("workerFilter");
  const fromDate = document.getElementById("fromDate");
  const toDate = document.getElementById("toDate");
  const applyFilters = document.getElementById("applyFilters");
  const layerNotice = document.getElementById("mapLayerNotice");

  let map;
  let positionLayer;
  let trailLayer;
  let openStreetMapLayer;
  let offlineStreetLayer;
  let satelliteLayer;
  let currentBaseLayer;
  let municipalityBounds;
  let alertLocationLayer;
  let connectionStatusElement;
  let prepareMapButton;
  let locationSocket;
  let reconnectTimer;
  let reconnectAttempts = 0;
  const alertLocationQuery = new URLSearchParams(window.location.search);
  const alertLatitude = Number(alertLocationQuery.get("lat"));
  const alertLongitude = Number(alertLocationQuery.get("lng"));
  const alertCoordinates = [alertLatitude, alertLongitude];
  const alertLocationRequested = alertLocationQuery.has("lat") &&
    alertLocationQuery.has("lng") &&
    Number.isFinite(alertLatitude) && Number.isFinite(alertLongitude);
  let latestPositions = [];
  let requestSequence = 0;

  if (!sessionStorage.getItem("adminAuthToken")) {
    window.location.replace("../Admin/admin-signin.html");
  }

  function setStatus(message, isError) {
    mapStatus.textContent = message;
    mapStatus.dataset.kind = isError ? "error" : "info";
  }

  function setLayerNotice(message) {
    if (!layerNotice) return;
    layerNotice.textContent = message;
    layerNotice.hidden = !message;
  }

  function handleSatelliteTileError() {
    if (!navigator.onLine) {
      activateBaseLayer(offlineStreetLayer);
      setLayerNotice("Satellite imagery is unavailable offline. Showing the bundled Ginatilan street map.");
      return;
    }
    setLayerNotice("Satellite imagery is temporarily unavailable.");
  }

  function activateBaseLayer(layer) {
    if (!layer) return;
    if (currentBaseLayer && map.hasLayer(currentBaseLayer)) map.removeLayer(currentBaseLayer);
    currentBaseLayer = layer;
    layer.addTo(map);
    updateConnectionStatus();
  }

  function updateConnectionStatus(message) {
    if (!connectionStatusElement) return;
    connectionStatusElement.textContent = message ||
      (navigator.onLine ? "ONLINE · waiting for live updates" : "OFFLINE · showing last known locations");
    connectionStatusElement.dataset.online = String(navigator.onLine);
  }

  function selectAutomaticBasemap() {
    if (navigator.onLine) {
      activateBaseLayer(openStreetMapLayer);
      setLayerNotice("");
    } else {
      activateBaseLayer(offlineStreetLayer);
      setLayerNotice("Offline mode · bundled Ginatilan street map is active.");
    }
  }

  async function prepareOfflineMap() {
    if (!("serviceWorker" in navigator)) {
      setLayerNotice("Offline map preparation requires service worker support.");
      return;
    }
    prepareMapButton.disabled = true;
    prepareMapButton.textContent = "Preparing…";
    try {
      const registration = await navigator.serviceWorker.ready;
      const worker = registration.active || navigator.serviceWorker.controller;
      if (!worker) throw new Error("Offline map service worker is not active.");
      worker.postMessage({ type: "PREPARE_OFFLINE_MAP" });
      setLayerNotice("Preparing bundled Ginatilan map tiles for offline use…");
    } catch (error) {
      console.error("Offline map preparation could not start:", error);
      prepareMapButton.disabled = false;
      prepareMapButton.textContent = "Prepare offline map";
      setLayerNotice("Offline map preparation could not start. Reload the map and try again.");
    }
  }

  function scheduleLocationReconnect() {
    if (reconnectTimer || !navigator.onLine) return;
    const delay = Math.min(30000, 1000 * (2 ** Math.min(reconnectAttempts, 5)));
    reconnectAttempts += 1;
    updateConnectionStatus("CONNECTING · reconnecting to live tracking");
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connectLocationSocket();
    }, delay);
  }

  function connectLocationSocket() {
    if (!navigator.onLine || locationSocket ||
        !sessionStorage.getItem("adminAuthToken")) return;
    updateConnectionStatus("CONNECTING · connecting to live tracking");
    try {
      const socket = new WebSocket(EmergencyApi.websocketUrl());
      locationSocket = socket;
      socket.addEventListener("open", () => {
        socket.send(JSON.stringify({
          type: "authenticate",
          token: sessionStorage.getItem("adminAuthToken")
        }));
      });
      socket.addEventListener("message", (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch (error) {
          console.error("The live tracking service sent an invalid message.", error);
          return;
        }
        if (message.type === "ready") {
          reconnectAttempts = 0;
          updateConnectionStatus("ONLINE · live responder tracking connected");
          void loadLatest();
        } else if (message.type === "responder-location") {
          void loadLatest();
        }
      });
      socket.addEventListener("close", (event) => {
        if (locationSocket !== socket) return;
        locationSocket = null;
        if (event.code === 1008) {
          updateConnectionStatus("OFFLINE · sign in again to view live tracking");
          return;
        }
        scheduleLocationReconnect();
      });
      socket.addEventListener("error", () => {
        if (locationSocket === socket) updateConnectionStatus("CONNECTING · live tracking interrupted");
      });
    } catch (error) {
      console.error("The live responder tracking connection could not be opened.", error);
      locationSocket = null;
      scheduleLocationReconnect();
    }
  }

  function localDateBoundary(value, endOfDay) {
    if (!value) return null;
    const [year, month, day] = value.split("-").map(Number);
    const date = endOfDay
      ? new Date(year, month - 1, day + 1, 0, 0, 0, 0)
      : new Date(year, month - 1, day, 0, 0, 0, 0);
    if (endOfDay) date.setMilliseconds(date.getMilliseconds() - 1);
    return date.toISOString();
  }

  function withinDateRange(record) {
    const timestamp = Date.parse(record.timestamp);
    const from = localDateBoundary(fromDate.value, false);
    const to = localDateBoundary(toDate.value, true);
    return Number.isFinite(timestamp) &&
      (!from || timestamp >= Date.parse(from)) &&
      (!to || timestamp <= Date.parse(to));
  }

  function selectedWorker() {
    return workerFilter.value;
  }

  function renderWorkerOptions() {
    const previousSelection = workerFilter.value;
    const workers = new Map(latestPositions.map((record) => [
      String(record.workerId),
      record
    ]));
    workerFilter.replaceChildren(new Option("All workers", ""));
    Array.from(workers.entries())
      .sort((first, second) =>
        String(first[1].workerName || first[1].unitName || first[0])
          .localeCompare(String(second[1].workerName || second[1].unitName || second[0])))
      .forEach(([id, record]) => {
        const option = new Option(
          `${record.workerName || record.unitName || `Worker ${id}`} · ${record.unitType || "Responder"}`,
          id
        );
        workerFilter.add(option);
      });
    if (workers.has(previousSelection)) workerFilter.value = previousSelection;
  }

  function safeTooltip(record, label) {
    const content = document.createElement("span");
    const name = record.workerName || record.unitName || `Worker ${record.workerId}`;
    content.textContent = `${name} · ${label} ${new Date(record.timestamp).toLocaleString()}`;
    return content;
  }

  function addPosition(record, isLatest) {
    if (!Number.isFinite(Number(record.latitude)) || !Number.isFinite(Number(record.longitude))) return;
    const marker = L.circleMarker([Number(record.latitude), Number(record.longitude)], {
      pane: "markerPane",
      color: "#ffffff",
      fillColor: isLatest ? "#2563eb" : "#1a7a2e",
      fillOpacity: 0.95,
      radius: isLatest ? 7 : 4,
      weight: 2
    }).bindTooltip(safeTooltip(record, isLatest ? "Last known at" : "Recorded at"));
    positionLayer.addLayer(marker);
  }

  function renderPositions(history) {
    positionLayer.clearLayers();
    trailLayer.clearLayers();
    const workerId = selectedWorker();
    const latest = latestPositions.filter((record) =>
      (!workerId || String(record.workerId) === workerId) && withinDateRange(record)
    );
    if (!workerId) latest.forEach((record) => addPosition(record, true));

    if (history && history.length) {
      const sorted = history
        .filter((record) => Number.isFinite(Number(record.latitude)) && Number.isFinite(Number(record.longitude)))
        .sort((first, second) => Date.parse(first.timestamp) - Date.parse(second.timestamp));
      if (sorted.length) {
        const points = sorted.map((record) => [Number(record.latitude), Number(record.longitude)]);
        L.polyline(points, {
          pane: "trailPane",
          color: "#1a7a2e",
          weight: 3,
          opacity: 0.8
        }).addTo(trailLayer);
        sorted.forEach((record, index) => addPosition(record, index === sorted.length - 1));
        if (sorted.length === 1) map.setView(points[0], 14, { animate: false });
        else map.fitBounds(L.latLngBounds(points), { padding: [16, 16], maxZoom: 15 });
      }
    } else if (latest.length) {
      const points = latest.map((record) => [Number(record.latitude), Number(record.longitude)]);
      if (points.length === 1) map.setView(points[0], 14, { animate: false });
      else map.fitBounds(L.latLngBounds(points), { padding: [16, 16], maxZoom: 14 });
    } else if (municipalityBounds) {
      map.fitBounds(municipalityBounds, { padding: [5, 5], maxZoom: 12 });
    }
    if (alertLocationRequested && municipalityBounds &&
        municipalityBounds.contains(alertCoordinates)) {
      map.setView(alertCoordinates, 16, { animate: false });
    }

    const count = positionLayer.getLayers().length;
    if (count) {
      setStatus(`${count} position(s) shown. Markers say “Last known at” the device-recorded time.`);
    } else {
      setStatus("No GPS positions match these filters. Offline device records appear after they sync.");
    }
  }

  async function loadHistory(sequence) {
    const workerId = selectedWorker();
    if (!workerId) {
      renderPositions([]);
      return;
    }
    const query = new URLSearchParams();
    const from = localDateBoundary(fromDate.value, false);
    const to = localDateBoundary(toDate.value, true);
    if (from) query.set("from", from);
    if (to) query.set("to", to);
    const queryString = query.toString();
    const suffix = queryString ? `?${queryString}` : "";
    const history = await EmergencyApi.request(
      `/api/tracking/workers/${encodeURIComponent(workerId)}/history${suffix}`,
      { role: "admin" }
    );
    if (sequence !== requestSequence) return;
    renderPositions(history);
  }

  async function loadLatest() {
    const sequence = ++requestSequence;
    if (fromDate.value && toDate.value && fromDate.value > toDate.value) {
      setStatus("The start date must be on or before the end date.", true);
      return;
    }
    applyFilters.disabled = true;
    try {
      latestPositions = await EmergencyApi.request("/api/tracking/workers/latest", { role: "admin" });
      if (sequence !== requestSequence) return;
      renderWorkerOptions();
      await loadHistory(sequence);
      if (sequence === requestSequence) {
        setStatus(`Updated ${new Date().toLocaleTimeString()}. Positions are last known, not live.`);
      }
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        window.location.replace("../Admin/admin-signin.html");
        return;
      }
      setStatus(`Could not refresh GPS data: ${error.message}`, true);
    } finally {
      if (sequence === requestSequence) applyFilters.disabled = false;
    }
  }

  async function initialize() {
    if (!mapElement) return;
    if (!window.GINATILAN_MAP_CONFIG) {
      setStatus("The shared map layer configuration is missing.", true);
      return;
    }
    map = L.map(mapElement, {
      scrollWheelZoom: false,
      minZoom: 10,
      maxZoom: 18,
      maxBoundsViscosity: 1
    }).setView([9.5699, 123.3124], 11);
    map.createPane("roadsPane").style.zIndex = "350";
    map.createPane("boundaryPane").style.zIndex = "450";
    map.createPane("trailPane").style.zIndex = "560";
    map.createPane("labelPane").style.zIndex = "620";
    map.createPane("markerPane").style.zIndex = "680";

    openStreetMapLayer = L.tileLayer(window.GINATILAN_MAP_CONFIG.openStreetMapTileUrl, {
      minZoom: 10,
      maxZoom: 18,
      maxNativeZoom: 19,
      crossOrigin: true,
      pane: "tilePane",
      attribution: window.GINATILAN_MAP_CONFIG.openStreetMapAttribution
    });
    offlineStreetLayer = L.tileLayer(window.GINATILAN_MAP_CONFIG.offlineStreetTileUrl, {
      minZoom: 9,
      maxZoom: 18,
      maxNativeZoom: 16,
      pane: "tilePane",
      attribution: window.GINATILAN_MAP_CONFIG.offlineStreetAttribution
    });
    openStreetMapLayer.on("tileerror", () => {
      if (navigator.onLine && currentBaseLayer === openStreetMapLayer) {
        activateBaseLayer(offlineStreetLayer);
        setLayerNotice("OpenStreetMap tiles are unavailable. Showing the bundled Ginatilan street map.");
      }
    });
    satelliteLayer = L.tileLayer(window.GINATILAN_MAP_CONFIG.satelliteTileUrl, {
      minZoom: 10,
      maxZoom: 18,
      crossOrigin: true,
      pane: "tilePane",
      attribution: window.GINATILAN_MAP_CONFIG.satelliteAttribution
    });
    satelliteLayer.on("tileerror", handleSatelliteTileError);
    connectionStatusElement = document.createElement("p");
    connectionStatusElement.className = "map-connectivity-status";
    connectionStatusElement.setAttribute("role", "status");
    connectionStatusElement.setAttribute("aria-live", "polite");
    mapElement.append(connectionStatusElement);
    const offlineMapControl = L.control({ position: "topleft" });
    offlineMapControl.onAdd = () => {
      const container = L.DomUtil.create("div", "leaflet-bar map-offline-control");
      prepareMapButton = L.DomUtil.create("button", "", container);
      prepareMapButton.type = "button";
      prepareMapButton.textContent = "Prepare offline map";
      prepareMapButton.addEventListener("click", prepareOfflineMap);
      L.DomEvent.disableClickPropagation(container);
      return container;
    };
    offlineMapControl.addTo(map);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (event) => {
        if (event.data && event.data.type === "OFFLINE_MAP_PREPARED") {
          prepareMapButton.disabled = false;
          prepareMapButton.textContent = "Offline map ready";
          setLayerNotice("Ginatilan street tiles are available for offline use.");
        } else if (event.data && event.data.type === "OFFLINE_MAP_PREPARATION_FAILED") {
          prepareMapButton.disabled = false;
          prepareMapButton.textContent = "Prepare offline map";
          setLayerNotice(event.data.message);
        } else if (event.data && event.data.type === "SATELLITE_TILE_UNAVAILABLE_OFFLINE") {
          handleSatelliteTileError();
        }
      });
    }
    window.addEventListener("online", () => {
      selectAutomaticBasemap();
      connectLocationSocket();
      void loadLatest();
    });
    window.addEventListener("offline", () => {
      if (locationSocket) {
        locationSocket.close();
        locationSocket = null;
      }
      selectAutomaticBasemap();
      updateConnectionStatus("OFFLINE · showing last known locations");
    });
    updateConnectionStatus();
    positionLayer = L.layerGroup().addTo(map);
    trailLayer = L.layerGroup().addTo(map);
    alertLocationLayer = L.layerGroup().addTo(map);

    try {
      const [municipalityResponse, barangaysResponse, roadsResponse] = await Promise.all([
        fetch("../Citizen/map-data/municipality.geojson"),
        fetch("../Citizen/map-data/barangays.geojson"),
        fetch("../Citizen/map-data/roads.geojson")
      ]);
      if (!municipalityResponse.ok || !barangaysResponse.ok || !roadsResponse.ok) {
        throw new Error("Offline Ginatilan map boundaries could not be loaded.");
      }
      const [municipality, barangays, roads] = await Promise.all([
        municipalityResponse.json(),
        barangaysResponse.json(),
        roadsResponse.json()
      ]);
      const municipalLayer = L.geoJSON(municipality, {
        interactive: false,
        pane: "boundaryPane",
        style: {
          color: "#5fe1ff",
          opacity: 0.9,
          weight: 2,
          dashArray: "6 4",
          fillOpacity: 0
        }
      }).addTo(map);
      municipalityBounds = municipalLayer.getBounds();
      if (alertLocationRequested && municipalityBounds.contains(alertCoordinates)) {
        const label = document.createElement("span");
        const incidentId = alertLocationQuery.get("incidentId");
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
      L.geoJSON(barangays, {
        interactive: false,
        pane: "boundaryPane",
        style: {
          color: "#ffffff",
          opacity: 0.8,
          weight: 1,
          dashArray: "3 3",
          fillOpacity: 0
        },
        onEachFeature: (feature, layer) => {
          const label = document.createElement("span");
          label.textContent = feature.properties.name;
          L.tooltip({
            permanent: true,
            direction: "center",
            className: "map-brgy-label",
            pane: "labelPane"
          }).setLatLng(layer.getBounds().getCenter()).setContent(label).addTo(map);
        }
      }).addTo(map);
      L.geoJSON(roads, {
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
      }).addTo(map);
      map.fitBounds(municipalityBounds, { padding: [5, 5], maxZoom: 12 });

      L.control.layers({
        "OpenStreetMap (online)": openStreetMapLayer,
        "Ginatilan streets (offline)": offlineStreetLayer,
        "Satellite imagery": satelliteLayer
      }, null, { collapsed: true }).addTo(map);
      map.on("baselayerchange", (event) => {
        currentBaseLayer = event.layer;
        updateConnectionStatus();
        setLayerNotice("");
      });
      selectAutomaticBasemap();
    } catch (error) {
      setStatus(error.message, true);
    }
    applyFilters.addEventListener("click", loadLatest);
    workerFilter.addEventListener("change", loadLatest);
    await loadLatest();
    connectLocationSocket();
    window.setInterval(loadLatest, 60000);
    window.setTimeout(() => map.invalidateSize(), 0);
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("../map-service-worker.js")
      .catch((error) => console.error("Offline map caching could not start:", error));
  }

  void initialize();
})();
