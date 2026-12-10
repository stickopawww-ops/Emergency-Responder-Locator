const backButton = document.querySelector(".back-btn");
const logoutButton = document.querySelector("#logoutBtn");
const profileMessage = document.getElementById("profileMessage");

if (!sessionStorage.getItem("adminAuthToken")) {
    window.location.replace("../admin-signin.html");
}

backButton.addEventListener("click", () => {
    window.location.href = "../live.html";
});

async function loadProfile() {
    try {
        const admin = await EmergencyApi.request("/api/admin/auth/me", { role: "admin" });
        document.getElementById("adminName").textContent = admin.fullName;
        document.getElementById("adminEmail").textContent = admin.email;
        document.getElementById("adminInitials").textContent = admin.fullName
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0].toUpperCase())
            .join("");
    } catch (error) {
        profileMessage.textContent = error.message;
        if (error.status === 401 || error.status === 403) {
            sessionStorage.removeItem("adminAuthToken");
            window.location.replace("../admin-signin.html");
        }
    }
}

logoutButton.addEventListener("click", async () => {
    if (!window.confirm("Are you sure you want to log out?")) return;
    logoutButton.disabled = true;
    try {
        await EmergencyApi.request("/api/admin/auth/logout", { method: "POST", role: "admin" });
    } catch (error) {
        console.error("Could not revoke the admin session on the server.", error);
        window.alert(`Signed out on this device, but the server session could not be revoked: ${error.message}`);
    } finally {
        sessionStorage.removeItem("adminAuthToken");
        window.location.href = "../admin-signin.html";
    }
});

loadProfile();