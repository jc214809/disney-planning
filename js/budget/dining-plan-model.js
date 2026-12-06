/**
 * Pure model for the Dining plan (one plan for the party, inside the Dining editor): the Reservations | Dining plan tabs, the credit chips, the
 * plan card's view, the header math, and the "Pay with" control a reservation shows. No DOM, no fetch, so it is Node-testable (`npm test`).
 * Every amount and credit comes from budget-costs.js (`diningPlanCost`, `diningPlanBalance`, `reservationCredits`, ...); nothing here
 * recomputes a total. Loaded before phone-budget-model.js. Every top-level name starts with `dp`: the scripts share one global scope.
 */

// budget-costs.js is a classic script in the browser (its functions are globals) and a module under Node.
const dpCosts = () => (typeof require === 'function'
  ? require('./budget-costs.js')
  : { diningPlanBalance, diningPlanCost, diningSubtotal, isPlanPaid, reservationCredit, reservationCredits, reservationRestaurant, restaurantPlanData, DINING_PLAN_PEOPLE_MAX, DINING_PLAN_NIGHTS_MAX });

const dpMoney = n => `$${Math.round(n || 0).toLocaleString('en-US')}`;

const DP_KINDS = { table: 'Table service', quick: 'Quick service', snack: 'Snack' };
const DP_TYPES = [['quick', 'Quick-Service'], ['standard', 'Standard']];

// The two views of the Dining editor: [{ id, label }]. The desktop's first tab counts the reservations ("Reservations · 3", plain at 0).
function dpTabs(reservationCount, withCount) {
  return [{ id: 'res', label: withCount && reservationCount > 0 ? `Reservations · ${reservationCount}` : 'Reservations' }, { id: 'plan', label: 'Dining plan' }];
}

// "3" / "−2": the credits left, with a real minus when the plan is overdrawn.
const dpLeftText = left => (left < 0 ? `−${Math.abs(left)}` : String(left));

/**
 * The colour state of a credit chip: 'out' (nothing left, or overdrawn), 'low' (some left, but at most 25% of what the plan buys), else 'ok'.
 * The state is also in the chip's text (the number left), so it is never colour-only.
 */
function dpChipState(left, total) {
  if (left <= 0) return 'out';
  return left <= total * 0.25 ? 'low' : 'ok';
}

// One chip per credit kind the plan buys or the reservations use (a Quick-Service plan has no table credits unless one is used); [] while there is
// no plan: [{ kind, label, total, used, left, leftText, state }].
function dpCreditChips(plan, dining, restaurants = []) {
  if (!plan) return [];
  return dpCosts().diningPlanBalance(plan, dining, restaurants)
    .filter(row => row.total > 0 || row.used > 0)
    .map(row => ({ ...row, label: DP_KINDS[row.kind], leftText: dpLeftText(row.left), state: dpChipState(row.left, row.total) }));
}

/**
 * The Dining plan tab's card: null while the trip has no plan, else { type, types, adults, children, nights, adultPerNight, childPerNight, cost,
 * priceHint, peopleMax, nightsMax }. `priceHint` is true while a price that counts is still blank (Disney changes the prices every year, so
 * nothing is pre-filled).
 */
function dpPlanView(plan) {
  if (!plan) return null;
  const costs = dpCosts();
  return {
    types: DP_TYPES, peopleMax: costs.DINING_PLAN_PEOPLE_MAX, nightsMax: costs.DINING_PLAN_NIGHTS_MAX,
    type: plan.type, adults: plan.adults, children: plan.children, nights: plan.nights, adultPerNight: plan.adultPerNight, childPerNight: plan.childPerNight,
    cost: costs.diningPlanCost(plan), priceHint: !plan.adultPerNight || (plan.children > 0 && !plan.childPerNight),
  };
}

// The Dining header's sub line: "$36 meals + $580 dining plan" while the trip has a plan (the desktop editor says "plan"), else `fallback`.
// `costs` is computeCosts' result.
function dpDiningMath(costs, plan, fallback, short = false) {
  if (!plan) return fallback;
  return `${dpMoney(costs.diningMeals)} meals + ${dpMoney(costs.diningPlan)} ${short ? 'plan' : 'dining plan'}`;
}

// "4 table-service credits" (the credits a plan-paid reservation uses). `restaurant`: its dining-data.json entry (or null).
const DP_KIND_WORDS = { table: 'table-service', quick: 'quick-service', snack: 'snack' };
const dpCreditWords = (n, kind) => `${n} ${DP_KIND_WORDS[kind]} ${n === 1 ? 'credit' : 'credits'}`;
function dpCreditsText(res, plan, restaurant) {
  return dpCreditWords(dpCosts().reservationCredits(res, restaurant), dpCosts().reservationCredit(res, plan, restaurant));
}

