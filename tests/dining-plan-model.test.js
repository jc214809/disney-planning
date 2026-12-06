// The Dining plan's model and markup (dining-plan-model.js / dining-plan-render.js) and where it meets the other Budget models.
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/budget/dining-plan-model.js');
const r = require('../js/budget/dining-plan-render.js');
const pb = require('../js/budget/phone-budget-model.js');
const pr = require('../js/budget/phone-budget-render.js');
const db = require('../js/budget/desk-budget-model.js');
const dr = require('../js/budget/desk-budget-render.js');
const { computeCosts } = require('../js/budget/budget-costs.js');
const { deskBudgetLines } = require('../js/planner/desk-model.js');

const plan = (over = {}) => ({ type: 'standard', adults: 2, children: 0, nights: 2, adultPerNight: 60, childPerNight: 0, ...over });
const meal = (over = {}) => ({ id: 1, restaurantId: 'a', date: '2026-12-24T18:00', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 69, childCostPerPerson: 44, ...over });
const noLl = { riders: new Map(), included: new Map(), plannerData: null };
const budgetWith = (over = {}) => ({ travelers: 2, hotels: [], flights: 0, flightsMode: 'person', otherTransport: 0, ticketPerPersonPerDay: 0, annualPass: false, mears: { enabled: false },
  cruise: { enabled: false }, dining: [], diningPlan: null, extras: [], ...over });

test('dpChipState: ok above 25% left, low from 25% down to 1, out at 0 and when overdrawn', () => {
  assert.equal(m.dpChipState(10, 12), 'ok');
  assert.equal(m.dpChipState(4, 12), 'ok', '33% left');
  assert.equal(m.dpChipState(3, 12), 'low', 'exactly 25% is low');
  assert.equal(m.dpChipState(1, 12), 'low');
  assert.equal(m.dpChipState(0, 12), 'out');
  assert.equal(m.dpChipState(-2, 12), 'out', 'overdrawn');
  assert.equal(m.dpChipState(-3, 0), 'out', 'a plan that buys none of this kind but the reservations use some');
  assert.equal(m.dpChipState(0, 0), 'out');
  assert.equal(m.dpChipState(1, 4), 'low', '25% of 4 is 1');
  assert.equal(m.dpChipState(2, 4), 'ok');
});

test('credit chips: one per kind the plan buys or the reservations use, with the left text (real minus), the used line and the state', () => {
  const dining = [meal({ credit: 'table', twoCredits: true }), meal({ id: 2, credit: 'table' }), meal({ id: 3, credit: 'quick' })];
  const chips = m.dpCreditChips(plan(), dining);
  assert.deepEqual(chips.map(c => [c.kind, c.label, c.total, c.used, c.left, c.leftText, c.state]), [
    ['table', 'Table service', 4, 6, -2, '−2', 'out'], ['quick', 'Quick service', 4, 2, 2, '2', 'ok'], ['snack', 'Snack', 4, 0, 4, '4', 'ok'],
  ]);
  assert.deepEqual(m.dpCreditChips(plan({ type: 'quick' }), []).map(c => c.kind), ['quick', 'snack'], 'a Quick-Service plan has no table credits');
  assert.deepEqual(m.dpCreditChips(plan({ type: 'quick' }), [meal({ credit: 'table' })]).map(c => c.kind), ['table', 'quick', 'snack'], 'unless one is used');
  assert.deepEqual(m.dpCreditChips(null, [meal({ credit: 'table' })]), [], 'no plan, no chips');
});

test('the plan view: none without a plan, else its fields, cost and the price hint', () => {
  assert.equal(m.dpPlanView(null), null);
  const v = m.dpPlanView(plan());
  assert.deepEqual([v.type, v.adults, v.nights, v.cost, v.priceHint, v.peopleMax, v.nightsMax], ['standard', 2, 2, 240, false, 20, 60]);
  assert.equal(m.dpPlanView(plan({ adultPerNight: 0 })).priceHint, true, 'a blank price asks for this year\'s price');
  assert.equal(m.dpPlanView(plan({ children: 1 })).priceHint, true, 'a child price is needed once there is a child');
  assert.equal(m.dpPlanView(plan({ children: 1, childPerNight: 20 })).priceHint, false);
});

