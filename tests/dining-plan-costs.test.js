// The dining plan's pure arithmetic (budget-costs.js): plan cost, credits bought / used / left, plan-paid reservations leaving the Dining line.
const test = require('node:test');
const assert = require('node:assert/strict');
const dp = require('../js/budget/budget-costs.js');

const plan = (over = {}) => ({ id: 1, label: 'Room 1', type: 'standard', adults: 2, children: 1, nights: 4, adultPerNight: 60, childPerNight: 20, ...over });
const meal = (over = {}) => ({ id: 1, adults: 2, children: 0, costPerPerson: 50, childCostPerPerson: 0, ...over });
const noLl = { riders: new Map(), included: new Map(), plannerData: null };

test('a plan costs nights x (adults x adult price + children x child price); the line sums every plan', () => {
  assert.equal(dp.diningPlanCost(plan()), 4 * (2 * 60 + 20));
  assert.equal(dp.diningPlanCost(plan({ children: 0 })), 480);
  assert.equal(dp.diningPlanCost(plan({ adultPerNight: 0, childPerNight: 0 })), 0, 'prices left blank cost nothing');
  assert.equal(dp.diningPlansCost([plan(), plan({ id: 2, type: 'quick', adults: 1, children: 0, nights: 2, adultPerNight: 30 })]), 560 + 60);
  assert.equal(dp.diningPlansCost(undefined), 0);
});

test('credits per person per night: Quick-Service = 2 quick + 1 snack, standard = 1 table + 1 quick + 1 snack; x party x nights', () => {
  assert.deepEqual(dp.diningPlanCredits(plan()), { table: 12, quick: 12, snack: 12 });
  assert.deepEqual(dp.diningPlanCredits(plan({ type: 'quick', adults: 2, children: 0, nights: 3 })), { table: 0, quick: 12, snack: 6 });
  assert.deepEqual(dp.diningPlanCredits(plan({ nights: 0 })), { table: 0, quick: 0, snack: 0 });
});

test('a reservation uses its party x 1 credit of its kind (2 table credits each for a signature meal), and only while its plan exists', () => {
  const plans = [plan()];
  assert.equal(dp.reservationCredits({ ...meal(), credit: 'table' }), 2);
  assert.equal(dp.reservationCredits({ ...meal({ children: 1 }), credit: 'quick' }), 3);
  assert.equal(dp.reservationCredits({ ...meal(), credit: 'table', twoCredits: true }), 4);
  assert.equal(dp.reservationCredits({ ...meal(), credit: 'snack', twoCredits: true }), 2, 'the 2-credit rule is for table credits only');
  assert.equal(dp.reservationCredits({ adults: undefined, partySize: 3, credit: 'table' }), 3, 'an older reservation with partySize');
  assert.equal(dp.isPlanPaid({ ...meal(), planId: 1, credit: 'table' }, plans), true);
  assert.equal(dp.isPlanPaid({ ...meal(), planId: 9, credit: 'table' }, plans), false, 'plan gone');
  assert.equal(dp.isPlanPaid({ ...meal(), planId: 1 }, plans), false, 'no credit kind');
  assert.equal(dp.isPlanPaid(meal(), plans), false);
});

test('the Dining line leaves out plan-paid reservations; the plan line covers them', () => {
  const plans = [plan()];
  const dining = [meal({ id: 1 }), meal({ id: 2, planId: 1, credit: 'table' }), meal({ id: 3, planId: 7, credit: 'table' })];
  assert.equal(dp.diningCost(dining), 300, 'no plans passed: everything is cash');
  assert.equal(dp.diningCost(dining, plans), 200, 'reservation 2 is plan-paid; 3 names a missing plan and stays cash');
  assert.equal(dp.diningCashCost(dining[1], plans), 0);
  const budget = { travelers: 3, hotels: [], flights: 0, flightsMode: 'person', otherTransport: 0, ticketPerPersonPerDay: 0, annualPass: false, cruise: { enabled: false }, dining, diningPlans: plans };
  const costs = dp.computeCosts(budget, 0, noLl);
  assert.equal(costs.dining, 200);
  assert.equal(costs.diningPlan, 560);
  assert.equal(costs.total, 760, 'the total includes the plan and the cash dining');
  assert.equal(dp.computeCosts({ ...budget, diningPlans: undefined }, 0, noLl).diningPlan, 0, 'a budget without plans');
});

test('diningPlanBalance: total, used and left per kind, per plan; over-use goes negative', () => {
  const plans = [plan({ children: 0, nights: 2 }), plan({ id: 2, label: 'Room 2', type: 'quick', adults: 1, children: 0, nights: 2 })];
  const dining = [
    meal({ id: 1, planId: 1, credit: 'table' }), meal({ id: 2, planId: 1, credit: 'table', twoCredits: true }), meal({ id: 3, planId: 1, credit: 'quick' }),
    meal({ id: 4, planId: 2, credit: 'table' }), meal({ id: 5 }),
  ];
  assert.deepEqual(dp.diningPlanBalance(plans[0], dining, plans), [
    { kind: 'table', total: 4, used: 6, left: -2 }, { kind: 'quick', total: 4, used: 2, left: 2 }, { kind: 'snack', total: 4, used: 0, left: 4 },
  ]);
  assert.deepEqual(dp.diningPlanBalance(plans[1], dining, plans)[0], { kind: 'table', total: 0, used: 2, left: -2 }, 'a quick plan has no table credits');
});

test('normalizeDiningPlans cleans a saved list: bad entries dropped, known type, whole counts, unique ids, hotel link only when set', () => {
  const out = dp.normalizeDiningPlans([plan({ hotelId: 3 }), null, 'x', plan({ type: 'weird', adults: 99, children: -2, nights: 2.7, adultPerNight: -5, label: 'x'.repeat(100) }), { id: 1 }]);
  assert.equal(out.length, 3);
  assert.equal(out[0].hotelId, 3);
  assert.equal(out[1].type, 'quick');
  assert.equal(out[1].adults, dp.DINING_PLAN_PEOPLE_MAX);
  assert.equal(out[1].children, 0);
  assert.equal(out[1].nights, 2);
  assert.equal(out[1].adultPerNight, 0);
  assert.equal(out[1].label.length, dp.PLAN_LABEL_MAX);
  assert.ok(!('hotelId' in out[1]));
  assert.equal(new Set(out.map(p => p.id)).size, 3, 'every id unique');
  assert.deepEqual(dp.normalizeDiningPlans(undefined), []);
  assert.deepEqual(dp.normalizeDiningPlans(dp.normalizeDiningPlans([plan()])), [plan()], 'normalising twice changes nothing');
});

test('defaultCreditKind: quick-service and snack places use their own credit, everything else a table-service credit', () => {
  assert.equal(dp.defaultCreditKind({ type: 'Quick Service' }), 'quick');
  assert.equal(dp.defaultCreditKind({ type: 'Snack' }), 'snack');
  assert.equal(dp.defaultCreditKind({ type: 'Buffet' }), 'table');
  assert.equal(dp.defaultCreditKind(null), 'table');
});
