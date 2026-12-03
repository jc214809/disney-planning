// ── Google Sheets state serialization ────────────────────────────────────────
function getAppState() {
  return {
    startDate:             document.getElementById('start-date').value,
    endDate:               document.getElementById('end-date').value,
    travelers:             budget.travelers,
    flights:               budget.flights,
    flightsMode:           budget.flightsMode,
    arriveAt:              budget.arriveAt,
    departAt:              budget.departAt,
    transport:             budget.transport,
    annualPass:            budget.annualPass,
    ticketPerPersonPerDay: budget.ticketPerPersonPerDay,
    activeParkFilters:     [...activeParkFilters],
    hotels:                budget.hotels,
    mears:                 budget.mears,
    cruise:                budget.cruise,
    dining:                budget.dining,
    showPremierPass:       showPremierPass,
    llspRiders:            [...llspRiders.entries()],
    llmpIncluded:          [...llmpIncluded.entries()],
  };
}

// A fresh trip: default dates (today + 6 days), no hotels/dining, budget zeroed.
// Used when a trip tab has no saved data, so the previous trip's values can't leak into it.
function blankAppState() {
  const start = new Date();
  const end   = new Date(start);
  end.setDate(start.getDate() + 6);
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  return {
    startDate: ymd(start), endDate: ymd(end),
    travelers: 1, flights: 0, flightsMode: 'person', arriveAt: '', departAt: '',
    transport: 0, annualPass: false, ticketPerPersonPerDay: 0,
    activeParkFilters: ['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom'],
    hotels: [],
    mears:  { enabled: false, under3: 0, ages3to9: 0, ages10plus: 0, ways: 2 },
    cruise: { enabled: false, ship: '', sailDate: '', nights: 0, cabinCost: 0, portFees: 0, onboard: 0 },
    dining: [],
    showPremierPass: false,
    llspRiders: [], llmpIncluded: [],
  };
}

