const challengeKey = "adminChallengeId";
const maskedPhone = sessionStorage.getItem("adminMaskedPhone");
let challengeId = sessionStorage.getItem(challengeKey);
const inputs = [...document.querySelectorAll(".otp input")];
const form = document.getElementById("verifyForm");
const message = document.getElementById("message");
const submitButton = form.querySelector('[type="submit"]');
const resendButton = document.getElementById("resendCode");
const developmentCodeNotice = document.getElementById("developmentCodeNotice");

function showDevelopmentCode(code) {
    developmentCodeNotice.hidden = !code;
    developmentCodeNotice.textContent = code
        ? `Development code: ${code}. No SMS was sent.`
        : "";
    document.getElementById("verificationPrompt").textContent = code
        ? "Enter the 6-digit development code for"
        : "Enter the 6-digit code sent to";
}

if (!challengeId) {
    window.location.replace("../Sign-In/Screens/responder-sign-in/sign-in.html");
} else {
    document.getElementById("maskedPhone").textContent = maskedPhone || "your registered number";
    showDevelopmentCode(sessionStorage.getItem("adminDevelopmentCode"));
}

inputs.forEach((input, index) => {
    input.addEventListener("input", () => {
        const digits = input.value.replace(/\D/g, "").slice(0, inputs.length - index);
        if (digits.length > 1) {
            inputs.slice(index, index + digits.length).forEach((target, offset) => {
                target.value = digits[offset];
            });
        } else {
            input.value = digits;
        }
        message.textContent = "";
        if (digits && index < inputs.length - 1) {
            inputs[Math.min(index + digits.length, inputs.length - 1)].focus();
        }
    });

    input.addEventListener("keydown", (event) => {
        if (event.key === "Backspace" && !input.value && index > 0) inputs[index - 1].focus();
    });
});

document.querySelector(".otp").addEventListener("paste", (event) => {
    const code = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!code) return;

    event.preventDefault();
    inputs.forEach((input, index) => {
        input.value = code[index] || "";
    });
    inputs[Math.min(code.length, inputs.length - 1)].focus();
});

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const code = inputs.map((input) => input.value).join("");
    if (!/^\d{6}$/.test(code)) {
        message.textContent = "Please enter all 6 digits.";
        inputs.find((input) => !input.value)?.focus();
        return;
    }

    submitButton.disabled = true;
    message.style.color = "#9b1c1c";
    message.textContent = "";
    try {
        const result = await EmergencyApi.request("/api/admin/auth/verify", {
            method: "POST",
            auth: false,
            body: { challengeId, code }
        });
        sessionStorage.setItem("adminAuthToken", result.token);
        sessionStorage.removeItem(challengeKey);
        sessionStorage.removeItem("adminMaskedPhone");
        sessionStorage.removeItem("adminDevelopmentCode");
        window.location.href = "live.html";
    } catch (error) {
        message.textContent = error.message;
    } finally {
        submitButton.disabled = false;
    }
});

resendButton.addEventListener("click", async () => {
    resendButton.disabled = true;
    message.textContent = "";
    try {
        const result = await EmergencyApi.request("/api/admin/auth/resend", {
            method: "POST",
            auth: false,
            body: { challengeId }
        });
        challengeId = result.challengeId;
        sessionStorage.setItem(challengeKey, challengeId);
        if (result.developmentCode) {
            sessionStorage.setItem("adminDevelopmentCode", result.developmentCode);
        } else {
            sessionStorage.removeItem("adminDevelopmentCode");
        }
        showDevelopmentCode(result.developmentCode);
        inputs.forEach((input) => {
            input.value = "";
        });
        inputs[0].focus();
        message.style.color = "#1a7a2e";
        message.textContent = result.developmentCode
            ? "A new development code was generated."
            : "A new code has been sent.";
    } catch (error) {
        message.style.color = "#9b1c1c";
        message.textContent = error.message;
    } finally {
        resendButton.disabled = false;
    }
});
