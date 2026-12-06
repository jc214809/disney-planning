const test = require('node:test');
const assert = require('node:assert/strict');
const r = require('../js/budget/desk-budget-render.js');

const rows = [
  { key: 'hotels', name: 'Hotels', amount: 1560, off: false }, { key: 'dining', name: 'Dining', amount: 138, off: false }, { key: 'cruise', name: 'Cruise', amount: 0, off: true },
];

test('the rail: trip total, per person, and one button per item with aria-current on the selected one', () => {
  const html = r.dbRailHtml({ total: 4244, perPerson: 2122, travelers: 2, rows, current: 'dining' });
  assert.match(html, /TRIP TOTAL<\/span><b data-rail="total">\$4,244</);
  assert.match(html, /data-rail="per">\$2,122 per person · 2 guests</);
  assert.equal((html.match(/<button /g) || []).length, 4, "three items and Who's going");
  assert.match(html, /class="db-nav db-who" data-act="db-item" data-item="guests">Who's going<b data-rail="amt-guests">2 guests</);
  assert.match(r.dbRailHtml({ total: 0, perPerson: 0, travelers: 3, rows, current: 'guests' }), /data-item="guests" aria-current="true"/);
  assert.equal((html.match(/aria-current="true"/g) || []).length, 1);
  assert.match(html, /data-item="dining" aria-current="true">Dining<b data-rail="amt-dining">\$138</);
  assert.match(html, /class="db-nav is-off" data-act="db-item" data-item="cruise">Cruise<b data-rail="amt-cruise">off</);
  assert.match(html, /<ul class="db-list"><li>/);
  assert.match(r.dbRailHtml({ total: 0, perPerson: 0, travelers: 1, rows, current: 'hotels' }), /1 guest</);
});

test('the Cruise off panel offers to add it and has the dialog header', () => {
  const html = r.dbCruiseOffHtml();
  assert.match(html, /data-act="cruise-add"/);
  assert.match(html, /<h2 class="pb-title"/);
  assert.match(html, /data-act="close"/);
});

const res = (over = {}) => ({
  id: 5, name: '1900 <Park> Fare', sub: 'Grand Floridian · Dinner · 6:00 PM', amount: 138, party: '2 adults × $69', badges: ['Reservation'], characters: true,
  edit: { restaurantId: 'r1', meal: 'Dinner', date: '2026-12-24T18:00', adults: 2, children: 0, cost: 69, childCost: 44 }, ...over,
});
const restaurants = [{ id: 'r1', name: '1900 Park Fare', location: 'Grand Floridian' }, { id: 'r2', name: "'Ohana", location: 'Polynesian' }];

test('a reservation has every field inline, each naming its reservation, the same names the phone editor uses', () => {
  const html = r.dbReservationHtml(res(), restaurants, ['Breakfast', 'Lunch', 'Dinner']);
  for (const field of ['restaurant', 'meal', 'date', 'adults', 'children', 'cost', 'child-cost']) assert.match(html, new RegExp(`data-field="${field}" data-id="5"`));
  assert.match(html, /<option value="r1" selected>1900 Park Fare — Grand Floridian<\/option>/);
  assert.match(html, /<option value="Dinner" selected>Dinner<\/option>/);
  assert.match(html, /type="datetime-local" data-field="date" data-id="5" value="2026-12-24T18:00"/);
  assert.match(html, /data-live="res-5">\$138</);
  assert.match(html, /data-act="dining-remove" data-id="5"/);
  assert.ok(html.includes('1900 &lt;Park&gt; Fare'), 'text is escaped');
  assert.match(html, /class="pb-badge">Reservation</);
  assert.match(html, /&lt;Park&gt; Fare<svg class="pb-char" role="img" aria-label="Character dining"/); // the icon right after the name, no Characters chip
  assert.ok(!html.includes('>Characters<'));
});

const addView = (over = {}) => ({
  heading: 'FRI, DEC 25', filter: { query: 'chef', meal: 'Dinner', characters: true, where: '' }, meals: ['Breakfast', 'Lunch', 'Dinner'], locations: ['EPCOT'],
  adults: '2 adults', results: [{ id: 'r9', name: "Chef Mickey's", sub: 'Contemporary · $69 adult', estimate: 138 }], loaded: true, count: 136, ...over,
});

test('the add panel searches inline: labelled, chips with one meal pressed, Characters, results that pick, and Cancel', () => {
  const html = r.dbAddHtml(addView());
  assert.match(html, /aria-label="Add a meal on FRI, DEC 25"/);
  assert.match(html, /data-field="add-query" placeholder="Search 136 restaurants" aria-label="Search restaurants" value="chef"/);
  assert.match(html, /data-act="add-meal" data-value="Dinner" aria-pressed="true"/);
  assert.match(html, /data-act="add-meal" data-value="Lunch" aria-pressed="false"/);
  assert.match(html, /data-act="add-chars" data-value="characters" aria-pressed="true" aria-label="Character dining" title="Character dining"><svg class="pb-char pb-char-chip" aria-hidden="true"/); // the Mickey mark, labelled on the button
  assert.match(html, /data-act="dining-pick" data-id="r9"/);
  assert.match(html, /data-act="add-close"/);
  assert.match(r.dbAddHtml(addView({ results: [] })), /No restaurants match/);
});

const CHROME = { tab: 'res', chrome: { tabs: [{ id: 'res', label: 'Reservations · 2' }, { id: 'plan', label: 'Dining plan' }], tab: 'res', chips: [] }, plan: null };

test('dining: a heading row per day with + Add, Nothing booked, the open add panel under its day, other dates', () => {
  const head = { title: 'Dining', amount: 138, math: '1 reservation', back: null };
  const days = [{ date: '2026-12-23', heading: 'Wed, Dec 23', items: [] }, { date: '2026-12-24', heading: 'Thu, Dec 24', items: ['<section class="db-res">R</section>'] }];
  const html = r.dbDiningHtml({ head, ...CHROME, days, other: ['<section class="db-res">O</section>'], adding: { open: true, date: '2026-12-23', html: '<section class="db-add">A</section>' } });
  assert.equal((html.match(/data-act="dining-add"/g) || []).length, 2);
  assert.match(html, /data-act="dining-add" data-date="2026-12-23" aria-expanded="true" aria-label="Add a meal on Wed, Dec 23"/);
  assert.match(html, /data-date="2026-12-24" aria-expanded="false"/);
  assert.match(html, /Nothing booked/);
  assert.ok(html.indexOf('db-add">A') > html.indexOf('Wed, Dec 23') && html.indexOf('db-add">A') < html.indexOf('Thu, Dec 24'));
  assert.match(html, /Other dates<\/b><\/div><section class="db-res">O/);
  assert.match(html, /data-act="close"/);
  const closed = r.dbDiningHtml({ head, ...CHROME, days, other: [], adding: { open: false, date: '', html: '' } });
  assert.ok(!/db-add"/.test(closed) && !/Other dates/.test(closed));
});

test('the rail shows the Annual Pass logo for a Tickets row that asks for it', () => {
  const html = r.dbRailHtml({ total: 0, perPerson: 0, travelers: 2, rows: [{ key: 'tickets', name: 'Tickets', amount: 0, logo: true, off: false }], current: 'tickets' });
  assert.match(html, /data-rail="amt-tickets"><img src="icons\/annual-pass.png" class="ap-logo" alt="Annual Pass"><\/b>/);
});
