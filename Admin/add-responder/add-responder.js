const form = document.getElementById("responderForm");
const message = document.getElementById("formMessage");
const submitButton = form.querySelector('[type="submit"]');

if (!sessionStorage.getItem("adminAuthToken")) {
    window.location.replace("../admin-signin.html");
}

document.querySelector(".back-btn").addEventListener("click", () => {
    window.location.href = "../team.html";
});

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submitButton.disabled = true;
    message.textContent = "";

    try {
        await EmergencyApi.request("/api/admin/responders", {
            method: "POST",
            role: "admin",
            body: {
                fullName: form.elements.fullName.value.trim(),
                phone: form.elements.phone.value.trim(),
                unitType: form.elements.unitType.value,
                unitName: form.elements.unitName.value.trim(),
                baseStation: form.elements.baseStation.value.trim(),
                availability: "OFF_DUTY"
            }
        });
        message.textContent = "Responder unit added to the roster. No account or invitation was created.";
        form.reset();
    } catch (error) {
        message.textContent = error.message;
    } finally {
        submitButton.disabled = false;
    }
});