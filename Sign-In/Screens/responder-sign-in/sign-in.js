const signinForm = document.getElementById("signinForm");
const mobileNumber = document.getElementById("mobileNumber");
const password = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");
const message = document.getElementById("message");
const forgotPassword = document.getElementById("forgotPassword");

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("../../../map-service-worker.js")
        .then((registration) => registration.update())
        .catch((error) => console.error("Offline responder app could not be installed:", error));
}

mobileNumber.addEventListener("input", () => {
    mobileNumber.value = mobileNumber.value.replace(/\D/g, "").slice(0, 10);
});

forgotPassword.addEventListener("click", () => {
    const number = mobileNumber.value.replace(/\D/g, "");
    if (/^\d{10}$/.test(number)) {
        localStorage.setItem("passwordResetPhoneDraft", number);
    } else {
        localStorage.removeItem("passwordResetPhoneDraft");
    }
});

togglePassword.addEventListener("click", function() {
    const isHidden = password.type === "password";
    password.type = isHidden ? "text" : "password";
    togglePassword.textContent = isHidden ? "Hide" : "Show";
    togglePassword.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
});

signinForm.addEventListener("submit", async function(event) {
    event.preventDefault();

    const number = mobileNumber.value.replace(/\D/g, "");

    if (!/^[0-9]{10}$/.test(number)) {
        message.style.color = "red";
        message.textContent = "Please enter a valid 10-digit mobile number.";
        return;
    }

    if (password.value.length < 8) {
        message.style.color = "red";
        message.textContent = "Password must be at least 8 characters.";
        return;
    }

    const submitButton = signinForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    submitButton.textContent = "Signing in...";
    message.textContent = "";

    try {
        const challenge = await EmergencyApi.request("/api/auth/responders/login", {
            method: "POST",
            auth: false,
            body: { phone: `+63${number}`, password: password.value }
        });
        if (challenge.role === "ADMIN") {
            sessionStorage.setItem("adminAuthToken", challenge.token);
            window.location.href = "../../../Admin/live.html";
            return;
        }
        if (challenge.token) {
            const responder = challenge.responder;
            sessionStorage.setItem("responderAuthToken", challenge.token);
            localStorage.setItem("responderPhone", number);
            localStorage.setItem("responderApprovalStatus", responder.approvalStatus.toLowerCase());
            localStorage.setItem("responderUnitType", responder.unitType || "");
            localStorage.setItem("responderUnitName", responder.unitName || "");
            localStorage.setItem("responderBaseStation", responder.baseStation || "");
            window.location.href = "../../../Responder today (avail, profile and history/responders(avail)/to.avail.html";
            return;
        }
        // Sign-up not yet verified.
        sessionStorage.setItem("responderChallengeId", challenge.challengeId);
        if (challenge.developmentCode) {
            sessionStorage.setItem("responderDevelopmentCode", challenge.developmentCode);
        } else {
            sessionStorage.removeItem("responderDevelopmentCode");
        }
        localStorage.setItem("responderPhone", number);
        localStorage.setItem("responderVerificationPurpose", "signup");
        window.location.href = "../verification/verification.html";
    } catch (error) {
        message.style.color = "red";
        message.textContent = error.message;
    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Sign in";
    }
});

if (localStorage.getItem("responderPasswordResetCompleted") === "true") {
    mobileNumber.value = localStorage.getItem("responderPhone") || "";
    message.style.color = "#172044";
    message.textContent = "Password reset. Sign in with your new password.";
    localStorage.removeItem("responderPasswordResetCompleted");
}

document.querySelectorAll(".footer a").forEach((link) => {
    link.addEventListener("click", function(event) {
        event.preventDefault();
        message.style.color = "#172044";
        message.textContent = `${link.textContent.trim()} information is not available in this demo yet.`;
    });
});