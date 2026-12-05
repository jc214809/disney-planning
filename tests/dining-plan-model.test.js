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

const plan = (over = {}) => ({ id: 1, label: 'Yacht Club', type: 'standard', adults: 2, children: 0, nights: 2, adultPerNight: 60, childPerNight: 0, ...over });
const meal = (over = {}) => ({ id: 1, restaurantId: 'a', date: '2026-12-24T18:00', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 69, childCostPerPerson: 44, ...over });
const plans = [plan(), plan({ id: 2, label: '', type: 'quick', adults: 1, children: 1, nights: 3, adultPerNight: 30, childPerNight: 15 })];

test('plan cards: name (label or "Room n"), cost, credits rows and the price hint', () => {
  const cards = m.dpPlanCards(plans, [], [{ id: 5, resort: 'Yacht Club Resort', checkIn: '2026-12-22', checkOut: '2026-12-26' }]);
  assert.deepEqual(cards.map(c => c.name), ['Yacht Club', 'Room 2']);
  assert.deepEqual(cards.map(c => c.cost), [240, 3 * (30 + 15)]);
  assert.deepEqual(cards[0].credits.map(c => [c.kind, c.total, c.left]), [['table', 4, 4], ['quick', 4, 4], ['snack', 4, 4]]);
  assert.deepEqual(cards[1].credits.map(c => c.kind), ['quick', 'snack'], 'a Quick-Service plan has no table credits');
  assert.deepEqual(cards[0].hotelOptions, [{ id: 5, text: 'Yacht Club Resort · 4 nights' }]);
  assert.equal(cards[0].priceHint, false);
  assert.equal(m.dpPlanCards([plan({ adultPerNight: 0 })], [], [])[0].priceHint, true, 'a blank price asks for this year\'s price');
  assert.equal(m.dpPlanCards([plan({ children: 1 })], [], [])[0].priceHint, true, 'a child price is needed once there is a child');
});

test('a link to a stay that is gone shows as not linked', () => {
  assert.equal(m.dpPlanCards([plan({ hotelId: 9 })], [], [{ id: 5, resort: 'X', checkIn: '', checkOut: '' }])[0].hotelId, '');
  assert.equal(m.dpPlanCards([plan({ hotelId: 5 })], [], [{ id: 5, resort: 'X', checkIn: '', checkOut: '' }])[0].hotelId, 5);
});

test('over-used credits are negative and flagged; the reservation view says what it uses and what is left', () => {
  const dining = [meal({ planId: 1, credit: 'table', twoCredits: true }), meal({ id: 2, planId: 1, credit: 'table' })];
  const row = m.dpCreditRows(plans[0], dining, plans)[0];
  assert.deepEqual([row.used, row.left, row.leftText, row.over], [6, -2, '−2', true]);
  const view = m.dpReservationView(dining[1], plans, dining);
  assert.equal(view.summary, 'Uses 2 table-service credits · 2 over on Yacht Club');
  assert.equal(view.over, true);
  assert.equal(view.showTwo, true);
  const ok = m.dpReservationView(dining[1], plans, [dining[1]]);
  assert.equal(ok.summary, 'Uses 2 table-service credits · 2 left on Yacht Club');
  assert.equal(ok.over, false);
});

test('the reservation view: none without plans, "Pay cash" with no summary, and the plan options', () => {
  assert.equal(m.dpReservationView(meal(), [], []), null);
  const cash = m.dpReservationView(meal(), plans, [meal()]);
  assert.deepEqual([cash.planId, cash.credit, cash.summary, cash.showTwo], ['', '', '', false]);
  assert.deepEqual(cash.options, [{ id: 1, name: 'Yacht Club' }, { id: 2, name: 'Room 2' }]);
  assert.equal(m.dpReservationBadge(meal({ planId: 1, credit: 'quick' }), plans), 'Dining plan · Yacht Club · 2 quick-service credits');
  assert.equal(m.dpReservationBadge(meal(), plans), '');
  assert.equal(m.dpReservationBadge(meal({ planId: 4, credit: 'quick' }), plans), '', 'a plan that is gone is cash');
});

test('header math, dining days (plan-paid are $0 with a badge) and the budget line', () => {
  assert.equal(m.dpHeaderMath([]), 'No plans yet');
  assert.equal(m.dpHeaderMath(plans), '2 plans · 4 guests');
  const dining = [meal({ planId: 1, credit: 'table' }), meal({ id: 2 })];
  const g = pb.pbDiningDays(['2026-12-24'], dining, [{ id: 'a', name: 'Chef Mickey\'s', location: 'Contemporary' }], 2, plans);
  assert.deepEqual(g.days[0].items.map(i => i.amount), [0, 138]);
  assert.deepEqual(g.days[0].items[0].badges, ['Dining plan · Yacht Club · 2 table-service credits']);
  const budget = { travelers: 2, hotels: [], flights: 0, flightsMode: 'person', otherTransport: 0, ticketPerPersonPerDay: 0, annualPass: false, mears: { enabled: false },
    cruise: { enabled: false }, dining, diningPlans: plans };
  const costs = computeCosts(budget, 0, { riders: new Map(), included: new Map(), plannerData: null });
  assert.deepEqual(pb.pbHeader('diningPlan', budget, costs, 0), { title: 'Dining plan', amount: 240 + 135, math: '2 plans · 4 guests', logo: false });
  assert.equal(pb.pbHeader('dining', budget, costs, 0).amount, 138, 'the Dining header is the cash dining');
  const line = deskBudgetLines(costs, budget, 0).find(l => l.key === 'diningPlan');
  assert.deepEqual([line.name, line.sub, line.amount], ['Dining plan', '2 plans', 375]);
  assert.equal(costs.total, costs.dining + costs.diningPlan, 'the lines add up to the total');
});

