const currentPage = window.location.pathname.split("/").pop() || "log.html";
const content = document.querySelector(".log-content");
const clientId = EmergencyApi.getClientId();

document.querySelectorAll(".bottom-nav a").forEach((link) => {
  const linkPage = new URL(link.href).pathname.split("/").pop();
  const isCurrentPage = linkPage === currentPage;
  link.classList.toggle("active", isCurrentPage);
  if (isCurrentPage) {
    link.setAttribute("aria-current", "page");
  } else {
    link.removeAttribute("aria-current");
  }
});

async function loadActivityLog() {
  const responderToken = sessionStorage.getItem(EmergencyApi.tokenKey("responder"));
  let incidents = [];
  let gpsRecords = [];
  const errors = [];

  try {
    incidents = await EmergencyApi.request(`/api/incidents/by-client/${encodeURIComponent(clientId)}`, {
      auth: false
    });
  } catch (error) {
    errors.push(error.message);
  }

  if (responderToken) {
    try {
      gpsRecords = await EmergencyApi.request("/api/responder/gps/history?limit=100");
    } catch (error) {
      errors.push(`Responder GPS history: ${error.message}`);
    }
  }

  const activities = [
    ...incidents.map((incident) => ({
      kind: "incident",
      timestamp: incident.createdAt,
      record: incident
    })),
    ...gpsRecords.map((record) => ({
      kind: "gps",
      timestamp: record.timestamp,
      record
    }))
  ].sort((first, second) =>
    new Date(second.timestamp).getTime() - new Date(first.timestamp).getTime()
  );

  if (activities.length) {
    content.classList.add("has-activities");
    const emptyState = content.querySelector(".empty-state");
    if (emptyState) emptyState.remove();
    activities.forEach(({ kind, record }) => {
      content.append(kind === "gps" ? createGpsCard(record) : createIncidentCard(record));
    });
  }

  if (errors.length) {
    const message = document.createElement("p");
    message.className = "feedback";
    message.textContent = errors.join(" ");
    content.append(message);
  }
}

function createIncidentCard(incident) {
  const card = document.createElement("article");
  card.className = "incident-log-card";
  const heading = document.createElement("h2");
  heading.textContent = incident.category;
  const details = document.createElement("p");
  details.textContent = incident.description || "No details provided.";
  const status = document.createElement("span");
  status.textContent = incident.status.replace("_", " ");
  const created = document.createElement("time");
  created.dateTime = incident.createdAt;
  created.textContent = new Date(incident.createdAt).toLocaleString();
  card.append(heading, details, status, created);
  return card;
}

function createGpsCard(record) {
  const card = document.createElement("article");
  card.className = "gps-log-card";
  const heading = document.createElement("h2");
  heading.textContent = "Responder GPS update";
  const details = document.createElement("p");
  details.textContent =
    `${Number(record.latitude).toFixed(5)}, ${Number(record.longitude).toFixed(5)} | ` +
    `+/- ${Number(record.accuracy).toFixed(0)} m accuracy`;
  const worker = document.createElement("span");
  worker.textContent = `Worker #${record.workerId}`;
  const recorded = document.createElement("time");
  recorded.dateTime = record.timestamp;
  recorded.textContent = new Date(record.timestamp).toLocaleString();
  card.append(heading, details, worker, recorded);
  return card;
}

loadActivityLog();
