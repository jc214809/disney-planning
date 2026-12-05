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

function diningCost(dining) {
  return dining.reduce((sum, r) => sum + diningSubtotal(r), 0);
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

// ── Getting around ────────────────────────────────────────────────────────────
// Mears Connect: $16 (ages 10+) / $13 (ages 3-9) per way, under 3 free. `mears` is { ages10plus, ages3to9, ways }.
function mearsTotal(mears) {
  return ((mears.ages3to9 || 0) * 13 + (mears.ages10plus || 0) * 16) * (mears.ways || 0);
}

// The transport line: Mears (computed from the ages and ways, only while it is on) + the hand-entered other transport. Mears is never
// stored as an amount, so it cannot be counted twice.
function transportCost(budget) {
  const mears = budget.mears?.enabled ? mearsTotal(budget.mears) : 0;
  return mears + (Number(budget.otherTransport) || 0);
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
  const dining    = diningCost(budget.dining);
  const total     = hotels + flights + transport + tickets + llsp + llmp + llpp + cruise + dining;
  const perPerson = budget.travelers > 0 ? total / budget.travelers : 0;
  return { hotels, flights, transport, tickets, llsp, llmp, llpp, cruise, dining, total, perPerson };
}

if (typeof module !== 'undefined') {
  module.exports = {
    nightsBetween, overlappingHotelIds, hotelEffectiveRate, hotelsCost, diningMealPrice, diningSubtotal, diningCost,
    GUEST_FIELDS, GUESTS_MAX, guestTotal, normalizeGuests, guestsFromTravelers, payingGuests, steppedGuests,
    isoDatesBetween, parkDayCount, toggledParkDays, ticketHeads, ticketPrices, ticketsMath,
    flightsCost, ticketsCost, cruiseCost, mearsTotal, transportCost, splitLlKey, llspCost, llmpCost, llppCost, llppDayCost, computeCosts,
  };
}
