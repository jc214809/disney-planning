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
document.getElementById('cs-open-budget').addEventListener('click', openBudgetPanel);
document.getElementById('header-open-budget-btn').addEventListener('click', openBudgetPanel);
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

// Shared by the budget panel's Travelers input and the phone settings sheet's stepper.
function setTravelers(count) {
  budget.travelers = Math.max(1, count || 1);
  if (lastPlannerData) renderPlanner(lastPlannerData);
  else recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

document.getElementById('b-travelers').addEventListener('input', e => setTravelers(parseInt(e.target.value)));

document.getElementById('budget-hotels-list').addEventListener('click', e => {
  const removeBtn = e.target.closest('.hotel-remove-btn');
  if (removeBtn) { removeHotel(Number(removeBtn.dataset.hotelId)); return; }

  const modeBtn = e.target.closest('.hotel-rate-mode .mode-toggle-btn');
  if (modeBtn) {
    const hotelId = Number(modeBtn.closest('.hotel-rate-mode').dataset.hotelId);
    const hotel   = budget.hotels.find(h => h.id === hotelId);
    if (!hotel) return;
    hotel.rateMode = modeBtn.dataset.mode;
    hotel.ratePerNight = hotelEffectiveRate(hotel);
    renderHotels();
    recalcTotals();
    if (typeof markDirty === 'function') markDirty();
  }
});

function onHotelResortInput(hotel, select) {
  hotel.resort = select.options[select.selectedIndex].text;
  updateResortTier();
  if (lastPlannerData) renderPlanner(lastPlannerData);
  renderHotels();
  recalcTotals();
  if (typeof refreshSheetsTabName === 'function') refreshSheetsTabName();
  if (typeof markDirty === 'function') markDirty();
}

function onHotelRateInput(hotel, input, row) {
  hotel.rateValue = parseFloat(input.value) || 0;
  hotel.ratePerNight = hotelEffectiveRate(hotel);
  updateHotelNoteInPlace(hotel, row);
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

// Keeps a check-in/out date inside the trip's date range and writes the clamped value back to the input.
function clampHotelDate(input) {
  const tripStart = document.getElementById('start-date').value;
  const tripEnd   = document.getElementById('end-date').value;
  let v = input.value;
  if (tripStart && v < tripStart) v = tripStart;
  if (tripEnd   && v > tripEnd)   v = tripEnd;
  input.value = v;
  return v;
}

function refreshAfterHotelDates() {
  renderHotels();
  if (lastPlannerData) renderPlanner(lastPlannerData);
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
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
  if (classes.contains('hotel-checkin'))  hotel.checkIn  = clampHotelDate(e.target);
  if (classes.contains('hotel-checkout')) hotel.checkOut = clampHotelDate(e.target);
  refreshAfterHotelDates();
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

function refreshDining() {
  renderDining();
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

function selectDiningRestaurant(res, restaurantId) {
  const match = diningData.find(d => d.id === restaurantId);
  res.restaurantId = match?.id || null;
  res._nameInput   = match?.name || '';
  if (match) {
    const price = diningMealPrice(match, res.meal);
    if (!res.costPerPerson) res.costPerPerson = price.adult;
    if (!res.childCostPerPerson) res.childCostPerPerson = price.child;
  }
}

// Returns true when the new meal re-priced the row (so the list must be re-rendered).
function changeDiningMeal(res, meal) {
  res.meal = meal;
  const restaurant = diningData.find(d => d.id === res.restaurantId) || null;
  if (!restaurant) return false;
  const price = diningMealPrice(restaurant, res.meal);
  res.costPerPerson      = price.adult;
  res.childCostPerPerson = price.child;
  return true;
}

// Plain fields: input class -> how its value is stored on the reservation.
const DINING_FIELD_PARSERS = {
  'dining-date-input':       (res, v) => { res.date = v; },
  'dining-adults-input':    (res, v) => { res.adults = parseInt(v) || 0; },
  'dining-children-input':  (res, v) => { res.children = parseInt(v) || 0; },
  'dining-cost-input':      (res, v) => { res.costPerPerson = parseFloat(v) || 0; },
  'dining-child-cost-input': (res, v) => { res.childCostPerPerson = parseFloat(v) || 0; },
};

function applyDiningFieldInput(res, input) {
  for (const [cls, parse] of Object.entries(DINING_FIELD_PARSERS)) {
    if (input.classList.contains(cls)) parse(res, input.value);
  }
}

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
  applyDiningFieldInput(res, e.target);

  // Update subtotal in place without full re-render
  const subtotalEl = row.querySelector('.dining-subtotal');
  if (subtotalEl) {
    const sub = diningSubtotal(res);
    subtotalEl.textContent = sub > 0 ? fmtMoney(sub) : '—';
  }
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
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


document.getElementById('b-cruise-ship').addEventListener('change', e => {
  budget.cruise.ship = e.target.value;
  if (typeof markDirty === 'function') markDirty();
});
document.getElementById('b-cruise-sail').addEventListener('change', e => {
  budget.cruise.sailDate = e.target.value;
  if (typeof markDirty === 'function') markDirty();
});
document.getElementById('b-cruise-nights').addEventListener('input', e => {
  budget.cruise.nights = parseInt(e.target.value) || 0;
  updateCruiseNote();
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
});
document.getElementById('b-cruise-cabin').addEventListener('input', e => {
  budget.cruise.cabinCost = parseFloat(e.target.value) || 0;
  updateCruiseNote();
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
});
document.getElementById('b-cruise-fees').addEventListener('input', e => {
  budget.cruise.portFees = parseFloat(e.target.value) || 0;
  updateCruiseNote();
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
});
document.getElementById('b-cruise-onboard').addEventListener('input', e => {
  budget.cruise.onboard = parseFloat(e.target.value) || 0;
  updateCruiseNote();
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
});

document.getElementById('b-flights').addEventListener('input', e => {
  budget.flights = parseFloat(e.target.value) || 0;
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
});

document.getElementById('b-flights-mode').addEventListener('click', e => {
  const btn = e.target.closest('.mode-toggle-btn');
  if (!btn) return;
  budget.flightsMode = btn.dataset.mode;
  document.querySelectorAll('#b-flights-mode .mode-toggle-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.mode === budget.flightsMode));
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
});

document.getElementById('b-transport').addEventListener('input', e => {
  budget.transport = parseFloat(e.target.value) || 0;
  // If Mears is on and user manually edits, turn Mears off
  if (budget.mears.enabled) {
    budget.mears.enabled = false;
    document.getElementById('b-mears-toggle').checked = false;
    document.getElementById('b-mears-fields').hidden = true;
    const transportWrap = document.querySelector('#bs-transport .budget-dollar-wrap');
    if (transportWrap) transportWrap.hidden = false;
  }
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
});

// ── Mears Connect ─────────────────────────────────────────────────────────────
function calcMearsTotal() {
  const { ages3to9, ages10plus, ways } = budget.mears;
  return (ages3to9 * 13 + ages10plus * 16) * ways;
}

function applyMearsToTransport() {
  const total = calcMearsTotal();
  budget.transport = total;
  const el = document.getElementById('b-transport');
  if (el) el.value = total || '';
  // Update stepper display values
  const { under3, ages3to9, ages10plus } = budget.mears;
  const u3El    = document.getElementById('mv-u3');
  const s39El   = document.getElementById('mv-3to9');
  const s10El   = document.getElementById('mv-10plus');
  if (u3El)  u3El.textContent  = under3;
  if (s39El) s39El.textContent = ages3to9;
  if (s10El) s10El.textContent = ages10plus;
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

function syncMearsWayBtns() {
  document.querySelectorAll('.mears-way-btn').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.ways) === budget.mears.ways);
  });
}

document.getElementById('b-mears-toggle').addEventListener('change', e => {
  budget.mears.enabled = e.target.checked;
  document.getElementById('b-mears-fields').hidden = !e.target.checked;
  const transportWrap = document.querySelector('#bs-transport .budget-dollar-wrap');
  if (transportWrap) transportWrap.hidden = e.target.checked;
  if (e.target.checked) {
    applyMearsToTransport();
  } else {
    // Reset all Mears counters and transport cost to zero
    budget.mears.under3 = 0;
    budget.mears.ages3to9 = 0;
    budget.mears.ages10plus = 0;
    budget.mears.ways = 1;
    budget.transport = 0;
    document.getElementById('mv-u3').textContent   = 0;
    document.getElementById('mv-3to9').textContent  = 0;
    document.getElementById('mv-10plus').textContent = 0;
    syncMearsWayBtns();
    const transportInput = document.getElementById('b-transport');
    if (transportInput) transportInput.value = '';
    recalcTotals();
  }
  if (typeof markDirty === 'function') markDirty();
});

// Stepper buttons for Mears age counts
document.getElementById('b-mears-fields').addEventListener('click', e => {
  const btn = e.target.closest('.mears-step-btn');
  if (btn) {
    const field = btn.dataset.field;
    const dir   = Number(btn.dataset.dir);
    const m = budget.mears;
    m[field] = Math.max(0, (m[field] || 0) + dir);
    applyMearsToTransport();
    return;
  }
  const wayBtn = e.target.closest('.mears-way-btn');
  if (wayBtn) {
    budget.mears.ways = Number(wayBtn.dataset.ways);
    syncMearsWayBtns();
    applyMearsToTransport();
  }
});

// Arrival / departure listeners
document.getElementById('b-arrive').addEventListener('change', e => {
  budget.arriveAt = e.target.value;
  if (typeof markDirty === 'function') markDirty();
});
document.getElementById('b-depart').addEventListener('change', e => {
  budget.departAt = e.target.value;
  if (typeof markDirty === 'function') markDirty();
});

document.getElementById('b-tickets').addEventListener('input', e => {
  budget.ticketPerPersonPerDay = parseFloat(e.target.value) || 0;
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
});

document.getElementById('b-annual-pass').addEventListener('change', e => {
  budget.annualPass = e.target.checked;
  const ticketsInput = document.getElementById('b-tickets');
  if (!budget.annualPass) {
    budget.ticketPerPersonPerDay = 0;
    ticketsInput.value = '';
  }
  ticketsInput.disabled    = budget.annualPass;
  ticketsInput.style.opacity = budget.annualPass ? '0.4' : '';
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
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
});

// Opens nothing itself: the caller opens the budget panel first. Section targets (bs-dining) scroll to the section; input targets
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
  if (!btn) return;
  openBudgetPanel();
  focusBudgetTarget(btn.dataset.target);
});
