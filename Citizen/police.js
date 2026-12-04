
document.addEventListener("DOMContentLoaded", () => {
  NearestMap.initialize({ listId: "policeList" })
    .catch((error) => console.error("Unable to initialize the map:", error));
  loadPoliceStations();
});

async function loadPoliceStations() {
  const list = document.getElementById("policeList");
  try {
    const responders = await EmergencyApi.request("/api/responders", { auth: false });
    const stations = responders.filter(
      (responder) => NearestMap.categoryOf(responder) === "police"
    );
    NearestMap.renderCards(stations, list, "police-card", callPolice);
  } catch (error) {
    console.error("Failed to load police stations:", error);
    list.textContent = "Unable to load police stations. Please try again.";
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

// CALL POLICE STATION
function callPolice(name, responder, button) {
  const confirmCall = confirm(
    "Send an emergency request regarding " + name + "?"
  );

  if (confirmCall) {
    NearestMap.reportCall(button, responder, "Police");
  }
}