test('tabs: Reservations | Dining plan; the desktop first tab counts the reservations (plain at zero)', () => {
  assert.deepEqual(m.dpTabs(3, false).map(t => t.label), ['Reservations', 'Dining plan']);
  assert.deepEqual(m.dpTabs(3, true).map(t => t.label), ['Reservations · 3', 'Dining plan']);
  assert.deepEqual(m.dpTabs(0, true).map(t => t.label), ['Reservations', 'Dining plan']);
  assert.deepEqual(m.dpTabs(1, true).map(t => t.id), ['res', 'plan']);
});

test('the reservation view says what it uses and what is left or over; cash has no summary; none without a plan', () => {
  const dining = [meal({ credit: 'table', twoCredits: true }), meal({ id: 2, credit: 'table' })];
  const view = m.dpReservationView(dining[1], plan(), dining);
  assert.equal(view.summary, 'Uses 2 table-service credits · 2 over');
  assert.deepEqual([view.over, view.showTwo, view.credit], [true, true, 'table']);
  const ok = m.dpReservationView(dining[1], plan(), [dining[1]]);
  assert.equal(ok.summary, 'Uses 2 table-service credits · 2 left');
  assert.equal(ok.over, false);
  assert.equal(m.dpReservationView(meal(), null, []), null);
  const cash = m.dpReservationView(meal(), plan(), [meal()]);
  assert.deepEqual([cash.credit, cash.summary, cash.showTwo], ['', '', false]);
  assert.equal(m.dpReservationBadge(meal({ credit: 'quick' }), plan()), 'Dining plan · 2 quick-service credits');
  assert.equal(m.dpReservationBadge(meal({ credit: 'table', twoCredits: true }), plan()), 'Dining plan · 4 table-service credits');
  assert.equal(m.dpReservationBadge(meal({ adults: 1, credit: 'snack' }), plan()), 'Dining plan · 1 snack credit');
  assert.equal(m.dpReservationBadge(meal(), plan()), '');
  assert.equal(m.dpReservationBadge(meal({ credit: 'quick' }), null), '', 'no plan is cash');
});

test('the Dining header: combined amount, "$36 meals + $580 dining plan" while a plan exists, the usual math line without', () => {
  const dining = [meal({ credit: 'table' }), meal({ id: 2, costPerPerson: 18, childCostPerPerson: 0 })];
  const p = plan({ adults: 2, nights: 2, adultPerNight: 145 });
  const budget = budgetWith({ dining, diningPlan: p });
  const costs = computeCosts(budget, 0, noLl);
  assert.deepEqual(pb.pbHeader('dining', budget, costs, 0), { title: 'Dining', amount: 36 + 580, math: '$36 meals + $580 dining plan', logo: false });
  assert.equal(pb.pbHeader('dining', budget, costs, 0, true).math, '$36 meals + $580 plan', 'the desktop editor says "plan"');
  const none = budgetWith({ dining });
  assert.equal(pb.pbHeader('dining', none, computeCosts(none, 0, noLl), 0).math, '2 reservations · grouped by day');
  const empty = budgetWith();
  assert.equal(pb.pbHeader('dining', empty, computeCosts(empty, 0, noLl), 0).math, 'No reservations yet');
  const priceless = budgetWith({ diningPlan: plan({ adultPerNight: 0 }) });
  assert.equal(pb.pbHeader('dining', priceless, computeCosts(priceless, 0, noLl), 0).math, '$0 meals + $0 dining plan', 'a plan with no prices yet');
  assert.throws(() => pb.pbHeader('diningPlan', budget, costs, 0), 'the plan is not an item of its own any more');
});

