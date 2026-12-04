const contactButton = document.getElementById("contact");
const logoutButton = document.getElementById("logout");

ResponderApp.load();

if (contactButton) {
  contactButton.addEventListener("click", function () {
    window.alert("Contact your city emergency administration for account support.");
  });
}

if (logoutButton) {
  logoutButton.addEventListener("click", async function () {
    if (!confirm("Log out of your responder account?")) return;
    if (window.ResponderTracking) window.ResponderTracking.stopForSignOut();
    let logoutError;
    try {
      await EmergencyApi.request("/api/responder/logout", { method: "POST" });
    } catch (error) {
      logoutError = error;
    }
    sessionStorage.removeItem("responderAuthToken");
    localStorage.removeItem("responderVerified");
    localStorage.removeItem("responderApprovalStatus");
    localStorage.removeItem("responderTrackingProfile");
    localStorage.removeItem("responderTrackingWorkerId");
    if (logoutError) {
      window.alert(`Signed out on this device, but the server session could not be revoked: ${logoutError.message}`);
    }
    window.location.replace("../../Sign-In/Screens/responder-sign-in/sign-in.html");
  });
}
