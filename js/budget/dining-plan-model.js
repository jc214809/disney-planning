/**
 * Pure model for the Dining plan (one plan for the party, inside the Dining editor): the Reservations | Dining plan tabs, the credit chips, the
 * plan card's view, the header math, and the "Pay with" control a reservation shows. No DOM, no fetch, so it is Node-testable (`npm test`).
 * Every amount and credit comes from budget-costs.js (`diningPlanCost`, `diningPlanBalance`, `reservationCredits`, ...); nothing here
 * recomputes a total. Loaded before phone-budget-model.js. Every top-level name starts with `dp`: the scripts share one global scope.
 */

// budget-costs.js is a classic script in the browser (its functions are globals) and a module under Node.
const dpCosts = () => (typeof require === 'function'
  ? require('./budget-costs.js')
  : { diningPlanBalance, diningPlanCost, diningSubtotal, isPlanPaid, reservationCredit, reservationCredits, reservationHeads, reservationRestaurant, restaurantPlanData, planHasCredit, DINING_PLAN_PEOPLE_MAX, DINING_PLAN_NIGHTS_MAX });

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

const DP_AGES = [['adult', 'adult', 'Adults'], ['child', 'child', 'Children']];
const DP_STATE_RANK = { ok: 0, low: 1, out: 2 };
const dpWorstState = states => states.reduce((a, b) => (DP_STATE_RANK[b] > DP_STATE_RANK[a] ? b : a), 'ok');

// The adult and child balances ({ adult: rows, child: rows }, diningPlanBalance's rows), or null when no child is on the plan or at a plan-paid
// meal: then the chips stay one number per kind.
function dpAgeBalances(plan, dining, restaurants) {
  const balance = dpCosts().diningPlanBalance;
  const child = balance(plan, dining, restaurants, 'child');
  if (!child.some(row => row.total > 0 || row.used > 0)) return null;
  return { adult: balance(plan, dining, restaurants, 'adult'), child };
}

/**
 * One chip per credit kind the plan buys or the reservations use (a Quick-Service plan has no table credits unless one is used); [] while there is
 * no plan: [{ kind, label, total, used, left, leftText, state, ages }]. `ages` is null for an adults-only plan, else the adult and child lines
 * ([{ age, label, title, total, used, left, leftText, state }]): Disney keeps the two apart, and the chip takes the worse line's state.
 */
