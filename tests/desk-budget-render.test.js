const test = require('node:test');
const assert = require('node:assert/strict');
const r = require('../js/budget/desk-budget-render.js');
const dm = require('../js/budget/desk-budget-model.js');

const rows = [
  { key: 'hotels', name: 'Hotels', amount: 1560 }, { key: 'dining', name: 'Dining', amount: 138 },
];

test('the rail: trip total, per person, and one button per item with aria-current on the selected one', () => {
  const html = r.dbRailHtml({ total: 4244, perPerson: 2122, travelers: 2, rows, current: 'dining' });
  assert.match(html, /TRIP TOTAL<\/span><b data-rail="total">\$4,244</);
  assert.match(html, /data-rail="per">\$2,122 per person · 2 guests</);
  assert.equal((html.match(/<button /g) || []).length, 3, "two items and Who's going");
  assert.match(html, /class="db-nav db-who" data-act="db-item" data-item="guests">Who's going<b data-rail="amt-guests">2 guests</);
  assert.match(r.dbRailHtml({ total: 0, perPerson: 0, travelers: 3, rows, current: 'guests' }), /data-item="guests" aria-current="true"/);
  assert.equal((html.match(/aria-current="true"/g) || []).length, 1);
  assert.match(html, /data-item="dining" aria-current="true">Dining<b data-rail="amt-dining">\$138</);
  assert.match(html, /<ul class="db-list"><li>/);
  assert.match(r.dbRailHtml({ total: 0, perPerson: 0, travelers: 1, rows, current: 'hotels' }), /1 guest</);
});

const res = (over = {}) => ({
  id: 5, name: '1900 <Park> Fare', sub: 'Grand Floridian · Dinner · 6:00 PM', deskSub: '6:00 PM · Dinner · Grand Floridian', time: '6:00 PM', mealPark: 'Dinner · Grand Floridian', guests: '',
  amount: 138, credits: null, party: '2 adults × $69', characters: true, ap: null, chars: null,
  edit: { restaurantId: 'r1', meal: 'Dinner', date: '2026-12-24T18:00', adults: 2, children: 0, cost: 69, childCost: 44 }, ...over,
});
const restaurants = [{ id: 'r1', name: '1900 Park Fare', location: 'Grand Floridian' }, { id: 'r2', name: "'Ohana", location: 'Polynesian' }];
const MEALS = ['Breakfast', 'Lunch', 'Dinner'];

test('a collapsed card is the compact two lines only: no form, no Remove, a toggle button that says it is closed', () => {
  const html = r.dbReservationHtml(res(), restaurants, MEALS);
  assert.doesNotMatch(html, /data-field=|dining-remove|Done|db-grid/);
  assert.doesNotMatch(html, /is-open/);
  assert.match(html, /<button type="button" class="pb-chev" data-act="db-res-toggle" data-id="5" aria-expanded="false" aria-label="1900 &lt;Park&gt; Fare details">/);
  const l1 = html.match(/<div class="pb-res-l1">(.*?)<\/div>/)[1];
  const l2 = html.match(/<div class="pb-res-l2">(.*?)<\/div><\/div>/)[1];
  assert.match(l1, /^<b class="pb-res-name">1900 &lt;Park&gt; <span class="pb-nowrap">Fare<svg class="pb-char" role="img" aria-label="Character dining"/);
  assert.match(l1, /<b class="pb-res-amt" data-live="res-5">\$138<\/b>$/);
  assert.ok(!l1.includes('<button') && !l1.includes('Dinner'), 'line 1 is only the name, the mark and the price');
  assert.match(l2, /^<small>6:00 PM · Dinner · Grand Floridian<\/small>/);
  assert.ok(l2.endsWith('</button>'), 'the toggle ends line 2');
  assert.ok(!html.includes('pb-badge') && !html.includes('Reservation'), 'no badges');
});

test('line 2 reads time, meal · park, guests (only when set), then the Annual Pass icon and the minis, then the chevron', () => {
  const chars = { names: 'Mickey', faces: [{ name: 'Mickey', src: 'icons/characters/mickey.png' }], lead: 'Meet', note: 'n' };
  const html = r.dbReservationHtml(res({ guests: '3 guests', ap: { label: 'Annual Pass: 10% off', terms: '' }, chars }), restaurants, MEALS);
  const l2 = html.match(/<div class="pb-res-l2">(.*?)<\/div><\/div>/)[1];
  assert.match(l2, /^<small>6:00 PM · Dinner · Grand Floridian · 3 guests<\/small><details class="pb-ap">.*<details class="cd-compact">.*<button type="button" class="pb-chev"/);
  assert.ok(!html.includes('cd-row') && !html.includes('cd-names'), 'no separate faces row');
});

test('the price slot: dollars, or the credits a plan pays with ("8 table credits" here)', () => {
  assert.match(r.dbReservationHtml(res({ credits: { n: 8, kind: 'table' } }), restaurants, MEALS), /data-live="res-5">8 table credits<\/b>/);
  assert.match(r.dbReservationHtml(res({ credits: { n: 1, kind: 'quick' } }), restaurants, MEALS), /data-live="res-5">1 quick credit<\/b>/);
  assert.match(r.dbReservationHtml(res({ credits: { n: 8, kind: 'table' } }), restaurants, MEALS), /<b class="pb-res-amt is-credits" data-live="res-5">/, 'credits get the smaller style');
  assert.match(r.dbReservationHtml(res(), restaurants, MEALS), /<b class="pb-res-amt" data-live="res-5">\$/, 'dollars keep the price style');
});

test('an open card keeps the two-line header and shows every field inline, Done and Remove, each naming its reservation', () => {
  const html = r.dbReservationHtml(res(), restaurants, MEALS, true);
  for (const field of ['restaurant', 'meal', 'date', 'adults', 'children', 'cost', 'child-cost']) assert.match(html, new RegExp(`data-field="${field}" data-id="5"`));
  assert.match(html, /<section class="db-res is-open">/);
  assert.match(html, /<option value="r1" selected>1900 Park Fare<\/option>/); // no location in the dropdown
  assert.match(html, /<option value="Dinner" selected>Dinner<\/option>/);
  assert.match(html, /type="datetime-local" data-field="date" data-id="5" value="2026-12-24T18:00"/);
  assert.match(html, /data-live="res-5">\$138</);
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /<button type="button" class="db-done" data-act="db-res-toggle" data-id="5">Done<\/button>/);
  assert.match(html, /<span class="pb-times" data-live="times-5"><\/span><button type="button" class="pb-chev"/, 'no link: an empty slot before the chevron');
  const linked = r.dbReservationHtml(res({ checkTimes: 'https://x.test/a/2/2026-12-24/' }), restaurants, MEALS, true);
  assert.match(linked, /<div class="pb-res-l2"><small>6:00 PM · Dinner · Grand Floridian<\/small><span class="pb-times" data-live="times-5"><a class="pb-times-pill" href="https:\/\/x.test\/a\/2\/2026-12-24\/"[^>]*><svg[^]*?<\/svg>Check times<\/a><\/span><button type="button" class="pb-chev"/, 'header line 2: the pill, then the chevron');
  assert.equal((linked.match(/pb-times-pill/g) || []).length, 1, 'not in the form too');
  assert.doesNotMatch(r.dbReservationHtml(res({ checkTimes: 'https://x.test/' }), restaurants, MEALS), /Check times/, 'not on the collapsed card');
  const withMenu = r.dbReservationHtml(res({ menu: 'https://x.test/menus/' }), restaurants, MEALS, true);
  assert.match(withMenu, /data-live="times-5"><a class="pb-times-pill" href="https:\/\/x.test\/menus\/"[^>]*>Menu<\/a><\/span><button type="button" class="pb-chev"/, 'the Menu pill, without a times link too');
  assert.match(html, /data-act="dining-remove" data-id="5"/);
  assert.match(html, /<small>6:00 PM · Dinner · Grand Floridian<\/small>/, 'the header line 2 is the time-first line');
  assert.ok(html.includes('1900 &lt;Park&gt; <span'), 'text is escaped');
});

