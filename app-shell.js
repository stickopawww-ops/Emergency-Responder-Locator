(function () {
  const root = new URL(".", document.currentScript.src).href;
  const here = decodeURIComponent(location.pathname);
  const role = here.includes("/Citizen/") ? "citizen" : here.includes("/Responder today") ? "responder"
    : /\/Admin(\(Responder\))?\//.test(here) ? "admin" : "";
  const R = "Responder today (avail, profile and history/";
  const menus = {
    citizen: [["Find", "Citizen/citizen.html"], ["Responders", "Citizen/responders.html"], ["Log", "Citizen/log.html"]],
    responder: [["Today", R + "responders(avail)/to.avail.html"], ["History", R + "responder history/histo.html"], ["Profile", R + "responder profile/profile.html"]],
    admin: [["Live", "Admin/live.html"], ["Map", "Admin(Responder)/map.html"], ["Approval", "Admin/approval.html"], ["Team", "Admin/team.html"]]
  };
  if (role === "admin") document.body.classList.add("is-admin");
  if (role && document.querySelector(".bottom-nav, .nav")) {
    const nav = document.createElement("nav");
    nav.className = "app-nav";
    menus[role].forEach(([label, path]) => {
      const a = document.createElement("a");
      a.href = new URL(encodeURI(path), root).href;
      a.textContent = label;
      const active = here.endsWith("/" + path) || (label === "Today" && /to\.(avail|busy|break|off)/.test(here))
        || (label === "Find" && !/responders\.html|log\.html/.test(here));
      if (active) a.setAttribute("aria-current", "page");
      nav.append(a);
    });
    document.body.append(nav);
    document.body.classList.add("has-nav");
  }

  if ("serviceWorker" in navigator) navigator.serviceWorker.register(root + "sw.js").catch(() => {});
  if (role !== "citizen") return;

  const API = "http://localhost:8080";
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
  let units = read("directory");
  let position = null;
  fetch(API + "/api/responders").then((r) => r.ok ? r.json() : Promise.reject())
    .then((list) => { units = list; write("directory", list); }).catch(() => {});
  if (navigator.geolocation) navigator.geolocation.getCurrentPosition((p) => { position = p.coords; }, () => {});

  let sending = false;
  async function flush() {
    if (sending) return;
    sending = true;
    try {
      let item;
      while ((item = read("pendingReports")[0])) {
        const response = await fetch(API + "/api/incidents", { method: "POST", keepalive: true,
          headers: { "Content-Type": "application/json" }, body: JSON.stringify(item) });
        if (!response.ok && response.status >= 500) break;
        write("pendingReports", read("pendingReports").slice(1));
      }
    } catch {} finally { sending = false; }
  }
  addEventListener("online", flush);
  flush();

  // Every Call button: dial right away, and record the request (queued while offline).
  document.addEventListener("click", (event) => {
    const button = event.target.closest(".call-btn");
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    let card = button.parentElement;
    const nameOf = (u) => u.unitName || u.fullName;
    const find = () => units.filter((u) => card.textContent.includes(nameOf(u)))
      .sort((a, b) => nameOf(b).length - nameOf(a).length)[0];
    let unit = find();
    if (!unit && card.parentElement) { card = card.parentElement; unit = find(); }
    if (unit && window.EmergencyApi) {
      write("pendingReports", [...read("pendingReports"), {
        clientId: EmergencyApi.getClientId(), responderId: unit.id, category: unit.unitType,
        description: "Citizen called " + nameOf(unit) + ".", priority: "HIGH",
        latitude: position ? position.latitude : null, longitude: position ? position.longitude : null }]);
      flush();
    }
    location.href = "tel:" + ((unit && unit.phone) || "911");
  }, true);
})();