function dpCreditChips(plan, dining, restaurants = []) {
  if (!plan) return [];
  const byAge = dpAgeBalances(plan, dining, restaurants);
  return dpCosts().diningPlanBalance(plan, dining, restaurants)
    .map((row, i) => {
      const ages = byAge && DP_AGES.map(([age, label, title]) => {
        const r = byAge[age][i];
        return { age, label, title, total: r.total, used: r.used, left: r.left, leftText: dpLeftText(r.left), state: dpChipState(r.left, r.total) };
      });
      const state = ages ? dpWorstState(ages.map(a => a.state)) : dpChipState(row.left, row.total);
      return { ...row, label: DP_KINDS[row.kind], leftText: dpLeftText(row.left), state, ages };
    })
    .filter(row => row.total > 0 || row.used > 0);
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

// "4 table-service credits" (the over-the-plan line).
const DP_KIND_WORDS = { table: 'table-service', quick: 'quick-service', snack: 'snack' };
const dpCreditWords = (n, kind) => `${n} ${DP_KIND_WORDS[kind]} ${n === 1 ? 'credit' : 'credits'}`;

// Whether to say "No kids' menu": the plan has a child on it and the restaurant takes the plan's credits but has no kids' food at any meal
// (`kidsMenu: false` in dining-data.json, from Disney's menu; missing = it has some, or we don't know).
function dpNoKidsMenu(restaurant, plan) {
  const credit = restaurant?.diningPlan?.credit;
  return restaurant?.kidsMenu === false && plan?.children > 0 && ['table', 'quick'].includes(credit) && dpCosts().planHasCredit(plan, credit);
}

// The line under "Pay with" for a reservation with children there. Ages 3-9 must order from the kids' menu where there is one; without one, a
// quick-service place takes a child credit for an adult meal. Nobody states that for table service, so there it only says what the menu shows.
function dpKidsNote(res, restaurant, plan) {
  if (!dpNoKidsMenu(restaurant, plan) || !(res.children > 0)) return '';
  return restaurant.diningPlan.credit === 'quick' ? 'No kids\' menu here: a child can order an adult meal for a child credit.' : 'Disney\'s menu shows no kids\' meals here.';
}

// The "Pay with" choices: a restaurant that takes a kind of credit offers cash and that credit; one with no plan data keeps all of them.
const DP_PAY_LABELS = { '': 'Cash', table: 'Table-service credit', quick: 'Quick-service credit', snack: 'Snack credit' };
const dpPayOptions = kinds => kinds.map(k => [k, DP_PAY_LABELS[k]]);

// How a restaurant's plan data shapes the control: mode 'free' (no data), 'none' (takes no credits, or only a kind the plan doesn't buy: table
// credits on the Quick-Service plan) or 'credit' (cash or its own kind), and the kinds offered.
function dpPayMode(data, plan) {
  const has = kind => dpCosts().planHasCredit(plan, kind);
  if (!data) return { mode: 'free', kinds: ['', ...['table', 'quick', 'snack'].filter(has)] };
  return data.credit === 'none' || !has(data.credit) ? { mode: 'none', kinds: [''] } : { mode: 'credit', kinds: ['', data.credit] };
}

/**
 * What a reservation's "Pay with" control shows; null while the trip has no plan (the control is hidden then). `restaurants` is the
 * dining-data.json list.
 * { id, mode ('none': the restaurant takes no credits, nothing to choose; 'credit': cash or its own credit; 'free': no plan data, the full
 *   dropdown + the 2-credit box), options ([[value, label]]), credit ('' = cash; the restaurant's own kind when a wrong one was saved),
 *   paying, twoCredits, showTwo ('free' mode with a table credit), over ('' or "2 table-service credits over the plan"), kidsNote ('' or dpKidsNote), cashValue }.
 */
function dpReservationView(res, plan, dining, restaurants = []) {
  if (!plan) return null;
  const costs = dpCosts();
  const restaurant = costs.reservationRestaurant(res, restaurants);
  const data = costs.restaurantPlanData(restaurant);
  const credit = costs.reservationCredit(res, plan, restaurant);
  const { mode, kinds } = dpPayMode(data, plan);
  const view = {
    id: res.id, mode, options: dpPayOptions(kinds), credit, paying: Boolean(credit), twoCredits: mode === 'free' && Boolean(res.twoCredits),
    showTwo: mode === 'free' && credit === 'table', over: '', kidsNote: dpKidsNote(res, restaurant, plan), cashValue: costs.diningSubtotal(res),
  };
  if (credit) view.over = dpOverText(res, plan, dining, restaurants, credit);
  return view;
}

// The reservation's over-the-plan line ('' when its kind has credits left): "2 table-service credits over the plan", or by age once a child is on
// the plan ("1 child table-service credit over the plan"), naming only an age group this reservation has.
function dpOverText(res, plan, dining, restaurants, credit) {
  const costs = dpCosts();
  const rowOf = age => costs.diningPlanBalance(plan, dining, restaurants, age).find(r => r.kind === credit);
  if (!dpAgeBalances(plan, dining, restaurants)) {
    const left = rowOf('').left;
    return left < 0 ? `${dpCreditWords(-left, credit)} over the plan` : '';
  }
  const over = DP_AGES.map(([age, label]) => [label, -rowOf(age).left, costs.reservationHeads(res, age)]).filter(([, n, heads]) => n > 0 && heads > 0);
  if (!over.length) return '';
  const total = over.reduce((sum, [, n]) => sum + n, 0);
  return `${dpAnd(over.map(([label, n]) => `${n} ${label}`))} ${DP_KIND_WORDS[credit]} ${total === 1 ? 'credit' : 'credits'} over the plan`;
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
  if (dp.credit === 'none' || !dpCosts().planHasCredit(plan, dp.credit)) return 'Not on plan';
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
    DP_KINDS, DP_TYPES, dpTabs, dpLeftText, dpChipState, dpCreditChips, dpPlanView, dpDiningMath, dpReservationView, dpMoney,
    dpSearchBadge, dpNoKidsMenu,
  };
}
