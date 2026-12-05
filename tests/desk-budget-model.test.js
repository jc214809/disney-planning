const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/budget/desk-budget-model.js');

const lines = [
  { key: 'hotels', name: 'Hotels', amount: 1560 }, { key: 'tickets', name: 'Tickets', amount: 1500 }, { key: 'flights', name: 'Flights', amount: 840 },
  { key: 'll', name: 'Lightning Lane', amount: 142 }, { key: 'dining', name: 'Dining', amount: 138 }, { key: 'diningPlan', name: 'Dining plan', amount: 560 }, { key: 'transport', name: 'Getting around', amount: 64 },
  { key: 'extras', name: 'Events & extras', amount: 488 },
];

test('the rail lists every item in order, with Cruise marked off until it is on the trip', () => {
  const rows = m.dbRailRows(lines);
  assert.deepEqual(rows.map(r => r.key), ['hotels', 'tickets', 'flights', 'll', 'dining', 'diningPlan', 'transport', 'extras', 'cruise']);
  assert.deepEqual(rows[8], { key: 'cruise', name: 'Cruise', amount: 0, off: true });
  assert.equal(rows[0].amount, 1560);
  assert.equal(rows[5].amount, 560);
  assert.equal(rows[7].amount, 488);
  assert.ok(rows.slice(0, 8).every(r => !r.off));
});

test('a trip with a cruise shows its amount in the rail', () => {
  const rows = m.dbRailRows([...lines, { key: 'cruise', name: 'Cruise', amount: 2950 }]);
  assert.deepEqual(rows[8], { key: 'cruise', name: 'Cruise', amount: 2950, off: false });
});

test('cost-bar targets open their item; an unknown or empty target (the total, the header button) opens the first', () => {
  assert.equal(m.dbItemForTarget('b-hotel'), 'hotels');
  assert.equal(m.dbItemForTarget('bs-dining'), 'dining');
  assert.equal(m.dbItemForTarget('bs-dining-plan'), 'diningPlan');
  assert.equal(m.dbItemForTarget('b-cruise-cabin'), 'cruise');
  assert.equal(m.dbItemForTarget('b-transport'), 'transport');
  assert.equal(m.dbItemForTarget('b-extras'), 'extras');
  assert.equal(m.dbItemForTarget(''), 'hotels');
  assert.equal(m.dbItemForTarget('nope'), 'hotels');
});

test('dining groups keep the phone grouping and attach each reservation\'s editable fields', () => {
  const groups = {
    days: [{ date: '2026-12-24', heading: 'Thu, Dec 24', items: [{ id: 3, name: 'X' }] }, { date: '2026-12-25', heading: 'Fri, Dec 25', items: [] }],
    other: [{ id: 4, name: 'Y' }],
  };
  const dining = [
    { id: 3, restaurantId: 'r1', meal: 'Dinner', date: '2026-12-24T18:00', adults: 2, children: 1, costPerPerson: 69, childCostPerPerson: 44 },
    { id: 4, restaurantId: null, meal: '', date: '', partySize: 3 },
  ];
  const out = m.dbDiningGroups(groups, dining, v => (v ? `${v}!` : 'default'));
  assert.deepEqual(out.days[0].items[0].edit, { restaurantId: 'r1', meal: 'Dinner', date: '2026-12-24T18:00!', adults: 2, children: 1, cost: 69, childCost: 44 });
  assert.equal(out.days[0].items[0].name, 'X');
  assert.deepEqual(out.days[1].items, []);
  assert.deepEqual(out.other[0].edit, { restaurantId: '', meal: 'Dinner', date: 'default', adults: 3, children: 0, cost: 0, childCost: 0 });
});
