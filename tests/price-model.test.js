const test = require('node:test');
const assert = require('node:assert/strict');
const { priceByDay, cheapestByRide, rideHint, cheapestLlDay, pbdMoney } = require('../js/planner/price-model.js');
const { processParkSchedules } = require('../js/planner/planner-data.js');

const DATES = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'];

// Dec 22-26 built through the real schedule processor. `prices[date]` = the Dwarfs amount in cents (0: no price, null: sold out).
function build(prices, { multi = {}, closed = [], parks = ['Magic Kingdom'] } = {}) {
  const results = {};
  for (const name of parks) {
    const schedule = DATES.filter(d => !(name === 'Magic Kingdom' && closed.includes(d))).map(date => {
      const purchases = [];
      const amount = prices[date];
      if (name === 'Magic Kingdom') {
        purchases.push({ name: 'Lightning Lane for Seven Dwarfs', type: 'ATTRACTION', available: amount !== null, price: amount ? { amount, formatted: `$${amount / 100}` } : {} });
        purchases.push({ name: 'Lightning Lane for TRON', type: 'ATTRACTION', available: true, price: { amount: date === '2026-12-25' ? 1900 : 2000, formatted: '$20' } });
      }
      if (multi[date]) purchases.push({ name: 'Lightning Lane Multi Pass', type: 'PACKAGE', available: true, price: { amount: multi[date], formatted: `$${multi[date] / 100}` } });
      return { date, type: 'OPERATING', openingTime: `${date}T09:00:00-05:00`, closingTime: `${date}T21:00:00-05:00`, purchases };
    });
    processParkSchedules(results, { name }, [{ schedule }], '2026-12-22', '2026-12-26');
  }
  return results;
}

const PRICES = { '2026-12-22': 1700, '2026-12-23': 1800, '2026-12-24': 1900, '2026-12-25': 1500, '2026-12-26': 1600 };
const ride = { kind: 'ride', park: 'Magic Kingdom', name: 'Seven Dwarfs' };
const NOTES = { '2026-12-24': 'Christmas Eve', '2026-12-25': 'Christmas Day' };
const ctx = (over = {}) => ({ travelers: 2, riders: new Map(), included: new Map(), viewing: '2026-12-22', noteFor: d => NOTES[d] || '', ...over });

test('one row per trip day with the price, the cheapest day marked and the bars scaled to the dearest', () => {
  const m = priceByDay(build(PRICES), ride, ctx());
  assert.deepEqual(m.rows.map(r => [r.short, r.price, r.cheapest, r.viewing, r.width]), [
    ['Tue 22', '$17', false, true, 89], ['Wed 23', '$18', false, false, 95], ['Thu 24', '$19', false, false, 100], ['Fri 25', '$15', true, false, 79], ['Sat 26', '$16', false, false, 84],
  ]);
  assert.deepEqual(m.rows.map(r => r.label), ['Viewing', '', 'Christmas Eve', 'Lowest', '']);
  assert.equal(m.title, 'Seven Dwarfs');
  assert.equal(m.eyebrow, 'LIGHTNING LANE SINGLE PASS · MAGIC KINGDOM');
});

test('the banner names the cheapest day, how much less it is than the viewed day, and the holiday', () => {
  const m = priceByDay(build(PRICES), ride, ctx());
  assert.deepEqual(m.banner, { tone: 'good', text: "Cheapest: Fri Dec 25, $15. $2 less than Tue. That's Christmas Day." });
  assert.equal(m.goDate, '2026-12-25');
  const here = priceByDay(build(PRICES), ride, ctx({ viewing: '2026-12-25' }));
  assert.equal(here.banner.text, "Cheapest: Fri Dec 25, $15. That's Christmas Day.");
  assert.equal(here.goDate, '');
});

test('tied cheapest days are all listed (and no single holiday is claimed)', () => {
  const m = priceByDay(build({ ...PRICES, '2026-12-26': 1500 }), ride, ctx());
  assert.equal(m.banner.text, 'Cheapest: Fri Dec 25 and Sat Dec 26, $15. $2 less than Tue.');
  assert.deepEqual(m.rows.filter(r => r.cheapest).map(r => r.date), ['2026-12-25', '2026-12-26']);
});

test('a price that is the same every day is not "cheapest" anywhere', () => {
  const flat = Object.fromEntries(DATES.map(d => [d, 1700]));
  const m = priceByDay(build(flat), ride, ctx());
  assert.equal(m.banner.text, 'Same price every day: $17.');
  assert.ok(m.rows.every(r => !r.cheapest));
  assert.equal(m.goDate, '');
});

test('days with no price, no hours or a sold-out ride are shown but never cheapest', () => {
  const m = priceByDay(build({ ...PRICES, '2026-12-23': 0, '2026-12-25': null }, { closed: ['2026-12-26'], parks: ['Magic Kingdom', 'EPCOT'] }), ride, ctx());
  assert.deepEqual(m.rows.map(r => [r.status, r.price, r.label]), [
    ['price', '$17', 'Viewing · Lowest'], ['none', '', 'No price yet'], ['price', '$19', 'Christmas Eve'], ['none', '', 'No price yet'], ['closed', '', 'Park closed'],
  ]);
  assert.match(m.banner.text, /^Cheapest: Tue Dec 22, \$17\./);
});

