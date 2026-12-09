
// BACK BUTTON
function goBack() {
  window.history.back();
}

// NAVIGATION
function goToPage(page) {
  window.location.href = page;
}

// CALL POWER OUTAGE RESPONDER
function callResponder(name) {

  const confirmCall = confirm(
    "Do you want to call " + name + "?"
  );

  if (confirmCall) {
    alert("You selected " + name + ".");
  }

}

window.NearestMap.initialize({ listId: "outageList" })
  .catch((error) => console.error("Unable to initialize the power outage map:", error));
