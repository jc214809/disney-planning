/**
 * Turns themeparks.wiki schedule responses into the date -> park -> data map the planner renders.
 * Pure (no DOM, no fetch) so it can be unit-tested in Node: `npm test`. Loaded in the browser before api.js.
 */

// Adds one park's schedule payloads to `results` (date -> park name -> data).
function processParkSchedules(results, park, schedules, startDate, endDate) {
    for (const payload of schedules) {
      for (const entry of payload.schedule || []) {
        const date = entry.date?.slice(0, 10);
        if (!date) continue;
        if (date < startDate || date > endDate) continue;
        if (entry.type !== 'OPERATING') continue;

        if (!results[date]) results[date] = {};
        if (!results[date][park.name]) {
          results[date][park.name] = {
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

        // Special events (non-OPERATING entries on the same date)
        for (const other of payload.schedule || []) {
          if (other.date?.slice(0, 10) === date && other.type !== 'OPERATING') {
            results[date][park.name].specialEvents.push({
              type: other.type,
              description: other.description || other.name || other.type,
              openTime: other.openingTime,
              closeTime: other.closingTime,
            });
          }
        }

        // Lightning Lane Single Pass
        for (const purchase of entry.purchases || []) {
          if (purchase.type !== 'ATTRACTION') continue;
          const name = purchase.name?.replace('Lightning Lane for ', '') || 'Unknown';
          const price = purchase.price || {};
          results[date][park.name].llsp.push({
            name,
            available: Boolean(purchase.available),
            price: price.formatted || null,
            priceAmount: price.amount || null,
          });
        }

        // Lightning Lane Multi Pass & Premier Pass
        for (const purchase of entry.purchases || []) {
          if (purchase.name !== 'Lightning Lane Multi Pass' && purchase.name !== 'Lightning Lane Premier Pass') continue;
          if (purchase.name === 'Lightning Lane Premier Pass') {
            const price = purchase.price || {};
            results[date][park.name].llpp.push({
              available: Boolean(purchase.available),
              price: price.formatted || null,
              priceAmount: price.amount || null,
            });
            continue;
          }
          const price = purchase.price || {};
          results[date][park.name].llmp.push({
            name: purchase.name || 'Lightning Lane Multi Pass',
            available: Boolean(purchase.available),
            price: price.formatted || null,
            priceAmount: price.amount || null,
          });
        }
      }
    }
}

if (typeof module !== 'undefined') {
  module.exports = { processParkSchedules };
}