test('a sold-out day that still shows a price is marked Sold out and skipped for "cheapest"', () => {
  const data = build(PRICES);
  data['2026-12-25']['Magic Kingdom'].llsp[0].available = false;
  const m = priceByDay(data, ride, ctx());
  assert.equal(m.rows[3].label, 'Sold out');
  assert.equal(m.rows[3].cheapest, false);
  assert.equal(m.rows[4].cheapest, true);
});

test('fewer than two priced days is nothing to compare; no price at all says so', () => {
  const one = priceByDay(build({ '2026-12-22': 1700 }), ride, ctx());
  assert.deepEqual(one.banner, { tone: 'info', text: 'Not enough priced days to compare.' });
  const none = priceByDay(build({}), ride, ctx());
  assert.deepEqual(none.banner, { tone: 'info', text: 'No prices for these days yet.' });
  assert.deepEqual(priceByDay(null, ride, ctx()).rows, []);
});

test('picked riders show per day and the trip total adds riders x price across days', () => {
  const riders = new Map([['Seven Dwarfs|2026-12-25', 2], ['Seven Dwarfs|2026-12-22', 1], ['TRON|2026-12-22', 2]]);
  const m = priceByDay(build(PRICES), ride, ctx({ riders }));
  assert.deepEqual(m.rows.map(r => r.picked), [1, 0, 0, 2, 0]);
  assert.equal(m.total, 47); // 1 x $17 + 2 x $15; the TRON pick is another ride
  assert.equal(m.rows[0].key, 'Seven Dwarfs|2026-12-22');
});

test("the Multi Pass compares that park's Multi Pass and totals price x travelers for the days it is ticked", () => {
  const multi = { '2026-12-22': 2600, '2026-12-23': 2700, '2026-12-24': 2400, '2026-12-25': 2500, '2026-12-26': 2600 };
  const included = new Map([['Magic Kingdom|2026-12-24', true], ['Magic Kingdom|2026-12-23', false]]);
  const m = priceByDay(build(PRICES, { multi }), { kind: 'multi', park: 'Magic Kingdom' }, ctx({ included, travelers: 3 }));
  assert.equal(m.title, 'Multi Pass');
  assert.equal(m.eyebrow, 'LIGHTNING LANE MULTI PASS · MAGIC KINGDOM');
  assert.deepEqual(m.rows.map(r => r.picked), [false, false, true, false, false]);
  assert.equal(m.total, 72); // $24 x 3 guests
  assert.equal(m.banner.text, "Cheapest: Thu Dec 24, $24. $2 less than Tue. That's Christmas Eve.");
  assert.equal(m.rows[2].key, 'Magic Kingdom|2026-12-24');
});

test('last-seen prices are flagged for the dialog', () => {
  assert.equal(priceByDay(build(PRICES), ride, ctx({ lastSeen: true })).lastSeen, true);
  assert.equal(priceByDay(build(PRICES), ride, ctx()).lastSeen, false);
});

test('fractional prices keep their cents', () => {
  assert.equal(pbdMoney(17), '$17');
  assert.equal(pbdMoney(17.5), '$17.50');
});

test('cheapest-day hints: per ride, only when another day is cheaper; one leading day gets the card chip', () => {
  const cheap = cheapestByRide(build(PRICES, { parks: ['Magic Kingdom', 'EPCOT'] }));
  assert.deepEqual([...cheap.keys()].sort(), ['Magic Kingdom|Seven Dwarfs', 'Magic Kingdom|TRON']);
  assert.deepEqual(rideHint(cheap, 'Magic Kingdom', 'Seven Dwarfs', '2026-12-22'), { cheapest: false, text: 'Fri $15 cheapest' });
  assert.deepEqual(rideHint(cheap, 'Magic Kingdom', 'TRON', '2026-12-22'), { cheapest: false, text: 'Fri $19 cheapest' });
  assert.deepEqual(rideHint(cheap, 'Magic Kingdom', 'Seven Dwarfs', '2026-12-25'), { cheapest: true, text: '' });
  assert.deepEqual(rideHint(cheap, 'EPCOT', 'Nothing', '2026-12-22'), { cheapest: false, text: '' });
  assert.equal(cheapestLlDay(cheap), '2026-12-25');
});

test('no hints for a flat price, and no cheapest day when two days tie for the most wins', () => {
  const flat = Object.fromEntries(DATES.map(d => [d, 1700]));
  const data = build(flat);
  for (const rec of Object.values(data)) rec['Magic Kingdom'].llsp[1].priceAmount = 2000; // TRON flat too
  assert.equal(cheapestByRide(data).size, 0);
  assert.equal(cheapestLlDay(cheapestByRide(data)), '');
  const tie = new Map([['a', { amount: 1, dates: ['2026-12-22'] }], ['b', { amount: 1, dates: ['2026-12-23'] }]]);
  assert.equal(cheapestLlDay(tie), '');
});
