// The dining plan's pure arithmetic (budget-costs.js): the one plan's cost, credits bought / used / left, plan-paid reservations leaving the meals' cash.
const test = require('node:test');
const assert = require('node:assert/strict');
const dp = require('../js/budget/budget-costs.js');

const plan = (over = {}) => ({ type: 'standard', adults: 2, children: 1, nights: 4, adultPerNight: 60, childPerNight: 20, ...over });
const meal = (over = {}) => ({ id: 1, adults: 2, children: 0, costPerPerson: 50, childCostPerPerson: 0, ...over });
const noLl = { riders: new Map(), included: new Map(), plannerData: null };

test('the plan costs nights x (adults x adult price + children x child price); no plan costs nothing', () => {
  assert.equal(dp.diningPlanCost(plan()), 4 * (2 * 60 + 20));
  assert.equal(dp.diningPlanCost(plan({ children: 0 })), 480);
  assert.equal(dp.diningPlanCost(plan({ adultPerNight: 0, childPerNight: 0 })), 0, 'prices left blank cost nothing');
  assert.equal(dp.diningPlanCost(null), 0);
  assert.equal(dp.diningPlanCost(undefined), 0);
});

test('credits per person per night: Quick-Service = 2 quick + 1 snack, standard = 1 table + 1 quick + 1 snack; x party x nights', () => {
  assert.deepEqual(dp.diningPlanCredits(plan()), { table: 12, quick: 12, snack: 12 });
  assert.deepEqual(dp.diningPlanCredits(plan({ type: 'quick', adults: 2, children: 0, nights: 3 })), { table: 0, quick: 12, snack: 6 });
  assert.deepEqual(dp.diningPlanCredits(plan({ nights: 0 })), { table: 0, quick: 0, snack: 0 });
  assert.deepEqual(dp.diningPlanCredits(null), { table: 0, quick: 0, snack: 0 });
});

test('a reservation uses its party x 1 credit of its kind (2 table credits each for a signature meal), and only while the trip has a plan', () => {
  const p = plan();
  assert.equal(dp.reservationCredits({ ...meal(), credit: 'table' }), 2);
  assert.equal(dp.reservationCredits({ ...meal({ children: 1 }), credit: 'quick' }), 3);
  assert.equal(dp.reservationCredits({ ...meal(), credit: 'table', twoCredits: true }), 4);
  assert.equal(dp.reservationCredits({ ...meal(), credit: 'snack', twoCredits: true }), 2, 'the 2-credit rule is for table credits only');
  assert.equal(dp.reservationCredits({ adults: undefined, partySize: 3, credit: 'table' }), 3, 'an older reservation with partySize');
  assert.equal(dp.isPlanPaid({ ...meal(), credit: 'table' }, p), true);
  assert.equal(dp.isPlanPaid({ ...meal(), credit: 'table' }, null), false, 'no plan: cash');
  assert.equal(dp.isPlanPaid({ ...meal(), credit: 'bogus' }, p), false, 'an unknown credit kind');
  assert.equal(dp.isPlanPaid(meal(), p), false, 'no credit kind');
});

test('the Dining line is the meals paid in cash + the plan; plan-paid reservations leave the cash', () => {
  const p = plan();
  const dining = [meal({ id: 1 }), meal({ id: 2, credit: 'table' }), meal({ id: 3, credit: 'quick' })];
  assert.equal(dp.diningCost(dining), 300, 'no plan passed: everything is cash');
  assert.equal(dp.diningCost(dining, p), 100, 'reservations 2 and 3 are plan-paid');
  assert.equal(dp.diningCost(dining, null), 300, 'a credit with no plan is cash');
  assert.equal(dp.diningCashCost(dining[1], p), 0);
  const budget = { travelers: 3, hotels: [], flights: 0, flightsMode: 'person', transportItems: [], ticketPerPersonPerDay: 0, annualPass: false, cruise: { enabled: false }, dining, diningPlan: p };
  const costs = dp.computeCosts(budget, 0, noLl);
  assert.equal(costs.diningMeals, 100);
  assert.equal(costs.diningPlan, 560);
  assert.equal(costs.dining, 660, 'the Dining line = meals + plan');
  assert.equal(costs.total, 660, 'the total counts each dollar once');
  const none = dp.computeCosts({ ...budget, diningPlan: null }, 0, noLl);
  assert.deepEqual([none.diningMeals, none.diningPlan, none.dining, none.total], [300, 0, 300, 300], 'a trip with no plan');
  assert.equal(dp.computeCosts({ ...budget, diningPlan: undefined }, 0, noLl).diningPlan, 0, 'a budget without the key');
});