// eslint-disable-next-line complexity, max-statements
function applyAppState(state) {
  if (state.startDate) document.getElementById('start-date').value = state.startDate;
  if (state.endDate)   document.getElementById('end-date').value   = state.endDate;

  if (state.travelers != null) {
    budget.travelers = Number(state.travelers) || 1;
    const el = document.getElementById('b-travelers');
    if (el) el.value = budget.travelers;
  }
  if (state.flights != null) {
    budget.flights = Number(state.flights) || 0;
    const el = document.getElementById('b-flights');
    if (el) el.value = budget.flights;
  }
  if (state.flightsMode) {
    budget.flightsMode = state.flightsMode;
    document.querySelectorAll('#b-flights-mode .mode-toggle-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.mode === budget.flightsMode));
  }
  if (state.transport != null) {
    budget.transport = Number(state.transport) || 0;
    const el = document.getElementById('b-transport');
    if (el) el.value = budget.transport;
  }
  if (state.annualPass != null) {
    budget.annualPass = Boolean(state.annualPass);
    const cb = document.getElementById('b-annual-pass');
    if (cb) cb.checked = budget.annualPass;
    const ticketsInput = document.getElementById('b-tickets');
    if (ticketsInput) {
      ticketsInput.disabled    = budget.annualPass;
      ticketsInput.style.opacity = budget.annualPass ? '0.4' : '';
    }
  }
  if (state.ticketPerPersonPerDay != null) {
    budget.ticketPerPersonPerDay = Number(state.ticketPerPersonPerDay) || 0;
    const el = document.getElementById('b-tickets');
    if (el) el.value = budget.ticketPerPersonPerDay;
  }
  if (Array.isArray(state.activeParkFilters)) {
    activeParkFilters = new Set(state.activeParkFilters);
    document.querySelectorAll('.park-toggle').forEach(btn => {
      btn.classList.toggle('active', activeParkFilters.has(btn.dataset.park));
    });
  }
  if (Array.isArray(state.hotels)) {
    budget.hotels = state.hotels.map(h => ({
      rateMode: 'night',
      rateValue: h.rateValue ?? h.ratePerNight ?? 0,
      ...h,
    }));
    nextHotelId = (budget.hotels.reduce((m, h) => Math.max(m, h.id ?? 0), 0)) + 1;
    updateResortTier();
    renderHotels();
  }
  if (state.arriveAt != null) {
    budget.arriveAt = state.arriveAt || '';
    const el = document.getElementById('b-arrive');
    if (el) el.value = budget.arriveAt;
  }
  if (state.departAt != null) {
    budget.departAt = state.departAt || '';
    const el = document.getElementById('b-depart');
    if (el) el.value = budget.departAt;
  }
  if (state.mears != null) {
    budget.mears = { ...budget.mears, ...state.mears };
    const m = budget.mears;
    const toggle = document.getElementById('b-mears-toggle');
    if (toggle) toggle.checked = m.enabled;
    const fields = document.getElementById('b-mears-fields');
    if (fields) fields.hidden = !m.enabled;
    const transportWrap = document.querySelector('#bs-transport .budget-dollar-wrap');
    if (transportWrap) transportWrap.hidden = !!m.enabled;
    syncMearsWayBtns();
    if (m.enabled) applyMearsToTransport();
    else {
      const u3El  = document.getElementById('mv-u3');
      const s39El = document.getElementById('mv-3to9');
      const s10El = document.getElementById('mv-10plus');
      if (u3El)  u3El.textContent  = m.under3    || 0;
      if (s39El) s39El.textContent = m.ages3to9  || 0;
      if (s10El) s10El.textContent = m.ages10plus || 0;
    }
  }
  if (state.cruise != null) {
    budget.cruise = { ...budget.cruise, ...state.cruise };
    const c = budget.cruise;
    const headerToggle = document.getElementById('toggle-cruise');
    if (headerToggle) headerToggle.checked = !!c.enabled;
    const cruiseSection = document.getElementById('bs-cruise');
    if (cruiseSection) cruiseSection.hidden = !c.enabled;
    const cruiseWrap = document.getElementById('cs-cruise-wrap');
    if (cruiseWrap) cruiseWrap.hidden = !c.enabled;
    const shipEl = document.getElementById('b-cruise-ship');
    if (shipEl) shipEl.value = c.ship || '';
    const sailEl = document.getElementById('b-cruise-sail');
    if (sailEl) sailEl.value = c.sailDate || '';
    const nightsEl = document.getElementById('b-cruise-nights');
    if (nightsEl) nightsEl.value = c.nights || '';
    const cabinEl = document.getElementById('b-cruise-cabin');
    if (cabinEl) cabinEl.value = c.cabinCost || '';
    const feesEl = document.getElementById('b-cruise-fees');
    if (feesEl) feesEl.value = c.portFees || '';
    const onboardEl = document.getElementById('b-cruise-onboard');
    if (onboardEl) onboardEl.value = c.onboard || '';
    updateCruiseNote();
  }
  if (state.showPremierPass != null) {
    showPremierPass = Boolean(state.showPremierPass);
    const cb = document.getElementById('toggle-premier');
    if (cb) cb.checked = showPremierPass;
  }
  if (Array.isArray(state.dining)) {
    budget.dining = state.dining;
    nextDiningId = (budget.dining.reduce((m, r) => Math.max(m, r.id ?? 0), 0)) + 1;
    renderDining();
  }
  if (Array.isArray(state.llspRiders)) {
    llspRiders.clear();
    state.llspRiders.forEach(([k, v]) => llspRiders.set(k, v));
  }
  if (Array.isArray(state.llmpIncluded)) {
    llmpIncluded.clear();
    state.llmpIncluded.forEach(([k, v]) => llmpIncluded.set(k, v));
  }

  // Reload planner data for the (potentially new) date range
  if (state.startDate && state.endDate) load();
  else recalcTotals();
}
