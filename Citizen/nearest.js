
document.addEventListener("DOMContentLoaded", () => {
  NearestMap.initialize({ listId: "nearestList" })
    .catch((error) => console.error("Unable to initialize the map:", error));
  loadNearbyResponders();
});

async function loadNearbyResponders() {
  const list = document.getElementById("nearestList");
  try {
    const responders = await EmergencyApi.request("/api/responders", { auth: false });
    const nearbyResponders = responders.filter(
      (responder) => NearestMap.categoryOf(responder) !== null
    );
    NearestMap.renderCards(nearbyResponders, list, "responder-card", callResponder);
  } catch (error) {
    console.error("Failed to load nearby responders:", error);
    list.textContent = "Unable to load nearby responders. Please try again.";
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

// CALL RESPONDER
function callResponder(name, responder, button) {

  const confirmCall = confirm(
    "Send an emergency request regarding " + name + "?"
  );

  if (confirmCall) {
    NearestMap.reportCall(button, responder);
  }
}
