const logoutButton = document.querySelector("#logoutBtn");
document.querySelector(".back-btn").addEventListener("click", () => { window.location.href = "../live.html"; });
document.querySelector("#historyBtn").addEventListener("click", () => { window.location.href = "../admin-history/admin-history.html"; });

EmergencyApi.request("/api/admin/auth/me", { role: "admin" }).then((admin) => {
    document.querySelector(".profile-info h3").textContent = admin.fullName;
    document.querySelector(".profile-info span").textContent = admin.email;
}).catch(() => { window.location.replace("../../Sign-In/Screens/responder-sign-in/sign-in.html"); });

logoutButton.addEventListener("click", async () => {

    const confirmLogout = confirm(
        "Are you sure you want to log out?"
    );


    if(confirmLogout){

        try {
            await EmergencyApi.request("/api/admin/auth/logout", { method: "POST", role: "admin" });
        } catch (error) {
            console.error("Logout request failed:", error);
        }
        sessionStorage.removeItem("adminAuthToken");

        window.location.href = "../../Sign-In/Screens/responder-sign-in/sign-in.html";

    }

});



