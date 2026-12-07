// ── Google Sheets state serialization ────────────────────────────────────────
// Saved-trip format version (STATE_VERSION and migrateState live in sheets-model.js). applyAppState ignores the key.
function getAppState() {
  return {
    stateVersion:          STATE_VERSION,
    startDate:             document.getElementById('start-date').value,
    endDate:               document.getElementById('end-date').value,
    travelers:             budget.travelers,
    guests:                { ...budget.guests },
    flights:               budget.flights,
    flightsMode:           budget.flightsMode,
    arriveAt:              budget.arriveAt,
    departAt:              budget.departAt,
    transport:             transportCost(budget), // Mears + other: what an older app version reads as its one amount
    otherTransport:        budget.otherTransport,
    annualPass:            budget.annualPass,
    ticketPerPersonPerDay: budget.ticketPerPersonPerDay,
    ticketChildPerDay:     budget.ticketChildPerDay,
    skippedParkDays:       [...budget.skippedParkDays],
    activeParkFilters:     [...activeParkFilters],
    hotels:                budget.hotels,
    mears:                 budget.mears,
    cruise:                budget.cruise,
    dining:                budget.dining,
    diningPlan:            budget.diningPlan && { ...budget.diningPlan },
    extras:                budget.extras.map(e => ({ ...e })),
    showPremierPass:       showPremierPass,
    llspRiders:            [...llspRiders.entries()],
    llmpIncluded:          [...llmpIncluded.entries()],
    llppIncluded:          [...llppIncluded.entries()],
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
    stateVersion: STATE_VERSION,
    startDate: ymd(start), endDate: ymd(end),
    travelers: 1, guests: { ages10plus: 1, ages3to9: 0, under3: 0 },
    flights: 0, flightsMode: 'person', arriveAt: '', departAt: '',
    transport: 0, otherTransport: 0, annualPass: false, ticketPerPersonPerDay: 0, ticketChildPerDay: 0, skippedParkDays: [],
    activeParkFilters: ['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom'],
    hotels: [],
    mears:  { enabled: false, under3: 0, ages3to9: 0, ages10plus: 1, ways: 2 }, // the Mears ages mirror `guests`
    cruise: { enabled: false, ship: '', sailDate: '', nights: 0, cabinCost: 0, portFees: 0, onboard: 0 },
    dining: [], diningPlan: null, extras: [],
    showPremierPass: false,
    llspRiders: [], llmpIncluded: [], llppIncluded: [],
  };
}

// ── applyAppState ────────────────────────────────────────────────────────────
// One small function per saved-state section, run in APP_STATE_SECTIONS order (the order matters: the Mears
// section reads the ages Who's going set, and hotels/dining render from `budget` and the date inputs set before them).
// Each element lookup is guarded so a missing control is skipped.
function setInputValue(id, value) {
  const el = document.getElementById(id);
  if (el) el.value = value;
}

function setChecked(id, checked) {
  const el = document.getElementById(id);
  if (el) el.checked = checked;
}

