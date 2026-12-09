const challengeIdKey = "adminChallengeId";
const challengeId = sessionStorage.getItem(challengeIdKey);
const inputs = [...document.querySelectorAll(".code-boxes input")];
const verifyButton = document.getElementById("verifyButton");
const resendButton = document.getElementById("resendButton");
const message = document.getElementById("message");
let resendSeconds = 60;

if (!challengeId) {
    window.location.replace("admin-signin.html");
} else {
    document.getElementById("maskedPhone").textContent =
        sessionStorage.getItem("adminMaskedPhone") || "your registered phone";
}

document.getElementById("backButton").addEventListener("click", () => {
    sessionStorage.removeItem(challengeIdKey);
    sessionStorage.removeItem("adminMaskedPhone");
    window.location.replace("admin-signin.html");
});

inputs.forEach((input, index) => {
    input.addEventListener("input", () => {
        input.value = input.value.replace(/\D/g, "").slice(-1);
        message.textContent = "";
        if (input.value && index < inputs.length - 1) inputs[index + 1].focus();
    });

    input.addEventListener("keydown", (event) => {
        if (event.key === "Backspace" && !input.value && index > 0) {
            inputs[index - 1].focus();
        }
    });
});

document.querySelector(".code-boxes").addEventListener("paste", (event) => {
    const code = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, inputs.length);
    if (!code) return;
    event.preventDefault();
    inputs.forEach((input, index) => {
        input.value = code[index] || "";
    });
    inputs[Math.min(code.length, inputs.length - 1)].focus();
});

verifyButton.addEventListener("click", async () => {
    const code = inputs.map((input) => input.value).join("");
    if (!/^\d{6}$/.test(code)) {
        message.textContent = "Enter all six digits.";
        return;
    }

    verifyButton.disabled = true;
    message.textContent = "";
    try {
        const result = await EmergencyApi.request("/api/admin/auth/verify", {
            method: "POST",
            auth: false,
            body: { challengeId, code }
        });
        sessionStorage.setItem("adminAuthToken", result.token);
        sessionStorage.setItem("adminUser", JSON.stringify(result.admin));
        sessionStorage.removeItem(challengeIdKey);
        sessionStorage.removeItem("adminMaskedPhone");
        window.location.replace("live.html");
    } catch (error) {
        message.textContent = error.message;
    } finally {
        verifyButton.disabled = false;
    }
});

resendButton.disabled = true;
resendButton.textContent = `Resend in 0:${String(resendSeconds).padStart(2, "0")}`;
const resendTimer = window.setInterval(() => {
    resendSeconds -= 1;
    if (resendSeconds <= 0) {
        window.clearInterval(resendTimer);
        resendButton.disabled = false;
        resendButton.textContent = "Resend code";
    } else {
        resendButton.textContent = `Resend in 0:${String(resendSeconds).padStart(2, "0")}`;
    }
}, 1000);

resendButton.addEventListener("click", async () => {
    resendButton.disabled = true;
    message.textContent = "";
    try {
        const result = await EmergencyApi.request("/api/admin/auth/resend", {
            method: "POST",
            auth: false,
            body: { challengeId: sessionStorage.getItem(challengeIdKey) }
        });
        sessionStorage.setItem(challengeIdKey, result.challengeId);
        sessionStorage.setItem("adminMaskedPhone", result.maskedPhone);
        document.getElementById("maskedPhone").textContent = result.maskedPhone;
        resendSeconds = 60;
        resendButton.textContent = "Resend in 0:60";
        const timer = window.setInterval(() => {
            resendSeconds -= 1;
            if (resendSeconds <= 0) {
                window.clearInterval(timer);
                resendButton.disabled = false;
                resendButton.textContent = "Resend code";
            } else {
                resendButton.textContent = `Resend in 0:${String(resendSeconds).padStart(2, "0")}`;
            }
        }, 1000);
    } catch (error) {
        message.textContent = error.message;
        resendButton.disabled = false;
        resendButton.textContent = "Resend code";
    }
});
