// Lists only responders returned by the backend (registered and admin-approved).
function goBack() { window.history.back(); }

(function () {
  const filters = {
    police: /police/i,
    tanod: /tanod/i,
    cebeco: /cebeco|power|electric/i,
    nearest: /./
  };
  const page = document.body.dataset.page;
  const list = document.querySelector(".police-list, .tanod-list, .responder-list, .outage-list");
  const cardClass = { police: "police-card", tanod: "tanod-card", cebeco: "outage-card", nearest: "responder-card" }[page];

  function add(parent, tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text) element.textContent = text;
    parent.append(element);
    return element;
  }

  function iconFor(type) {
    if (/fire/i.test(type)) return "fa-fire";
    if (/medical|ambulance/i.test(type)) return "fa-truck-medical";
    if (/police/i.test(type)) return "fa-shield-halved";
    if (filters.cebeco.test(type)) return "fa-bolt";
    return "fa-user-shield";
  }

  async function load() {
    list.textContent = "Loading responders...";
    try {
      const all = await EmergencyApi.request("/api/responders", { auth: false });
      const units = all.filter((unit) => filters[page].test(unit.unitType || ""));
      list.textContent = units.length ? "" : "No approved responders are on duty right now. Call 911 for emergencies.";
      units.forEach((unit) => {
        const name = unit.unitName || unit.fullName;
        const card = add(list, "div", cardClass);
        add(add(card, "div", "icon-wrap"), "i", `fa-solid ${iconFor(unit.unitType)}`);
        const text = add(card, "div", "card-text");
        add(text, "h3", "", name);
        add(text, "span", "", unit.baseStation || unit.unitType);
        add(add(text, "div", "status-row"), "span", `status ${unit.availability.toLowerCase()}`,
          unit.availability.replace("_", " "));
        const feedback = add(text, "small", "");
        const button = add(card, "button", "call-btn", "Call");
        button.type = "button";
        button.addEventListener("click", () =>
          EmergencyApi.reportCall(button, unit.unitType, `Citizen requested ${name}.`, feedback));
      });
    } catch (error) {
      list.textContent = error.message;
    }
  }

  load();
})();