function setHidden(id, hidden) {
  const el = document.getElementById(id);
  if (el) el.hidden = hidden;
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

// `budget[key] = Number(value) || fallback`, mirrored into the input `id`.
const numberSection = (key, id, fallback) => value => {
  budget[key] = Number(value) || fallback;
  setInputValue(id, budget[key]);
};

// `budget[key] = value || ''`, mirrored into the input `id`.
const textSection = (key, id) => value => {
  budget[key] = value || '';
  setInputValue(id, budget[key]);
};

function applyFlightsMode(mode) {
  budget.flightsMode = mode;
  document.querySelectorAll('#b-flights-mode .mode-toggle-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.mode === budget.flightsMode));
}

function applyAnnualPass(value) {
  budget.annualPass = Boolean(value);
  setChecked('b-annual-pass', budget.annualPass);
  const ticketsInput = document.getElementById('b-tickets');
  if (ticketsInput) {
    ticketsInput.disabled    = budget.annualPass;
    ticketsInput.style.opacity = budget.annualPass ? '0.4' : '';
  }
}

function applyParkFilters(parks) {
  activeParkFilters = new Set(parks);
  document.querySelectorAll('.park-toggle').forEach(btn => {
    btn.classList.toggle('active', activeParkFilters.has(btn.dataset.park));
  });
}

function applyHotels(hotels) {
  budget.hotels = hotels.map(h => ({
    rateMode: 'night',
    rateValue: h.rateValue ?? h.ratePerNight ?? 0,
    custom: false,
    earlyEntry: false,
    ...h,
  }));
  nextHotelId = (budget.hotels.reduce((m, h) => Math.max(m, h.id ?? 0), 0)) + 1;
  updateResortTier();
  renderHotels();
}

function applyGuests(guests) {
  budget.guests = normalizeGuests(guests);
  budget.travelers = guestTotal(budget.guests);
  setInputValue('b-travelers', budget.travelers);
  syncMearsAges();
}

function applyMears(mears) {
  budget.mears = { ...budget.mears, ...mears };
  syncMearsAges(); // the ages come from Who's going, whatever an older save holds
  const m = budget.mears;
  setChecked('b-mears-toggle', m.enabled);
  setHidden('b-mears-fields', !m.enabled);
  syncMearsWayBtns();
  setText('mv-u3',     m.under3     || 0);
  setText('mv-3to9',   m.ages3to9   || 0);
  setText('mv-10plus', m.ages10plus || 0);
}

// Cruise budget inputs: [input id, budget.cruise key].
const CRUISE_INPUTS = [
  ['b-cruise-ship', 'ship'], ['b-cruise-sail', 'sailDate'], ['b-cruise-nights', 'nights'],
  ['b-cruise-cabin', 'cabinCost'], ['b-cruise-fees', 'portFees'], ['b-cruise-onboard', 'onboard'],
];

function applyCruise(cruise) {
  budget.cruise = { ...budget.cruise, ...cruise };
  const c = budget.cruise;
  setChecked('toggle-cruise', !!c.enabled);
  setHidden('bs-cruise', !c.enabled);
  setHidden('cs-cruise-wrap', !c.enabled);
  for (const [id, key] of CRUISE_INPUTS) setInputValue(id, c[key] || '');
  updateCruiseNote();
}

function applyPremierPass(value) {
  showPremierPass = Boolean(value);
  setChecked('toggle-premier', showPremierPass);
}

function applyDining(dining) {
  budget.dining = dining;
  nextDiningId = (budget.dining.reduce((m, r) => Math.max(m, r.id ?? 0), 0)) + 1;
  renderDining();
}

// Always applied (a tab with no plan, or a saved one without the key, clears the previous trip's plan).
function applyDiningPlan(plan) {
  budget.diningPlan = normalizeDiningPlan(plan);
}

function applyExtras(extras) {
  budget.extras = normalizeExtras(extras);
}

const replaceMapEntries = (map, entries) => {
  map.clear();
  entries.forEach(([k, v]) => map.set(k, v));
};

// [state key, is this section present?, apply it]. Order is the original apply order.
const isSet     = value => value != null;
const isTruthy = value => Boolean(value);
const isArray  = value => Array.isArray(value);
const APP_STATE_SECTIONS = [
  ['startDate',             isTruthy, value => setInputValue('start-date', value)],
  ['endDate',               isTruthy, value => setInputValue('end-date', value)],
  ['guests',                isSet,    applyGuests],
  ['flights',               isSet,    numberSection('flights', 'b-flights', 0)],
  ['flightsMode',           isTruthy, applyFlightsMode],
  ['otherTransport',        isSet,    numberSection('otherTransport', 'b-transport', 0)],
  ['annualPass',            isSet,    applyAnnualPass],
  ['ticketPerPersonPerDay', isSet,    numberSection('ticketPerPersonPerDay', 'b-tickets', 0)],
  ['ticketChildPerDay',     isSet,    value => { budget.ticketChildPerDay = Number(value) || 0; }],
  ['skippedParkDays',       isArray,  days => { budget.skippedParkDays = [...days]; }],
  ['activeParkFilters',     isArray,  applyParkFilters],
  ['hotels',                isArray,  applyHotels],
  ['arriveAt',              isSet,    textSection('arriveAt', 'b-arrive')],
  ['departAt',              isSet,    textSection('departAt', 'b-depart')],
  ['mears',                 isSet,    applyMears],
  ['cruise',                isSet,    applyCruise],
  ['showPremierPass',       isSet,    applyPremierPass],
  ['dining',                isArray,  applyDining],
  ['diningPlan',            () => true, applyDiningPlan],
  ['extras',                isArray,  applyExtras],
  ['llspRiders',            isArray,  entries => replaceMapEntries(llspRiders, entries)],
  ['llmpIncluded',          isArray,  entries => replaceMapEntries(llmpIncluded, entries)],
  ['llppIncluded',          isArray,  entries => replaceMapEntries(llppIncluded, entries)],
];

function applyAppState(saved) {
  // A state with only a traveler count (a starter state, an older app version) is a party of that many ages 10+.
  const state = saved.guests == null && saved.travelers != null ? { ...saved, guests: guestsFromTravelers(saved.travelers) } : saved;
  for (const [key, isPresent, apply] of APP_STATE_SECTIONS) {
    if (isPresent(state[key])) apply(state[key]);
  }

  // Reload planner data for the (potentially new) date range
  if (state.startDate && state.endDate) load();
  else recalcTotals();
}
