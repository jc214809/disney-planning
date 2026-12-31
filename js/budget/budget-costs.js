/**
 * The budget's cost arithmetic: one function per cost line, plus the hotel/dining helpers they use.
 * Pure (no DOM, no globals from other scripts) so it can be unit-tested in Node: `npm test`.
 * Loaded in the browser before budget.js, which renders the results (see recalcTotals).
 */

// ── Hotels ────────────────────────────────────────────────────────────────────
function nightsBetween(checkIn, checkOut) {
  if (!checkIn || !checkOut) return 0;
  const a = new Date(checkIn  + 'T12:00:00');
  const b = new Date(checkOut + 'T12:00:00');
  const n = Math.round((b - a) / 86400000);
  return n > 0 ? n : 0;
}

function overlappingHotelIds(hotels) {
  const overlaps = new Set();
  for (let i = 0; i < hotels.length; i++) {
    for (let j = i + 1; j < hotels.length; j++) {
      const a = hotels[i], b = hotels[j];
      if (!a.checkIn || !a.checkOut || !b.checkIn || !b.checkOut) continue;
      if (a.checkIn < b.checkOut && b.checkIn < a.checkOut) {
        overlaps.add(a.id);
        overlaps.add(b.id);
      }
    }
  }
  return overlaps;
}

function hotelEffectiveRate(h) {
  // Always returns rate per night regardless of rateMode
  if (h.rateMode === 'total') {
    const nights = nightsBetween(h.checkIn, h.checkOut);
    return nights > 0 ? (h.rateValue || 0) / nights : 0;
  }
  return h.rateValue || 0;
}

// Overlapping stays are excluded so nights are never counted twice.
function hotelsCost(hotels) {
  const overlaps = overlappingHotelIds(hotels);
  return hotels.reduce((sum, h) => {
    if (overlaps.has(h.id)) return sum;
    return sum + nightsBetween(h.checkIn, h.checkOut) * hotelEffectiveRate(h);
  }, 0);
}

// A stay's tier, which decides Early Entry (any tier) and Extended Evening Hours (deluxe) on Plan. A typed-in hotel ("Other hotel…",
// `custom`) has no Disney tier: 'early' when its "Gets Early Entry" box is ticked, else none. A listed resort's tier comes from
// `tierOf(name)` (resortTier, app-core.js; RESORT_GROUPS is a browser global, so it is passed in).
function hotelTier(h, tierOf) {
  if (h.custom) return h.earlyEntry ? 'early' : '';
  return tierOf(h.resort || '');
}

// ── Dining ────────────────────────────────────────────────────────────────────
const PRICE_RANGE_MIDPOINT = { '$': 12, '$$': 25, '$$$': 48, '$$$$': 80 };

function flatRateMealPrice(restaurant, meal) {
  const pricing = restaurant?.pricing;
  if (pricing?.mode !== 'flatRate' || !meal) return null;
  return pricing.meals?.[meal.toLowerCase()] || null;
}

// Returns { adult, child } estimated per-person prices for a restaurant + meal.
function diningMealPrice(restaurant, meal) {
  const fallback  = restaurant ? (PRICE_RANGE_MIDPOINT[restaurant.priceRange] || 0) : 0;
  const mealPrice = flatRateMealPrice(restaurant, meal);
  return { adult: mealPrice?.adult ?? fallback, child: mealPrice?.child ?? fallback };
}

function diningSubtotal(res) {
  const adults   = res.adults ?? res.partySize ?? 1;
  const children = res.children || 0;
  return (res.costPerPerson || 0) * adults + (res.childCostPerPerson || 0) * children;
}

// A reservation's cash cost: 0 when it is paid with the dining plan (the plan's cost covers it), else its subtotal. `restaurant` is its
// dining-data.json entry (or null): see reservationCredit.
function diningCashCost(res, plan, restaurant = null) {
  return isPlanPaid(res, plan, restaurant) ? 0 : diningSubtotal(res);
}