test('the name keeps the last word and the mark together, escaped; no mark, no wrapper', () => {
  assert.equal(r.dbReservationHtml(res({ name: 'Garden Grill', characters: false }), restaurants, MEALS).includes('pb-nowrap'), false);
  assert.match(r.dbReservationHtml(res({ name: 'Chef Mickey&' }), restaurants, MEALS), /<span class="pb-nowrap">Mickey&amp;<svg/);
  assert.match(r.dbReservationHtml(res({ name: 'Akershus' }), restaurants, MEALS), /<b class="pb-res-name"><span class="pb-nowrap">Akershus<svg/);
});

test('dbNextOpen: one card open at a time; a click on the open card closes it; a new reservation opens expanded', () => {
  assert.equal(dm.dbNextOpen(null, 5), 5);
  assert.equal(dm.dbNextOpen(5, 7), 7, 'opening another closes the first');
  assert.equal(dm.dbNextOpen(5, 5), null, 'the same card again closes it');
  assert.equal(dm.dbNextOpen(5, 9, true), 9, 'added: open whatever was open');
  assert.equal(dm.dbNextOpen(9, 9, true), 9, 'added: never toggles shut');
});

const addView = (over = {}) => ({
  heading: 'FRI, DEC 25', filter: { query: 'chef', meal: 'Dinner', characters: true, kinds: ['sit', 'quick'], prices: [] }, meals: ['Breakfast', 'Lunch', 'Dinner'],
  party: '2 adults, 1 child', results: [{ id: 'r9', name: "Chef Mickey's", sub: 'Contemporary · $69 adult', estimate: 138 }], loaded: true, count: 136, shown: 3, pills: [],
  filtersOpen: false, filters: { filter: { kinds: ['sit', 'quick'], prices: [] }, kindCounts: { sit: 1, quick: 2, bars: 3 }, resorts: [], trip: {}, shown: 3 }, ...over,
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
  assert.match(html, /data-act="filters-open"/);
  assert.match(html, /3 places · Priced for 2 adults, 1 child/);
  const open = r.dbAddHtml(addView({ filtersOpen: true }));
  assert.match(open, /^<section class="db-add db-filters" aria-label="Add a meal on FRI, DEC 25"><div class="df-head">/, 'the Filters view in place of the search');
  assert.match(open, />Show 3 places<\/button><\/section>$/);
});

