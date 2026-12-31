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

// ── Who's going ───────────────────────────────────────────────────────────────
// The one write path for the party: `partial` is any of { ages10plus, ages3to9, under3 }. `travelers` stays the guest total. Plan is
// re-rendered because the riders' caps and the pass prices follow the paying guests (ages 3+).
function setGuests(partial) {
  budget.guests = normalizeGuests({ ...budget.guests, ...partial });
  budget.travelers = guestTotal(budget.guests);
  setInputValue('b-travelers', budget.travelers); // the old panel's input mirrors the total
  if (lastPlannerData) renderPlanner(lastPlannerData);
  budgetChanged();
}

// A step from a Who's going stepper; a step the limits refuse (below zero, past the maximum, an empty party) does nothing.
function stepGuests(field, dir) {
  const next = steppedGuests(budget.guests, field, dir);
  if (next) setGuests(next);
}

// ── Air and tickets ───────────────────────────────────────────────────────────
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

function setChildTicketPrice(value) {
  budget.ticketChildPerDay = parseFloat(value) || 0;
  budgetChanged();
}

// The one write path for park days: `on` false marks `date` as not a park day (kept as an exclusion, so a trip-date change never
// loses it). Plan shows no park-day state, so only the totals follow.
function setParkDay(date, on) {
  budget.skippedParkDays = toggledParkDays(budget.skippedParkDays, date, on);
  budgetChanged();
}

// Turning the pass off clears the prices, as the panel always has.
function setAnnualPass(on) {
  budget.annualPass = Boolean(on);
  if (!budget.annualPass) { budget.ticketPerPersonPerDay = 0; budget.ticketChildPerDay = 0; }
  budgetChanged();
}