// The restaurant a reservation names, from the dining-data.json list (null when none or unknown).
const reservationRestaurant = (res, restaurants) => (restaurants || []).find(d => d.id === res.restaurantId) || null;

// The meals' cash: `plan` (budget.diningPlan, or null) excludes the plan-paid reservations; without it every reservation counts.
// `restaurants`: the dining-data.json list.
function diningCost(dining, plan, restaurants = []) {
  return dining.reduce((sum, r) => sum + diningCashCost(r, plan, reservationRestaurant(r, restaurants)), 0);
}

// ── Dining plan ───────────────────────────────────────────────────────────────
// `budget.diningPlan` is null or { type: 'quick' | 'standard', adults, children (ages 3-9), nights, adultPerNight, childPerNight }: ONE plan for the
// party (not per room). Prices are typed (Disney changes them every year), never hard-coded. Its cost is nights x (adults x adult price + children x
// child price); it buys credits, per person per night: Quick-Service plan = 2 quick-service + 1 snack; standard plan = 1 table-service +
// 1 quick-service + 1 snack.
const DINING_PLAN_TYPES = ['quick', 'standard'];
const CREDIT_KINDS = ['table', 'quick', 'snack'];
const DINING_PLAN_CREDITS = { quick: { table: 0, quick: 2, snack: 1 }, standard: { table: 1, quick: 1, snack: 1 } };
const DINING_PLAN_PEOPLE_MAX = 20;
const DINING_PLAN_NIGHTS_MAX = 60;

const clampWhole = (value, max) => Math.min(max, Math.max(0, Math.trunc(Number(value)) || 0));

// The saved plan, cleaned up (null when there is none): a known type (Quick-Service when unknown), whole counts, prices of at least 0.
function normalizeDiningPlan(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    type: DINING_PLAN_TYPES.includes(raw.type) ? raw.type : 'quick',
    adults: clampWhole(raw.adults, DINING_PLAN_PEOPLE_MAX), children: clampWhole(raw.children, DINING_PLAN_PEOPLE_MAX), nights: clampWhole(raw.nights, DINING_PLAN_NIGHTS_MAX),
    adultPerNight: Math.max(0, Number(raw.adultPerNight) || 0), childPerNight: Math.max(0, Number(raw.childPerNight) || 0),
  };
}

const diningPlanCost = plan => (plan ? plan.nights * (plan.adults * plan.adultPerNight + plan.children * plan.childPerNight) : 0);

// Disney keeps adult and child credits apart (children 3-9 order from the kids' menu, and their credits never pay for an adult). `age` picks
// one group: 'adult' | 'child'; '' (the default) is everyone. A plan's adults / children, a reservation's adults (or older partySize) / children.
const planHeads = (plan, age = '') => (!plan ? 0 : { adult: plan.adults, child: plan.children }[age] ?? plan.adults + plan.children);
function reservationHeads(res, age = '') {
  const adult = res.adults ?? res.partySize ?? 1;
  const child = res.children || 0;
  return { adult, child }[age] ?? adult + child;
}

// The credits the plan buys: { table, quick, snack } = per person per night x people (the `age` group's, or everyone) x nights.
function diningPlanCredits(plan, age = '') {
  const perNight = DINING_PLAN_CREDITS[plan?.type] || DINING_PLAN_CREDITS.quick;
  return Object.fromEntries(CREDIT_KINDS.map(kind => [kind, perNight[kind] * planHeads(plan, age) * (plan?.nights || 0)]));
}

// A restaurant's `diningPlan` ({ credit: 'table' | 'quick' | 'none', meals: { dinner: 2, ... } }) when it has usable data, else null (no entry, no
// restaurant, or an unknown credit kind).
function restaurantPlanData(restaurant) {
  const dp = restaurant?.diningPlan;
  return dp && ['table', 'quick', 'none'].includes(dp.credit) ? dp : null;
}

