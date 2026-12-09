const CACHE_NAME = "cebu-responder-shell-v1";
const PRECACHE_PATHS = [
  "index.html",
  "api-client.js",
  "responder-app.js",
  "manifest.webmanifest",
  "responder-icon.svg",
  "Sign-In/Screens/role-selection/role-selection.html",
  "Sign-In/Screens/role-selection/role-selection.css",
  "Sign-In/Screens/role-selection/role-selection.js",
  "Sign-In/Screens/auth-layout.css",
  "Sign-In/Screens/password-utils.js",
  "Sign-In/Screens/responder-sign-in/sign-in.html",
  "Sign-In/Screens/responder-sign-in/sign-in.css",
  "Sign-In/Screens/responder-sign-in/sign-in.js",
  "Sign-In/Screens/sign-up-responder/create-account.html",
  "Sign-In/Screens/sign-up-responder/create-account.css",
  "Sign-In/Screens/sign-up-responder/create-account.js",
  "Sign-In/Screens/verification/verification.html",
  "Sign-In/Screens/verification/verification.css",
  "Sign-In/Screens/verification/verification.js",
  "Sign-In/Screens/approval-status/approval-status.html",
  "Sign-In/Screens/approval-status/approval-status.css",
  "Sign-In/Screens/approval-status/approval-status.js",
  "Sign-In/Screens/forgot-password/forgot-password.html",
  "Sign-In/Screens/forgot-password/forgot-password.css",
  "Sign-In/Screens/forgot-password/forgot-password.js",
  "Sign-In/Screens/new-password/new-password.html",
  "Sign-In/Screens/new-password/new-password.css",
  "Sign-In/Screens/new-password/new-password.js",
  "Responder today (avail, profile and history/responders(avail)/to.avail.html",
  "Responder today (avail, profile and history/responders(avail)/to.avail.css",
  "Responder today (avail, profile and history/responders(avail)/to.avail.js",
  "Responder today (avail, profile and history/responder today(busy)/to.busy.html",
  "Responder today (avail, profile and history/responder today(busy)/to.busy.css",
  "Responder today (avail, profile and history/responder today(busy)/to.busy.js",
  "Responder today (avail, profile and history/responder (break)/to.break.html",
  "Responder today (avail, profile and history/responder (break)/to.break.css",
  "Responder today (avail, profile and history/responder (break)/to.break.js",
  "Responder today (avail, profile and history/responder(off duty)/to.off duty.html",
  "Responder today (avail, profile and history/responder(off duty)/to.off duty.css",
  "Responder today (avail, profile and history/responder(off duty)/to.off duty.js",
  "Responder today (avail, profile and history/responder history/history.html",
  "Responder today (avail, profile and history/responder history/history.css",
  "Responder today (avail, profile and history/responder history/history.js",
  "Responder today (avail, profile and history/responder profile/profile.html",
  "Responder today (avail, profile and history/responder profile/profile.css",
  "Responder today (avail, profile and history/responder profile/profile.js",
  "Responder today (avail, profile and history/responder-verification/responder-verification.html",
  "Responder today (avail, profile and history/responder-verification/responder-verification.css",
  "Responder today (avail, profile and history/responder-verification/responder-verification.js"
];

self.addEventListener("install", (event) => {
  const files = PRECACHE_PATHS.map((path) => new URL(path, self.registration.scope).href);
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(files))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith("cebu-responder-shell-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.includes("/api/")) {
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      }).catch(async () => {
        if (request.mode === "navigate") {
          const fallback = await caches.match(new URL("index.html", self.registration.scope).href);
          if (fallback) return fallback;
        }
        return new Response("This screen is not available offline yet.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      });
    })
  );
});