const CHROME = { chrome: { tabs: [{ id: 'res', label: 'Reservations · 2' }, { id: 'plan', label: 'Dining plan' }], tab: 'res', chips: [] }, plan: null };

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
  assert.ok(!/data-act="close"/.test(html), 'the Close is the dialog\'s static .db-x, not part of the editor');
  const closed = r.dbDiningHtml({ head, ...CHROME, days, other: [], adding: { open: false, date: '', html: '' } });
  assert.ok(!/db-add"/.test(closed) && !/Other dates/.test(closed));
});

test('the rail shows the Annual Pass logo for a Tickets row that asks for it', () => {
  const html = r.dbRailHtml({ total: 0, perPerson: 0, travelers: 2, rows: [{ key: 'tickets', name: 'Tickets', amount: 0, logo: true }], current: 'tickets' });
  assert.match(html, /data-rail="amt-tickets"><img src="icons\/annual-pass.png" class="ap-logo" alt="Annual Pass"><\/b>/);
});

test('the dialog has exactly one Close, its own static button (index.html), not one per editor', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  const dialog = /<section class="desk-budget"[^>]*>([\s\S]*?)<\/section>/.exec(html)[1];
  assert.equal((dialog.match(/data-act="close"/g) || []).length, 1);
  assert.match(dialog, /<button type="button" class="db-x" data-act="close" aria-label="Close budget editor">/);
});