// The credit kind a restaurant takes ('table' | 'quick'), or '' when it takes none or has no plan data.
function restaurantCredit(restaurant) {
  const kind = restaurantPlanData(restaurant)?.credit;
  return kind === 'table' || kind === 'quick' ? kind : '';
}

// Whether the plan buys credits of this kind: the Quick-Service plan has no table-service credits.
const planHasCredit = (plan, kind) => (DINING_PLAN_CREDITS[plan?.type] || DINING_PLAN_CREDITS.quick)[kind] > 0;

/**
 * The credit a reservation really pays with ('' = cash). A restaurant with plan data decides: one that takes no credits is cash (the saved
 * value stays as it is), and any other credit saved against it counts as the restaurant's own kind (the form shows it that way too). A
 * restaurant with no plan data keeps the saved kind. A kind the plan doesn't buy (a table credit on the Quick-Service plan) is cash too,
 * the saved value untouched, so switching to the standard plan brings it back. Without a plan every reservation is cash.
 */
function reservationCredit(res, plan, restaurant = null) {
  const saved = CREDIT_KINDS.includes(res.credit) ? res.credit : '';
  if (!plan || !saved) return '';
  const kind = restaurantPlanData(restaurant) ? restaurantCredit(restaurant) : saved;
  return kind && planHasCredit(plan, kind) ? kind : '';
}

// A reservation paid by the plan: the trip has a plan and the reservation pays with a credit (see reservationCredit).
const isPlanPaid = (res, plan, restaurant = null) => reservationCredit(res, plan, restaurant) !== '';


// Credits each person uses at a meal: a table credit is 2 where Disney's data says so for that meal (`diningPlan.meals`), else 1. Only a restaurant
// with no plan data falls back to the saved `twoCredits` toggle.
function creditsEach(res, restaurant) {
  const dp = restaurantPlanData(restaurant);
  if (!dp) return res.credit === 'table' && res.twoCredits ? 2 : 1;
  return dp.credit === 'table' && dp.meals?.[(res.meal || '').toLowerCase()] === 2 ? 2 : 1;
}

// What a plan-paid reservation uses: its party (the `age` group's, or everyone) x the credits each person uses (creditsEach).
const reservationCredits = (res, restaurant = null, age = '') => reservationHeads(res, age) * creditsEach(res, restaurant);

// Credits the plan's reservations use: { table, quick, snack }, for the `age` group or everyone. `restaurants`: the dining-data.json list.
function diningPlanUsed(plan, dining, restaurants = [], age = '') {
  const used = { table: 0, quick: 0, snack: 0 };
  for (const res of dining) {
    const restaurant = reservationRestaurant(res, restaurants);
    const kind = reservationCredit(res, plan, restaurant);
    if (kind) used[kind] += reservationCredits(res, restaurant, age);
  }
  return used;
}

// One row per credit kind: [{ kind, total, used, left }], for the `age` group ('adult' | 'child') or everyone; `left` goes negative when the
// reservations use more than the plan buys.
function diningPlanBalance(plan, dining, restaurants = [], age = '') {
  const total = diningPlanCredits(plan, age);
  const used = diningPlanUsed(plan, dining, restaurants, age);
  return CREDIT_KINDS.map(kind => ({ kind, total: total[kind], used: used[kind], left: total[kind] - used[kind] }));
}

// ── Who's going ───────────────────────────────────────────────────────────────
// `guests` is { ages10plus, ages3to9, under3 }. Everyone counts as a traveler (seats, per-person total, headcount); under-3s are free
// for tickets, Lightning Lane and Mears, so only ages 3+ count as "paying" guests (tickets, Lightning Lane riders and their caps).
const GUEST_FIELDS = ['ages10plus', 'ages3to9', 'under3'];
const GUESTS_MAX = 20; // the most guests on one trip (the old Travelers input had the same max)

const guestTotal = guests => GUEST_FIELDS.reduce((sum, key) => sum + (guests[key] || 0), 0);

