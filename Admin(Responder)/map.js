(async function () {
  const list = document.getElementById("unitList");
  try {
    const units = (await EmergencyApi.request("/api/admin/responders", { role: "admin" }))
      .filter((unit) => unit.approvalStatus === "APPROVED" && unit.active);
    list.textContent = units.length ? "" : "No approved units yet.";
    units.forEach((unit) => {
      const row = document.createElement("p");
      row.textContent = `${unit.unitName || unit.fullName} · ${unit.baseStation || "No base station"} · ${unit.availability.replace("_", " ")}`;
      list.append(row);
    });
  } catch (error) {
    list.textContent = error.message;
  }
})();