test('diningPlanBalance: total, used and left per kind; over-use goes negative; a quick plan has no table credits, so a saved one is cash', () => {
  const p = plan({ children: 0, nights: 2 });
  const dining = [
    meal({ id: 1, credit: 'table' }), meal({ id: 2, credit: 'table', twoCredits: true }), meal({ id: 3, credit: 'quick' }), meal({ id: 5 }),
  ];
  assert.deepEqual(dp.diningPlanBalance(p, dining), [
    { kind: 'table', total: 4, used: 6, left: -2 }, { kind: 'quick', total: 4, used: 2, left: 2 }, { kind: 'snack', total: 4, used: 0, left: 4 },
  ]);
  const quick = plan({ type: 'quick', adults: 1, children: 0, nights: 2 });
  assert.deepEqual(dp.diningPlanBalance(quick, [meal({ id: 4, credit: 'table' })])[0], { kind: 'table', total: 0, used: 0, left: 0 }, 'a saved table credit is cash on the Quick-Service plan');
  assert.equal(dp.reservationCredit(meal({ credit: 'table' }), quick), '');
  assert.equal(dp.reservationCredit(meal({ credit: 'snack' }), quick), 'snack');
  assert.deepEqual(['table', 'quick', 'snack'].map(k => dp.planHasCredit(quick, k)), [false, true, true]);
  assert.deepEqual(['table', 'quick', 'snack'].map(k => dp.planHasCredit(p, k)), [true, true, true]);
});

test('normalizeDiningPlan cleans a saved plan: null for junk, known type, whole counts clamped, prices of at least 0, no id / label / hotel link', () => {
  assert.equal(dp.normalizeDiningPlan(null), null);
  assert.equal(dp.normalizeDiningPlan(undefined), null);
  assert.equal(dp.normalizeDiningPlan('x'), null);
  const out = dp.normalizeDiningPlan({ id: 4, label: 'Room 1', hotelId: 3, type: 'weird', adults: 99, children: -2, nights: 200.7, adultPerNight: -5, childPerNight: 'abc' });
  assert.deepEqual(out, { type: 'quick', adults: dp.DINING_PLAN_PEOPLE_MAX, children: 0, nights: dp.DINING_PLAN_NIGHTS_MAX, adultPerNight: 0, childPerNight: 0 });
  assert.deepEqual(dp.normalizeDiningPlan(plan({ nights: 2.7 })).nights, 2);
  assert.deepEqual(dp.normalizeDiningPlan(dp.normalizeDiningPlan(plan())), plan(), 'normalising twice changes nothing');
});

// ── Restaurant data decides the credit (dining-data.json `diningPlan`) ──
const sig = { id: 'a', diningPlan: { credit: 'table', meals: { breakfast: 1, dinner: 2 } } };
const counter = { id: 'c', diningPlan: { credit: 'quick', meals: { lunch: 1 } } };
const lounge = { id: 'd', diningPlan: { credit: 'none' } };
const nodata = { id: 'e' };
const list = [sig, counter, lounge, nodata];

test('restaurantCredit: table / quick for a restaurant that takes one, "" for none or no usable data', () => {
  assert.equal(dp.restaurantCredit(sig), 'table');
  assert.equal(dp.restaurantCredit(counter), 'quick');
  for (const r of [lounge, nodata, null, undefined, { diningPlan: { credit: 'bogus' } }]) assert.equal(dp.restaurantCredit(r), '');
});

test("a wrong kind saved counts as the restaurant's own kind (costs and credits agree with what the form shows)", () => {
  const p = plan();
  assert.equal(dp.reservationCredit({ credit: 'snack' }, p, sig), 'table');
  assert.equal(dp.reservationCredit({ credit: 'quick' }, p, sig), 'table');
  assert.equal(dp.reservationCredit({ credit: 'table' }, p, counter), 'quick');
  assert.equal(dp.reservationCredit({}, p, sig), '', 'cash stays cash');
  assert.equal(dp.reservationCredit({ credit: 'snack' }, p, nodata), 'snack', 'no plan data: as saved');
  assert.equal(dp.reservationCredit({ credit: 'snack' }, p, { diningPlan: { credit: 'bogus' } }), 'snack', 'unusable data: as saved');
  assert.equal(dp.reservationCredit({ credit: 'snack' }, null, sig), '', 'no plan');
  const dining = [meal({ id: 1, restaurantId: 'a', meal: 'Dinner', credit: 'snack' }), meal({ id: 2, restaurantId: 'c', credit: 'table' })];
  assert.deepEqual(dp.diningPlanUsed(p, dining, list), { table: 4, quick: 2, snack: 0 }, 'dinner at a signature restaurant is 2 each');
});

test('a none restaurant is cash: no credits used, its cost stays in the meals; the saved credit is not touched', () => {
  const p = plan();
  const res = meal({ restaurantId: 'd', credit: 'table' });
  assert.equal(dp.isPlanPaid(res, p, lounge), false);
  assert.equal(dp.diningCashCost(res, p, lounge), 100);
  assert.equal(dp.diningCost([res], p, list), 100);
  assert.deepEqual(dp.diningPlanUsed(p, [res], list), { table: 0, quick: 0, snack: 0 });
  assert.equal(res.credit, 'table');
  assert.equal(dp.isPlanPaid(res, p), true, 'with no restaurant data it is as saved');
});

