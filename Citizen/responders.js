const filterButtons = document.querySelectorAll(".filter-button");
const responderList = document.querySelector(".responder-list");
const feedback = document.querySelector(".feedback");
const svgNamespace = "http://www.w3.org/2000/svg";
const iconShapes = {
  ambulance: [
    ["path", { d: "M3 19V9a2 2 0 0 1 2-2h14v12" }],
    ["path", { d: "M19 12h5l4 4v3H19" }],
    ["circle", { cx: "7", cy: "21", r: "2.5" }],
    ["circle", { cx: "24", cy: "21", r: "2.5" }],
    ["path", { d: "M11 10v5m-2.5-2.5h5" }]
  ],
  fire: [
    ["path", { d: "M17.8 3.8c.5 4.1-1 6.5-3.2 8.2-.5-2.8-2.1-5.2-4.6-7.7.2 4.4-4.4 7.2-4.4 12.1a10.4 10.4 0 0 0 20.8 0c0-5.1-3.7-9.8-8.6-12.6Z" }],
    ["path", { d: "M12 22a4.2 4.2 0 0 0 4.2-4.2c0-1.4-.7-2.7-1.9-3.8-.1 1.4-.8 2.2-1.7 2.8-.4-1.1-1.2-2-2.2-2.8-.1 1.8-2.6 3.3-2.6 5.3A4.2 4.2 0 0 0 12 22Z" }]
  ],
  shield: [
    ["path", { d: "M16 3 26 7v7c0 6.1-4.4 10.1-10 13-5.6-2.9-10-6.9-10-13V7l10-4Z" }],
    ["path", { d: "m11.5 15.5 3 3 6-6" }]
  ],
  police: [
    ["path", { d: "M5 22h22l-1.8-9H6.8L5 22Z" }],
    ["path", { d: "M8 13c.7-3.3 2.8-5 8-5s7.3 1.7 8 5M10 17h12" }],
    ["path", { d: "M16 3v2M8.5 5.5l1.2 1.7m12.8-1.7-1.2 1.7M4.5 9l2 .7m19-.7-2 .7" }],
    ["circle", { cx: "16", cy: "11", r: "1.5" }]
  ]
};

function createResponderIcon(unitType) {
  const type = unitType.toLowerCase();
  const kind = type.includes("ambulance")
    ? "ambulance"
    : type.includes("fire")
      ? "fire"
      : type.includes("police")
        ? "police"
        : "shield";
  const svg = document.createElementNS(svgNamespace, "svg");
  svg.setAttribute("viewBox", "0 0 32 32");
  svg.setAttribute("aria-hidden", "true");
  iconShapes[kind].forEach(([tagName, attributes]) => {
    const shape = document.createElementNS(svgNamespace, tagName);
    Object.entries(attributes).forEach(([name, value]) => shape.setAttribute(name, value));
    svg.append(shape);
  });
  return svg;
}

function renderResponders(responders) {
  responderList.replaceChildren();
  responders.forEach((responder) => {
    const card = document.createElement("article");
    const status = responder.availability.toLowerCase();
    card.className = "station-card responder-card";
    card.dataset.status = status;

    const icon = document.createElement("div");
    icon.className = "fire-icon responder-directory-icon";
    icon.setAttribute("aria-hidden", "true");
    const unitType = `${responder.unitType || ""} ${responder.unitName || ""}`.toLowerCase();
    icon.append(createResponderIcon(unitType));

    const info = document.createElement("div");
    info.className = "station-info";
    const name = document.createElement("h2");
    name.textContent = responder.unitName || responder.fullName;
    const location = document.createElement("p");
    location.className = "station-location";
    location.textContent = responder.baseStation || responder.unitType;
    const row = document.createElement("div");
    row.className = "status-row";
    const availability = document.createElement("span");
    availability.className = `availability ${status}`;
    const statusDot = document.createElement("span");
    statusDot.className = "status-dot";
    statusDot.setAttribute("aria-hidden", "true");
    availability.append(statusDot);
    const statusLabel = status
      .split("_")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
    availability.append(document.createTextNode(statusLabel));
    const distance = document.createElement("span");
    distance.className = "distance";
    distance.textContent = responder.distanceKm == null ? "" : `${responder.distanceKm.toFixed(1)}km`;
    row.append(availability, distance);
    info.append(name, location, row);

    const button = document.createElement("button");
    button.className = "call-btn";
    button.type = "button";
    button.dataset.id = responder.id;
    button.dataset.responder = responder.unitName || responder.fullName;
    button.textContent = "Call";
    card.append(icon, info, button);
    responderList.append(card);
  });
}

async function loadResponders() {
  try {
    const responders = await EmergencyApi.request("/api/responders", { auth: false });
    renderResponders(responders);
    applyFilter(document.querySelector(".filter-button.selected")?.dataset.filter || "all");
  } catch (error) {
    feedback.textContent = error.message;
    feedback.hidden = false;
  }
}

function applyFilter(filter) {
  responderList.querySelectorAll(".responder-card").forEach((card) => {
    card.hidden = filter !== "all" && card.dataset.status !== filter;
  });
}

filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const filter = button.dataset.filter;
    filterButtons.forEach((filterButton) => {
      const selected = filterButton === button;
      filterButton.classList.toggle("selected", selected);
      filterButton.setAttribute("aria-pressed", String(selected));
    });
    applyFilter(filter);
  });
});

responderList.addEventListener("click", async (event) => {
  const button = event.target.closest(".call-btn");
  if (!button) return;
  button.disabled = true;
  try {
    const incident = await EmergencyApi.createIncident(
      "Responder request",
      `Citizen requested ${button.dataset.responder}.`
    );
    feedback.textContent = incident.localOnly
      ? "Request saved on this device, but not sent to responders. It will sync when the backend is available. Call 911 directly for immediate emergencies."
      : `Request recorded as incident #${incident.id}. This app does not place phone calls or notify dispatch.`;
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    feedback.hidden = false;
    button.disabled = false;
  }
});
const logNav = document.querySelector('[data-nav="Log"]');
if (logNav) {
  logNav.addEventListener("click", () => {
    window.location.href = "log.html";
  });
}

loadResponders();
