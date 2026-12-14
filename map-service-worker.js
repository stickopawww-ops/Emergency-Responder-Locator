importScripts("/map-layer-config.js");

const CACHE_NAME = "ginatilan-offline-map-v18";
const SATELLITE_CACHE_NAME = "ginatilan-satellite-tiles-v1";
const TILE_METADATA_DB_NAME = "ginatilan-satellite-cache";
const TILE_METADATA_DB_VERSION = 1;
const MAP_CONFIG = self.GINATILAN_MAP_CONFIG;
const CORE_ASSETS = [
  "/tracking.webmanifest",
  "/tracking-icon.svg",
  "/api-client.js",
  "/emergency-alerts.js",
  "/emergency-alerts.css",
  "/responder-app.js",
  "/responder-tracking.js",
  "/responder-tracking.css",
  "/app-shell.js",
  "/app-shell.css",
  "/map-layer-config.js",
  "/Sign-In/Screens/responder-sign-in/sign-in.html",
  "/Sign-In/Screens/responder-sign-in/sign-in.css",
  "/Sign-In/Screens/responder-sign-in/sign-in.js",
  "/Responder%20today%20(avail,%20profile%20and%20history/responders(avail)/to.avail.html",
  "/Responder%20today%20(avail,%20profile%20and%20history/responders(avail)/to.avail.css",
  "/Responder%20today%20(avail,%20profile%20and%20history/responders(avail)/to.avail.js",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder%20today(busy)/to.busy.html",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder%20today(busy)/to.busy.css",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder%20today(busy)/to.busy.js",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder%20(break)/to.break.html",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder%20(break)/to.break.css",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder%20(break)/to.break.js",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder(off%20duty)/to.off%20duty.html",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder(off%20duty)/to.off%20duty.css",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder(off%20duty)/to.off%20duty.js",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder%20profile/profile.html",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder%20profile/profile.css",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder%20profile/profile.js",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder%20history/histo.html",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder%20history/history.css",
  "/Responder%20today%20(avail,%20profile%20and%20history/responder%20history/history.js",
  "/Admin(Responder)/map.html",
  "/Admin(Responder)/map.css",
  "/Admin(Responder)/tracking-map.js",
  "/Admin/team.html",
  "/Admin/team.css",
  "/Admin/team.js",
  "/Citizen/ambulance.html",
  "/Citizen/ambulance.css",
  "/Citizen/ambulance.js",
  "/Citizen/firestation.html",
  "/Citizen/firestation.css",
  "/Citizen/firestation.js",
  "/Citizen/nearest.html",
  "/Citizen/nearest.css",
  "/Citizen/nearest.js",
  "/Citizen/police.html",
  "/Citizen/police.css",
  "/Citizen/police.js",
  "/Citizen/tanod.html",
  "/Citizen/tanod.css",
  "/Citizen/tanod.js",
  "/Citizen/cebeco.html",
  "/Citizen/cebeco.css",
  "/Citizen/cebeco.js",
  "/Citizen/citizen-shell.css",
  "/Citizen/nearest-map.js",
  "/Citizen/nearest-map.css",
  "/Citizen/vendor/leaflet/leaflet.js",
  "/Citizen/vendor/leaflet/leaflet.css",
  "/Citizen/vendor/leaflet/images/layers.png",
  "/Citizen/vendor/leaflet/images/layers-2x.png",
  "/Citizen/vendor/leaflet/images/marker-icon.png",
  "/Citizen/vendor/leaflet/images/marker-icon-2x.png",
  "/Citizen/vendor/leaflet/images/marker-shadow.png",
  "/Citizen/map-data/municipality.geojson",
  "/Citizen/map-data/barangays.geojson",
  "/Citizen/map-data/roads.geojson",
  "/Citizen/map-data/tile-manifest.json"
];

const satelliteTileMatcher = createTileUrlMatcher(MAP_CONFIG.satelliteTileUrl);
let metadataDatabasePromise;
let satelliteCacheWork = Promise.resolve();

