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
  let streetLayer;
  let satelliteLayer;
  let hybridLayer;
  let currentBaseLayer;
  let municipalityBounds;
  let alertLocationLayer;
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

    streetLayer = L.tileLayer("../Citizen/map-data/tiles/{z}/{x}/{y}.svg", {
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
        pane: "boundaryPane",
        style: {
          color: "#ffd43b",
          weight: 3,
          dashArray: "5 3",
          fillColor: "#ffd43b",
          fillOpacity: 0.04
        }
      }).addTo(map);
      municipalityBounds = municipalLayer.getBounds();
      map.setMaxBounds(municipalityBounds);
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
        pane: "boundaryPane",
        style: {
          color: "#ffe066",
          weight: 2,
          fillColor: "#ffe066",
          fillOpacity: 0.02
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
      map.fitBounds(municipalityBounds, { padding: [5, 5], maxZoom: 12 });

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
    } catch (error) {
      setStatus(error.message, true);
    }
    applyFilters.addEventListener("click", loadLatest);
    workerFilter.addEventListener("change", loadLatest);
    await loadLatest();
    window.setInterval(loadLatest, 60000);
    window.setTimeout(() => map.invalidateSize(), 0);
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("../map-service-worker.js")
      .catch((error) => console.error("Offline map caching could not start:", error));
  }

  void initialize();
})();
