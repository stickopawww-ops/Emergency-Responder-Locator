
const unitButtons = document.querySelectorAll(".units button");
const backButton = document.querySelector(".back");
const signupForm = document.getElementById("signupForm");
const mobileNumberInput = document.getElementById("mobileNumber");
const confirmPasswordInput = document.getElementById("confirmPassword");

const backendStatus = document.getElementById("backendStatus");
const signupMessage = document.getElementById("signupMessage");
const otpModal = document.getElementById("otpModal");
const displayOtp = document.getElementById("displayOtp");
const otpInput = document.getElementById("otpInput");
const otpMessage = document.getElementById("otpMessage");
const verifyOtpButton = document.getElementById("verifyOtpButton");

let currentChallengeId = null;

async function checkBackendConnection() {
    try {
        const data = await EmergencyApi.request("/api/message", {
            auth: false
        });

        if (typeof data.message !== "string") {
            throw new Error("Unexpected backend response.");
        }

        backendStatus.textContent = `Backend connected. ${data.message}`;
        backendStatus.classList.add("connected");
    } catch (error) {
        backendStatus.textContent =
            `Backend connection failed: ${error.message}`;
        backendStatus.classList.add("error");
    }
}

checkBackendConnection();

mobileNumberInput.addEventListener("input", () => {
    mobileNumberInput.setCustomValidity("");
});

confirmPasswordInput.addEventListener("input", () => {
    confirmPasswordInput.setCustomValidity("");
});

backButton.addEventListener("click", () => {
    sessionStorage.removeItem("responderChallengeId");
    sessionStorage.removeItem("responderDevelopmentCode");
    localStorage.removeItem("responderVerificationPurpose");
    window.location.href = "../responder-sign-in/sign-in.html";
});

signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    signupMessage.textContent = "";
    otpMessage.textContent = "";

    const mobileNumber = mobileNumberInput.value.replace(/\D/g, "");
    const password = document.getElementById("createPassword").value;
    const confirmPassword = confirmPasswordInput.value;

    if (!/^\d{10}$/.test(mobileNumber)) {
        mobileNumberInput.setCustomValidity(
            "Enter a valid 10-digit mobile number."
        );
        mobileNumberInput.reportValidity();
        return;
    }

    mobileNumberInput.setCustomValidity("");

    if (password !== confirmPassword) {
        confirmPasswordInput.setCustomValidity(
            "Passwords do not match."
        );
        confirmPasswordInput.reportValidity();
        return;
    }

    confirmPasswordInput.setCustomValidity("");

    const activeUnit = document.querySelector(".units button.active");
    const selectedUnit = activeUnit
        ? activeUnit.textContent.trim()
        : "";

    if (!selectedUnit) {
        signupMessage.textContent = "Please select your unit type.";
        return;
    }

    const phone = `+63${mobileNumber}`;

    try {
        signupMessage.textContent = "Creating your account...";

        const challenge = await EmergencyApi.request(
            "/api/auth/responders/register",
            {
                method: "POST",
                auth: false,
                body: {
                    fullName: document.getElementById("fullName").value.trim(),
                    phone,
                    password,
                    unitType: selectedUnit,
                    unitName: document.getElementById("unitName").value.trim(),
                    baseStation: document.getElementById("baseStation").value.trim()
                }
            }
        );

        if (!challenge.challengeId) {
            throw new Error("The backend did not return a verification challenge.");
        }

        currentChallengeId = challenge.challengeId;

        sessionStorage.setItem(
            "responderChallengeId",
            currentChallengeId
        );
        if (challenge.developmentCode) {
            sessionStorage.setItem("responderDevelopmentCode", challenge.developmentCode);
        } else {
            sessionStorage.removeItem("responderDevelopmentCode");
        }

        localStorage.setItem("responderPhone", mobileNumber);
        localStorage.setItem("responderUnitType", selectedUnit);
        localStorage.setItem(
            "responderUnitName",
            document.getElementById("unitName").value.trim()
        );
        localStorage.setItem(
            "responderBaseStation",
            document.getElementById("baseStation").value.trim()
        );
        localStorage.setItem("responderApprovalStatus", "pending");
        localStorage.removeItem("responderVerified");
        localStorage.setItem("responderVerificationPurpose", "signup");

        if (challenge.developmentCode) {
            displayOtp.textContent = challenge.developmentCode;
            otpInput.value = "";
            signupMessage.textContent = "";
            otpModal.hidden = false;
            otpInput.focus();
        } else {
            window.location.href = "../verification/verification.html";
        }

    } catch (error) {
        signupMessage.textContent =
            error instanceof Error ? error.message : String(error);
    }
});

otpInput.addEventListener("input", () => {
    otpInput.value = otpInput.value.replace(/\D/g, "").slice(0, 6);
    otpMessage.textContent = "";
});

verifyOtpButton.addEventListener("click", async () => {
    const code = otpInput.value.trim();

    if (!currentChallengeId) {
        otpMessage.textContent = "Please register again to request a new code.";
        return;
    }

    if (!/^\d{6}$/.test(code)) {
        otpMessage.textContent = "Enter all six digits.";
        return;
    }

    try {
        verifyOtpButton.disabled = true;
        otpMessage.textContent = "Verifying code...";

        const result = await EmergencyApi.request(
            "/api/auth/responders/verify",
            {
                method: "POST",
                auth: false,
                body: {
                    challengeId: currentChallengeId,
                    code
                }
            }
        );

        if (!result.token) {
            throw new Error("Verification succeeded but no session token was returned.");
        }

        sessionStorage.setItem("responderAuthToken", result.token);
        localStorage.setItem("responderVerified", "true");
        localStorage.setItem("responderApprovalStatus", "pending");
        sessionStorage.removeItem("responderChallengeId");
        sessionStorage.removeItem("responderDevelopmentCode");
        localStorage.removeItem("responderVerificationPurpose");

        otpMessage.textContent =
            "Phone verification successful! Your account is waiting for admin approval.";

        verifyOtpButton.textContent = "Verified";
        verifyOtpButton.disabled = true;

    } catch (error) {
        otpMessage.textContent =
            error instanceof Error ? error.message : String(error);

        verifyOtpButton.disabled = false;
    }
});

unitButtons.forEach((button) => {
    button.addEventListener("click", () => {
        unitButtons.forEach((item) => item.classList.remove("active"));
        button.classList.add("active");
    });
});

document.querySelectorAll(".show").forEach((button) => {
    button.addEventListener("click", () => {
        const input = button.previousElementSibling;

        if (input.type === "password") {
            input.type = "text";
            button.textContent = "Hide";
        } else {
            input.type = "password";
            button.textContent = "Show";
        }
    });
});