// A whole-number 0..GUESTS_MAX count per field; every trip has at least one guest aged 10+ (a child or baby cannot go alone).
function normalizeGuests(guests) {
  const out = {};
  for (const key of GUEST_FIELDS) out[key] = Math.min(GUESTS_MAX, Math.max(0, Math.trunc(Number(guests?.[key])) || 0));
  return { ...out, ages10plus: Math.max(1, out.ages10plus) };
}

// The party a saved trip with only a traveler count has: all of them ages 10+.
const guestsFromTravelers = travelers => normalizeGuests({ ages10plus: Number(travelers) || 1 });

// Guests who pay for tickets and Lightning Lane (ages 3+). Older state without `guests` falls back to `travelers`.
const payingGuests = budget => (budget.guests ? budget.guests.ages10plus + budget.guests.ages3to9 : budget.travelers);

// `field` stepped by `dir` (+1 / -1): the new guests, or null when the step would break the limits (below 0, past the max, or no guest aged 10+).
function steppedGuests(guests, field, dir) {
  const next = { ...guests, [field]: (guests[field] || 0) + dir };
  if (next[field] < 0 || guestTotal(next) > GUESTS_MAX || next.ages10plus < 1) return null;
  return next;
}

// ── Travel ────────────────────────────────────────────────────────────────────
function flightsCost({ flights, flightsMode, travelers }) {
  return flightsMode === 'total' ? flights : flights * travelers;
}

