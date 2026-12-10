const incidentView = document.getElementById("incidentView");
const activityView = document.getElementById("activityView");
const searchInput = document.getElementById("searchInput");
const filters = document.getElementById("filters");
const tabs = document.querySelectorAll(".tab");
const filterButtons = document.querySelectorAll(".filter");
let incidents = [];
let currentFilter = "ALL";
let currentTab = "incident";

if (!sessionStorage.getItem("adminAuthToken")) {
  window.location.replace("../admin-signin.html");
}

function visibleIncidents() {
  const query = searchInput.value.trim().toLowerCase();
  return incidents.filter((incident) => {
    const matchesStatus = currentFilter === "ALL" || incident.status === currentFilter;
    const searchable = [
      incident.id,
      incident.category,
      incident.description,
      incident.assignedResponderName,
      incident.status,
      incident.priority
    ].filter(Boolean).join(" ").toLowerCase();
    return matchesStatus && searchable.includes(query);
  });
}

function renderIncidents() {
  incidentView.replaceChildren();
  const visible = visibleIncidents();

  if (!visible.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = incidents.length ? "No incidents match this filter." : "No incidents have been recorded.";
    incidentView.append(empty);
    return;
  }

  visible.forEach((incident) => {
    const card = document.createElement("article");
    card.className = "card";

    const title = document.createElement("h3");
    title.textContent = `Incident #${incident.id} · ${incident.category}`;

    const details = document.createElement("p");
    details.textContent = incident.description || "No details provided.";

    const assignment = document.createElement("p");
    assignment.textContent = incident.assignedResponderName
      ? `Assigned to ${incident.assignedResponderName}`
      : "Unassigned";

    const status = document.createElement("span");
    status.className = `badge ${incident.status.toLowerCase()}`;
    status.textContent = incident.status;

    const priority = document.createElement("span");
    priority.className = `badge ${incident.priority.toLowerCase()}`;
    priority.textContent = `${incident.priority} priority`;

    const created = document.createElement("time");
    created.dateTime = incident.createdAt;
    created.textContent = new Date(incident.createdAt).toLocaleString();

    card.append(title, details, assignment, status, priority, created);
    incidentView.append(card);
  });
}

async function loadIncidents() {
  incidentView.textContent = "Loading incident history...";
  try {
    incidents = await EmergencyApi.request("/api/admin/incidents", { role: "admin" });
    renderIncidents();
  } catch (error) {
    incidentView.textContent = error.message;
    if (error.status === 401 || error.status === 403) {
      sessionStorage.removeItem("adminAuthToken");
      window.location.replace("../admin-signin.html");
    }
  }
}

tabs.forEach((button) => {
  button.addEventListener("click", () => {
    currentTab = button.dataset.tab;
    tabs.forEach((tab) => tab.classList.toggle("active", tab === button));
    incidentView.classList.toggle("hidden", currentTab !== "incident");
    activityView.classList.toggle("hidden", currentTab !== "activity");
    filters.classList.toggle("hidden", currentTab !== "incident");
    searchInput.placeholder = currentTab === "incident"
      ? "Search incidents, units, or status"
      : "Activity log is not available";
  });
});

filterButtons.forEach((button) => {
  button.addEventListener("click", () => {
    currentFilter = button.dataset.filter;
    filterButtons.forEach((filter) => filter.classList.toggle("active", filter === button));
    renderIncidents();
  });
});

searchInput.addEventListener("input", renderIncidents);

document.getElementById("exportBtn").addEventListener("click", () => {
  const rows = [
    ["ID", "Category", "Description", "Status", "Priority", "Assigned Unit", "Created At"],
    ...visibleIncidents().map((incident) => [
      incident.id,
      incident.category,
      incident.description || "",
      incident.status,
      incident.priority,
      incident.assignedResponderName || "",
      incident.createdAt
    ])
  ];
  const csv = rows.map((row) =>
    row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")
  ).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "incident-history.csv";
  link.click();
  URL.revokeObjectURL(url);
});

loadIncidents();
