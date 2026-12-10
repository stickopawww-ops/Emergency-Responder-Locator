const cards = document.querySelectorAll(".card");

cards.forEach((card) => {
  card.addEventListener("click", () => {
    cards.forEach((item) => item.classList.remove("active"));
    card.classList.add("active");

    if (!card.matches("a")) {
      alert("Location details are not available in this demo yet.");
    }
  });
});

const searchInput = document.querySelector(".search-box input");
const serviceCards = document.querySelectorAll(".grid > .card");

searchInput.addEventListener("input", () => {
  const query = searchInput.value.trim().toLowerCase();

  serviceCards.forEach((card) => {
    card.style.display = card.textContent.toLowerCase().includes(query) ? "" : "none";
  });
});

document.querySelector(".mic-btn").addEventListener("click", () => {
  alert("Voice search is not available in this demo yet.");
});

const emergencyButton = document.querySelector(".emergency-btn");

document.querySelector(".back-btn").addEventListener("click", () => {
  window.location.href = "../Sign-In/Screens/role-selection/role-selection.html";
});

emergencyButton.addEventListener("click", () => {
  window.location.href = "tel:911";
});

// Availability counts come from approved responders in the backend.
(async function () {
  const labels = document.querySelectorAll("[data-count]");
  try {
    const units = await EmergencyApi.request("/api/responders", { auth: false });
    labels.forEach((label) => {
      const type = new RegExp(label.dataset.count, "i");
      const total = units.filter((unit) => unit.availability === "AVAILABLE" && type.test(unit.unitType || "")).length;
      label.textContent = `${total} available`;
    });
  } catch (error) {
    labels.forEach((label) => { label.textContent = "Unavailable offline"; });
  }
})();