function createTileUrlMatcher(template) {
  const tokens = template.match(/\{[xyz]\}/g) || [];
  const parts = template.split(/\{[xyz]\}/g);
  const expression = parts.map(escapeRegExp).join("([^/]+)");
  return {
    tokens,
    expression: new RegExp(`^${expression}$`)
  };
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseSatelliteTile(url) {
  const match = satelliteTileMatcher.expression.exec(url);
  if (!match || satelliteTileMatcher.tokens.length !== 3) return null;

  const coordinates = {};
  satelliteTileMatcher.tokens.forEach((token, index) => {
    coordinates[token.slice(1, -1)] = Number(match[index + 1]);
  });
  if (!Number.isInteger(coordinates.z) || !Number.isInteger(coordinates.x) ||
      !Number.isInteger(coordinates.y) || coordinates.z < 10 || coordinates.z > 18 ||
      coordinates.x < 0 || coordinates.y < 0 ||
      coordinates.x >= 2 ** coordinates.z || coordinates.y >= 2 ** coordinates.z) {
    return null;
  }
  return coordinates;
}

function tileIntersectsGinatilan({ z, x, y }) {
  const tileCount = 2 ** z;
  const tileLongitude = (tileX) => tileX / tileCount * 360 - 180;
  const tileLatitude = (tileY) =>
    Math.atan(Math.sinh(Math.PI * (1 - 2 * tileY / tileCount))) * 180 / Math.PI;
  const west = tileLongitude(x);
  const east = tileLongitude(x + 1);
  const north = tileLatitude(y);
  const south = tileLatitude(y + 1);
  const bounds = MAP_CONFIG.satelliteCacheBounds;

  return east >= bounds.west && west <= bounds.east &&
    north >= bounds.south && south <= bounds.north;
}

function openTileMetadataDatabase() {
  if (metadataDatabasePromise) return metadataDatabasePromise;

  metadataDatabasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(TILE_METADATA_DB_NAME, TILE_METADATA_DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      const tiles = database.createObjectStore("tiles", { keyPath: "url" });
      tiles.createIndex("lastAccess", "lastAccess");
      database.createObjectStore("stats", { keyPath: "key" });
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => {
      metadataDatabasePromise = null;
      reject(request.error || new Error("Unable to open satellite tile metadata."));
    };
  });
  return metadataDatabasePromise;
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("A tile metadata request failed."));
  });
}

function transactionComplete(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(
      transaction.error || new Error("A tile metadata transaction failed.")
    );
    transaction.onabort = () => reject(
      transaction.error || new Error("A tile metadata transaction was aborted.")
    );
  });
}

function queueSatelliteCacheWork(operation) {
  const result = satelliteCacheWork.then(operation);
  satelliteCacheWork = result.catch((error) => {
    console.error("Satellite tile cache maintenance failed:", error);
  });
  return result;
}

async function updateTileLastAccess(url) {
  return queueSatelliteCacheWork(async () => {
    const database = await openTileMetadataDatabase();
    const transaction = database.transaction("tiles", "readwrite");
    const completed = transactionComplete(transaction);
    const store = transaction.objectStore("tiles");
    const record = await requestResult(store.get(url));
    if (record) {
      record.lastAccess = Date.now();
      store.put(record);
    }
    await completed;
  });
}

async function readTileMetadata(url) {
  const database = await openTileMetadataDatabase();
  const transaction = database.transaction(["tiles", "stats"], "readonly");
  const completed = transactionComplete(transaction);
  const existingRequest = transaction.objectStore("tiles").get(url);
  const totalRequest = transaction.objectStore("stats").get("totalBytes");
  const [existing, total] = await Promise.all([
    requestResult(existingRequest),
    requestResult(totalRequest)
  ]);
  await completed;
  return {
    existing,
    totalBytes: Number(total && total.value) || 0
  };
}

async function oldestTilesToEvict(bytesNeeded, excludedUrl) {
  const database = await openTileMetadataDatabase();
  const transaction = database.transaction("tiles", "readonly");
  const completed = transactionComplete(transaction);
  const candidates = await new Promise((resolve, reject) => {
    const selected = [];
    let selectedBytes = 0;
    const request = transaction.objectStore("tiles")
      .index("lastAccess")
      .openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor || selectedBytes >= bytesNeeded) {
        resolve(selected);
        return;
      }
      const record = cursor.value;
      if (record.url !== excludedUrl) {
        selected.push(record);
        selectedBytes += Number(record.size) || 0;
      }
      cursor.continue();
    };
    request.onerror = () => reject(
      request.error || new Error("Unable to find satellite tiles for eviction.")
    );
  });
  await completed;
  return candidates;
}

async function removeTileMetadata(records, totalBytes) {
  const database = await openTileMetadataDatabase();
  const transaction = database.transaction(["tiles", "stats"], "readwrite");
  const completed = transactionComplete(transaction);
  const tiles = transaction.objectStore("tiles");
  records.forEach((record) => tiles.delete(record.url));
  transaction.objectStore("stats").put({
    key: "totalBytes",
    value: Math.max(0, totalBytes)
  });
  await completed;
}