// The "Pay with" choices: a restaurant that takes a kind of credit offers cash and that credit; one with no plan data keeps all of them.
const DP_PAY_LABELS = { '': 'Cash', table: 'Table-service credit', quick: 'Quick-service credit', snack: 'Snack credit' };
const dpPayOptions = kinds => kinds.map(k => [k, DP_PAY_LABELS[k]]);

// How a restaurant's plan data shapes the control: mode 'free' (no data), 'none' (takes no credits) or 'credit' (cash or its own kind), and the kinds offered.
function dpPayMode(data) {
  if (!data) return { mode: 'free', kinds: ['', 'table', 'quick', 'snack'] };
  return data.credit === 'none' ? { mode: 'none', kinds: [''] } : { mode: 'credit', kinds: ['', data.credit] };
}

/**
 * What a reservation's "Pay with" control shows; null while the trip has no plan (the control is hidden then). `restaurants` is the
 * dining-data.json list.
 * { id, mode ('none': the restaurant takes no credits, nothing to choose; 'credit': cash or its own credit; 'free': no plan data, the full
 *   dropdown + the 2-credit box), options ([[value, label]]), credit ('' = cash; the restaurant's own kind when a wrong one was saved),
 *   paying, twoCredits, showTwo ('free' mode with a table credit), over ('' or "2 table-service credits over the plan"), cashValue }.
 */
function dpReservationView(res, plan, dining, restaurants = []) {
  if (!plan) return null;
  const costs = dpCosts();
  const restaurant = costs.reservationRestaurant(res, restaurants);
  const data = costs.restaurantPlanData(restaurant);
  const credit = costs.reservationCredit(res, plan, restaurant);
  const { mode, kinds } = dpPayMode(data);
  const view = {
    id: res.id, mode, options: dpPayOptions(kinds), credit, paying: Boolean(credit), twoCredits: mode === 'free' && Boolean(res.twoCredits),
    showTwo: mode === 'free' && credit === 'table', over: '', cashValue: costs.diningSubtotal(res),
  };
  const row = credit && costs.diningPlanBalance(plan, dining, restaurants).find(r => r.kind === credit);
  if (row && row.left < 0) view.over = `${dpCreditWords(Math.abs(row.left), credit)} over the plan`;
  return view;
}

// The badge a plan-paid reservation card shows: "Dining plan · 4 table-service credits"; '' for a cash reservation.
function dpReservationBadge(res, plan, restaurant = null) {
  return dpCosts().isPlanPaid(res, plan, restaurant) ? `Dining plan · ${dpCreditsText(res, plan, restaurant)}` : '';
}

// ── Disney's credits for a restaurant (dining-data.json `diningPlan`: { credit: 'table' | 'quick' | 'none', meals: { dinner: 2, ... } }) ──
// "lunch and dinner".
const dpAnd = words => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0] || '');

/**
 * A search result's plan badge while the trip has a plan: "Not on plan", "2 credits" (every meal Disney lists, or the meal searched for) or
 * "2 credits at dinner"; '' otherwise. `meal`: the add sheet's meal filter ('Dinner', '' for any).
 */
function dpSearchBadge(restaurant, meal, plan) {
  const dp = restaurant?.diningPlan;
  if (!plan || !dp) return '';
  if (dp.credit === 'none') return 'Not on plan';
  return dp.credit === 'table' && dp.meals ? dpTwoCreditBadge(dp.meals, meal) : '';
}

// "2 credits" / "2 credits at lunch and dinner" from a table restaurant's credits per meal; '' when every meal is 1.
function dpTwoCreditBadge(meals, meal) {
  if (meal) return meals[meal.toLowerCase()] === 2 ? '2 credits' : '';
  const twos = Object.keys(meals).filter(m => meals[m] === 2);
  if (!twos.length) return '';
  return twos.length === Object.keys(meals).length ? '2 credits' : `2 credits at ${dpAnd(twos)}`;
}

if (typeof module !== 'undefined') {
  module.exports = {
    DP_KINDS, DP_TYPES, dpTabs, dpLeftText, dpChipState, dpCreditChips, dpPlanView, dpDiningMath, dpReservationView, dpReservationBadge, dpMoney,
    dpSearchBadge,
  };
}
