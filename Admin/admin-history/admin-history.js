let incidents = [];
let activities = [];

let currentFilter = "all";
let currentTab = "incident";

function render() {
  const q = document.getElementById("searchInput").value.toLowerCase();
  const incidentView = document.getElementById("incidentView");
  const activityView = document.getElementById("activityView");

  incidentView.innerHTML = incidents
    .filter(i => currentFilter === "all" || i.type === currentFilter)
    .filter(i => (i.title + i.place).toLowerCase().includes(q))
    .map(i => `
      <div class="card">
        <h3>${i.title}</h3>
        <p>${i.place}</p>
        <span class="badge ${i.status === 'Resolved' ? 'resolved' : 'false'}">${i.status}</span>
        <span class="badge ${i.priority.includes('High') ? 'high' : 'med'}">${i.priority}</span>
      </div>`).join("");

  activityView.innerHTML = activities
    .filter(a => a.text.toLowerCase().includes(q))
    .map(a => `<div class="activity-item"><b>${a.text}</b><span>${a.time}</span></div>`).join("");
}

document.querySelectorAll(".tab").forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll(".tab").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentTab = btn.dataset.tab;
    document.getElementById("incidentView").classList.toggle("hidden", currentTab !== "incident");
    document.getElementById("activityView").classList.toggle("hidden", currentTab !== "activity");
    document.getElementById("filters").style.display = currentTab === "incident" ? "flex" : "none";
  };
});

document.querySelectorAll(".filter").forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll(".filter").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentFilter = btn.dataset.filter;
    render();
  };
});

document.getElementById("searchInput").oninput = render;

document.getElementById("exportBtn").onclick = () => {
  let csv = "Title,Place,Status,Priority\n";
  incidents.forEach(i => csv += `"${i.title}","${i.place}","${i.status}","${i.priority}"\n`);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "history-report.csv";
  a.click();
};

render();
const clean = (value) => String(value || "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
(async function () {
  try {
    const [records, events] = await Promise.all([
      EmergencyApi.request("/api/admin/incidents", { role: "admin" }),
      EmergencyApi.request("/api/admin/activity", { role: "admin" })
    ]);
    incidents = records.map((r) => ({
      title: clean(r.category), place: clean(`${r.description || "No details"} - ${new Date(r.createdAt).toLocaleString()}`),
      status: clean(r.status), priority: clean(r.priority), type: r.status === "RESOLVED" ? "available" : "busy"
    }));
    activities = events.map((e) => ({ text: clean(`${e.action} (${e.entityType})`), time: new Date(e.createdAt).toLocaleString() }));
    render();
  } catch (error) {
    alert(error.message);
  }
})();
