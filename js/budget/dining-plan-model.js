/**
 * Pure model for the Dining plan: the editor's plan cards (each with its stay options, cost and credits), the header math, and the
 * "Pay with dining plan" control a reservation shows. No DOM, no fetch, so it is Node-testable (`npm test`). Every amount and credit comes from
 * budget-costs.js (`diningPlanCost`, `diningPlanBalance`, `reservationCredits`, ...); nothing here recomputes a total. Loaded before
 * phone-budget-model.js. Every top-level name starts with `dp`: the scripts share one global scope.
 */

// budget-costs.js is a classic script in the browser (its functions are globals) and a module under Node.
const dpCosts = () => (typeof require === 'function'
  ? require('./budget-costs.js')
  : { diningPlanBalance, diningPlanCost, isPlanPaid, reservationCredits, nightsBetween, DINING_PLAN_PEOPLE_MAX });

const dpMoney = n => `$${Math.round(n || 0).toLocaleString('en-US')}`;
const dpPlural = (n, word, plural = `${word}s`) => `${n} ${n === 1 ? word : plural}`;

const DP_KINDS = { table: 'Table service', quick: 'Quick service', snack: 'Snack' };
const DP_TYPES = [['quick', 'Quick-Service'], ['standard', 'Standard']];

// A plan's name: the label typed (a room or hotel name), else "Room 3" by its place in the list.
const dpPlanName = (plan, index) => (plan.label || '').trim() || `Room ${index + 1}`;

// "3" / "−2": the credits left, with a real minus when a plan is overdrawn.
const dpLeftText = left => (left < 0 ? `−${Math.abs(left)}` : String(left));

// One row per credit kind the plan buys or the reservations use (a Quick-Service plan has no table credits unless one is used):
// [{ kind, label, total, used, left, leftText, over }].
function dpCreditRows(plan, dining, plans) {
  return dpCosts().diningPlanBalance(plan, dining, plans)
    .filter(row => row.total > 0 || row.used > 0)
    .map(row => ({ ...row, label: DP_KINDS[row.kind], leftText: dpLeftText(row.left), over: row.left < 0 }));
}

// The hotel stays a plan can be linked to: [{ id, text }] ("Yacht Club Resort · 4 nights").
function dpHotelOptions(hotels) {
  const { nightsBetween } = dpCosts();
  return hotels.map(h => ({ id: h.id, text: `${h.resort || 'Hotel stay'} · ${dpPlural(nightsBetween(h.checkIn, h.checkOut), 'night')}` }));
}

/**
 * The editor's cards, one per plan: { id, name, label, hotelId ('' unless it is a stay that still exists), hotelOptions, type, adults, children,
 * nights, adultPerNight, childPerNight, cost, credits (dpCreditRows), priceHint, types (DP_TYPES), peopleMax }. `priceHint` is true while a price that counts is still blank
 * (Disney changes the prices every year, so nothing is pre-filled).
 */
function dpPlanCards(plans, dining, hotels) {
  const { diningPlanCost } = dpCosts();
  const hotelOptions = dpHotelOptions(hotels);
  return plans.map((plan, index) => ({
    id: plan.id, name: dpPlanName(plan, index), label: plan.label || '', hotelOptions, hotelId: hotels.some(h => h.id === plan.hotelId) ? plan.hotelId : '',
    types: DP_TYPES, peopleMax: dpCosts().DINING_PLAN_PEOPLE_MAX, type: plan.type, adults: plan.adults, children: plan.children, nights: plan.nights, adultPerNight: plan.adultPerNight, childPerNight: plan.childPerNight,
    cost: diningPlanCost(plan), credits: dpCreditRows(plan, dining, plans), priceHint: !plan.adultPerNight || (plan.children > 0 && !plan.childPerNight),
  }));
}

// The header's one-line math: "2 plans · 5 guests".
function dpHeaderMath(plans) {
  if (!plans.length) return 'No plans yet';
  const people = plans.reduce((sum, p) => sum + p.adults + p.children, 0);
  return `${dpPlural(plans.length, 'plan')} · ${dpPlural(people, 'guest')}`;
}

// "4 table-service credits" (the credits a plan-paid reservation uses).
const DP_KIND_WORDS = { table: 'table-service', quick: 'quick-service', snack: 'snack' };
function dpCreditsText(res) {
  const n = dpCosts().reservationCredits(res);
  return `${n} ${DP_KIND_WORDS[res.credit]} ${n === 1 ? 'credit' : 'credits'}`;
}

/**
 * What a reservation's "Pay with dining plan" control shows; null while the trip has no plan (the control is hidden then).
 * { id, planId ('' = cash), credit ('' while cash), twoCredits, showTwo (the 2-credit toggle applies: a table credit), options: [{ id, name }],
 *   summary ('' while cash, else "Uses 4 table credits · 2 left on Room 1" or "... · 2 over on Room 1"), over }.
 */
function dpReservationView(res, plans, dining) {
  if (!plans.length) return null;
  const { isPlanPaid } = dpCosts();
  const options = plans.map((p, i) => ({ id: p.id, name: dpPlanName(p, i) }));
  const view = { id: res.id, planId: '', credit: '', twoCredits: false, showTwo: false, options, summary: '', over: false };
  if (!isPlanPaid(res, plans)) return view;
  const index = plans.findIndex(p => p.id === res.planId);
  const row = dpCosts().diningPlanBalance(plans[index], dining, plans).find(r => r.kind === res.credit);
  const where = row.left < 0 ? `${Math.abs(row.left)} over on ${options[index].name}` : `${row.left} left on ${options[index].name}`;
  return {
    ...view, planId: res.planId, credit: res.credit, twoCredits: Boolean(res.twoCredits), showTwo: res.credit === 'table', over: row.left < 0,
    summary: `Uses ${dpCreditsText(res)} · ${where}`,
  };
}

// The badge a plan-paid reservation card shows: "Dining plan · Room 1 · 4 table credits"; '' for a cash reservation.
function dpReservationBadge(res, plans) {
  if (!dpCosts().isPlanPaid(res, plans)) return '';
  const index = plans.findIndex(p => p.id === res.planId);
  return `Dining plan · ${dpPlanName(plans[index], index)} · ${dpCreditsText(res)}`;
}

if (typeof module !== 'undefined') {
  module.exports = { DP_KINDS, DP_TYPES, dpPlanName, dpLeftText, dpCreditRows, dpHotelOptions, dpPlanCards, dpHeaderMath, dpReservationView, dpReservationBadge, dpMoney };
}
