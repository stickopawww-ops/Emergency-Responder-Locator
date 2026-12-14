// Current picture only: open incidents and approved units. Resolved incidents live in History.
(async function () {
  const list = document.getElementById("unitList");
  const box = document.getElementById("adminMap");
  try {
    const [responders, incidents] = await Promise.all([
      EmergencyApi.request("/api/admin/responders", { role: "admin" }),
      EmergencyApi.request("/api/admin/incidents", { role: "admin" })
    ]);
    const units = responders.filter((u) => u.approvalStatus === "APPROVED" && u.active);
    const open = incidents.filter((i) => i.status !== "RESOLVED");
    const safe = (v) => String(v || "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

    if (window.L) {
      const map = L.map(box).setView([10.3157, 123.8854], 11);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, crossOrigin: true,
        attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
      const points = [];
      const pin = (item, color, label) => {
        if (item.latitude == null || item.longitude == null) return;
        points.push([item.latitude, item.longitude]);
        L.circleMarker([item.latitude, item.longitude], { radius: 9, color: "#fff", weight: 2, fillColor: color, fillOpacity: 1 })
          .bindPopup(label).addTo(map);
      };
      units.forEach((u) => pin(u, u.availability === "AVAILABLE" ? "#1b6b3a" : "#d98200", safe(u.unitName || u.fullName)));
      open.forEach((i) => pin(i, "#b3261e", safe(`${i.category}: ${i.description || ""}`)));
      if (points.length) map.fitBounds(points, { padding: [30, 30], maxZoom: 15 });
    } else {
      box.textContent = "Map needs an internet connection the first time.";
    }

    list.textContent = units.length ? "" : "No approved units yet.";
    units.forEach((unit) => {
      const row = document.createElement("p");
      row.textContent = `${unit.unitName || unit.fullName} · ${unit.availability.replace("_", " ")}`
        + (unit.latitude == null ? " · no station location yet" : "");
      list.append(row);
    });
  } catch (error) {
    list.textContent = error.message;
  }
})();