test('2 credits come from the meal in diningPlan.meals; twoCredits only counts for a restaurant with no plan data', () => {
  const dinner = meal({ restaurantId: 'a', meal: 'Dinner', credit: 'table' });
  assert.equal(dp.reservationCredits(dinner, sig), 4, 'dinner = 2 each');
  assert.equal(dp.reservationCredits({ ...dinner, meal: 'Breakfast', twoCredits: true }, sig), 2, 'data says 1: the saved twoCredits is ignored');
  assert.equal(dp.reservationCredits({ ...dinner, meal: 'Lunch' }, sig), 2, 'no count for the meal: 1 each');
  assert.equal(dp.reservationCredits({ ...dinner, restaurantId: 'c', credit: 'quick', twoCredits: true }, counter), 2, 'quick credits are 1 each');
  assert.equal(dp.reservationCredits({ ...dinner, restaurantId: 'e', twoCredits: true }, nodata), 4, 'no data: the toggle');
  assert.equal(dp.reservationCredits({ ...dinner, restaurantId: 'e' }, nodata), 2);
  const p = plan();
  assert.deepEqual(dp.diningPlanUsed(p, [dinner, meal({ id: 2, restaurantId: 'c', credit: 'quick' })], list), { table: 4, quick: 2, snack: 0 });
  assert.deepEqual(dp.diningPlanBalance(p, [dinner], list)[0], { kind: 'table', total: 12, used: 4, left: 8 });
});

test("computeCosts with the restaurant list: a none restaurant's meal stays in the cash, a plan-paid one leaves it", () => {
  const dining = [meal({ id: 1, restaurantId: 'a', meal: 'Dinner', credit: 'table' }), meal({ id: 2, restaurantId: 'd', credit: 'table' })];
  const budget = { travelers: 3, hotels: [], flights: 0, flightsMode: 'person', transportItems: [], ticketPerPersonPerDay: 0, annualPass: false, cruise: { enabled: false }, dining, diningPlan: plan() };
  assert.equal(dp.computeCosts(budget, 0, { ...noLl, restaurants: list }).diningMeals, 100);
  assert.equal(dp.computeCosts(budget, 0, noLl).diningMeals, 0, 'without the list both are as saved');
});

// ── Picking a restaurant sets "Pay with" (budget-setters.js, a classic script: loaded here with the few globals it needs) ──
test('picking a restaurant on a trip with a plan sets Pay with to its credit; nothing for a none or no-data restaurant or without a plan', () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const budget = { diningPlan: plan(), dining: [] };
  const ctx = vm.createContext({
    budget, diningData: list, recalcTotals() {}, diningMealPrice: () => ({ adult: 10, child: 5 }), CREDIT_KINDS: dp.CREDIT_KINDS, restaurantCredit: dp.restaurantCredit,
  });
  vm.runInContext(fs.readFileSync(require('node:path').join(__dirname, '../js/budget/budget-setters.js'), 'utf8'), ctx);
  const pick = id => {
    const res = { meal: 'Dinner' };
    ctx.selectDiningRestaurant(res, id);
    return res;
  };
  assert.equal(pick('a').credit, 'table');
  assert.equal(pick('c').credit, 'quick');
  assert.equal(pick('d').credit, undefined, 'a restaurant that takes no credits');
  assert.equal(pick('e').credit, undefined, 'no plan data: cash until chosen');
  assert.equal(pick('a').twoCredits, undefined);
  budget.diningPlan = null;
  assert.equal(pick('a').credit, undefined, 'no plan');
});

test('adult and child credits are counted apart: bought per age group, used by each reservation\'s adults and children', () => {
  const p = plan(); // standard, 2 adults + 1 child, 4 nights
  assert.deepEqual(dp.diningPlanCredits(p, 'adult'), { table: 8, quick: 8, snack: 8 });
  assert.deepEqual(dp.diningPlanCredits(p, 'child'), { table: 4, quick: 4, snack: 4 });
  assert.deepEqual(dp.diningPlanCredits(p), { table: 12, quick: 12, snack: 12 }, 'no age: everyone');
  assert.deepEqual(dp.diningPlanCredits(null, 'child'), { table: 0, quick: 0, snack: 0 });
  const family = { ...meal({ children: 1 }), credit: 'table', twoCredits: true };
  assert.equal(dp.reservationCredits(family, null, 'adult'), 4);
  assert.equal(dp.reservationCredits(family, null, 'child'), 2);
  assert.equal(dp.reservationCredits(family), 6);
  assert.equal(dp.reservationHeads({ partySize: 3 }, 'adult'), 3, 'an older reservation: partySize is adults');
  assert.equal(dp.reservationHeads({ partySize: 3 }, 'child'), 0);
  // Two adults-only signature dinners use up the adults' table credits; the child's are untouched, which the pooled count hid.
  const dining = [family, meal({ id: 2, credit: 'table', twoCredits: true }), meal({ id: 3, credit: 'table' })];
  assert.deepEqual(dp.diningPlanBalance(p, dining, [], 'adult')[0], { kind: 'table', total: 8, used: 10, left: -2 });
  assert.deepEqual(dp.diningPlanBalance(p, dining, [], 'child')[0], { kind: 'table', total: 4, used: 2, left: 2 });
  assert.deepEqual(dp.diningPlanBalance(p, dining)[0], { kind: 'table', total: 12, used: 12, left: 0 });
});
