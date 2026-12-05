function openBudgetPanel() {
  const panel = document.getElementById('budget-panel');
  panel.hidden = false;
  panel.classList.add('open');
  document.getElementById('budget-backdrop').classList.add('open');
}

function closeBudgetPanel() {
  document.getElementById('budget-panel').classList.remove('open');
  document.getElementById('budget-backdrop').classList.remove('open');
}

document.getElementById('budget-toggle-btn').addEventListener('click', closeBudgetPanel);
document.getElementById('budget-backdrop').addEventListener('click', closeBudgetPanel);
// On desktop the budget opens in the editor (desk-budget.js, `target` picks the item; the total and the header button open the first). The
// old panel is only opened below 1000px, where nothing reaches it any more (the phone has its own Budget tab); kept, with its listeners.
function openBudgetFor(target, opener) {
  if (phoneMode()) { openBudgetPanel(); if (target) focusBudgetTarget(target); } else openDeskBudget(dbItemForTarget(target), opener);
}

document.getElementById('cs-open-budget').addEventListener('click', e => openBudgetFor('', e.currentTarget));
document.getElementById('header-open-budget-btn').addEventListener('click', e => openBudgetFor('', e.currentTarget));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeBudgetPanel();
});

document.getElementById('budget-panel').addEventListener('click', e => {
  const btn = e.target.closest('.section-collapse-btn');
  if (!btn) return;
  // Don't collapse when clicking the cruise checkbox inside the button
  if (e.target.type === 'checkbox') return;
  const sectionId = btn.dataset.section;
  const section   = document.getElementById(sectionId);
  if (!section) return;
  const body      = section.querySelector('.budget-section-body');
  if (!body) return;
  const isOpen = btn.getAttribute('aria-expanded') === 'true';
  btn.setAttribute('aria-expanded', isOpen ? 'false' : 'true');
  body.hidden = isOpen;
});

// The old budget panel's Travelers input (hidden now): a guest total, kept by changing the ages 10+ count.
function setTravelers(count) {
  const others = budget.guests.ages3to9 + budget.guests.under3;
  setGuests({ ages10plus: Math.max(0, (count || 1) - others) });
  setInputValue('b-travelers', budget.travelers);
}

document.getElementById('b-travelers').addEventListener('input', e => setTravelers(parseInt(e.target.value)));

document.getElementById('budget-hotels-list').addEventListener('click', e => {
  const removeBtn = e.target.closest('.hotel-remove-btn');
  if (removeBtn) { removeHotel(Number(removeBtn.dataset.hotelId)); return; }

  const modeBtn = e.target.closest('.hotel-rate-mode .mode-toggle-btn');
  if (modeBtn) {
    const hotelId = Number(modeBtn.closest('.hotel-rate-mode').dataset.hotelId);
    const hotel   = budget.hotels.find(h => h.id === hotelId);
    if (hotel) setHotelRateMode(hotel, modeBtn.dataset.mode);
  }
});

function onHotelResortInput(hotel, select) {
  setHotelResort(hotel, select.options[select.selectedIndex].text);
}

function onHotelRateInput(hotel, input, row) {
  setHotelRate(hotel, input.value);
  updateHotelNoteInPlace(hotel, row);
}

document.getElementById('budget-hotels-list').addEventListener('input', e => {
  const row = e.target.closest('.hotel-row');
  if (!row) return;
  const id    = Number(row.dataset.hotelId);
  const hotel = budget.hotels.find(h => h.id === id);
  if (!hotel) return;

  const classes = e.target.classList;
  if (classes.contains('hotel-resort-select')) { onHotelResortInput(hotel, e.target); return; }
  if (classes.contains('hotel-rate-input'))    { onHotelRateInput(hotel, e.target, row); return; }
  if (classes.contains('hotel-checkin'))  e.target.value = setHotelDate(hotel, 'checkIn', e.target.value);
  if (classes.contains('hotel-checkout')) e.target.value = setHotelDate(hotel, 'checkOut', e.target.value);
});

document.getElementById('add-hotel-btn').addEventListener('click', addHotel);

// ── Dining event listeners ────────────────────────────────────────────────────
document.getElementById('df-location').addEventListener('change', e => { diningFilter.location = e.target.value; renderDining(); });
document.getElementById('df-type').addEventListener('change', e => { diningFilter.type = e.target.value; renderDining(); });
document.getElementById('df-cuisine').addEventListener('change', e => { diningFilter.cuisine = e.target.value; renderDining(); });
document.getElementById('df-characters').addEventListener('change', e => { diningFilter.characters = e.target.checked; renderDining(); });

