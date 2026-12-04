
document.addEventListener("DOMContentLoaded", () => {
  NearestMap.initialize({ listId: "firestationList" })
    .catch((error) => console.error("Unable to initialize the map:", error));
  loadFireStations();
});

async function loadFireStations() {
  const stationList = document.getElementById("firestationList");

  if (!stationList) return;

  stationList.textContent = "Loading fire stations...";

  try {
    const responders = await EmergencyApi.request("/api/responders", { auth: false });
    const stations = responders.filter(
      (responder) => NearestMap.categoryOf(responder) === "fire"
    );

    if (!Array.isArray(stations) || stations.length === 0) {
      stationList.textContent =
        "No fire stations are currently available.";
      NearestMap.setResponders([]);
      return;
    }

    NearestMap.renderCards(stations, stationList, "firestation-card", callFireStation);

  } catch (error) {
    console.error("Failed to load fire stations:", error);
    stationList.textContent =
      "Unable to load fire stations. Please try again.";
    NearestMap.setResponders([]);
  }
}

function goBack() {
  window.history.back();
}

function goToPage(page) {
  window.location.href = page;
}

function callFireStation(name, responder, button) {
  const confirmCall = confirm(
    "Send an emergency request regarding " + name + "?"
  );

  if (confirmCall) {
    NearestMap.reportCall(button, responder, "Fire");
  }
}
