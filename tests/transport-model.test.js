const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/budget/transport-model.js');
const { normalizeTransportItem } = require('../js/budget/budget-costs.js');

const GUESTS = { ages10plus: 2, ages3to9: 1, under3: 0 };
const item = (fields, id = 1) => normalizeTransportItem({ id, ...fields });

// resortTier stand-in: the Disney resorts used here have a tier; "Off-site / Day Guest" and unknown names have none.
const TIERS = { 'Pop Century Resort': 'value', 'Swan Hotel': 'deluxe', 'Dolphin Hotel': 'deluxe', 'Swan Reserve': 'deluxe', 'Yacht Club Resort': 'deluxe' };
const tierOf = name => TIERS[name] || '';
const stay = (resort, checkIn, checkOut, extra = {}) => ({ resort, checkIn, checkOut, ...extra });
const DAYS = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'];
const suggest = (items, hotels, parkDates = DAYS, annualPass = false) => m.tmParkingSuggestions({ items, hotels, parkDates, tierOf, annualPass });

test('each card: its name and its math on one line, the amount from budget-costs, open only when it is the open id', () => {
  const items = [
    item({ kind: 'mears', ways: 1 }), item({ kind: 'rideshare', rate: 59, count: 1 }, 2), item({ kind: 'rental', rate: 62, count: 3, amount: 20 }, 3),
    item({ kind: 'car', amount: 40 }, 4), item({ kind: 'parking', name: 'Swan Hotel', rate: 40, count: 3, unit: 'night' }, 5), item({ kind: 'other', name: 'Taxi', amount: 25.5 }, 6),
  ];
  const cards = m.tmCards(items, GUESTS, 3);
  assert.deepEqual(cards.map(c => [c.title, c.math, c.cost]), [
    ['Mears Connect', 'One way · 2 adults, 1 child', 45],
    ['Uber / Lyft', '$59 a ride × 1 ride', 59],
    ['Rental car', '$62 a day × 3 days + $20 gas', 206],
    ['Own car', 'Gas and tolls', 40],
    ['Parking · Swan Hotel', '3 nights × $40', 120],
    ['Taxi', 'Taxi, tips, one-offs', 25.5],
  ]);
  assert.deepEqual(cards.map(c => c.open), [false, false, true, false, false, false]);
  assert.equal(cards[2].amount, 20, "the item's own amount (gas) is kept beside the cost");
});

test('card text edge cases: round trip, no gas, cents, unnamed parking and other', () => {
  assert.equal(m.tmMath(item({ kind: 'mears', ways: 2 }), { ages10plus: 1 }), 'Round trip · 1 adult');
  assert.equal(m.tmMath(item({ kind: 'rental', rate: 62.5, count: 1 }), GUESTS), '$62.50 a day × 1 day');
  assert.equal(m.tmMath(item({ kind: 'parking', rate: 35, count: 2 }), GUESTS), '2 days × $35');
  assert.equal(m.tmTitle(item({ kind: 'parking' })), 'Parking');
  assert.equal(m.tmTitle(item({ kind: 'other' })), 'Other');
  assert.equal(m.tmMoney(1240), '$1,240');
});

test('the header says how many items; the budget line names the first two', () => {
  assert.equal(m.tmHeaderMath([]), 'Nothing added yet');
  assert.equal(m.tmHeaderMath([item({ kind: 'car' })]), '1 item');
  assert.equal(m.tmSummary([]), 'Not added');
  assert.equal(m.tmSummary(null), 'Not added');
  assert.equal(m.tmSummary([item({ kind: 'mears' })]), 'Mears Connect');
});

test('a new item starts with sensible fields for its kind', () => {
  assert.deepEqual(m.tmNewItem('mears', 7), { kind: 'mears', ways: 2 });
  assert.deepEqual(m.tmNewItem('rideshare', 7), { kind: 'rideshare', count: 2 });
  assert.deepEqual(m.tmNewItem('rental', 7), { kind: 'rental', count: 7 }, 'the trip length');
  assert.deepEqual(m.tmNewItem('rental', 0), { kind: 'rental', count: 1 }, 'no trip dates yet');
  assert.deepEqual(m.tmNewItem('parking', 7), { kind: 'parking', count: 1, unit: 'day' });
  assert.deepEqual(m.tmNewItem('other', 7), { kind: 'other' });
});

