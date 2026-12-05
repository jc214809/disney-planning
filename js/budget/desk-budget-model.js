/**
 * Pure model for the desktop budget editor (viewport 1000px and wider): the rail's rows, which item a cost-bar target opens, and the
 * Dining editor's day rows with each reservation's editable fields. The editors themselves are the phone Budget screens' models
 * (phone-budget-model.js) and the rail amounts are `deskBudgetLines` results, so nothing here recomputes a total. No DOM, so it is
 * Node-testable. Every top-level name starts with `db`: the scripts share one global scope.
 */

// The rail order, the same as the budget column (deskBudgetLines): Cruise last.
const DB_ITEMS = ['hotels', 'tickets', 'flights', 'll', 'dining', 'diningPlan', 'transport', 'extras', 'cruise'];

// The budget panel input / section a cost-bar button (or an old-panel link) pointed at -> the editor item that now owns it.
const DB_TARGET_ITEMS = {
  'b-hotel': 'hotels', 'b-tickets': 'tickets', 'b-flights': 'flights', 'bs-dining': 'dining', 'bs-dining-plan': 'diningPlan', 'b-transport': 'transport', 'b-extras': 'extras', 'b-cruise-cabin': 'cruise',
};

/** The item a target id opens; the first item for an unknown or empty target (the header Budget button and the total). */
const dbItemForTarget = target => DB_TARGET_ITEMS[target] || DB_ITEMS[0];

/**
 * The rail: one row per budget item, from the budget column's lines ([{ key, name, amount }]). Cruise is always listed; `off` is true
 * while it is not part of the trip (no amount shown). Returns [{ key, name, amount, off }] in DB_ITEMS order.
 */
function dbRailRows(lines) {
  const byKey = new Map(lines.map(line => [line.key, line]));
  return DB_ITEMS.map(key => {
    const line = byKey.get(key);
    if (key === 'cruise') return { key, name: 'Cruise', amount: line ? line.amount : 0, off: !line };
    return { key, name: line.name, amount: line.amount, logo: Boolean(line.logo), off: false };
  });
}

/**
 * Dining by trip day for the desktop editor: pbDiningDays' groups (phone-budget-model.js) with each reservation's editable fields
 * attached as `edit` ({ restaurantId, meal, date, adults, children, cost, childCost }; `date` is the datetime-local value, from
 * `toDateTime`). `dining` is budget.dining, in the same order the groups were built from. `planFor(res)` (optional) gives a reservation's
 * "Pay with dining plan" view (dpReservationView, null while the trip has no plan), attached as `plan`.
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

if (typeof module !== 'undefined') {
  module.exports = { DB_ITEMS, dbItemForTarget, dbRailRows, dbDiningGroups };
}