// Park Hopper is a label on the ticket (the header line says it); the price boxes take its price, so the cost is unchanged.
function setParkHopper(on) {
  budget.parkHopper = Boolean(on);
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
// Picking a listed resort (or Off-site) ends a typed-in hotel; picking "Other hotel…" starts one with a blank name and no Early Entry.
function setHotelResort(hotel, name) {
  hotel.resort = name;
  hotel.custom = false;
  hotel.earlyEntry = false;
  hotelTierChanged();
}

function setHotelCustom(hotel) {
  if (!hotel.custom) Object.assign(hotel, { resort: '', earlyEntry: false });
  hotel.custom = true;
  hotelTierChanged();
}

// Typing the hotel's name: the trip name and totals follow; nothing re-renders (the field being typed in stays).
function setHotelName(hotel, name) {
  hotel.resort = name;
  if (typeof refreshSheetsTabName === 'function') refreshSheetsTabName();
  budgetChanged();
}

function setHotelEarlyEntry(hotel, on) {
  hotel.earlyEntry = Boolean(on);
  hotelTierChanged();
}

// A stay's tier may have changed: Early Entry / Extended Evening Hours on Plan, the hotel rows, totals and the trip name follow.
function hotelTierChanged() {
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
    // On a trip with a plan, "Pay with" starts as the restaurant's own credit (nothing for one that takes none or has no plan data).
    const credit = restaurantCredit(match);
    if (budget.diningPlan && credit) setReservationPlan(res, { credit });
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

// ── Dining plan ───────────────────────────────────────────────────────────────
// The one write path for budget.diningPlan (one plan for the party, or null) and a reservation's "Pay with" (credit, twoCredits). Every value passes
// through normalizeDiningPlan (budget-costs.js), so a typed or stepped value is clamped the same way a saved one is.
const DINING_PLAN_FIELDS = ['type', 'adults', 'children', 'nights', 'adultPerNight', 'childPerNight'];

// A new plan for the trip: Quick-Service, the Who's going adults and children (ages 3-9), the trip's nights, no prices (typed: Disney changes them yearly).
function addDiningPlan() {
  const nights = nightsBetween(document.getElementById('start-date').value, document.getElementById('end-date').value);
  budget.diningPlan = normalizeDiningPlan({ type: 'quick', adults: budget.guests.ages10plus, children: budget.guests.ages3to9, nights });
  budgetChanged();
  return budget.diningPlan;
}

// Sets one field of the plan. Returns the plan, or null when there is no plan or the field is unknown.
function updateDiningPlan(field, value) {
  if (!budget.diningPlan || !DINING_PLAN_FIELDS.includes(field)) return null;
  budget.diningPlan = normalizeDiningPlan({ ...budget.diningPlan, [field]: value });
  budgetChanged();
  return budget.diningPlan;
}

// A step (+1 / -1) on the plan's adults, children or nights; the limits clamp it.
function stepDiningPlan(field, dir) {
  const plan = budget.diningPlan;
  if (plan && ['adults', 'children', 'nights'].includes(field)) updateDiningPlan(field, plan[field] + dir);
}

function clearReservationPlan(res) {
  delete res.credit;
  delete res.twoCredits;
}

// Removing the plan frees every reservation it was paying: they go back to cash.
function removeDiningPlan() {
  budget.diningPlan = null;
  for (const res of budget.dining) clearReservationPlan(res);
  budgetChanged();
}

// "Pay with" on one reservation: `choice` is { credit: 'table' | 'quick' | 'snack' | '' ('' = cash), twoCredits }; `twoCredits` only matters for a restaurant with no plan data (the others
// use Disney's count for the meal, budget-costs.js `reservationCredits`) and only a table credit keeps it.
function setReservationPlan(res, choice) {
  if (!budget.diningPlan || !CREDIT_KINDS.includes(choice.credit)) clearReservationPlan(res);
  else {
    res.credit = choice.credit;
    if (res.credit === 'table' && choice.twoCredits) res.twoCredits = true;
    else delete res.twoCredits;
  }
  budgetChanged();
}

// ── Events & extras ───────────────────────────────────────────────────────────
// The one write path for budget.extras. An event extra shows on Plan (the event card says "In budget"), so Plan is re-rendered after a
// change to one; a custom extra only moves the totals.
const EXTRA_NAME_MAX = 80;
const EXTRAS_MAX_CHARS = 40000; // all extras are saved in one sheet cell, and Google refuses a save with a cell over 50,000 characters

function extrasChanged(extra) {
  if (extra.kind === 'event' && lastPlannerData) renderPlanner(lastPlannerData);
  budgetChanged();
}

// Adds { kind, name, date?, amount, items? (a scanned receipt's; left out once the extras are near the cell limit) }; returns the new extra. An event already added for the same date comes back as it is (never twice).
function addExtra({ kind, name = '', date = '', amount = 0, items = [] }) {
  const existing = kind === 'event' ? findEventExtra(budget.extras, name, date) : null;
  if (existing) return existing;
  const extra = normalizeExtra({ id: nextExtraId(budget.extras), kind, name: String(name).slice(0, EXTRA_NAME_MAX), date, amount, items });
  if (JSON.stringify([...budget.extras, extra]).length > EXTRAS_MAX_CHARS) delete extra.items;
  budget.extras.push(extra);
  extrasChanged(extra);
  return extra;
}

// Adds the paid event `name` on `date` from the loaded events data: the amount is a snapshot of today's prices x Who's going
// (eventExtraAmount) and stays as it is when the prices change. Returns the extra, or null when the event is unknown or has no price.
function addEventExtra(date, name) {
  const ev = getEventsForDate(date).find(e => e.name === name && e.requiresTicket);
  const amount = ev ? eventExtraAmount({ adult: ev.priceAdult, child: ev.priceChild }, budget.guests) : null;
  return amount == null ? null : addExtra({ kind: 'event', name, date, amount });
}

const EXTRA_FIELD_PARSERS = {
  name: (extra, v) => { extra.name = String(v).slice(0, EXTRA_NAME_MAX); },
  date: (extra, v) => { if (v) extra.date = v; else delete extra.date; },
  amount: (extra, v) => { extra.amount = Math.max(0, parseFloat(v) || 0); },
};

function updateExtra(id, field, value) {
  const extra = budget.extras.find(e => e.id === id);
  if (!extra || !EXTRA_FIELD_PARSERS[field]) return null;
  EXTRA_FIELD_PARSERS[field](extra, value);
  extrasChanged(extra);
  return extra;
}

function removeExtra(id) {
  const extra = budget.extras.find(e => e.id === id);
  if (!extra) return;
  budget.extras = budget.extras.filter(e => e.id !== id);
  extrasChanged(extra);
}

// ── Getting around ────────────────────────────────────────────────────────────
// The one write path for budget.transportItems (kinds and costs: budget-costs.js). Nothing on Plan shows them, so only the totals follow.
// Adds `fields` ({ kind, ...any item field }); returns the new item.
function addTransportItem(fields) {
  const item = normalizeTransportItem({ ...fields, id: nextTransportId(budget.transportItems) });
  budget.transportItems.push(item);
  budgetChanged();
  return item;
}

const TRANSPORT_FIELD_PARSERS = {
  name: v => String(v).slice(0, TRANSPORT_NAME_MAX),
  ways: v => (Number(v) === 1 ? 1 : 2),
  unit: v => (v === 'night' ? 'night' : 'day'),
  rate: v => Math.max(0, parseFloat(v) || 0),
  amount: v => Math.max(0, parseFloat(v) || 0),
  count: v => normalizeTransportItem({ count: v }).count,
};

function updateTransportItem(id, field, value) {
  const item = budget.transportItems.find(t => t.id === id);
  if (!item || !TRANSPORT_FIELD_PARSERS[field]) return null;
  item[field] = TRANSPORT_FIELD_PARSERS[field](value);
  budgetChanged();
  return item;
}

function removeTransportItem(id) {
  if (!budget.transportItems.some(t => t.id === id)) return;
  budget.transportItems = budget.transportItems.filter(t => t.id !== id);
  budgetChanged();
}

// ── Old budget panel ──────────────────────────────────────────────────────────
// Re-mirrors every control of the old panel from `budget`, after the phone Budget editors (which write state only) changed it.
function syncBudgetPanelFromState() {
  setInputValue('b-travelers', budget.travelers);
  setInputValue('b-flights', budget.flights || '');
  applyFlightsMode(budget.flightsMode);
  setInputValue('b-tickets', budget.ticketPerPersonPerDay || '');
  applyAnnualPass(budget.annualPass);
  setInputValue('b-arrive', budget.arriveAt);
  setInputValue('b-depart', budget.departAt);
  for (const [id, key] of CRUISE_FIELDS) setInputValue(id, budget.cruise[key] || '');
  updateCruiseNote();
  renderHotels();
  renderDining();
}
