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

// Responder search by name, type or station. Uses the saved directory, so it also works offline.
(function () {
  const results = document.createElement("div");
  results.setAttribute("aria-live", "polite");
  document.querySelector(".search-box").after(results);

  searchInput.addEventListener("input", () => {
    const query = searchInput.value.trim().toLowerCase();
    results.replaceChildren();
    if (!query) return;
    let units = [];
    try { units = JSON.parse(localStorage.getItem("directory")) || []; } catch {}
    const matches = units.filter((u) =>
      [u.unitName, u.fullName, u.unitType, u.baseStation].join(" ").toLowerCase().includes(query)).slice(0, 8);
    matches.forEach((u) => {
      const row = document.createElement("div");
      row.style.cssText = "display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #d9d4e2;border-radius:12px;padding:10px 12px;margin:8px 0";
      const text = document.createElement("div");
      text.style.flex = "1";
      const name = document.createElement("strong");
      name.textContent = u.unitName || u.fullName;
      const detail = document.createElement("small");
      detail.style.display = "block";
      detail.textContent = [u.unitType, u.baseStation, u.availability].filter(Boolean).join(" · ");
      const call = document.createElement("button");
      call.type = "button";
      call.className = "call-btn";
      call.textContent = "Call";
      call.style.cssText = "background:#563078;color:#fff;border:0;border-radius:8px;padding:10px 16px";
      text.append(name, detail);
      row.append(text, call);
      results.append(row);
    });
    if (!matches.length) results.textContent = "No saved responder matches.";
  });
})();
