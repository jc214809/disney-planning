const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/budget/desk-budget-model.js');

const lines = [
  { key: 'hotels', name: 'Hotels', amount: 1560 }, { key: 'tickets', name: 'Tickets', amount: 1500 }, { key: 'flights', name: 'Flights', amount: 840 },
  { key: 'll', name: 'Lightning Lane', amount: 142 }, { key: 'dining', name: 'Dining', amount: 138 }, { key: 'transport', name: 'Getting around', amount: 64 },
  { key: 'extras', name: 'Events & extras', amount: 488 },
];

test('the rail lists every item in order and leaves Cruise out until it is on the trip', () => {
  const rows = m.dbRailRows(lines);
  assert.deepEqual(rows.map(r => r.key), ['hotels', 'tickets', 'flights', 'll', 'dining', 'transport', 'extras']);
  assert.equal(rows[0].amount, 1560);
  assert.equal(rows[5].amount, 64);
  assert.equal(rows[6].amount, 488);
});

test('a trip with a cruise shows it last in the rail with its amount', () => {
  const rows = m.dbRailRows([...lines, { key: 'cruise', name: 'Cruise', amount: 2950 }]);
  assert.deepEqual(rows[7], { key: 'cruise', name: 'Cruise', amount: 2950, logo: false });
});

test('the editor moves off Cruise once the trip has no cruise; other items stay', () => {
  assert.equal(m.dbShownItem('cruise', false), m.DB_ITEMS[0]);
  assert.equal(m.dbShownItem('cruise', true), 'cruise');
  assert.equal(m.dbShownItem('dining', false), 'dining');
});

test('cost-bar targets open their item; an unknown or empty target (the total, the header button) opens the first', () => {
  assert.equal(m.dbItemForTarget('b-hotel'), 'hotels');
  assert.equal(m.dbItemForTarget('bs-dining'), 'dining');
  assert.equal(m.dbItemForTarget('bs-dining-plan'), m.DB_ITEMS[0], 'the plan has no item of its own any more');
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