test('the editor markup: a card per plan with its fields, steppers, credits and remove; an add button; a hint while there are none', () => {
  const head = { title: 'Dining plan', amount: 375, math: '2 plans · 4 guests' };
  const html = r.pbDiningPlanHtml({ head, plans: m.dpPlanCards(plans, [meal({ planId: 1, credit: 'table', twoCredits: true }), meal({ id: 2, planId: 1, credit: 'table' })], []) });
  assert.match(html, /data-screen="diningPlan"/);
  for (const field of ['plan-label', 'plan-hotel', 'plan-nights', 'plan-adult-price', 'plan-child-price']) assert.match(html, new RegExp(`data-field="${field}"`));
  assert.equal((html.match(/data-act="plan-remove"/g) || []).length, 2);
  assert.equal((html.match(/data-act="plan-step"/g) || []).length, 8, 'adults and children, minus and plus, on each plan');
  assert.match(html, /data-act="plan-type" data-value="standard"/);
  assert.match(html, /data-act="plan-add"/);
  assert.match(html, /class="pb-rr pb-credit is-over"/);
  assert.match(html, /−2 left/);
  assert.doesNotMatch(html, /Enter this year/, 'both plans have prices');
  assert.match(r.pbDiningPlanHtml({ head, plans: m.dpPlanCards([plan({ adultPerNight: 0 })], [], []) }), /Enter this year&#39;s price per night|Enter this year's price per night/);
  const empty = r.pbDiningPlanHtml({ head, plans: [] });
  assert.match(empty, /One plan per room/);
  assert.match(empty, /data-act="plan-add"/);
});

test('the reservation control: hidden without plans, a plan select, then the credit kind and the 2-credit toggle for a table credit', () => {
  assert.equal(r.dpResPlanHtml(null), '');
  const cash = r.dpResPlanHtml(m.dpReservationView(meal(), plans, [meal()]));
  assert.match(cash, /data-field="res-plan"/);
  assert.doesNotMatch(cash, /data-field="res-credit"/);
  const paid = meal({ planId: 1, credit: 'table' });
  const html = r.dpResPlanHtml(m.dpReservationView(paid, plans, [paid]));
  assert.match(html, /data-field="res-credit"/);
  assert.match(html, /data-field="res-two"/);
  assert.doesNotMatch(html, /res-two"[^>]*checked/);
  assert.match(html, /Uses 2 table-service credits · 2 left on Yacht Club/);
  const two = meal({ planId: 1, credit: 'table', twoCredits: true });
  assert.match(r.dpResPlanHtml(m.dpReservationView(two, plans, [two])), /res-two" data-id="1" checked/);
  const quick = meal({ planId: 1, credit: 'quick' });
  assert.doesNotMatch(r.dpResPlanHtml(m.dpReservationView(quick, plans, [quick])), /res-two/);
});

test('the phone edit screen and the desktop reservation card both carry the control', () => {
  const view = m.dpReservationView(meal(), plans, [meal()]);
  const head = { title: 'Reservation', amount: 138, math: '' };
  const phone = pr.pbDiningEditHtml({ head, res: meal(), restaurants: [], meals: ['Dinner'], subtotal: 138, party: '', note: '', min: '', max: '', plan: view });
  assert.match(phone, /data-field="res-plan"/);
  assert.doesNotMatch(pr.pbDiningEditHtml({ head, res: meal(), restaurants: [], meals: ['Dinner'], subtotal: 138, party: '', note: '', min: '', max: '' }), /res-plan/);
  const groups = { days: [{ date: '2026-12-24', heading: 'Thu', items: [{ id: 1, name: 'X', sub: '', badges: [], amount: 138, party: '' }] }], other: [] };
  const withPlan = db.dbDiningGroups(groups, [meal()], v => v, () => view);
  assert.equal(withPlan.days[0].items[0].plan, view);
  assert.match(dr.dbReservationHtml(withPlan.days[0].items[0], [], ['Dinner']), /data-field="res-plan"/);
  assert.equal(db.dbDiningGroups(groups, [meal()], v => v).days[0].items[0].plan, null, 'no plan view by default');
  assert.doesNotMatch(dr.dbReservationHtml(db.dbDiningGroups(groups, [meal()], v => v).days[0].items[0], [], ['Dinner']), /res-plan/);
});
