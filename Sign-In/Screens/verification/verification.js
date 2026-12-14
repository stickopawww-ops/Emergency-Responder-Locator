const inputs = document.querySelectorAll(".otp input");
const message = document.getElementById("message");
const phoneNumber = localStorage.getItem("responderPhone");
const verificationPurpose = localStorage.getItem("responderVerificationPurpose");
let challengeId = sessionStorage.getItem("responderChallengeId");
const developmentCode = sessionStorage.getItem("responderDevelopmentCode");

if (!phoneNumber || !challengeId || !["signup", "signin", "password-reset"].includes(verificationPurpose)) {
    window.location.replace("../responder-sign-in/sign-in.html");
} else {
    document.getElementById("phoneNumber").textContent = `+63 ${phoneNumber}`;
    document.getElementById("verificationPrompt").textContent = developmentCode
        ? "Enter the 6-digit development code for"
        : "Enter the 6-digit code sent to";
    if (developmentCode) {
        const notice = document.getElementById("developmentCodeNotice");
        notice.textContent = `Development code: ${developmentCode}. No SMS was sent.`;
        notice.hidden = false;
    }
}

inputs.forEach((input,index)=>{

    input.addEventListener("input",()=>{

        const digits = input.value.replace(/\D/g, "").slice(0, inputs.length - index);
        if (digits.length > 1) {
            [...inputs].slice(index, index + digits.length).forEach((target, offset) => {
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

    input.addEventListener("keydown",(e)=>{

        if(e.key==="Backspace" && input.value==="" && index>0){
            inputs[index-1].focus();
        }

    });

});

document.querySelector(".otp").addEventListener("paste", (event) => {
    const pastedCode = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pastedCode) {
        return;
    }

    event.preventDefault();
    [...inputs].forEach((input, index) => {
        input.value = pastedCode[index] || "";
    });
    inputs[Math.min(pastedCode.length, inputs.length - 1)].focus();
});

document.querySelector(".back").addEventListener("click", () => {
    const destination = verificationPurpose === "password-reset"
        ? "../forgot-password/forgot-password.html"
        : verificationPurpose === "signin"
            ? "../responder-sign-in/sign-in.html"
            : "../sign-up-responder/create-account.html";
    sessionStorage.removeItem("responderChallengeId");
    sessionStorage.removeItem("responderDevelopmentCode");
    window.location.href = destination;
});

document.querySelector(".verify").onclick = async () => {

    const code=[...inputs].map(i=>i.value).join("");

    if (code.length !== 6) {
        message.textContent = "Please enter all 6 digits.";
        inputs[[...inputs].findIndex((input) => !input.value)].focus();
        return;
    }

    try {
        if (verificationPurpose === "password-reset") {
            const result = await EmergencyApi.request("/api/auth/responders/password-reset/verify", {
                method: "POST",
                auth: false,
                body: { challengeId, code }
            });
            sessionStorage.setItem("responderResetToken", result.resetToken);
            localStorage.setItem("responderVerified", "true");
            sessionStorage.removeItem("responderChallengeId");
            sessionStorage.removeItem("responderDevelopmentCode");
            window.location.href = "../new-password/new-password.html";
        } else if (verificationPurpose === "signin") {
            const result = await EmergencyApi.request("/api/auth/responders/login/verify", {
                method: "POST",
                auth: false,
                body: { challengeId, code }
            });
            sessionStorage.setItem("responderAuthToken", result.token);
            localStorage.setItem("responderApprovalStatus", result.responder.approvalStatus.toLowerCase());
            localStorage.setItem("responderUnitType", result.responder.unitType || "");
            localStorage.setItem("responderUnitName", result.responder.unitName || "");
            localStorage.setItem("responderBaseStation", result.responder.baseStation || "");
            sessionStorage.removeItem("responderChallengeId");
            sessionStorage.removeItem("responderDevelopmentCode");
            localStorage.removeItem("responderVerificationPurpose");
            window.location.href = "../../../Responder today (avail, profile and history/responders(avail)/to.avail.html";
        } else {
            const result = await EmergencyApi.request("/api/auth/responders/verify", {
                method: "POST",
                auth: false,
                body: { challengeId, code }
            });
            sessionStorage.setItem("responderAuthToken", result.token);
            localStorage.setItem("responderVerified", "true");
            localStorage.setItem("responderApprovalStatus", result.responder.approvalStatus.toLowerCase());
            sessionStorage.removeItem("responderChallengeId");
            sessionStorage.removeItem("responderDevelopmentCode");
            localStorage.removeItem("responderVerificationPurpose");
            window.location.href = "../approval-status/approval-status.html";
        }
    } catch (error) {
        message.textContent = error.message;
    }
};

// Resend code, with a 60-second wait between requests.
(function () {
    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText = "display:block;margin:12px auto;background:none;border:0;font:600 14px Arial,sans-serif;color:#563078;text-decoration:underline";
    document.querySelector(".verify").after(button);

    function wait(seconds) {
        button.disabled = seconds > 0;
        button.textContent = seconds > 0 ? `Resend code in ${seconds}s` : "Resend code";
        if (seconds > 0) setTimeout(() => wait(seconds - 1), 1000);
    }

    button.addEventListener("click", async () => {
        button.disabled = true;
        try {
            const result = await EmergencyApi.request("/api/auth/responders/resend", {
                method: "POST",
                auth: false,
                body: { challengeId }
            });
            challengeId = result.challengeId;
            sessionStorage.setItem("responderChallengeId", challengeId);
            if (result.developmentCode) {
                sessionStorage.setItem("responderDevelopmentCode", result.developmentCode);
                const notice = document.getElementById("developmentCodeNotice");
                notice.textContent = `Development code: ${result.developmentCode}. No SMS was sent.`;
                notice.hidden = false;
            }
            inputs.forEach((input) => { input.value = ""; });
            message.textContent = "A new code was requested.";
            wait(60);
        } catch (error) {
            message.textContent = error.message;
            button.disabled = false;
        }
    });

    wait(60);
})();
