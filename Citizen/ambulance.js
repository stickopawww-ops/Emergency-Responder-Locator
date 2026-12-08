
const ICONS = {
  backArrow: '<i class="fa-solid fa-arrow-left" aria-hidden="true"></i>',
  ambulance: '<i class="fa-solid fa-truck-medical" aria-hidden="true"></i>',
  navFind: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"></circle><path d="M16 16L21 21"></path></svg>',
  navResponder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"></path><path d="M12 7v5l3 2"></path></svg>',
  navLog: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h9l3 3V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2z"></path><path d="M15 3.5v4h4"></path><path d="M8 11h8"></path><path d="M8 15h8"></path></svg>'
};

async function initFrame2() {
  const backButton = document.getElementById('backBtn');
  const listContainer = document.getElementById('ambulanceList');
  const bottomNav = document.getElementById('bottomNav');

  if (!listContainer) return;

  if (backButton) {
    backButton.innerHTML = ICONS.backArrow;
    backButton.addEventListener('click', () => {
      window.location.href = 'citizen.html';
    });
  }

  const feedback = document.createElement('p');
  feedback.className = 'feedback';
  feedback.setAttribute('aria-live', 'polite');
  feedback.hidden = true;
  listContainer.after(feedback);

  if (bottomNav) {
    bottomNav.innerHTML = `
      <a class="nav-item active" href="citizen.html" aria-current="page">${ICONS.navFind}<span>Find</span></a>
      <a class="nav-item" href="responders.html">${ICONS.navResponder}<span>Responder</span></a>
      <a class="nav-item" href="log.html">${ICONS.navLog}<span>Log</span></a>
    `;
  }

  listContainer.addEventListener('click', (e) => {
    const button = e.target.closest('.call-btn');

    if (button) {
      window.EmergencyApi.reportCall(
        button,
        'Medical',
        `Citizen requested ${button.dataset.name}.`,
        feedback
      );
    }
  });

  await loadAmbulances(listContainer);
}

async function loadAmbulances(listContainer) {
  try {
    const responders = await window.EmergencyApi.request(
      '/api/responders',
      { auth: false }
    );

    if (!Array.isArray(responders)) {
      throw new Error('Invalid responder data received.');
    }

    const ambulances = responders.filter(unit =>
      /ambulance|medical/i.test(
        `${unit.unitType || ''} ${unit.unitName || ''}`
      )
    );

    try {
      await window.OfflineStorage.saveResponders(
        'Ambulance',
        ambulances
      );
    } catch (storageError) {
      console.error('Unable to save ambulance data:', storageError);
    }

    displayAmbulances(listContainer, ambulances, 'LIVE DATA');

  } catch (error) {
    console.error('Unable to load live ambulances:', error);

    try {
      const savedData = await window.OfflineStorage.getResponders(
        'Ambulance'
      );

      if (savedData && Array.isArray(savedData.responders)) {
        displayAmbulances(
          listContainer,
          savedData.responders,
          'SAVED OFFLINE DATA',
          savedData.savedAt
        );
      } else {
        listContainer.textContent =
          'No saved ambulance information is available. ' +
          'Reconnect to the backend to load responders.';
      }

    } catch (storageError) {
      console.error('Unable to retrieve saved ambulance data:', storageError);

      listContainer.textContent =
        'Unable to load ambulances or saved offline information.';
    }
  }
}

function displayAmbulances(
  listContainer,
  ambulances,
  dataStatus,
  savedAt = null
) {
  listContainer.replaceChildren();

  const information = document.createElement('p');
  information.className = 'offline-data-status';
  information.textContent = dataStatus;

  if (savedAt) {
    information.textContent +=
      ' — Last updated: ' + new Date(savedAt).toLocaleString();
  }

  listContainer.appendChild(information);

  if (ambulances.length === 0) {
    const emptyMessage = document.createElement('p');
    emptyMessage.textContent =
      'No medical responders are currently listed.';

    listContainer.appendChild(emptyMessage);
    return;
  }

  ambulances.forEach(unit => {
    const card = document.createElement('div');
    card.className = 'responder-card';

    const left = document.createElement('div');
    left.className = 'card-left';

    const icon = document.createElement('div');
    icon.className = 'icon-box';
    icon.innerHTML = ICONS.ambulance;

    const info = document.createElement('div');
    info.className = 'card-info';

    const name = document.createElement('span');
    name.className = 'responder-name';
    name.textContent = unit.unitName || unit.fullName || 'Ambulance';

    const location = document.createElement('span');
    location.className = 'responder-location';
    location.textContent =
      unit.baseStation || 'Base station not provided';

    const row = document.createElement('div');
    row.className = 'status-row';

    const status = document.createElement('span');
    const availability = unit.availability || 'UNKNOWN';

    status.className = `badge ${availability.toLowerCase()}`;
    status.textContent = availability;

    const distance = document.createElement('span');
    distance.className = 'distance';

    distance.textContent =
      typeof unit.distanceKm === 'number' &&
      Number.isFinite(unit.distanceKm)
        ? `${unit.distanceKm.toFixed(1)} km`
        : '';

    row.append(status, distance);
    info.append(name, location, row);
    left.append(icon, info);

    const call = document.createElement('button');
    call.className = 'call-btn';
    call.type = 'button';
    call.dataset.name = name.textContent;
    call.textContent = 'Call';

    card.append(left, call);
    listContainer.appendChild(card);
  });
}

document.addEventListener('DOMContentLoaded', initFrame2);