test('no parking suggestions without a rental or own car', () => {
  assert.deepEqual(suggest([item({ kind: 'mears' }), item({ kind: 'rideshare' }, 2)], [stay('Swan Hotel', '2026-12-22', '2026-12-25')]), []);
});

test('with a car: the Swan / Dolphin stay at $40 a night; Disney resort stays and their park days are free', () => {
  const hotels = [stay('Pop Century Resort', '2026-12-21', '2026-12-23'), stay('Swan Hotel', '2026-12-23', '2026-12-26')];
  const out = suggest([item({ kind: 'rental', rate: 62, count: 5 })], hotels);
  assert.deepEqual(out.map(x => [x.title, x.math, x.amount]), [
    ['Parking · Swan Hotel', '3 nights × $40', 120],
    ['Parking · Theme parks', 'Free: your park days are from Disney hotels', 0],
  ]);
  assert.equal(out[1].free, true);
  assert.deepEqual([out[0].unit, out[0].count, out[0].rate], ['night', 3, 40], 'what Add writes');
});

test('with a car: off-site and typed-in stays ask for their rate; park days away from Disney hotels are $35 each', () => {
  const hotels = [stay('Off-site / Day Guest', '2026-12-21', '2026-12-23'), stay('Four Seasons', '2026-12-23', '2026-12-24', { custom: true }), stay('Yacht Club Resort', '2026-12-24', '2026-12-26')];
  const out = suggest([item({ kind: 'car' })], hotels);
  assert.deepEqual(out.map(x => [x.title, x.math, x.amount]), [
    ['Parking · Off-site hotel', "2 nights · add the hotel's rate", null],
    ['Parking · Four Seasons', "1 night · add the hotel's rate", null],
    ['Parking · Theme parks', '2 days × $35', 70],
  ], 'Dec 22 and 23 are off-site; Dec 24 (check-in day) and 25 are at the Yacht Club');
  assert.equal(out[2].note, '');
  assert.equal(suggest([item({ kind: 'car' })], hotels, DAYS, true)[2].note, 'Some Annual Passes include parking');
});

test('a typed-in hotel never counts as a Disney hotel for park parking, even with an Early Entry tick', () => {
  const out = suggest([item({ kind: 'car' })], [stay('Four Seasons', '2026-12-22', '2026-12-26', { custom: true, earlyEntry: true })]);
  assert.equal(out.find(x => x.name === 'Theme parks').amount, 4 * 35);
});

test('no stays at all: every park day pays; no park days: no theme park suggestion; a stay with no nights is skipped', () => {
  assert.deepEqual(suggest([item({ kind: 'car' })], []).map(x => x.amount), [140]);
  assert.deepEqual(suggest([item({ kind: 'car' })], [], []), []);
  assert.deepEqual(suggest([item({ kind: 'car' })], [stay('Swan Hotel', '2026-12-22', '')], []), []);
});

test('a suggestion already added (a parking item of the same name) is left out, and a name is suggested once', () => {
  const hotels = [stay('Swan Hotel', '2026-12-22', '2026-12-23'), stay('Swan Hotel', '2026-12-24', '2026-12-25')];
  const once = suggest([item({ kind: 'car' })], hotels, []);
  assert.deepEqual(once.map(x => x.name), ['Swan Hotel']);
  const added = [item({ kind: 'car' }), item({ kind: 'parking', name: 'Swan Hotel', rate: 40, count: 1, unit: 'night' }, 2)];
  assert.deepEqual(suggest(added, hotels, []), []);
  assert.deepEqual(suggest([...added, item({ kind: 'parking', name: 'Theme parks' }, 3)], hotels).map(x => x.name), []);
});
