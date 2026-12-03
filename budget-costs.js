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

// ── Travel ────────────────────────────────────────────────────────────────────
function flightsCost({ flights, flightsMode, travelers }) {
  return flightsMode === 'total' ? flights : flights * travelers;
}

function ticketsCost({ annualPass, ticketPerPersonPerDay, travelers }, days) {
  return annualPass ? 0 : ticketPerPersonPerDay * travelers * days;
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

function llmpCost(llmpIncluded, plannerData, travelers) {
  let total = 0;
  if (!plannerData) return total;
  for (const [key, included] of llmpIncluded.entries()) {
    if (!included) continue;
    const { name, date } = splitLlKey(key);
    const dayData = plannerData[date];
    if (dayData) total += llmpDayCost(dayData, name, travelers);
  }
  return total;
}

// ── All cost lines ────────────────────────────────────────────────────────────
// `ll` is { riders, included, plannerData }: the LL selection maps and the last loaded planner data.
function computeCosts(budget, days, ll) {
  const hotels    = hotelsCost(budget.hotels);
  const flights   = flightsCost(budget);
  const transport = budget.transport;
  const tickets   = ticketsCost(budget, days);
  const llsp      = llspCost(ll.riders, ll.plannerData);
  const llmp      = llmpCost(ll.included, ll.plannerData, budget.travelers);
  const cruise    = cruiseCost(budget.cruise);
  const dining    = diningCost(budget.dining);
  const total     = hotels + flights + transport + tickets + llsp + llmp + cruise + dining;
  const perPerson = budget.travelers > 0 ? total / budget.travelers : 0;
  return { hotels, flights, transport, tickets, llsp, llmp, cruise, dining, total, perPerson };
}

if (typeof module !== 'undefined') {
  module.exports = {
    nightsBetween, overlappingHotelIds, hotelEffectiveRate, hotelsCost, diningMealPrice, diningSubtotal, diningCost,
    flightsCost, ticketsCost, cruiseCost, splitLlKey, llspCost, llmpCost, computeCosts,
  };
}