document.getElementById('add-dining-btn').addEventListener('click', addDining);

document.getElementById('budget-dining-list').addEventListener('click', e => {
  const removeBtn = e.target.closest('.dining-remove-btn');
  if (removeBtn) removeDining(Number(removeBtn.dataset.diningId));
});

// Plain dining inputs: [input class, field name for setDiningField].
const DINING_INPUT_FIELDS = [
  ['dining-date-input', 'date'], ['dining-adults-input', 'adults'], ['dining-children-input', 'children'],
  ['dining-cost-input', 'cost'], ['dining-child-cost-input', 'childCost'],
];

document.getElementById('budget-dining-list').addEventListener('input', e => {
  const row = e.target.closest('.dining-row');
  if (!row) return;
  const id  = Number(row.dataset.diningId);
  const res = budget.dining.find(r => r.id === id);
  if (!res) return;

  const classes = e.target.classList;
  if (classes.contains('dining-name-select')) {
    selectDiningRestaurant(res, e.target.value);
    refreshDining();
    return;
  }
  if (classes.contains('dining-meal-select') && changeDiningMeal(res, e.target.value)) {
    refreshDining();
    return;
  }
  const field = DINING_INPUT_FIELDS.find(([cls]) => classes.contains(cls))?.[1];
  if (field) setDiningField(res, field, e.target.value);

  // Update subtotal in place without full re-render
  const subtotalEl = row.querySelector('.dining-subtotal');
  if (subtotalEl) {
    const sub = diningSubtotal(res);
    subtotalEl.textContent = sub > 0 ? fmtMoney(sub) : '—';
  }
});

// ── Cruise ────────────────────────────────────────────────────────────────────
function updateCruiseNote() {
  const nights = budget.cruise.nights || 0;
  const cabin  = budget.cruise.cabinCost || 0;
  const fees   = budget.cruise.portFees || 0;
  const onboard = budget.cruise.onboard || 0;
  const noteEl = document.getElementById('b-cruise-note');
  if (!noteEl) return;
  if (nights > 0 || cabin > 0) {
    noteEl.textContent = `${nights} night${nights !== 1 ? 's' : ''} · Cabin ${fmtMoney(cabin)} · Fees ${fmtMoney(fees)} · Onboard ${fmtMoney(onboard)}`;
  } else {
    noteEl.textContent = '';
  }
}

// The ship and sail date save on change, the numbers as they are typed (all through setCruiseField, budget-setters.js).
for (const [id, key] of CRUISE_FIELDS) {
  const eventName = key === 'ship' || key === 'sailDate' ? 'change' : 'input';
  document.getElementById(id).addEventListener(eventName, e => setCruiseField(key, e.target.value));
}

document.getElementById('b-flights').addEventListener('input', e => setFlights(e.target.value));

document.getElementById('b-flights-mode').addEventListener('click', e => {
  const btn = e.target.closest('.mode-toggle-btn');
  if (!btn) return;
  setFlightsMode(btn.dataset.mode);
  applyFlightsMode(budget.flightsMode);
});

document.getElementById('b-transport').addEventListener('input', e => {
  const mearsWasOn = budget.mears.enabled; // typing an amount turns Mears off
  setTransport(e.target.value);
  if (mearsWasOn) syncMearsPanel();
});

// ── Mears Connect ─────────────────────────────────────────────────────────────
// Used when a saved trip with Mears on is applied (app-state.js): totals the Mears ages into `transport` and mirrors the controls.
function applyMearsToTransport() {
  budget.transport = calcMearsTotal();
  syncMearsPanel();
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

function syncMearsWayBtns() {
  document.querySelectorAll('.mears-way-btn').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.ways) === budget.mears.ways);
  });
}

document.getElementById('b-mears-toggle').addEventListener('change', e => {
  setMearsEnabled(e.target.checked);
  syncMearsPanel();
  if (!e.target.checked) syncMearsWayBtns(); // the counters were reset
});

