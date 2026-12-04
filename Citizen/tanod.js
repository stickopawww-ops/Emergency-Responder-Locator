
document.addEventListener("DOMContentLoaded", () => {
  NearestMap.initialize({ listId: "tanodList" })
    .catch((error) => console.error("Unable to initialize the map:", error));
  loadTanodUnits();
});

async function loadTanodUnits() {
  const list = document.getElementById("tanodList");
  try {
    const responders = await EmergencyApi.request("/api/responders", { auth: false });
    const units = responders.filter(
      (responder) => NearestMap.categoryOf(responder) === "tanod"
    );
    NearestMap.renderCards(units, list, "tanod-card", callTanod);
  } catch (error) {
    console.error("Failed to load barangay tanod units:", error);
    list.textContent = "Unable to load barangay tanod units. Please try again.";
    NearestMap.setResponders([]);
  }
}

// BACK BUTTON
function goBack() {
  window.history.back();
}

// NAVIGATION
function goToPage(page) {
  window.location.href = page;
}

// CALL TANOD
function callTanod(name, responder, button) {
  const confirmCall = confirm("Send an emergency request regarding " + name + "?");

  if (confirmCall) {
    NearestMap.reportCall(button, responder, "Barangay Tanod");
  }
}
