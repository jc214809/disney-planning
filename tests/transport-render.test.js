const test = require('node:test');
const assert = require('node:assert/strict');
const r = require('../js/budget/transport-render.js');
const { tmCards } = require('../js/budget/transport-model.js');
const { normalizeTransportItem } = require('../js/budget/budget-costs.js');

const GUESTS = { ages10plus: 2, ages3to9: 1, under3: 0 };
const head = { title: 'Getting around', amount: 0, math: 'Nothing added yet' };
const ROWS = [{ field: 'ages10plus', label: 'Ages 10+', price: 16, count: 2, perWay: 32 }, { field: 'under3', label: 'Under 3', price: 0, count: 0, perWay: 0 }];
const view = (items, open = null, suggestions = []) => ({ head, cards: tmCards(items.map((t, i) => normalizeTransportItem({ id: i + 1, ...t })), GUESTS, open), mearsRows: ROWS, suggestions });

test('empty: a note, a chip per kind to add one, and the free-transport note', () => {
  const html = r.txTransportHtml(view([]));
  assert.match(html, /Nothing added yet\. Add Mears/);
  for (const kind of ['mears', 'rideshare', 'rental', 'car', 'parking', 'other']) assert.match(html, new RegExp(`data-act="tx-add" data-value="${kind}"`));
  assert.match(html, /Disney buses, the Skyliner and the monorail are free/);
  assert.ok(!/For your car/.test(html), 'no suggestions heading without suggestions');
});

test('a closed card is two lines: name and live amount, then live math and the toggle (aria-expanded false); no fields', () => {
  const html = r.txTransportHtml(view([{ kind: 'rental', rate: 62, count: 3, amount: 20 }]));
  assert.match(html, /<b class="pb-res-name" data-live="tx-title-1">Rental car<\/b><b class="pb-res-amt" data-live="tx-amt-1">\$206<\/b>/);
  assert.match(html, /<small data-live="tx-math-1">\$62 a day × 3 days \+ \$20 gas<\/small>/);
  assert.match(html, /data-act="tx-toggle" data-id="1" aria-expanded="false"/);
  assert.ok(!/data-field="tx-|tx-remove/.test(html));
});

test('an open rental card: per day, days and gas fields with their values, Remove and Done', () => {
  const html = r.txTransportHtml(view([{ kind: 'rental', rate: 62.5, count: 3, amount: 20 }], 1));
  assert.match(html, /tx-card is-open/);
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /value="62\.50"[^>]*data-field="tx-rate" data-id="1"/);
  assert.match(html, /value="3"[^>]*data-field="tx-count" data-id="1"/);
  assert.match(html, /value="20"[^>]*data-field="tx-amount" data-id="1"/);
  assert.match(html, /data-act="tx-remove" data-id="1" aria-label="Remove Rental car"/);
  assert.match(html, /class="tx-done" data-act="tx-toggle" data-id="1">Done/);
});

test("an open Mears card: one way / round trip and Who's going's ages, read only, with a link to change them", () => {
  const html = r.txTransportHtml(view([{ kind: 'mears', ways: 1 }], 1));
  assert.match(html, /data-act="tx-ways" data-value="1" data-id="1" aria-pressed="true"/);
  assert.match(html, /Ages 10\+<small>\$16 \/ way<\/small><\/span><output class="pb-count">2<\/output><b>\$32</);
  assert.match(html, /data-act="open" data-item="guests"><span>Change who's going/);
  assert.ok(!/pb-step/.test(html), 'the ages are not edited here');
});

test('open parking, other, own car and Uber cards show their own fields; names are escaped', () => {
  const parking = r.txTransportHtml(view([{ kind: 'parking', name: '<Swan>', rate: 40, count: 3, unit: 'night' }], 1));
  assert.match(parking, /Parking · &lt;Swan&gt;/);
  assert.match(parking, /value="&lt;Swan&gt;" data-field="tx-name" data-id="1"/);
  assert.match(parking, /data-act="tx-unit" data-value="night" data-id="1" aria-pressed="true"/);
  assert.match(parking, /Price per night/);
  assert.match(parking, /Nights/);
  assert.match(r.txTransportHtml(view([{ kind: 'other', name: 'Taxi', amount: 25 }], 1)), /value="25"[^>]*data-field="tx-amount"/);
  assert.match(r.txTransportHtml(view([{ kind: 'car', amount: 40 }], 1)), /Gas and tolls/);
  const uber = r.txTransportHtml(view([{ kind: 'rideshare', rate: 59, count: 2 }], 1));
  assert.match(uber, /Price per ride/);
  assert.match(uber, /value="2"[^>]*data-field="tx-count"/);
});

test('parking suggestions: "Add $120", "Add" while the rate is unknown, "Free" with no button, and the Annual Pass note', () => {
  const suggestions = [
    { name: 'Swan Hotel', title: 'Parking · Swan Hotel', math: '3 nights × $40', amount: 120 },
    { name: 'Off-site hotel', title: 'Parking · Off-site hotel', math: "2 nights · add the hotel's rate", amount: null },
    { name: 'Theme parks', title: 'Parking · Theme parks', math: 'Free: your park days are from Disney hotels', amount: 0, free: true, note: 'Some Annual Passes include parking' },
  ];
  const html = r.txTransportHtml(view([{ kind: 'car' }], null, suggestions));
  assert.match(html, /For your car · not added/);
  assert.match(html, /data-act="tx-suggest" data-name="Swan Hotel">Add \$120</);
  assert.match(html, /data-act="tx-suggest" data-name="Off-site hotel">Add</);
  assert.ok(!/data-name="Theme parks"/.test(html), 'free: nothing to add');
  assert.match(html, /<span class="pb-badge">Free<\/span>/);
  assert.match(html, /Some Annual Passes include parking/);
});