// Stepper buttons for Mears age counts
document.getElementById('b-mears-fields').addEventListener('click', e => {
  const btn = e.target.closest('.mears-step-btn');
  if (btn) {
    stepMears(btn.dataset.field, Number(btn.dataset.dir));
    syncMearsPanel();
    return;
  }
  const wayBtn = e.target.closest('.mears-way-btn');
  if (wayBtn) {
    setMearsWays(Number(wayBtn.dataset.ways));
    syncMearsPanel();
    syncMearsWayBtns();
  }
});

// Arrival / departure listeners
document.getElementById('b-arrive').addEventListener('change', e => setFlightTime('arriveAt', e.target.value));
document.getElementById('b-depart').addEventListener('change', e => setFlightTime('departAt', e.target.value));

document.getElementById('b-tickets').addEventListener('input', e => setTicketPrice(e.target.value));

document.getElementById('b-annual-pass').addEventListener('change', e => {
  setAnnualPass(e.target.checked);
  setInputValue('b-tickets', budget.ticketPerPersonPerDay || '');
  applyAnnualPass(budget.annualPass);
});

function onTripDatesChange() {
  const tripStart = document.getElementById('start-date').value;
  const tripEnd   = document.getElementById('end-date').value;
  if (tripStart && tripEnd) {
    budget.hotels.forEach(h => {
      if (h.checkIn  && h.checkIn  < tripStart) h.checkIn  = tripStart;
      if (h.checkIn  && h.checkIn  > tripEnd)   h.checkIn  = tripEnd;
      if (h.checkOut && h.checkOut < tripStart)  h.checkOut = tripStart;
      if (h.checkOut && h.checkOut > tripEnd)    h.checkOut = tripEnd;
    });
    renderHotels();
  }
  recalcTotals();
  if (typeof refreshSheetsTabName === 'function') refreshSheetsTabName();
  if (typeof markDirty === 'function') markDirty();
}
document.getElementById('start-date').addEventListener('change', onTripDatesChange);
document.getElementById('end-date').addEventListener('change', onTripDatesChange);

// Only one Multi Pass per day counts: ticking one clears the others on that date.
function excludeOtherLlmpOnDate(key, date) {
  for (const k of llmpIncluded.keys()) {
    if (!k.endsWith(`|${date}`) || k === key) continue;
    llmpIncluded.set(k, false);
    const other = document.querySelector(`.llmp-include-check[data-key="${CSS.escape(k)}"]`);
    if (other) other.checked = false;
  }
}

// The one path every Lightning Lane pick takes (the desktop grid and the phone agenda): update the map, recalculate, mark dirty.
function setLlmpIncluded(key, date, included) {
  if (included) excludeOtherLlmpOnDate(key, date);
  llmpIncluded.set(key, included);
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

// Premier Pass picks (phone agenda, desktop day detail, legacy grid). No exclusion between parks; the cost is only counted while Premier is on.
function setLlppIncluded(key, date, included) {
  llppIncluded.set(key, included);
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

function setLlspRiders(key, riders) {
  llspRiders.set(key, riders);
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

function onLlmpIncludeChange(checkbox) {
  setLlmpIncluded(checkbox.dataset.key, checkbox.dataset.date, checkbox.checked);
}

document.getElementById('planner').addEventListener('change', e => {
  if (e.target.classList.contains('llsp-riders-select')) {
    setLlspRiders(e.target.dataset.key, parseInt(e.target.value));
  }
  if (e.target.classList.contains('llmp-include-check')) onLlmpIncludeChange(e.target);
  if (e.target.classList.contains('llpp-include-check')) setLlppIncluded(e.target.dataset.key, e.target.dataset.date, e.target.checked);
});

// Opens nothing itself: the caller opens the budget panel first (openBudgetFor). Section targets (bs-dining) scroll to the section; input targets
// scroll to, focus and briefly highlight the field. Shared by the cost bar and the desktop budget column.
function focusBudgetTarget(targetId) {
  // For section targets (like bs-dining), scroll to the section
  const section = document.getElementById(targetId);
  if (section && section.classList.contains('budget-section')) {
    section.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }
  const input = document.getElementById(targetId);
  if (input) {
    input.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    input.focus();
    input.select();
    input.classList.add('budget-highlight');
    setTimeout(() => input.classList.remove('budget-highlight'), 1200);
  }
}

document.getElementById('cost-summary-bar').addEventListener('click', e => {
  const btn = e.target.closest('[data-target]');
  if (btn) openBudgetFor(btn.dataset.target, btn);
});
