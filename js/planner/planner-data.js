/**
 * Turns themeparks.wiki schedule responses into the date -> park -> data map the planner renders.
 * Pure (no DOM, no fetch) so it can be unit-tested in Node: `npm test`. Loaded in the browser before api.js.
 */

const MULTI_PASS = 'Lightning Lane Multi Pass';
const PREMIER_PASS = 'Lightning Lane Premier Pass';

const isoDate = entry => entry.date?.slice(0, 10);

function newParkRecord(park, date, entry) {
  return {
    park: park.name,
    date,
    openTime: entry.openingTime,
    closeTime: entry.closingTime,
    specialEvents: [],
    llsp: [],
    llmp: [],
    llpp: [],
  };
}

// Availability and price, shared by every Lightning Lane purchase shape.
function priceFields(purchase) {
  const price = purchase.price || {};
  return {
    available: Boolean(purchase.available),
    price: price.formatted || null,
    priceAmount: price.amount || null,
  };
}

// Non-OPERATING entries on the same date (early entry, parties, ...) as special events.
function specialEventsFor(schedule, date) {
  return schedule
    .filter(other => isoDate(other) === date && other.type !== 'OPERATING')
    .map(other => ({
      type: other.type,
      description: other.description || other.name || other.type,
      openTime: other.openingTime,
      closeTime: other.closingTime,
    }));
}

// Lightning Lane Single Pass: one ATTRACTION purchase per ride.
function singlePasses(purchases) {
  return purchases
    .filter(p => p.type === 'ATTRACTION')
    .map(p => ({ name: p.name?.replace('Lightning Lane for ', '') || 'Unknown', ...priceFields(p) }));
}

function multiPasses(purchases) {
  return purchases
    .filter(p => p.name === MULTI_PASS)
    .map(p => ({ name: p.name || MULTI_PASS, ...priceFields(p) }));
}

function premierPasses(purchases) {
  return purchases.filter(p => p.name === PREMIER_PASS).map(priceFields);
}

function addEntry(rec, entry, schedule) {
  const purchases = entry.purchases || [];
  rec.specialEvents.push(...specialEventsFor(schedule, rec.date));
  rec.llsp.push(...singlePasses(purchases));
  rec.llmp.push(...multiPasses(purchases));
  rec.llpp.push(...premierPasses(purchases));
}

// Adds one park's schedule payloads to `results` (date -> park name -> data).
function processParkSchedules(results, park, schedules, startDate, endDate) {
  for (const payload of schedules) {
    const schedule = payload.schedule || [];
    for (const entry of schedule) {
      const date = isoDate(entry);
      if (!date || date < startDate || date > endDate || entry.type !== 'OPERATING') continue;
      results[date] ??= {};
      results[date][park.name] ??= newParkRecord(park, date, entry);
      addEntry(results[date][park.name], entry, schedule);
    }
  }
}

if (typeof module !== 'undefined') {
  module.exports = { processParkSchedules };
}