test('dining days: plan-paid reservations are $0 with a badge; the budget column has a Dining line and no plan line', () => {
  const dining = [meal({ credit: 'table' }), meal({ id: 2 })];
  const g = pb.pbDiningDays(['2026-12-24'], dining, [{ id: 'a', name: 'Chef Mickey\'s', location: 'Contemporary' }], 2, plan());
  assert.deepEqual(g.days[0].items.map(i => i.amount), [0, 138]);
  assert.deepEqual(g.days[0].items[0].badges, ['Dining plan · 2 table-service credits']);
  const budget = budgetWith({ dining, diningPlan: plan() });
  const costs = computeCosts(budget, 0, noLl);
  const lines = deskBudgetLines(costs, budget, 0);
  assert.equal(lines.some(l => l.key === 'diningPlan'), false);
  assert.deepEqual([lines.find(l => l.key === 'dining').amount, lines.find(l => l.key === 'dining').sub], [138 + 240, '2 reservations']);
  assert.equal(costs.total, costs.dining, 'the Dining line holds the plan, so the lines add up to the total');
});

test('the tabs and chips markup: a tablist with two tabs (the selected one in the tab order), chips only while there is a plan', () => {
  const tabs = r.dpTabsHtml(m.dpTabs(2, true), 'plan');
  assert.match(tabs, /role="tablist" aria-label="Dining views"/);
  assert.equal((tabs.match(/role="tab"/g) || []).length, 2);
  assert.match(tabs, /data-value="res" aria-selected="false" tabindex="-1">Reservations · 2</);
  assert.match(tabs, /data-value="plan" aria-selected="true" tabindex="0">Dining plan</);
  assert.equal(r.dpChipsHtml([]), '');
  const chips = r.dpChipsHtml(m.dpCreditChips(plan({ nights: 6 }), [meal({ credit: 'table' }), meal({ id: 2, credit: 'table', twoCredits: true }), meal({ id: 3, credit: 'quick' }),
    meal({ id: 4, credit: 'quick' }), meal({ id: 5, credit: 'quick' }), meal({ id: 6, credit: 'quick' }), meal({ id: 7, credit: 'quick' }), meal({ id: 8, credit: 'quick' }), meal({ id: 9, credit: 'quick' })]));
  assert.match(chips, /role="group" aria-label="Dining plan credits left"/);
  assert.match(chips, /class="dp-chip is-ok">.*?Table service.*?6 left.*?6 of 12 used/, 'half left');
  assert.match(chips, /class="dp-chip is-out">.*?Quick service.*?−2 left.*?14 of 12 used/, 'overdrawn: a real minus in the text');
  assert.match(chips, /class="dp-chip is-ok">.*?Snack.*?12 left.*?0 of 12 used/);
  assert.match(r.dpChipsHtml(m.dpCreditChips(plan({ nights: 6 }), [meal({ credit: 'quick', adults: 11, children: 0 })])), /is-low">.*?Quick service.*?1 left/, 'low is a class and a number');
  const user = r.dpChipsHtml([{ kind: 'table', label: '<b>x</b>', total: 1, used: 0, left: 1, leftText: '1', state: 'low' }]);
  assert.doesNotMatch(user, /<b>x<\/b>/);
});

test('the plan tab: a hint and an add button without a plan; the one card with steppers, prices, cost and Remove with one', () => {
  const none = r.dpPlanTabHtml({ plan: null });
  assert.match(none, /Track the Disney Dining Plan&#39;s cost and credits for your party\.|Track the Disney Dining Plan's cost and credits for your party\./);
  assert.match(none, /Enter this year/);
  assert.match(none, /data-act="plan-add">\+ Add a dining plan</);
  assert.doesNotMatch(none, /plan-remove/);
  const html = r.dpPlanTabHtml({ plan: m.dpPlanView(plan({ children: 1, childPerNight: 20 })) });
  assert.match(html, /data-act="plan-type" data-value="quick" [^>]*aria-pressed="false"/);
  assert.match(html, /data-act="plan-type" data-value="standard" [^>]*aria-pressed="true"/);
  assert.equal((html.match(/data-act="plan-step"/g) || []).length, 6, 'adults, children and nights: minus and plus');
  for (const label of ['Fewer adults', 'More adults', 'Fewer children', 'More children', 'Fewer nights', 'More nights']) assert.match(html, new RegExp(`aria-label="${label}"`));
  assert.match(html, /Children \(ages 3–9\)/);
  assert.match(html, /data-field="plan-adult-price"/);
  assert.match(html, /data-field="plan-child-price"/);
  assert.match(html, /Plan cost<\/span><b data-live="plan-cost">\$280</);
  assert.match(html, /data-act="plan-remove">Remove plan</);
  assert.doesNotMatch(html, /plan-label|plan-hotel|plan-nights/, 'no room name, hotel link or nights input');
  assert.doesNotMatch(r.dpPlanTabHtml({ plan: m.dpPlanView(plan()) }), /plan-child-price/, 'the child price shows only while there are children');
  assert.match(r.dpPlanTabHtml({ plan: m.dpPlanView(plan({ adultPerNight: 0 })) }), /Enter this year(&#39;|')s price per night/);
  assert.doesNotMatch(r.dpPlanTabHtml({ plan: m.dpPlanView(plan()) }), /Enter this year/);
  assert.match(r.dpPlanTabHtml({ plan: m.dpPlanView(plan({ adults: 0 })) }), /aria-label="Fewer adults" disabled/);
});

test('the Dining editor shows the tabs and chips on both views; the plan view replaces the day list', () => {
  const head = { title: 'Dining', amount: 616, math: '$36 meals + $580 dining plan' };
  const chrome = tab => ({ tabs: m.dpTabs(0, false), tab, chips: m.dpCreditChips(plan(), []) });
  const groups = { days: [{ date: '2026-12-24', heading: 'Thu', items: [] }], other: [] };
  const res = pr.pbDiningHtml({ head, chrome: chrome('res'), plan: m.dpPlanView(plan()), groups });
  assert.match(res, /role="tablist"/);
  assert.match(res, /dp-chips/);
  assert.match(res, /data-act="dining-add"/);
  assert.doesNotMatch(res, /data-act="plan-remove"/);
  const planTab = pr.pbDiningHtml({ head, chrome: chrome('plan'), plan: m.dpPlanView(plan()), groups });
  assert.match(planTab, /dp-chips/, 'chips on both tabs');
  assert.match(planTab, /data-act="plan-remove"/);
  assert.doesNotMatch(planTab, /data-act="dining-add"/);
  const noPlan = pr.pbDiningHtml({ head, chrome: { tabs: m.dpTabs(0, false), tab: 'res', chips: [] }, plan: null, groups });
  assert.doesNotMatch(noPlan, /dp-chips/);
  const desk = dr.dbDiningHtml({ head, chrome: chrome('plan'), plan: m.dpPlanView(plan()), days: [{ date: 'd', heading: 'Thu', items: [] }], other: [], adding: { open: false } });
  assert.match(desk, /role="tablist"/);
  assert.match(desk, /data-act="plan-remove"/);
  assert.doesNotMatch(desk, /db-days/);
  const deskRes = dr.dbDiningHtml({ head, chrome: chrome('res'), plan: null, days: [{ date: 'd', heading: 'Thu', items: [] }], other: [], adding: { open: false } });
  assert.match(deskRes, /db-days/);
  // Tabs and panel are wired for assistive tech, with phone and desktop ids kept apart.
  assert.match(planTab, /id="pb-tab-plan" aria-controls="pb-panel"/);
  assert.match(planTab, /role="tabpanel" class="dp-panel" id="pb-panel" aria-labelledby="pb-tab-plan"/);
  assert.match(deskRes, /role="tabpanel" class="dp-panel" id="db-panel" aria-labelledby="db-tab-res"/);
  assert.doesNotMatch(desk, /id="pb-/);
});

test('chip text keeps the role pair at full colour (an opacity would drop the 11px "n of N used" line below 4.5:1)', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../css/dining-plan.css'), 'utf8');
  const chipRules = css.split('}').filter(rule => /\.dp-chip/.test(rule.split('{')[0]));
  assert.ok(chipRules.length > 0);
  for (const rule of chipRules) assert.doesNotMatch(rule.split('{')[1] || '', /opacity/, rule.trim());
});

test('the "Pay with" control: hidden without a plan, one select (Cash default), the 2-credit toggle only for a table credit, the live line', () => {
  assert.equal(r.dpResPlanHtml(null), '');
  const cash = r.dpResPlanHtml(m.dpReservationView(meal(), plan(), [meal()]));
  assert.match(cash, /data-field="res-pay"/);
  assert.match(cash, /<option value="" selected>Cash<\/option>/);
  for (const label of ['Table-service credit', 'Quick-service credit', 'Snack credit']) assert.match(cash, new RegExp(label));
  assert.doesNotMatch(cash, /res-two/);
  const paid = meal({ credit: 'table' });
  const html = r.dpResPlanHtml(m.dpReservationView(paid, plan(), [paid]));
  assert.match(html, /<option value="table" selected>/);
  assert.match(html, /data-field="res-two"/);
  assert.doesNotMatch(html, /res-two"[^>]*checked/);
  assert.match(html, /Uses 2 table-service credits · 2 left/);
  const two = meal({ credit: 'table', twoCredits: true });
  assert.match(r.dpResPlanHtml(m.dpReservationView(two, plan(), [two])), /res-two" data-id="1" checked/);
  const quick = meal({ credit: 'quick' });
  assert.doesNotMatch(r.dpResPlanHtml(m.dpReservationView(quick, plan(), [quick])), /res-two/);
  const over = meal({ credit: 'table', twoCredits: true });
  assert.match(r.dpResPlanHtml(m.dpReservationView(over, plan({ nights: 0 }), [over])), /<span class="pb-over">Uses 4 table-service credits · 4 over<\/span>/);
});

test('the phone edit screen and the desktop reservation card both carry the control', () => {
  const view = m.dpReservationView(meal(), plan(), [meal()]);
  const head = { title: 'Reservation', amount: 138, math: '' };
  const phone = pr.pbDiningEditHtml({ head, res: meal(), restaurants: [], meals: ['Dinner'], subtotal: 138, party: '', note: '', min: '', max: '', plan: view });
  assert.match(phone, /data-field="res-pay"/);
  assert.doesNotMatch(pr.pbDiningEditHtml({ head, res: meal(), restaurants: [], meals: ['Dinner'], subtotal: 138, party: '', note: '', min: '', max: '' }), /res-pay/);
  const groups = { days: [{ date: '2026-12-24', heading: 'Thu', items: [{ id: 1, name: 'X', sub: '', badges: [], amount: 138, party: '' }] }], other: [] };
  const withPlan = db.dbDiningGroups(groups, [meal()], v => v, () => view);
  assert.equal(withPlan.days[0].items[0].plan, view);
  assert.match(dr.dbReservationHtml(withPlan.days[0].items[0], [], ['Dinner']), /data-field="res-pay"/);
  assert.equal(db.dbDiningGroups(groups, [meal()], v => v).days[0].items[0].plan, null, 'no plan view by default');
  assert.doesNotMatch(dr.dbReservationHtml(db.dbDiningGroups(groups, [meal()], v => v).days[0].items[0], [], ['Dinner']), /res-pay/);
});

test("credit warnings on a plan-paid reservation: not on the plan, the other kind, or the 2-credit choice against Disney's for that meal", () => {
  const sig = { diningPlan: { credit: 'table', meals: { breakfast: 1, dinner: 2 } } };
  assert.deepEqual(m.dpReservationWarnings(meal({ credit: 'table' }), sig, plan()), ['Disney takes 2 credits each at dinner']);
  assert.deepEqual(m.dpReservationWarnings(meal({ credit: 'table', twoCredits: true }), sig, plan()), []);
  assert.deepEqual(m.dpReservationWarnings(meal({ credit: 'table', twoCredits: true, meal: 'Breakfast' }), sig, plan()), ['Disney takes 1 credit each at breakfast']);
  assert.deepEqual(m.dpReservationWarnings(meal({ credit: 'table', meal: 'Lunch' }), sig, plan()), [], 'a meal Disney lists no credits for: no guess');
  assert.deepEqual(m.dpReservationWarnings(meal({ credit: 'table' }), { diningPlan: { credit: 'none' } }, plan()), ['Not on the dining plan']);
  assert.deepEqual(m.dpReservationWarnings(meal({ credit: 'table' }), { diningPlan: { credit: 'quick' } }, plan()), ['Disney takes quick-service credits']);
  assert.deepEqual(m.dpReservationWarnings(meal({ credit: 'snack' }), sig, plan()), ['Disney takes table-service credits']);
  assert.deepEqual(m.dpReservationWarnings(meal(), sig, plan()), [], 'cash');
  assert.deepEqual(m.dpReservationWarnings(meal({ credit: 'table' }), sig, null), [], 'no plan');
  assert.deepEqual(m.dpReservationWarnings(meal({ credit: 'table' }), {}, plan()), [], 'no plan data for the restaurant');
  assert.deepEqual(m.dpReservationWarnings(meal({ credit: 'table' }), undefined, plan()), [], 'no restaurant chosen');
});

test('search badge while the trip has a plan: 2 credits for the meal searched, or which meals, Not on plan; nothing without a plan', () => {
  const sig = { diningPlan: { credit: 'table', meals: { breakfast: 1, lunch: 2, dinner: 2 } } };
  assert.equal(m.dpSearchBadge(sig, 'Dinner', plan()), '2 credits');
  assert.equal(m.dpSearchBadge(sig, 'Breakfast', plan()), '');
  assert.equal(m.dpSearchBadge(sig, '', plan()), '2 credits at lunch and dinner');
  assert.equal(m.dpSearchBadge({ diningPlan: { credit: 'table', meals: { dinner: 2 } } }, '', plan()), '2 credits');
  assert.equal(m.dpSearchBadge({ diningPlan: { credit: 'none' } }, 'Dinner', plan()), 'Not on plan');
  assert.equal(m.dpSearchBadge({ diningPlan: { credit: 'quick' } }, 'Dinner', plan()), '');
  assert.equal(m.dpSearchBadge(sig, 'Dinner', null), '');
  assert.equal(m.dpSearchBadge({}, 'Dinner', plan()), '');
});

test('the cards show the warnings: filled badges after the plain ones, phone and desktop', () => {
  const place = { id: 'a', name: 'Sig', location: 'EPCOT', reservations: true, diningPlan: { credit: 'table', meals: { dinner: 2 } } };
  const item = pb.pbDiningDays(['2026-12-24'], [meal({ credit: 'table' })], [place], 2, plan()).days[0].items[0];
  assert.deepEqual(item.warnings, ['Disney takes 2 credits each at dinner']);
  const phone = pr.pbDiningHtml({ head: { title: 'Dining', amount: 0, math: '' }, chrome: { tabs: [], tab: 'res', chips: [] }, plan: null, groups: { days: [{ date: '2026-12-24', heading: 'Thu', items: [item] }], other: [] } });
  assert.match(phone, /<span class="pb-badge">Dining plan · 2 table-service credits<\/span><span class="pb-badge is-warn">Disney takes 2 credits each at dinner<\/span>/);
  const desk = dr.dbReservationHtml({ ...item, edit: { restaurantId: 'a', meal: 'Dinner', date: '', adults: 2, children: 0, cost: 69, childCost: 0 } }, [], ['Dinner']);
  assert.match(desk, /class="pb-badge is-warn">Disney takes 2 credits each at dinner</);
  const [result] = pb.pbDiningSearch([place], { meal: 'Dinner' }, { ages10plus: 2 }, { plan: plan() });
  assert.deepEqual(result.badges, ['2 credits']);
  assert.match(pr.pbDiningResultsHtml([result], true), /No price yet<span class="pb-badge">2 credits<\/span><\/small>/, 'folded into the sub line');
});