// ── Tickets and park days ─────────────────────────────────────────────────────
// Every date start..end inclusive ('YYYY-MM-DD'); [] for a missing or backwards range.
function isoDatesBetween(start, end) {
  if (!start || !end || start > end) return [];
  const out = [];
  const day = new Date(start + 'T12:00:00Z');
  while (day.toISOString().slice(0, 10) <= end && out.length < 400) {
    out.push(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return out;
}

// Trip days that are park days: every day of start..end except the `skipped` ones. Skipped dates outside the range are ignored (so
// changing the trip dates never needs a clean-up, and a date that comes back into range is skipped again).
function parkDayCount(start, end, skipped) {
  const off = new Set(skipped || []);
  return isoDatesBetween(start, end).filter(d => !off.has(d)).length;
}

// The skipped-days list after turning `date` on (a park day) or off: sorted, no duplicates; the input is not changed.
function toggledParkDays(skipped, date, on) {
  const off = new Set(skipped || []);
  if (on) off.delete(date); else off.add(date);
  return [...off].sort();
}

// Ticket-paying guests by price: ages 10+ pay the adult price, ages 3-9 the child price (the adult price while no child price is set),
// under 3 are free. Older state without `guests` is all adults.
function ticketHeads(budget) {
  return budget.guests ? { adults: budget.guests.ages10plus, children: budget.guests.ages3to9 } : { adults: budget.travelers, children: 0 };
}

function ticketPrices(budget) {
  const adult = budget.ticketPerPersonPerDay || 0;
  return { adult, child: budget.ticketChildPerDay || adult };
}

function ticketsCost(budget, parkDays) {
  if (budget.annualPass) return 0;
  const { adults, children } = ticketHeads(budget);
  const { adult, child } = ticketPrices(budget);
  return parkDays * (adult * adults + child * children);
}

// "$150 × 2 guests × 5 park days", or with children "$150 × 2 adults × 4 park days + $120 × 1 child × 4"; `money` formats a price.
function ticketsMath(budget, parkDays, money) {
  const { adults, children } = ticketHeads(budget);
  const { adult, child } = ticketPrices(budget);
  const days = `${parkDays} park day${parkDays === 1 ? '' : 's'}`;
  if (!children) return `${money(adult)} × ${adults} guest${adults === 1 ? '' : 's'} × ${days}`;
  return `${money(adult)} × ${adults} adult${adults === 1 ? '' : 's'} × ${days} + ${money(child)} × ${children} child${children === 1 ? '' : 'ren'} × ${parkDays}`;
}

function cruiseCost(cruise) {
  return cruise.enabled ? (cruise.cabinCost || 0) + (cruise.portFees || 0) + (cruise.onboard || 0) : 0;
}

// ── Lightning Lane ────────────────────────────────────────────────────────────
// Keys are "<ride or park name>|<date>"; the name may itself contain a pipe, so split on the last one.
function splitLlKey(key) {
  const lastPipe = key.lastIndexOf('|');
  return { name: key.slice(0, lastPipe), date: key.slice(lastPipe + 1) };
}

// One amount per park listing the ride, in order, so llspCost adds them to its running total exactly as before.
function llspRideAmounts(dayData, rideName, riders) {
  const amounts = [];
  for (const parkData of Object.values(dayData)) {
    const ride = parkData.llsp.find(r => r.name === rideName);
    if (ride && ride.priceAmount) amounts.push((ride.priceAmount / 100) * riders);
  }
  return amounts;
}

function llspCost(llspRiders, plannerData) {
  let total = 0;
  if (!plannerData) return total;
  for (const [key, riders] of llspRiders.entries()) {
    if (riders === 0) continue;
    const { name, date } = splitLlKey(key);
    const dayData = plannerData[date];
    if (!dayData) continue;
    for (const amount of llspRideAmounts(dayData, name, riders)) total += amount;
  }
  return total;
}

function llmpDayCost(dayData, parkName, travelers) {
  const parkData = dayData[parkName];
  if (!parkData || !parkData.llmp.length) return 0;
  const mp = parkData.llmp[0];
  return mp && mp.priceAmount ? (mp.priceAmount / 100) * travelers : 0;
}

// A pass picked per park per day ("<park>|<date>" -> true): the sum of `dayCost(dayData, park, travelers)` over the picked entries.
function pickedPassCost(included, plannerData, travelers, dayCost) {
  let total = 0;
  if (!plannerData) return total;
  for (const [key, on] of included.entries()) {
    if (!on) continue;
    const { name, date } = splitLlKey(key);
    const dayData = plannerData[date];
    if (dayData) total += dayCost(dayData, name, travelers);
  }
  return total;
}

function llmpCost(llmpIncluded, plannerData, travelers) {
  return pickedPassCost(llmpIncluded, plannerData, travelers, llmpDayCost);
}

// Premier Pass: the park's first Premier price x guests, for every park/day picked.
function llppDayCost(dayData, parkName, travelers) {
  const pass = dayData[parkName]?.llpp?.[0];
  return pass && pass.priceAmount ? (pass.priceAmount / 100) * travelers : 0;
}

function llppCost(llppIncluded, plannerData, travelers) {
  return pickedPassCost(llppIncluded, plannerData, travelers, llppDayCost);
}

// ── Events & extras ───────────────────────────────────────────────────────────
// `extras` is [{ id, kind: 'event' | 'custom', name, date?, amount }]. An event extra's amount is a snapshot taken when it was added (prices
// change), so it is data here, not recomputed; a custom extra's amount is typed. A scanned receipt's extra also has `items` (receipt-model.js):
// [{ name, qty, amount? }], shown on its card only; the cost is always the extra's own amount.
const EXTRA_KINDS = ['event', 'custom'];

const priceOrNull = value => (value == null || !Number.isFinite(Number(value)) ? null : Number(value));

// What a paid event costs the party: the adult price x guests aged 10+, plus the child price x guests aged 3-9 (the adult price while the
// event has no child price); under 3 are free. `ev` is { adult, child } (prices or null). Rounded to cents; null when the event has no adult price.
function eventExtraAmount(ev, guests) {
  const adult = priceOrNull(ev?.adult);
  if (adult === null) return null;
  const child = priceOrNull(ev.child) ?? adult;
  return Math.round((adult * (guests?.ages10plus || 0) + child * (guests?.ages3to9 || 0)) * 100) / 100;
}

const extrasCost = extras => (extras || []).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

// The event extra already added for this event on this date, or null (an event is added once per date).
const findEventExtra = (extras, name, date) => (extras || []).find(e => e.kind === 'event' && e.name === name && e.date === date) || null;

const nextExtraId = extras => (extras || []).reduce((max, e) => Math.max(max, Number(e.id) || 0), 0) + 1;

// A receipt's saved items, cleaned: entries with a name, a whole quantity of at least 1 and a price when there is one (negative for a discount).
const EXTRA_ITEMS_MAX = 60;
const EXTRA_ITEM_NAME_MAX = 60;
function normalizeExtraItems(list) {
  const named = (Array.isArray(list) ? list : []).filter(i => typeof i?.name === 'string' && i.name.trim());
  return named.slice(0, EXTRA_ITEMS_MAX).map(i => ({
    name: i.name.slice(0, EXTRA_ITEM_NAME_MAX), qty: Math.max(1, Math.round(Number(i.qty)) || 1), ...(Number.isFinite(i.amount) ? { amount: i.amount } : {}),
  }));
}

// One saved entry, cleaned up: a known kind, text name, a date only when there is one, a number amount of at least 0. null for a non-object.
function normalizeExtra(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const extra = { id: Number(raw.id) || 0, kind: EXTRA_KINDS.includes(raw.kind) ? raw.kind : 'custom', name: typeof raw.name === 'string' ? raw.name : '' };
  if (typeof raw.date === 'string' && raw.date) extra.date = raw.date;
  extra.amount = Math.max(0, Number(raw.amount) || 0);
  const items = normalizeExtraItems(raw.items);
  if (items.length) extra.items = items;
  return extra;
}

// A saved list, cleaned: bad entries dropped, every id a unique positive number (a missing or repeated id gets the next free one).
function normalizeExtras(list) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const extra = normalizeExtra(raw);
    if (!extra) continue;
    if (!extra.id || out.some(e => e.id === extra.id)) extra.id = nextExtraId(out);
    out.push(extra);
  }
  return out;
}

