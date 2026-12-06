/**
 * Pure model for the desktop budget editor (viewport 1000px and wider): the rail's rows, which item a cost-bar target opens, and the
 * Dining editor's day rows with each reservation's editable fields. The editors themselves are the phone Budget screens' models
 * (phone-budget-model.js) and the rail amounts are `deskBudgetLines` results, so nothing here recomputes a total. No DOM, so it is
 * Node-testable. Every top-level name starts with `db`: the scripts share one global scope.
 */

// The rail order, the same as the budget column (deskBudgetLines): Cruise last.
const DB_ITEMS = ['hotels', 'tickets', 'flights', 'll', 'dining', 'transport', 'extras', 'cruise'];

// The budget panel input / section a cost-bar button (or an old-panel link) pointed at -> the editor item that now owns it.
const DB_TARGET_ITEMS = {
  'b-hotel': 'hotels', 'b-tickets': 'tickets', 'b-flights': 'flights', 'bs-dining': 'dining', 'b-transport': 'transport', 'b-extras': 'extras', 'b-cruise-cabin': 'cruise',
};

/** The item a target id opens; the first item for an unknown or empty target (the header Budget button and the total). */
const dbItemForTarget = target => DB_TARGET_ITEMS[target] || DB_ITEMS[0];

/**
 * The rail: one row per budget item, from the budget column's lines ([{ key, name, amount }]). Cruise is listed only while it is part of
 * the trip (the budget column has its line); trip settings turn it on. Returns [{ key, name, amount, logo }] in DB_ITEMS order.
 */
function dbRailRows(lines) {
  const byKey = new Map(lines.map(line => [line.key, line]));
  return DB_ITEMS.filter(key => byKey.has(key)).map(key => {
    const line = byKey.get(key);
    return { key, name: line.name, amount: line.amount, logo: Boolean(line.logo) };
  });
}

/** The item the editor shows: `item`, unless it is Cruise and the trip has no cruise (removed, or switched off in settings), then the first. */
const dbShownItem = (item, cruiseOn) => (item === 'cruise' && !cruiseOn ? DB_ITEMS[0] : item);

/**
 * Dining by trip day for the desktop editor: pbDiningDays' groups (phone-budget-model.js) with each reservation's editable fields
 * attached as `edit` ({ restaurantId, meal, date, adults, children, cost, childCost }; `date` is the datetime-local value, from
 * `toDateTime`). `dining` is budget.dining, in the same order the groups were built from. `planFor(res)` (optional) gives a reservation's
 * "Pay with" view (dpReservationView, null while the trip has no plan), attached as `plan`.
 */
function dbDiningGroups(groups, dining, toDateTime, planFor = () => null) {
  const byId = new Map(dining.map(res => [res.id, res]));
  const withEdit = item => {
    const res = byId.get(item.id);
    return {
      ...item,
      edit: {
        restaurantId: res.restaurantId || '', meal: res.meal || 'Dinner', date: toDateTime(res.date || ''), adults: res.adults ?? res.partySize ?? '',
        children: res.children || 0, cost: res.costPerPerson || 0, childCost: res.childCostPerPerson || 0,
      },
      plan: planFor(res),
    };
  };
  return { days: groups.days.map(day => ({ ...day, items: day.items.map(withEdit) })), other: groups.other.map(withEdit) };
}

/**
 * Which reservation card is open in the Dining editor (an id, or null for none): only one at a time. `id` was clicked: it opens, or closes when it
 * was the open one; opening another closes the open one. `added`: a reservation just added opens expanded whatever was open.
 */
const dbNextOpen = (open, id, added = false) => (added || open !== id ? id : null);

if (typeof module !== 'undefined') {
  module.exports = { dbNextOpen, DB_ITEMS, dbItemForTarget, dbRailRows, dbShownItem, dbDiningGroups };
}
