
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
  const type = (unitType || "").toLowerCase();

  const kind = type.includes("ambulance") || type.includes("medical")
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

    Object.entries(attributes).forEach(([name, value]) => {
      shape.setAttribute(name, value);
    });

    svg.append(shape);
  });

  return svg;
}

function renderResponders(responders, dataStatus, savedAt = null) {
  responderList.replaceChildren();

  const information = document.createElement("p");
  information.className = "offline-data-status";
  information.textContent = dataStatus;

  if (savedAt) {
    information.textContent +=
      " — Last updated: " + new Date(savedAt).toLocaleString();
  }

  responderList.append(information);

  if (responders.length === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.textContent = "No responders are currently listed.";
    responderList.append(emptyMessage);
    return;
  }

  responders.forEach((responder) => {
    const card = document.createElement("article");

    const status = String(responder.availability || "UNKNOWN").toLowerCase();

    card.className = "station-card responder-card";
    card.dataset.status = status;

    const icon = document.createElement("div");
    icon.className = "fire-icon responder-directory-icon";
    icon.setAttribute("aria-hidden", "true");

    const unitType =
      `${responder.unitType || ""} ${responder.unitName || ""}`;

    icon.append(createResponderIcon(unitType));

    const info = document.createElement("div");
    info.className = "station-info";

    const name = document.createElement("h2");
    name.textContent =
      responder.unitName || responder.fullName || "Emergency Responder";

    const location = document.createElement("p");
    location.className = "station-location";
    location.textContent =
      responder.baseStation || responder.unitType || "Location not provided";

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

    distance.textContent =
      typeof responder.distanceKm === "number" &&
      Number.isFinite(responder.distanceKm)
        ? `${responder.distanceKm.toFixed(1)}km`
        : "";

    row.append(availability, distance);
    info.append(name, location, row);

    const button = document.createElement("button");
    button.className = "call-btn";
    button.type = "button";
    button.dataset.id = responder.id || "";
    button.dataset.responder = name.textContent;
    button.textContent = "Call";

    card.append(icon, info, button);
    responderList.append(card);
  });

  applyFilter(
    document.querySelector(".filter-button.selected")?.dataset.filter || "all"
  );
}

async function loadResponders() {
  if (!responderList) return;

  try {
    const responders = await window.EmergencyApi.request(
      "/api/responders",
      { auth: false }
    );

    if (!Array.isArray(responders)) {
      throw new Error("Invalid responder data received.");
    }

    try {
      await window.OfflineStorage.saveResponders(
        "AllResponders",
        responders
      );
    } catch (storageError) {
      console.error("Unable to save responder data:", storageError);
    }

    renderResponders(responders, "LIVE DATA");

  } catch (error) {
    console.error("Unable to load live responders:", error);

    try {
      const savedData = await window.OfflineStorage.getResponders(
        "AllResponders"
      );

      if (savedData && Array.isArray(savedData.responders)) {
        renderResponders(
          savedData.responders,
          "SAVED OFFLINE DATA",
          savedData.savedAt
        );
      } else {
        responderList.textContent =
          "No saved responder information is available. " +
          "Reconnect to the backend to load responders.";
      }

    } catch (storageError) {
      console.error("Unable to retrieve saved responder data:", storageError);

      responderList.textContent =
        "Unable to load responders or saved offline information.";
    }
  }
}

function applyFilter(filter) {
  if (!responderList) return;

  responderList.querySelectorAll(".responder-card").forEach((card) => {
    card.hidden =
      filter !== "all" && card.dataset.status !== filter;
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

if (responderList) {
  responderList.addEventListener("click", async (event) => {
    const button = event.target.closest(".call-btn");

    if (!button) return;

    button.disabled = true;

    try {
      const incident = await window.EmergencyApi.createIncident(
        "Responder request",
        `Citizen requested ${button.dataset.responder}.`
      );

      feedback.textContent =
        `Request recorded as incident #${incident.id}. ` +
        "This app does not place phone calls or notify dispatch.";

    } catch (error) {
      feedback.textContent = error.message;

    } finally {
      if (feedback) {
        feedback.hidden = false;
      }

      button.disabled = false;
    }
  });
}

loadResponders();
