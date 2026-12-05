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

function ticketsCost(budget, days) {
  return budget.annualPass ? 0 : budget.ticketPerPersonPerDay * payingGuests(budget) * days;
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

// ── All cost lines ────────────────────────────────────────────────────────────
// `ll` is { riders, included, plannerData, premier, showPremier }: the LL selection maps and the last loaded planner data. Premier picks
// (a Map like `included`) count only while `showPremier` is true: switching Premier off hides them and keeps them saved.
function computeCosts(budget, days, ll) {
  const hotels    = hotelsCost(budget.hotels);
  const flights   = flightsCost(budget);
  const transport = budget.transport;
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
    flightsCost, ticketsCost, cruiseCost, splitLlKey, llspCost, llmpCost, llppCost, llppDayCost, computeCosts,
  };
}
