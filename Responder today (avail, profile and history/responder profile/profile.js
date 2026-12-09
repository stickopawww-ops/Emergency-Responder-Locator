const contactButton = document.getElementById("contact");
const logoutButton = document.getElementById("logout");
const profileForm = document.getElementById("profileEditor");
const editProfileButton = document.getElementById("editProfileButton");
const profileMessage = document.getElementById("profileMessage");
const profileFields = {
  fullName: document.getElementById("editName"),
  agencyId: document.getElementById("editAgencyId"),
  unitName: document.getElementById("editUnitName"),
  baseStation: document.getElementById("editStation")
};

(async function loadProfile() {
  const profile = await ResponderApp.load();
  if (!profile) return;
  profileFields.fullName.value = profile.fullName || "";
  profileFields.agencyId.value = profile.agencyId || "";
  profileFields.unitName.value = profile.unitName || "";
  profileFields.baseStation.value = profile.baseStation || "";
})();

editProfileButton.addEventListener("click", () => {
  profileForm.hidden = false;
  editProfileButton.hidden = true;
  profileFields.fullName.focus();
});

document.getElementById("cancelEdit").addEventListener("click", () => {
  profileForm.hidden = true;
  editProfileButton.hidden = false;
  profileMessage.textContent = "";
});

profileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const saveButton = document.getElementById("saveProfile");
  saveButton.disabled = true;
  profileMessage.textContent = "Saving profile...";
  try {
    await EmergencyApi.request("/api/responder/me", {
      method: "PATCH",
      body: {
        fullName: profileFields.fullName.value.trim(),
        agencyId: profileFields.agencyId.value.trim(),
        unitName: profileFields.unitName.value.trim(),
        baseStation: profileFields.baseStation.value.trim()
      }
    });
    profileForm.hidden = true;
    editProfileButton.hidden = false;
    await ResponderApp.load();
    profileMessage.textContent = "Profile updated.";
  } catch (error) {
    profileMessage.textContent = `Profile could not be saved: ${error.message}`;
  } finally {
    saveButton.disabled = false;
  }
});

if (contactButton) {
  contactButton.addEventListener("click", function () {
    window.alert("Contact your city emergency administration for account support.");
  });
}

if (logoutButton) {
  logoutButton.addEventListener("click", async function () {
    if (!confirm("Log out of your responder account?")) return;
    try {
      await EmergencyApi.request("/api/responder/logout", { method: "POST" });
      sessionStorage.removeItem("responderAuthToken");
      localStorage.removeItem("responderVerified");
      localStorage.removeItem("responderApprovalStatus");
      window.location.replace("../../Sign-In/Screens/responder-sign-in/sign-in.html");
    } catch (error) {
      profileMessage.textContent = `Could not log out: ${error.message}`;
    }
  });
}
