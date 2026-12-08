
function goBack() {
  window.history.back();
}

function goToPage(page) {
  window.location.href = page;
}

function callResponder(name) {
  const confirmCall = confirm("Do you want to call " + name + "?");

  if (confirmCall) {
    alert("Please use the verified contact number shown on this page.");
  }
}

const outageForm = document.getElementById("outageForm");
const outageDescription = document.getElementById("outageDescription");
const submitOutageBtn = document.getElementById("submitOutageBtn");
const outageFeedback = document.getElementById("outageFeedback");
const outageReports = document.getElementById("outageReports");
const reportSyncStatus = document.getElementById("reportSyncStatus");

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    };

    return entities[character];
  });
}

function formatDate(value) {
  if (!value) {
    return "Date unavailable";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return date.toLocaleString();
}

function normalizeReports(payload) {
  if (Array.isArray(payload)) {
    return payload;
  }

  if (Array.isArray(payload?.incidents)) {
    return payload.incidents;
  }

  if (Array.isArray(payload?.reports)) {
    return payload.reports;
  }

  return [];
}

function renderReports(reports) {
  if (!Array.isArray(reports) || reports.length === 0) {
    outageReports.innerHTML =
      '<p class="empty-message">You have not submitted any outage reports yet.</p>';
    return;
  }

  outageReports.innerHTML = reports.map(report => {
    const description = escapeHTML(report.description || "No description");
    const status = escapeHTML(report.status || "Recorded");
    const incidentId = escapeHTML(report.id || "Pending");
    const createdAt = escapeHTML(formatDate(report.createdAt));

    return `
      <article class="report-card">
        <h3>Outage Report #${incidentId}</h3>

        <p class="report-description">${description}</p>

        <div class="report-meta">
          <span class="report-status">${status}</span>
          <span>${createdAt}</span>
        </div>
      </article>
    `;
  }).join("");
}

async function loadOutageReports() {
  const clientId = EmergencyApi.getClientId();

  try {
    const payload = await EmergencyApi.request(
      `/api/incidents/by-client/${encodeURIComponent(clientId)}`,
      { auth: false }
    );

    const reports = normalizeReports(payload);

    await OfflineStorage.saveOutageReports(clientId, reports);

    renderReports(reports);

    reportSyncStatus.textContent =
      "Connected · Your reports are up to date.";

  } catch (error) {
    try {
      const cached = await OfflineStorage.getOutageReports(clientId);

      if (cached && Array.isArray(cached.reports)) {
        renderReports(cached.reports);

        reportSyncStatus.textContent =
          `Saved offline data · Last synced: ${formatDate(cached.savedAt)}`;
      } else {
        renderReports([]);

        reportSyncStatus.textContent =
          "Backend unavailable · No saved reports found.";
      }
    } catch (storageError) {
      renderReports([]);

      reportSyncStatus.textContent =
        "Unable to load saved outage reports.";
    }
  }
}

outageForm.addEventListener("submit", async function (event) {
  event.preventDefault();

  const description = outageDescription.value.trim();

  if (!description) {
    outageFeedback.textContent =
      "Please enter a description of the power outage.";
    outageFeedback.hidden = false;
    return;
  }

  submitOutageBtn.disabled = true;
  submitOutageBtn.innerHTML =
    '<i class="fa-solid fa-spinner fa-spin"></i> Submitting...';

  outageFeedback.hidden = true;

  try {
    const incident = await EmergencyApi.createIncident(
      "Power outage",
      description
    );

    outageDescription.value = "";

    outageFeedback.textContent =
      `Your outage report #${incident.id} was successfully recorded. This does not automatically notify CEBECO or dispatch a crew.`;
    outageFeedback.hidden = false;

    await loadOutageReports();

  } catch (error) {
    outageFeedback.textContent =
      `${error.message} Your report was not confirmed as submitted. Please try again when the backend is available.`;
    outageFeedback.hidden = false;
  } finally {
    submitOutageBtn.disabled = false;
    submitOutageBtn.innerHTML =
      '<i class="fa-solid fa-paper-plane"></i> Submit Outage Report';
  }
});

loadOutageReports();
