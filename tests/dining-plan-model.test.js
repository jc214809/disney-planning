// The Dining plan's model and markup (dining-plan-model.js / dining-plan-render.js) and where it meets the other Budget models.
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/budget/dining-plan-model.js');
const r = require('../js/budget/dining-plan-render.js');
const pb = require('../js/budget/phone-budget-model.js');
const pr = require('../js/budget/phone-budget-render.js');
const db = require('../js/budget/desk-budget-model.js');
// The credits a plan-paid reservation uses ({ n, kind }, null for cash): what its card shows in the price slot.
const { reservationCredit, reservationCredits } = require('../js/budget/budget-costs.js');
const cardCredits = (res, p, restaurant) => {
  const kind = reservationCredit(res, p, restaurant);
  return kind ? { n: reservationCredits(res, restaurant), kind } : null;
};
const dr = require('../js/budget/desk-budget-render.js');
const { computeCosts } = require('../js/budget/budget-costs.js');
const { deskBudgetLines } = require('../js/planner/desk-model.js');

const plan = (over = {}) => ({ type: 'standard', adults: 2, children: 0, nights: 2, adultPerNight: 60, childPerNight: 0, ...over });
const meal = (over = {}) => ({ id: 1, restaurantId: 'a', date: '2026-12-24T18:00', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 69, childCostPerPerson: 44, ...over });
const noLl = { riders: new Map(), included: new Map(), plannerData: null };
const budgetWith = (over = {}) => ({ travelers: 2, hotels: [], flights: 0, flightsMode: 'person', transportItems: [], ticketPerPersonPerDay: 0, annualPass: false,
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
  assert.deepEqual(m.dpCreditChips(plan({ type: 'quick' }), [meal({ credit: 'table' })]).map(c => c.kind), ['quick', 'snack'], 'not even with a table credit saved (regression: "Table service 8 left" on a Quick-Service plan)');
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

// Restaurants as dining-data.json has them: a table one with a 2-credit dinner, a quick one, one that takes none, and one with no plan data.
const sig = { id: 'a', name: 'Sig', diningPlan: { credit: 'table', meals: { breakfast: 1, dinner: 2 } } };
const plain = { id: 'b', name: 'Plain', diningPlan: { credit: 'table', meals: { dinner: 1 } } };
const counter = { id: 'c', name: 'Counter', diningPlan: { credit: 'quick', meals: { lunch: 1 } } };
const lounge = { id: 'd', name: 'Lounge', diningPlan: { credit: 'none' } };
const nodata = { id: 'e', name: 'Show' };
const places = [sig, plain, counter, lounge, nodata];
const at = (id, over = {}) => meal({ restaurantId: id, ...over });
const viewOf = (res, p = plan(), dining = [res]) => m.dpReservationView(res, p, dining, places);

test('the reservation view: a restaurant with its own credit offers Cash or that credit; over-the-plan is the only line; none without a plan', () => {
  const res = at('b', { credit: 'table' });
  const view = viewOf(res);
  assert.equal(view.mode, 'credit');
  assert.deepEqual(view.options, [['', 'Cash'], ['table', 'Table-service credit']]);
  assert.deepEqual([view.credit, view.paying, view.showTwo, view.over, view.cashValue], ['table', true, false, '', 138]);
  assert.deepEqual(viewOf(at('c')).options, [['', 'Cash'], ['quick', 'Quick-service credit']]);
  assert.equal(viewOf(at('c')).paying, false);
  assert.equal(m.dpReservationView(meal(), null, [], places), null);
  const dining = [at('b', { credit: 'table' }), at('b', { id: 2, credit: 'table', adults: 12 })];
  assert.equal(viewOf(dining[1], plan(), dining).over, '10 table-service credits over the plan', '2 + 12 used of 4 bought');
  assert.equal(viewOf(dining[0], plan({ adults: 3, nights: 1 }), [dining[0]]).over, '', 'within the plan');
  assert.equal(viewOf(at('b', { credit: 'table', adults: 1 }), plan({ adults: 0, nights: 1 })).over, '1 table-service credit over the plan');
});

test('wrong kind saved: the view and the credits show the restaurant\'s own credit (snack, or quick at a table restaurant)', () => {
  assert.equal(viewOf(at('b', { credit: 'snack' })).credit, 'table');
  assert.equal(viewOf(at('b', { credit: 'quick' })).credit, 'table');
  assert.equal(viewOf(at('c', { credit: 'table' })).credit, 'quick');
  assert.deepEqual(cardCredits(at('b', { credit: 'snack' }), plan(), plain), { n: 2, kind: 'table' });
  const dining = [at('b', { credit: 'snack' })];
  const chips = m.dpCreditChips(plan(), dining, places);
  assert.deepEqual(chips.map(c => [c.kind, c.used]), [['table', 2], ['quick', 0], ['snack', 0]]);
});

test('credit: "none" restaurant: no control, the saved credit stays but counts as cash; no plan data keeps the whole dropdown', () => {
  const res = at('d', { credit: 'table' });
  const view = viewOf(res);
  assert.deepEqual([view.mode, view.credit, view.paying], ['none', '', false]);
  assert.equal(r.dpResPlanHtml(view), '');
  assert.equal(res.credit, 'table', 'the saved value is not rewritten');
  assert.deepEqual(cardCredits(res, plan(), lounge), null);
  assert.deepEqual(m.dpCreditChips(plan(), [res], places).map(c => c.used), [0, 0, 0]);
  const free = viewOf(at('e', { credit: 'table' }));
  assert.equal(free.mode, 'free');
  assert.deepEqual(free.options.map(o => o[0]), ['', 'table', 'quick', 'snack']);
  assert.equal(viewOf(at('e', { credit: 'snack' })).credit, 'snack', 'no data: as saved');
  assert.equal(m.dpReservationView(meal({ restaurantId: 'zzz', credit: 'quick' }), plan(), [], places).mode, 'free', 'unknown restaurant');
});

test('Quick-Service plan: a table-service restaurant is cash with no Pay with, its saved credit kept; no table credit offered anywhere', () => {
  const quick = plan({ type: 'quick' });
  const res = at('b', { credit: 'table' });
  const view = viewOf(res, quick);
  assert.deepEqual([view.mode, view.credit, view.paying, view.over], ['none', '', false, '']);
  assert.equal(res.credit, 'table', 'switching to the standard plan brings it back');
  assert.equal(viewOf(res).credit, 'table');
  assert.deepEqual(viewOf(at('c', { credit: 'quick' }), quick).options, [['', 'Cash'], ['quick', 'Quick-service credit']]);
  assert.deepEqual(viewOf(at('e', { credit: 'table' }), quick).options.map(o => o[0]), ['', 'quick', 'snack'], 'no data: the dropdown has no table credit');
  assert.equal(viewOf(at('e', { credit: 'table' }), quick).credit, '', 'and a saved one counts as cash');
});

test('the 2-credit count comes from the meal\'s data; the saved twoCredits only matters with no plan data', () => {
  assert.deepEqual(cardCredits(at('a', { credit: 'table' }), plan(), sig), { n: 4, kind: 'table' }, 'dinner is 2 each');
  assert.deepEqual(cardCredits(at('a', { credit: 'table', meal: 'Breakfast', twoCredits: true }), plan(), sig), { n: 2, kind: 'table' }, 'data says 1; twoCredits ignored');
  assert.deepEqual(cardCredits(at('a', { credit: 'table', meal: 'Lunch' }), plan(), sig), { n: 2, kind: 'table' }, 'a meal with no count: 1 each');
  assert.deepEqual(cardCredits(at('b', { credit: 'table', twoCredits: true }), plan(), plain), { n: 2, kind: 'table' });
  assert.deepEqual(cardCredits(at('e', { credit: 'table', twoCredits: true }), plan(), nodata), { n: 4, kind: 'table' });
  assert.deepEqual(cardCredits(at('e', { credit: 'table' }), plan(), nodata), { n: 2, kind: 'table' });
  assert.deepEqual(cardCredits(at('e', { credit: 'quick', twoCredits: true }), plan(), nodata), { n: 2, kind: 'quick' });
  assert.equal(viewOf(at('a', { credit: 'table', twoCredits: true })).twoCredits, false, 'no checkbox state for a restaurant with data');
  assert.equal(viewOf(at('e', { credit: 'table', twoCredits: true })).showTwo, true);
  assert.deepEqual(cardCredits(meal(), plan(), sig), null);
  assert.deepEqual(cardCredits(at('b', { credit: 'quick' }), null, plain), null, 'no plan is cash');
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
  assert.deepEqual(g.days[0].items[0].credits, { n: 2, kind: 'table' }, 'the price slot shows the credits');
  assert.equal(g.days[0].items[1].credits, null);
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

test('the "Pay with" control: hidden without a plan or for a none restaurant; Cash or the restaurant\'s credit; the full dropdown + 2-credit box only with no data', () => {
  assert.equal(r.dpResPlanHtml(null), '');
  const cash = r.dpResPlanHtml(viewOf(at('b')));
  assert.match(cash, /data-field="res-pay"/);
  assert.match(cash, /<option value="" selected>Cash<\/option>/);
  assert.match(cash, /<option value="table">Table-service credit<\/option>/);
  for (const label of ['Quick-service credit', 'Snack credit']) assert.doesNotMatch(cash, new RegExp(label));
  assert.doesNotMatch(cash, /res-two/);
  const paid = r.dpResPlanHtml(viewOf(at('a', { credit: 'table' })));
  assert.match(paid, /<option value="table" selected>/);
  assert.doesNotMatch(paid, /res-two|Uses \d/, 'no checkbox and no "Uses N credits" line for a restaurant with data');
  assert.match(paid, /data-live="rescr-1"><\/p>/);
  const free = r.dpResPlanHtml(viewOf(at('e', { credit: 'table' })));
  for (const label of ['Cash', 'Table-service credit', 'Quick-service credit', 'Snack credit']) assert.match(free, new RegExp(label));
  assert.match(free, /data-field="res-two" data-id="1"> Signature/);
  const two = r.dpResPlanHtml(viewOf(at('e', { credit: 'table', twoCredits: true })));
  assert.match(two, /res-two" data-id="1" checked/);
  assert.doesNotMatch(r.dpResPlanHtml(viewOf(at('e', { credit: 'quick' }))), /res-two/);
  const over = at('a', { credit: 'table' });
  assert.match(r.dpResPlanHtml(viewOf(over, plan({ nights: 0 }))), /<span class="pb-over">4 table-service credits over the plan<\/span>/);
});

test('paying with a credit: the edit screen and the desktop card drop the price inputs and say "Cash value"; Cash brings them back', () => {
  const head = { title: 'Reservation', amount: 0, math: '' };
  const edit = res => pr.pbDiningEditHtml({ head, res, restaurants: [], meals: ['Dinner'], subtotal: 0, party: pb.pbReservationParty(res, 2, plan(), sig), note: '', min: '', max: '', plan: viewOf(res) });
  const paid = edit(at('a', { credit: 'table' }));
  assert.doesNotMatch(paid, /data-field="cost"|data-field="child-cost"/);
  assert.match(paid, /Cash value \$138/);
  assert.match(edit(at('a')), /data-field="cost"[\s\S]*data-field="child-cost"/);
  const item = res => ({ id: 1, name: 'X', sub: '', badges: [], amount: 0, party: '', plan: viewOf(res), edit: { restaurantId: 'a', meal: 'Dinner', date: '', adults: 2, children: 0, cost: 69, childCost: 0 } });
  assert.doesNotMatch(dr.dbReservationHtml(item(at('a', { credit: 'table' })), [], ['Dinner'], true), /data-field="cost"|data-field="child-cost"/);
  assert.match(dr.dbReservationHtml(item(at('a')), [], ['Dinner'], true), /data-field="cost"/);
  assert.equal(pb.pbReservationParty(at('a'), 2, plan(), sig), '2 adults × $69');
  assert.equal(pb.pbReservationParty(at('d', { credit: 'table' }), 2, plan(), lounge), '2 adults × $69', 'a none restaurant is cash');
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
  assert.match(dr.dbReservationHtml(withPlan.days[0].items[0], [], ['Dinner'], true), /data-field="res-pay"/);
  assert.equal(db.dbDiningGroups(groups, [meal()], v => v).days[0].items[0].plan, null, 'no plan view by default');
  assert.doesNotMatch(dr.dbReservationHtml(db.dbDiningGroups(groups, [meal()], v => v).days[0].items[0], [], ['Dinner'], true), /res-pay/);
});

test('search badge while the trip has a plan: 2 credits for the meal searched, or which meals, Not on plan; nothing without a plan', () => {
  const sig = { diningPlan: { credit: 'table', meals: { breakfast: 1, lunch: 2, dinner: 2 } } };
  assert.equal(m.dpSearchBadge(sig, 'Dinner', plan()), '2 credits');
  assert.equal(m.dpSearchBadge(sig, 'Breakfast', plan()), '');
  assert.equal(m.dpSearchBadge(sig, '', plan()), '2 credits at lunch and dinner');
  assert.equal(m.dpSearchBadge({ diningPlan: { credit: 'table', meals: { dinner: 2 } } }, '', plan()), '2 credits');
  assert.equal(m.dpSearchBadge({ diningPlan: { credit: 'none' } }, 'Dinner', plan()), 'Not on plan');
  assert.equal(m.dpSearchBadge({ diningPlan: { credit: 'quick' } }, 'Dinner', plan()), '');
  assert.equal(m.dpSearchBadge(sig, 'Dinner', plan({ type: 'quick' })), 'Not on plan', 'a table restaurant on the Quick-Service plan');
  assert.equal(m.dpSearchBadge({ diningPlan: { credit: 'quick' } }, 'Dinner', plan({ type: 'quick' })), '');
  assert.equal(m.dpSearchBadge(sig, 'Dinner', null), '');
  assert.equal(m.dpSearchBadge({}, 'Dinner', plan()), '');
});

test('the search badge folds into the sub line; cards carry the plan badge and no credit warnings', () => {
  const place = { id: 'a', name: 'Sig', location: 'EPCOT', reservations: true, diningPlan: { credit: 'table', meals: { dinner: 2 } } };
  const item = pb.pbDiningDays(['2026-12-24'], [meal({ credit: 'table' })], [place], 2, plan()).days[0].items[0];
  assert.equal(item.warnings, undefined);
  assert.equal(item.badges, undefined, 'no badges on the compact card');
  assert.deepEqual(item.credits, { n: 4, kind: 'table' });
  assert.equal(item.party, 'Cash value $138');
  const [result] = pb.pbDiningSearch([place], { meal: 'Dinner' }, { ages10plus: 2 }, { plan: plan() });
  assert.deepEqual(result.badges, ['2 credits']);
  assert.match(pr.pbDiningResultsHtml([result], true), /No price yet<span class="pb-badge">2 credits<\/span><\/small>/, 'folded into the sub line');
});

test('credit chips by age: a line per age group once a child is on the plan (or at a plan meal), the chip taking the worse state', () => {
  const p = plan({ children: 1, childPerNight: 20 }); // standard, 2 adults + 1 child, 2 nights
  const dining = [meal({ credit: 'table', twoCredits: true }), meal({ id: 2, credit: 'quick', children: 1 })];
  const chips = m.dpCreditChips(p, dining);
  assert.deepEqual(chips.map(c => [c.kind, c.state, c.ages.map(a => [a.age, a.total, a.used, a.leftText, a.state])]), [
    ['table', 'out', [['adult', 4, 4, '0', 'out'], ['child', 2, 0, '2', 'ok']]],
    ['quick', 'ok', [['adult', 4, 2, '2', 'ok'], ['child', 2, 1, '1', 'ok']]],
    ['snack', 'ok', [['adult', 4, 0, '4', 'ok'], ['child', 2, 0, '2', 'ok']]],
  ]);
  assert.equal(chips[0].left, 2, 'the pooled numbers stay on the chip');
  const adultsOnly = [meal({ credit: 'table', twoCredits: true })];
  assert.equal(m.dpCreditChips(plan(), adultsOnly)[0].ages, null, 'an adults-only plan keeps one number per kind');
  const kidNotOnPlan = m.dpCreditChips(plan(), [meal({ credit: 'quick', children: 1 })]);
  assert.deepEqual(kidNotOnPlan[1].ages.map(a => [a.age, a.leftText, a.state]), [['adult', '2', 'ok'], ['child', '−1', 'out']], 'a child at a plan meal with no child on the plan is overdrawn');
  const html = r.dpChipsHtml(chips);
  assert.match(html, /class="dp-chip is-out" title="Adults: 4 of 4 used · Children: 0 of 2 used"><span class="dp-chip-lab">Table service<\/span><span class="dp-chip-age"><b>0<\/b> adult left<\/span><span class="dp-chip-age"><b>2<\/b> child left<\/span><\/div>/);
  assert.doesNotMatch(html, /of \d+ used<\/small>/, 'the used line moves to the tooltip');
  assert.doesNotMatch(r.dpChipsHtml(m.dpCreditChips(plan(), adultsOnly)), /dp-chip-age|title=/, 'adults only: the chip is unchanged');
});

test('over the plan by age: names only an age group the reservation has, adults-only plans keep the old line', () => {
  const p = plan({ children: 1 });
  const adultsDinner = meal({ credit: 'table', twoCredits: true });
  const family = meal({ id: 2, credit: 'table', children: 1 });
  const dining = [adultsDinner, family, meal({ id: 3, credit: 'table', children: 2, adults: 0 })];
  // Adults: 4 bought, 4 + 2 used = 2 over. Children: 2 bought, 1 + 2 used = 1 over.
  assert.equal(m.dpReservationView(adultsDinner, p, dining).over, '2 adult table-service credits over the plan', 'no child at this meal');
  assert.equal(m.dpReservationView(family, p, dining).over, '2 adult and 1 child table-service credits over the plan');
  assert.equal(m.dpReservationView(dining[2], p, dining).over, '1 child table-service credit over the plan');
  assert.equal(m.dpReservationView(family, p, [family]).over, '', 'credits left in both groups');
  assert.equal(m.dpReservationView(adultsDinner, plan(), [adultsDinner, meal({ id: 2, credit: 'table' })]).over, '2 table-service credits over the plan', 'adults-only plan');
});

// ── No kids' menu ─────────────────────────────────────────────────────────────
const hotDogs = { id: 'k', name: 'Hot dogs', location: 'Magic Kingdom', type: 'Quick Service', diningPlan: { credit: 'quick' }, kidsMenu: false };
const smallPlates = { id: 's', name: 'Small plates', diningPlan: { credit: 'table', meals: { dinner: 1 } }, kidsMenu: false };
const family = plan({ children: 1 });

test('"No kids\' menu" needs a child on the plan and a restaurant that takes its credits and has no kids\' food', () => {
  assert.equal(m.dpNoKidsMenu(hotDogs, family), true);
  assert.equal(m.dpNoKidsMenu(smallPlates, family), true);
  for (const [restaurant, p, why] of [
    [hotDogs, plan(), 'no child on the plan'], [hotDogs, null, 'no plan'], [counter, family, 'the data says nothing'], [{ ...hotDogs, kidsMenu: true }, family, 'has one'],
    [{ ...hotDogs, diningPlan: { credit: 'none' } }, family, 'not on the plan'], [smallPlates, plan({ type: 'quick', children: 1 }), 'a table place on the Quick-Service plan'], [undefined, family, 'no restaurant'],
  ]) assert.ok(!m.dpNoKidsMenu(restaurant, p), why);
});

test('the badge is on the search result and the card (a party with children only); the note says what a child credit buys, quick service only', () => {
  const search = pb.pbDiningSearch([hotDogs], { query: 'hot', meal: 'Lunch', characters: false }, { ages10plus: 2, ages3to9: 1 }, { plan: family });
  assert.deepEqual(search[0].badges, ['No kids\' menu']);
  const card = children => pb.pbDiningDays(['2026-12-24'], [at('k', { children })], [hotDogs], 3, family).days[0].items[0];
  assert.match(pr.prReservationHtml(card(1)), /<span class="pb-badge pb-nokids">No kids&#39; menu<\/span>/);
  assert.doesNotMatch(pr.prReservationHtml(card(0)), /pb-nokids/);
  const note = (restaurant, children) => m.dpReservationView(at(restaurant.id, { children }), family, [], [restaurant]).kidsNote;
  assert.match(note(hotDogs, 1), /a child can order an adult meal for a child credit/);
  assert.equal(note(smallPlates, 1), 'Disney\'s menu shows no kids\' meals here.');
  assert.equal(note(hotDogs, 0), '');
  assert.match(r.dpResPlanHtml(m.dpReservationView(at('k', { children: 1 }), family, [], [hotDogs])), /adult meal for a child credit/);
});

test('dining-data.json: kidsMenu false is only on restaurants that take credits; Casey\'s Corner and Les Halles have it', () => {
  const flagged = require('../data/dining-data.json').filter(x => x.kidsMenu === false);
  assert.ok(flagged.every(x => ['quick', 'table'].includes(x.diningPlan?.credit)));
  for (const name of ['Casey\'s Corner', 'Les Halles Boulangerie-Patisserie', 'Ronto Roasters']) assert.ok(flagged.some(x => x.name === name), name);
});