// ── Getting around ────────────────────────────────────────────────────────────
// Mears Connect: $16 (ages 10+) / $13 (ages 3-9) per way, under 3 free. `mears` is { ages10plus, ages3to9, ways }.
function mearsTotal(mears) {
  return ((mears.ages3to9 || 0) * 13 + (mears.ages10plus || 0) * 16) * (mears.ways || 0);
}

// `transportItems` is [{ id, kind, name, ways, rate, count, amount, unit }]: one item per way the party gets around. A Mears item is priced
// from Who's going and its `ways` (never stored as an amount); every other kind is rate x count + amount: Uber / Lyft = price per ride x rides,
// rental car = per day x days + gas, own car = gas and tolls, parking = per night or day x nights or days, other = an amount.
const TRANSPORT_KINDS = ['mears', 'rideshare', 'rental', 'car', 'parking', 'other'];
const TRANSPORT_NAME_MAX = 80;
const TRANSPORT_COUNT_MAX = 99;

function transportItemCost(item, guests) {
  if (item.kind === 'mears') return mearsTotal({ ...guests, ways: item.ways });
  return (Number(item.rate) || 0) * (Number(item.count) || 0) + (Number(item.amount) || 0);
}

// The Getting around line: every item. Older state without `guests` prices Mears for `travelers` ages 10+.
function transportCost(budget) {
  const guests = budget.guests || { ages10plus: budget.travelers || 0 };
  return (budget.transportItems || []).reduce((sum, item) => sum + transportItemCost(item, guests), 0);
}

const nextTransportId = items => nextExtraId(items);

// One saved item, cleaned up: a known kind ('other' when unknown), a text name, `ways` 1 or 2 (round trip unless 1), money of at least 0, a
// whole count 0..TRANSPORT_COUNT_MAX, `unit` 'night' or 'day'. null for a non-object.
const moneyAtLeastZero = value => Math.max(0, Number(value) || 0);

function normalizeTransportItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    id: Number(raw.id) || 0, kind: TRANSPORT_KINDS.includes(raw.kind) ? raw.kind : 'other',
    name: typeof raw.name === 'string' ? raw.name.slice(0, TRANSPORT_NAME_MAX) : '', ways: Number(raw.ways) === 1 ? 1 : 2,
    rate: moneyAtLeastZero(raw.rate), count: clampWhole(raw.count, TRANSPORT_COUNT_MAX), amount: moneyAtLeastZero(raw.amount),
    unit: raw.unit === 'night' ? 'night' : 'day',
  };
}

// A saved list, cleaned: bad entries dropped, every id a unique positive number (as normalizeExtras).
function normalizeTransportItems(list) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const item = normalizeTransportItem(raw);
    if (!item) continue;
    if (!item.id || out.some(t => t.id === item.id)) item.id = nextTransportId(out);
    out.push(item);
  }
  return out;
}

// ── All cost lines ────────────────────────────────────────────────────────────
// `ll` is { riders, included, plannerData, premier, showPremier }: the LL selection maps and the last loaded planner data. Premier picks
// (a Map like `included`) count only while `showPremier` is true: switching Premier off hides them and keeps them saved.
// `days` is the number of park days (parkDayCount): it only prices tickets.
function computeCosts(budget, days, ll) {
  const hotels    = hotelsCost(budget.hotels);
  const flights   = flightsCost(budget);
  const transport = transportCost(budget);
  const tickets   = ticketsCost(budget, days);
  const llsp      = llspCost(ll.riders, ll.plannerData);
  const llmp      = llmpCost(ll.included, ll.plannerData, payingGuests(budget));
  const llpp      = ll.showPremier && ll.premier ? llppCost(ll.premier, ll.plannerData, payingGuests(budget)) : 0;
  const cruise    = cruiseCost(budget.cruise);
  const diningMeals = diningCost(budget.dining, budget.diningPlan, ll.restaurants);
  const diningPlan = diningPlanCost(budget.diningPlan);
  const dining    = diningMeals + diningPlan; // the Dining line: meals paid in cash + the plan
  const extras    = extrasCost(budget.extras);
  const total     = hotels + flights + transport + tickets + llsp + llmp + llpp + cruise + dining + extras;
  const perPerson = budget.travelers > 0 ? total / budget.travelers : 0;
  return { hotels, flights, transport, tickets, llsp, llmp, llpp, cruise, dining, diningMeals, diningPlan, extras, total, perPerson };
}

if (typeof module !== 'undefined') {
  module.exports = {
    nightsBetween, overlappingHotelIds, hotelEffectiveRate, hotelsCost, hotelTier, diningMealPrice, diningSubtotal, diningCost, diningCashCost,
    reservationRestaurant, restaurantPlanData, restaurantCredit, reservationCredit, planHasCredit,
    DINING_PLAN_TYPES, CREDIT_KINDS, DINING_PLAN_CREDITS, DINING_PLAN_PEOPLE_MAX, DINING_PLAN_NIGHTS_MAX, normalizeDiningPlan,
    diningPlanCost, diningPlanCredits, isPlanPaid, reservationHeads, reservationCredits, diningPlanUsed, diningPlanBalance,
    GUEST_FIELDS, GUESTS_MAX, guestTotal, normalizeGuests, guestsFromTravelers, payingGuests, steppedGuests,
    isoDatesBetween, parkDayCount, toggledParkDays, ticketHeads, ticketPrices, ticketsMath,
    EXTRA_KINDS, eventExtraAmount, extrasCost, findEventExtra, nextExtraId, normalizeExtra, normalizeExtras,
    TRANSPORT_KINDS, TRANSPORT_NAME_MAX, transportItemCost, nextTransportId, normalizeTransportItem, normalizeTransportItems,
    flightsCost, ticketsCost, cruiseCost, mearsTotal, transportCost, splitLlKey, llspCost, llmpCost, llppCost, llppDayCost, computeCosts,
  };
}
