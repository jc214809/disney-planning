/**
 * The budget's shared setters: the one path that writes budget state, whichever control made the change. The old budget panel's
 * listeners (budget-events.js) and the phone Budget editors (phone-budget.js) both call these, so a value typed on either lands in
 * `budget` / `getAppState()` the same way: update the state, recalculate the totals, mark the trip dirty. They touch no panel DOM
 * except the lists they re-render; each caller mirrors its own controls (the old panel: `syncBudgetPanelFromState`).
 * Loaded before budget-events.js; every name is a global shared with the other classic scripts.
 */

function budgetChanged() {
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

// ── Air, tickets, transport ───────────────────────────────────────────────────
function setFlights(value) {
  budget.flights = parseFloat(value) || 0;
  budgetChanged();
}

function setFlightsMode(mode) {
  budget.flightsMode = mode;
  budgetChanged();
}

// The arrival (`arriveAt`) and departure (`departAt`) times cost nothing; they show on the first and last day of Plan, so it re-renders.
function setFlightTime(key, value) {
  budget[key] = value;
  if (lastPlannerData) renderPlanner(lastPlannerData);
  if (typeof markDirty === 'function') markDirty();
}

function setTicketPrice(value) {
  budget.ticketPerPersonPerDay = parseFloat(value) || 0;
  budgetChanged();
}

// Turning the pass off clears the price, as the panel always has.
function setAnnualPass(on) {
  budget.annualPass = Boolean(on);
  if (!budget.annualPass) budget.ticketPerPersonPerDay = 0;
  budgetChanged();
}

// Typing an amount by hand takes over from Mears (the panel hides the Mears fields).
function setTransport(value) {
  budget.transport = parseFloat(value) || 0;
  budget.mears.enabled = false;
  budgetChanged();
}

// ── Mears Connect ─────────────────────────────────────────────────────────────
function calcMearsTotal() {
  const { ages3to9, ages10plus, ways } = budget.mears;
  return (ages3to9 * 13 + ages10plus * 16) * ways;
}

function setMearsEnabled(on) {
  const m = budget.mears;
  m.enabled = Boolean(on);
  if (m.enabled) {
    budget.transport = calcMearsTotal();
  } else {
    // Reset all Mears counters and the transport cost to zero
    m.under3 = 0;
    m.ages3to9 = 0;
    m.ages10plus = 0;
    m.ways = 1;
    budget.transport = 0;
  }
  budgetChanged();
}

function stepMears(field, dir) {
  budget.mears[field] = Math.max(0, (budget.mears[field] || 0) + dir);
  budget.transport = calcMearsTotal();
  budgetChanged();
}

function setMearsWays(ways) {
  budget.mears.ways = ways;
  budget.transport = calcMearsTotal();
  budgetChanged();
}

// ── Cruise ────────────────────────────────────────────────────────────────────
// Cruise budget fields: [input id, budget.cruise key, how the value is stored].
const toText = value => value;
const toWhole = value => parseInt(value) || 0;
const toAmount = value => parseFloat(value) || 0;
const CRUISE_FIELDS = [
  ['b-cruise-ship', 'ship', toText], ['b-cruise-sail', 'sailDate', toText], ['b-cruise-nights', 'nights', toWhole],
  ['b-cruise-cabin', 'cabinCost', toAmount], ['b-cruise-fees', 'portFees', toAmount], ['b-cruise-onboard', 'onboard', toAmount],
];

function setCruiseField(key, value) {
  const field = CRUISE_FIELDS.find(f => f[1] === key);
  budget.cruise[key] = field[2](value);
  updateCruiseNote();
  budgetChanged();
}

// ── Hotels ────────────────────────────────────────────────────────────────────
function setHotelResort(hotel, name) {
  hotel.resort = name;
  updateResortTier();
  if (lastPlannerData) renderPlanner(lastPlannerData);
  renderHotels();
  recalcTotals();
  if (typeof refreshSheetsTabName === 'function') refreshSheetsTabName();
  if (typeof markDirty === 'function') markDirty();
}

function setHotelRate(hotel, value) {
  hotel.rateValue = parseFloat(value) || 0;
  hotel.ratePerNight = hotelEffectiveRate(hotel);
  budgetChanged();
}

function setHotelRateMode(hotel, mode) {
  hotel.rateMode = mode;
  hotel.ratePerNight = hotelEffectiveRate(hotel);
  renderHotels();
  budgetChanged();
}

// A check-in/out date is kept inside the trip's date range.
function clampToTrip(value) {
  const tripStart = document.getElementById('start-date').value;
  const tripEnd   = document.getElementById('end-date').value;
  let v = value;
  if (tripStart && v < tripStart) v = tripStart;
  if (tripEnd   && v > tripEnd)   v = tripEnd;
  return v;
}

// Returns the stored (clamped) date so the caller can write it back to its input.
function setHotelDate(hotel, field, value) {
  hotel[field] = clampToTrip(value);
  renderHotels();
  if (lastPlannerData) renderPlanner(lastPlannerData);
  budgetChanged();
  return hotel[field];
}

// ── Dining ────────────────────────────────────────────────────────────────────
function refreshDining() {
  renderDining();
  budgetChanged();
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

// Plain fields: field name -> how its value is stored on the reservation.
const DINING_FIELD_PARSERS = {
  date:         (res, v) => { res.date = v; },
  adults:       (res, v) => { res.adults = parseInt(v) || 0; },
  children:     (res, v) => { res.children = parseInt(v) || 0; },
  cost:         (res, v) => { res.costPerPerson = parseFloat(v) || 0; },
  childCost:    (res, v) => { res.childCostPerPerson = parseFloat(v) || 0; },
};

function setDiningField(res, field, value) {
  DINING_FIELD_PARSERS[field](res, value);
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

// A new reservation on `day` ('YYYY-MM-DD') for a chosen restaurant (the phone's search sheet); addDining adds an empty one.
function addDiningFor(day, restaurantId, meal) {
  const res = newDiningReservation(toDateTimeInputValue(day, '18:00'));
  res.meal = meal || 'Dinner';
  selectDiningRestaurant(res, restaurantId);
  budget.dining.push(res);
  refreshDining();
  return res;
}

// ── Old budget panel ──────────────────────────────────────────────────────────
// Writes the Mears controls from `budget.mears` / `budget.transport` (no recalculation). The one-way / round-trip buttons are
// syncMearsWayBtns, called only where the panel always called it.
function syncMearsPanel() {
  const m = budget.mears;
  setChecked('b-mears-toggle', m.enabled);
  setHidden('b-mears-fields', !m.enabled);
  const transportWrap = document.querySelector('#bs-transport .budget-dollar-wrap');
  if (transportWrap) transportWrap.hidden = m.enabled;
  setText('mv-u3', m.under3 || 0);
  setText('mv-3to9', m.ages3to9 || 0);
  setText('mv-10plus', m.ages10plus || 0);
  setInputValue('b-transport', budget.transport || '');
}

// Re-mirrors every control of the old panel from `budget`, after the phone Budget editors (which write state only) changed it.
function syncBudgetPanelFromState() {
  setInputValue('b-travelers', budget.travelers);
  setInputValue('b-flights', budget.flights || '');
  applyFlightsMode(budget.flightsMode);
  setInputValue('b-tickets', budget.ticketPerPersonPerDay || '');
  applyAnnualPass(budget.annualPass);
  setInputValue('b-arrive', budget.arriveAt);
  setInputValue('b-depart', budget.departAt);
  syncMearsPanel();
  syncMearsWayBtns();
  for (const [id, key] of CRUISE_FIELDS) setInputValue(id, budget.cruise[key] || '');
  updateCruiseNote();
  renderHotels();
  renderDining();
}