async function saveTileMetadata(url, size, totalBytes) {
  const database = await openTileMetadataDatabase();
  const transaction = database.transaction(["tiles", "stats"], "readwrite");
  const completed = transactionComplete(transaction);
  transaction.objectStore("tiles").put({
    url,
    size,
    lastAccess: Date.now()
  });
  transaction.objectStore("stats").put({
    key: "totalBytes",
    value: totalBytes
  });
  await completed;
}

async function cacheSatelliteResponse(cache, request, response) {
  if (!response.ok || response.type === "opaque") return;
  const size = await response.clone().blob().then((blob) => blob.size);
  if (!size || size > MAP_CONFIG.satelliteCacheLimitBytes) return;

  await queueSatelliteCacheWork(async () => {
    const url = request.url;
    const metadata = await readTileMetadata(url);
    const existingSize = Number(metadata.existing && metadata.existing.size) || 0;
    let totalBytes = Math.max(0, metadata.totalBytes - existingSize);
    const bytesToFree = Math.max(
      0,
      totalBytes + size - MAP_CONFIG.satelliteCacheLimitBytes
    );
    const candidates = bytesToFree
      ? await oldestTilesToEvict(bytesToFree, url)
      : [];
    const selected = [];
    let freedBytes = 0;
    for (const candidate of candidates) {
      selected.push(candidate);
      freedBytes += Number(candidate.size) || 0;
      if (freedBytes >= bytesToFree) break;
    }
    if (freedBytes < bytesToFree) {
      throw new Error("Satellite tile cache metadata is inconsistent with its size limit.");
    }

    for (const candidate of selected) {
      await cache.delete(candidate.url);
    }
    totalBytes = Math.max(0, totalBytes - freedBytes);
    if (selected.length || metadata.existing) {
      await removeTileMetadata(
        [...selected, ...(metadata.existing ? [metadata.existing] : [])],
        totalBytes
      );
    }

    await cache.put(request, response.clone());
    try {
      await saveTileMetadata(url, size, totalBytes + size);
    } catch (error) {
      await cache.delete(request);
      throw error;
    }
  });
}

async function notifySatelliteUnavailable() {
  const clients = await self.clients.matchAll({
    includeUncontrolled: true,
    type: "window"
  });
  clients.forEach((client) => client.postMessage({
    type: "SATELLITE_TILE_UNAVAILABLE_OFFLINE"
  }));
}

async function handleSatelliteTile(request) {
  try {
    return await fetch(request);
  } catch (error) {
    await notifySatelliteUnavailable();
    return new Response("", {
      status: 504,
      statusText: "Satellite tile unavailable offline",
      headers: {
        "Access-Control-Allow-Origin": "*"
      }
    });
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_ASSETS);
    const manifestResponse = await cache.match("/Citizen/map-data/tile-manifest.json");
    if (!manifestResponse) {
      throw new Error("Offline map tile manifest was not cached.");
    }
    const manifest = await manifestResponse.json();
    for (let index = 0; index < manifest.tilePaths.length; index += 25) {
      await cache.addAll(manifest.tilePaths.slice(index, index + 25));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((name) => name.startsWith("ginatilan-offline-map-") && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (!event.data || event.data.type !== "PREPARE_OFFLINE_MAP") return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      const manifestResponse = await cache.match("/Citizen/map-data/tile-manifest.json");
      if (!manifestResponse) {
        throw new Error("Offline map tile manifest is unavailable.");
      }
      const manifest = await manifestResponse.json();
      const missingPaths = [];
      for (const tilePath of manifest.tilePaths) {
        if (!(await cache.match(tilePath))) missingPaths.push(tilePath);
      }
      for (let index = 0; index < missingPaths.length; index += 25) {
        await cache.addAll(missingPaths.slice(index, index + 25));
      }
      event.source.postMessage({ type: "OFFLINE_MAP_PREPARED" });
    } catch (error) {
      console.error("Offline map preparation failed:", error);
      event.source.postMessage({
        type: "OFFLINE_MAP_PREPARATION_FAILED",
        message: "Map tiles could not be prepared. Check available device storage and try again."
      });
    }
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const requestUrl = new URL(event.request.url);
  const satelliteCoordinates = parseSatelliteTile(requestUrl.href);
  if (satelliteCoordinates) {
    event.respondWith(handleSatelliteTile(event.request));
    return;
  }
  if (requestUrl.origin !== self.location.origin) return;

  const isMapAsset = requestUrl.pathname.startsWith("/Citizen/map-data/") ||
    requestUrl.pathname.startsWith("/Citizen/vendor/leaflet/") ||
    CORE_ASSETS.includes(requestUrl.pathname);
  if (!isMapAsset) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(event.request);
    if (cached) return cached;
    const response = await fetch(event.request);
    if (response.ok) await cache.put(event.request, response.clone());
    return response;
  })());
});
