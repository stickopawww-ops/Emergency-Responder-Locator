const CACHE_NAME = "emergency-finder-shell-v4";
const APP_SHELL = [
  "/",
  "/index.html",
  "/api-client.js",
  "/manifest.webmanifest",
  "/Sign-In/Screens/role-selection/role-selection.html",
  "/Sign-In/Screens/role-selection/role-selection.css",
  "/Sign-In/Screens/role-selection/role-selection.js",
  "/Citizen/citizen.html",
  "/Citizen/citizen.css",
  "/Citizen/citizen.js",
  "/Citizen/responders.html",
  "/Citizen/responders.css",
  "/Citizen/responders.js",
  "/Citizen/log.html",
  "/Citizen/log.css",
  "/Citizen/log.js",
  "/Citizen/ambulance.html",
  "/Citizen/ambulance.css",
  "/Citizen/ambulance.js",
  "/Citizen/firestation.html",
  "/Citizen/firestation.css",
  "/Citizen/firestation.js",
  "/Citizen/tanod.html",
  "/Citizen/tanod.css",
  "/Citizen/tanod.js",
  "/Citizen/police.html",
  "/Citizen/police.css",
  "/Citizen/police.js",
  "/Citizen/nearest.html",
  "/Citizen/nearest.css",
  "/Citizen/nearest.js",
  "/Citizen/demo-notice.css",
  "/Citizen/cebeco.html",
  "/Citizen/cebeco.css",
  "/Citizen/cebeco.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => Promise.all(
        cacheNames
          .filter((cacheName) => cacheName.startsWith("emergency-finder-shell-")
            && cacheName !== CACHE_NAME)
          .map((cacheName) => caches.delete(cacheName))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const requestUrl = new URL(request.url);
  if (request.method !== "GET" || requestUrl.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          try {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          } catch (error) {
            console.warn("Could not cache this app page.", error);
          }
        }
        return response;
      } catch (error) {
        return await caches.match(request) || await caches.match("/index.html") || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) {
      fetch(request).then(async (response) => {
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response);
        }
      }).catch((error) => {
        console.warn("Could not refresh a cached app resource.", error);
      });
      return cached;
    }

    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      return new Response("", { status: 503, statusText: "Offline" });
    }
  })());
});
