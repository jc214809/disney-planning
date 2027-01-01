const test = require('node:test');
const assert = require('node:assert/strict');
const r = require('../js/budget/phone-budget-render.js');

const head = (over = {}) => ({ title: 'Hotels', amount: 1560, math: '4 nights × $390', ...over });
const head0 = () => ({ title: 'Tickets', amount: 600, math: '4 park days · 1 park a day · 2 adults' });

test('the overview has the bar (with its text alternative) and one tile button per item', () => {
  const html = r.pbOverviewHtml({
    rows: [{ key: 'hotels', name: 'Hotels', sub: 'Yacht <Club>', amount: 1560 }, { key: 'dining', name: 'Dining', sub: 'None added', amount: 0 }],
    bar: [{ key: 'hotels', flex: 156000 }], barLabel: 'Hotels 100%',
  });
  assert.match(html, /role="img" aria-label="Hotels 100%"/);
  assert.match(html, /<span class="pb-seg" data-key="hotels" style="flex:156000">/);
  assert.equal((html.match(/class="pb-tile"/g) || []).length, 2);
  assert.match(html, /data-act="open" data-item="hotels"/);
  assert.match(html, /<b>\$1,560<\/b>/);
  assert.ok(html.includes('Yacht &lt;Club&gt;'), 'text is escaped');
  assert.ok(!/pb-who/.test(html), "no Who's going row unless given");
  const who = r.pbOverviewHtml({ rows: [], bar: [], barLabel: '', guests: '3 guests' });
  assert.match(who, /class="pb-who" data-act="open" data-item="guests"><span>Who's going<\/span><b>3 guests<\/b>/);
});

test('every editor has a Back button, a heading to focus and live amount/math', () => {
  const html = r.pbTicketsHtml({ head: head({ title: 'Tickets' }), annualPass: false, price: 150, parkDays: PARK_DAYS });
  assert.match(html, /^<div class="pb-editor" data-screen="tickets"><div class="pb-backbar"><button type="button" class="pb-back" data-act="back">.*Budget<\/button><\/div><header class="pb-head">/, 'Back in its own (sticky) bar, before the header');
  assert.equal((html.match(/data-act="back"/g) || []).length, 1, 'one Back');
  assert.match(html, /<h1 class="pb-title" tabindex="-1">Tickets<\/h1>/);
  assert.match(html, /data-live="amount">\$1,560</);
  assert.match(html, /data-live="math">4 nights/);
});

test('hotels: a card per stay with wired fields, the overlap warning, and the nights block', () => {
  const html = r.pbHotelsHtml({
    head: head(), coverage: { nights: [{ label: 'TUE 22', count: 1 }, { label: 'WED 23', count: 3 }], text: '1 night counted twice', tone: 'overlap' },
    hotels: [{ id: 7, checkIn: '2026-12-22', checkOut: '2026-12-26', min: '2026-12-22', max: '2026-12-26', rateMode: 'total', rateValue: 1560, overlap: true, tier: 'deluxe', custom: false, name: '', earlyEntry: false, resortOptionsHtml: '<option>X</option>' }],
  });
  assert.match(html, /data-field="resort" data-id="7"/);
  assert.match(html, /data-field="checkin" data-id="7" value="2026-12-22" min="2026-12-22" max="2026-12-26"/);
  assert.match(html, /data-act="hotel-mode" data-value="total" data-id="7" aria-pressed="true"/);
  assert.match(html, /data-act="hotel-mode" data-value="night" data-id="7" aria-pressed="false"/);
  assert.match(html, /<div class="pb-rate"><span class="pb-money">[^]*data-field="rate" data-id="7"[^]*<\/span><div class="pb-seg-ctl" role="group" aria-label="Rate is">/, 'the amount, then Per night | Whole stay on its right');
  assert.match(html, /aria-label="Rate for the whole stay"/);
  assert.match(html, /role="alert">This stay overlaps/);
  assert.match(html, /Disney resort: Early Entry shows on Plan/);
  assert.doesNotMatch(html, /data-field="hotel-name"|data-field="hotel-early"/, 'a listed resort has no name box');
  assert.match(html, /data-act="hotel-remove" data-id="7"/);
  assert.match(html, /data-act="hotel-add"/);
  assert.match(html, /data-tone="overlap">1 night counted twice/);
  assert.match(html, /data-count="2"/, 'three stays on a night show as an overlap');
});

test('hotels: a saved stay is a read-only card with Edit; the open form has Done, off until the stay is complete', () => {
  const stay = over => ({ id: 5, checkIn: '', checkOut: '', min: '', max: '', rateMode: 'night', rateValue: 0, overlap: false, tier: '', custom: false, resortOptionsHtml: '', complete: false, card: null, ...over });
  const html = hotel => r.pbHotelsHtml({ head: head(), coverage: { nights: [], text: '', tone: 'ok' }, hotels: [hotel] });
  const card = { name: 'Inn <One>', nights: 1, dates: 'Tue, Dec 22 – Wed, Dec 23', rate: '$612 a night', total: '$612' };
  const saved = html(stay({ card, complete: true, tier: 'deluxe', overlap: true }));
  assert.match(saved, /<b>1<\/b><span>night<\/span>/);
  assert.match(saved, /Inn &lt;One&gt;<\/b><b class="pb-stay-total">\$612<\/b>/);
  assert.match(saved, /data-act="hotel-edit" data-id="5" aria-label="Edit Inn &lt;One&gt;"/);
  assert.match(saved, /Early Entry<\/span>/);
  assert.match(saved, /role="alert">This stay overlaps/);
  assert.doesNotMatch(saved, /data-field=|data-act="hotel-remove"/, 'nothing to type into; Remove stays in the form');
  const noRate = html(stay({ card: { ...card, rate: '', total: '' }, complete: true }));
  assert.match(noRate, /No rate yet/);
  assert.doesNotMatch(noRate, /a night|Early Entry/);
  assert.match(html(stay({})), /data-act="hotel-done" data-id="5" disabled>Done/);
  assert.match(html(stay({ complete: true })), /data-act="hotel-done" data-id="5">Done/);
});

test('hotels: "Other hotel…" shows the typed name (escaped) and the Early Entry box; the note follows the box', () => {
  const stay = over => ({ id: 3, checkIn: '', checkOut: '', min: '', max: '', rateMode: 'night', rateValue: 0, overlap: false, custom: true, resortOptionsHtml: '', ...over });
  const cov = { nights: [], text: '', tone: 'ok' };
  const on = r.pbHotelsHtml({ head: head(), coverage: cov, hotels: [stay({ name: 'Joe\'s <b>"Inn"</b>', earlyEntry: true, tier: 'early' })] });
  assert.match(on, /data-field="hotel-name" data-id="3" value="Joe&#39;s &lt;b&gt;&quot;Inn&quot;&lt;\/b&gt;"/);
  assert.doesNotMatch(on, /<b>"Inn"/);
  assert.match(on, /data-field="hotel-early" data-id="3" checked/);
  assert.match(on, /<div class="pb-note">Early Entry shows on Plan<\/div>/);
  const off = r.pbHotelsHtml({ head: head(), coverage: cov, hotels: [stay({ name: '', earlyEntry: false, tier: '' })] });
  assert.match(off, /data-field="hotel-early" data-id="3">/);
  assert.doesNotMatch(off, /Early Entry shows on Plan/);
});

test('tickets: Annual Pass disables the price (the park days stay editable)', () => {
  const on = r.pbTicketsHtml({ head: head(), annualPass: true, price: 0, parkDays: PARK_DAYS });
  assert.match(on, /data-field="annual-pass" checked/);
  assert.match(on, /data-field="ticket-price" disabled/);
  assert.match(on, /data-act="park-day"/);
});

const PARK_DAYS = { days: [
  { date: '2026-12-22', weekday: 'TUE', number: 22, label: 'Tue, Dec 22', on: true },
  { date: '2026-12-23', weekday: 'WED', number: 23, label: 'Wed, Dec 23', on: false },
], text: '1 of 2 trip days' };

test('tickets: a pressed button per park day, the count, and the child price only with children', () => {
  const none = r.pbTicketsHtml({ head: head(), annualPass: false, price: 150, childPrice: 0, hasChildren: false, parkDays: PARK_DAYS });
  assert.match(none, /data-act="park-day" data-date="2026-12-22" aria-pressed="true" aria-label="Tue, Dec 22">TUE<b>22<\/b>/);
  assert.match(none, /data-act="park-day" data-date="2026-12-23" aria-pressed="false"/);
  assert.match(none, /data-live="park-days">1 of 2 trip days</);
  assert.ok(!/ticket-child-price/.test(none));
  assert.match(none, /Price per guest per day/);
  const kids = r.pbTicketsHtml({ head: head(), annualPass: false, price: 150, childPrice: 120, hasChildren: true, parkDays: PARK_DAYS });
  assert.match(kids, /value="120" aria-label="Price per child per day" data-field="ticket-child-price"/);
  assert.match(kids, /Price per adult per day/);
  const empty = r.pbTicketsHtml({ head: head(), annualPass: false, price: 150, parkDays: { days: [], text: '0 of 0 trip days' } });
  assert.ok(!/park-day"/.test(empty) && /Pick the trip dates/.test(empty));
});

test('flights: mode buttons, the fare label follows the mode, seats link to the guests editor, time fields', () => {
  const html = r.pbFlightsHtml({ head: head({ title: 'Flights' }), mode: 'total', fare: 840, travelers: 2, arriveAt: '2026-12-22T10:30', departAt: '' });
  assert.match(html, /data-act="flights-mode" data-value="total"\s+aria-pressed="true"/);
  assert.match(html, /Fare for the whole party/);
  assert.match(html, /data-act="open" data-item="guests"><span>Seats<\/span><span class="pb-link-val" data-live="seats">2 · from Who's going/);
  assert.match(html, /data-field="arrive" value="2026-12-22T10:30"/);
});

test('money boxes keep cents: two decimals when there are cents, whole dollars stay whole, cents are allowed', () => {
  const fare = (value) => r.pbFlightsHtml({ head: head({ title: 'Flights' }), mode: 'total', fare: value, travelers: 2, arriveAt: '', departAt: '' });
  assert.match(fare(412.5), /value="412\.50"[^>]*data-field="fare"/);
  assert.match(fare(412.05), /value="412\.05"/);
  assert.match(fare(840), /value="840"[^>]*data-field="fare"/);
  assert.match(fare(0), /value=""[^>]*data-field="fare"/);
  assert.match(fare(840), /step="0\.01"[^>]*data-field="fare"/);
  assert.match(r.prMoneyIn('data-field="x"', '99.9', 'X'), /value="99\.90"/);
});

test('Lightning Lane lists picks by day with a link to Plan, and says so when nothing is loaded or picked', () => {
  const days = [{ date: '2026-12-22', heading: 'Tue, Dec 22', total: 88, items: [{ kind: 'multi', title: 'MK', detail: 'Multi Pass · 2 riders × $26', amount: 52 }, { kind: 'single', title: 'TRON', detail: 'Single Pass · 2 riders × $18', amount: 36 }] }];
  const html = r.pbLlHtml({ head: head({ title: 'Lightning Lane' }), groups: { loaded: true, days, idle: 'Thu 24 – Sat 26' } });
  assert.match(html, /Tue, Dec 22<span>\$88<\/span>/);
  assert.match(html, /Single Pass · 2 riders × \$18/);
  assert.match(html, /<div class="pb-li is-first"><img class="pb-li-logo" src="icons\/ll-multi-source\.png" alt=""><span>MK<small>Multi Pass · 2 riders × \$26<\/small>/);
  assert.match(html, /<img class="pb-li-logo" src="icons\/ll-single-source\.png" alt=""><span>TRON<small>Single Pass/);
  assert.match(html, /Thu 24 – Sat 26<span>\$0<\/span>/);
  assert.match(html, /data-act="go-plan"/);
  assert.match(r.pbLlHtml({ head: head(), groups: { loaded: false, days: [], idle: '' } }), /load with your trip dates/);
  assert.match(r.pbLlHtml({ head: head(), groups: { loaded: true, days: [], idle: '' } }), /No Lightning Lane picks yet/);
});

test('dining: a heading with + Add per day, Nothing booked, reservation cards with Edit, other dates', () => {
  const item = { id: 3, name: 'Chef <Mickey>', sub: 'Contemporary · Dinner', amount: 138, party: '2 adults × $69', badges: [], characters: true, chosen: true };
  const html = r.pbDiningHtml({ head: head({ title: 'Dining' }), chrome: { tabs: [{ id: 'res', label: 'Reservations' }, { id: 'plan', label: 'Dining plan' }], tab: 'res', chips: [] }, plan: null, groups: { days: [{ date: '2026-12-23', heading: 'Wed, Dec 23', items: [] }, { date: '2026-12-24', heading: 'Thu, Dec 24', items: [item] }], other: [item] } });
  assert.match(html, /data-act="dining-add" data-date="2026-12-23" aria-label="Add a meal on Wed, Dec 23"/);
  assert.match(html, /Nothing booked/);
  assert.match(html, /data-act="dining-edit" data-id="3"/);
  assert.match(html, /Chef <span class="pb-nowrap">&lt;Mickey&gt;<svg class="pb-char" role="img" aria-label="Character dining"/);
  assert.ok(!html.includes('>Characters<'));
  assert.match(html, /Other dates/);
  assert.ok(html.includes('Chef &lt;Mickey&gt;'));
});

const res = { id: 5, restaurantId: 'a', meal: 'Dinner', date: '2026-12-24T18:00', adults: 2, children: 0, costPerPerson: 69, childCostPerPerson: 40 };

test('dining edit: every field names its reservation, the restaurant list marks the chosen one, Back goes to Dining', () => {
  const html = r.pbDiningEditHtml({
    head: head({ title: 'Chef Mickey\'s' }), res, restaurants: [{ id: 'a', name: 'Chef Mickey\'s', location: 'Contemporary' }, { id: 'b', name: 'Cape May', location: 'Beach Club' }],
    meals: ['Breakfast', 'Lunch', 'Dinner'], subtotal: 138, party: '2 adults × $69 + 2 children × $40', note: 'Buffet', min: '2026-12-22T00:00', max: '2026-12-26T23:59',
  });
  for (const f of ['restaurant', 'meal', 'date', 'adults', 'children', 'cost', 'child-cost']) assert.match(html, new RegExp(`data-field="${f}" data-id="5"`));
  assert.match(html, /<option value="a" selected>/);
  assert.match(html, /<option value="Dinner" selected>/);
  assert.match(html, /data-live="subtotal">\$138</);
  assert.match(html, /data-live="party">2 adults × \$69 \+ 2 children × \$40</);
  assert.match(html, /data-act="dining-remove" data-id="5"/);
  assert.match(html, /<\/svg>Dining<\/button>/);
  assert.doesNotMatch(html, /pb-times|pb-math-row/, 'no times in the head: no pill row');
  const link = 'https://disneyworld.disney.go.com/dine-res/restaurant/chef-mickeys/2/2026-12-24/';
  const edit = times => r.pbDiningEditHtml({ head: head({ title: 'x', math: 'Contemporary · Dinner · 6:00 PM', times }), res, restaurants: [], meals: ['Dinner'], subtotal: 0, party: '', note: '', min: '', max: '' });
  const withLink = edit({ id: 5, url: link });
  assert.match(withLink, /<div class="pb-math-row"><span class="pb-math" data-live="math">Contemporary · Dinner · 6:00 PM<\/span><span class="pb-times" data-live="times-5"><a class="pb-times-pill" /, 'the pill ends header line 2');
  assert.ok(withLink.includes(`href="${link}" target="_blank" rel="noopener" aria-label="Check times on Disney's booking page (opens a new tab)"><svg`));
  assert.match(withLink, /<\/svg>Times<\/a><\/span><\/div>/, 'the phone says "Times"');
  assert.equal((withLink.match(/pb-times-pill/g) || []).length, 1, 'only in the header, not the form');
  assert.match(edit({ id: 5, url: '' }), /<span class="pb-times" data-live="times-5"><\/span>/, 'no link yet: an empty live slot, so a date picked later fills it');
  const menu = 'https://disneyworld.disney.go.com/dining/contemporary-resort/chef-mickeys/menus/';
  assert.match(edit({ id: 5, url: link, menu }), new RegExp(`data-live="times-5"><a class="pb-times-pill" href="${menu}" target="_blank" rel="noopener"[^>]*>Menu</a><a [^]*Times</a></span>`), 'Menu, then Times');
  assert.match(edit({ id: 5, url: '', menu }), />Menu<\/a><\/span>/, 'a place without reservations still links its menu');
});

const addView = (over = {}) => ({
  heading: 'FRI, DEC 25', filter: { query: 'che', meal: 'Dinner', characters: true, kinds: ['sit', 'quick'], area: 'resorts', resort: 'Beach Club', prices: [] },
  meals: ['Breakfast', 'Lunch', 'Dinner'], party: '2 adults, 1 child', results: [{ id: 'a', name: 'Chef', sub: 'x', estimate: 138 }], loaded: true, count: 136, shown: 12,
  pills: [{ key: 'resort', label: 'Beach Club' }], filtersOpen: false,
  filters: { filter: { kinds: ['sit', 'quick'], area: 'resorts', resort: 'Beach Club', prices: [] }, kindCounts: { sit: 101, quick: 59, bars: 121 }, resorts: ['Beach Club', 'Polynesian'], trip: {}, shown: 12 },
  ...over,
});

test('dining add sheet: search, meal chips (one pressed), Characters chip, Filters button, pills, count and priced-for line, results', () => {
  const html = r.pbDiningAddHtml(addView());
  assert.match(html, /placeholder="Search 136 restaurants"[^>]*value="che"/);
  assert.match(html, /data-act="add-meal" data-value="Dinner" aria-pressed="true"/);
  assert.match(html, /data-act="add-meal" data-value="Lunch" aria-pressed="false"/);
  assert.match(html, /data-act="add-chars" data-value="characters" aria-pressed="true" aria-label="Character dining" title="Character dining"><svg class="pb-char pb-char-chip" aria-hidden="true"/); // the Mickey mark, labelled on the button
  assert.match(html, /data-act="add-chars"[^]*<\/button><button type="button" class="pb-chip df-open is-set" data-act="filters-open" aria-label="Filters, 1 set">/, 'Filters ends the chip row');
  assert.match(html, /<span class="df-count" aria-hidden="true">1<\/span>/);
  assert.match(html, /<div class="df-pills"><button type="button" class="df-pill" data-act="filter-clear" data-value="resort" aria-label="Remove filter: Beach Club">Beach Club/);
  assert.match(html, /<span data-live="shown">12 places · Priced for 2 adults, 1 child<\/span>/);
  assert.doesNotMatch(html, /add-where|df-title/, 'no Where select; the Filters view is closed');
  assert.match(html, /data-act="dining-pick" data-id="a"/);
  assert.match(html, /data-act="add-close" aria-label="Close"/);
  assert.match(r.pbDiningResultsHtml([], true), /No restaurants match/);
  assert.match(r.pbDiningResultsHtml([], false), /could not be loaded/);
  const plain = r.pbDiningAddHtml(addView({ pills: [] }));
  assert.match(plain, /data-act="filters-open" aria-label="Filters"><svg/, 'no count or pills with nothing set');
  assert.doesNotMatch(plain, /df-count|df-pills/);
  const open = r.pbDiningAddHtml(addView({ filtersOpen: true }));
  assert.match(open, /^<div class="pb-sheet-grab" aria-hidden="true"><\/div><div class="df-head">/, 'the Filters view replaces the search');
  assert.doesNotMatch(open, /add-query/);
});

test('restaurant dropdown: lounges, snacks and bars without reservations last, in their own group', () => {
  const list = [{ id: 'bar', name: 'Pool Bar', type: 'Lounge' }, { id: 'cafe', name: 'Cafe', type: 'Quick Service' }, { id: 'oga', name: 'Oga', type: 'Lounge', reservations: true }];
  assert.equal(r.prRestaurantOptions(list, 'bar'),
    '<option value="cafe">Cafe</option><option value="oga">Oga</option><optgroup label="Lounges, snacks &amp; bars"><option value="bar" selected>Pool Bar</option></optgroup>');
  assert.equal(r.prRestaurantOptions(list.slice(1), ''), '<option value="cafe">Cafe</option><option value="oga">Oga</option>', 'no empty group');
});

test('cruise: fields for ship, dates, nights and the three amounts, the live total and Remove', () => {
  const html = r.pbCruiseHtml({
    head: head({ title: 'Cruise', amount: 2950 }), c: { sailDate: '2026-09-07', nights: 3, cabinCost: 2400, portFees: 350, onboard: 200 }, shipOptionsHtml: '<option selected>Disney Wish</option>',
  });
  for (const f of ['cruise-ship', 'cruise-sail', 'cruise-nights', 'cruise-cabin', 'cruise-fees', 'cruise-onboard']) assert.match(html, new RegExp(`data-field="${f}"`));
  assert.match(html, /data-live="cruise-total">\$2,950</);
  assert.match(html, /data-act="cruise-remove"/);
});

test('a head with back === null is the desktop editor: a dialog heading, no Back and no Close (the dialog has its own), same live pieces and body', () => {
  const html = r.pbTicketsHtml({ head: head({ title: 'Tickets', back: null }), annualPass: false, price: 150, parkDays: PARK_DAYS });
  assert.ok(!/data-act="back"/.test(html));
  assert.ok(!/pb-backbar/.test(html), 'no Back bar on desktop');
  assert.ok(!/data-act="close"/.test(html), 'the Close is the dialog\'s static .db-x, not part of each editor');
  assert.match(html, /<h2 class="pb-title" tabindex="-1">Tickets<\/h2>/);
  assert.match(html, /data-live="amount">\$1,560</);
  assert.match(html, /data-live="math">4 nights/);
  assert.match(html, /<\/span><\/div><span class="pb-math" data-live="math">/, 'two lines: the math line comes after the title row (title, amount)');
  assert.match(html, /data-field="ticket-price"/);
});

test("Who's going: a stepper per age (disabled at the limits), no amount in the header, and the used-by list", () => {
  const rows = [
    { field: 'ages10plus', label: 'Ages 10+', sub: 'Adult prices everywhere', count: 1, canLess: false, canMore: true },
    { field: 'under3', label: 'Under 3', sub: 'Free: <x>', count: 2, canLess: true, canMore: true },
  ];
  const html = r.pbGuestsHtml({ head: head({ title: "Who's going", amount: null, math: 'Set once' }), rows, uses: [['Flights', '× 3 seats']] });
  assert.match(html, /data-screen="guests"/);
  assert.ok(!/class="pb-amount"/.test(html), 'no amount');
  assert.match(html, /data-act="guest-step" data-field="ages10plus" data-dir="-1" aria-label="Fewer Ages 10\+" disabled>/);
  assert.match(html, /data-act="guest-step" data-field="ages10plus" data-dir="1" aria-label="More Ages 10\+">/);
  assert.match(html, /<output>2<\/output>/);
  assert.ok(html.includes('Free: &lt;x&gt;'), 'text is escaped');
  assert.match(html, /Used by[\s\S]*Flights<\/span><b>× 3 seats</);
});

// ── Events & extras ───────────────────────────────────────────────────────────
const SUGGESTION = { date: '2026-12-22', kicker: 'TUE DEC 22 · MAGIC KINGDOM', name: 'Party <b>', price: '$243.89 adult · $233.24 child', amount: 487.78 };

test('the Events & extras editor lists suggestions with "Add $X", saved events and custom extras with their fields', () => {
  const html = r.pbExtrasHtml({
    head: head({ title: 'Events & extras', amount: 100, math: '1 event · 1 extra' }), party: '2 adults', suggestions: [SUGGESTION],
    groups: {
      events: [{ id: 4, kind: 'event', name: 'Jollywood', date: '2026-12-23', amount: 423.88 }],
      custom: [{ id: 5, kind: 'custom', name: 'Spa', amount: 90.5 }],
    },
  });
  assert.match(html, /data-screen="extras"/);
  assert.ok(html.includes('ON YOUR DATES · NOT ADDED'));
  assert.match(html, /data-act="extra-suggest" data-date="2026-12-22" data-name="Party &lt;b&gt;">Add \$487.78</);
  assert.equal((html.match(/data-act="extra-suggest"/g) || []).length, 1, 'one Add button per suggestion');
  assert.ok(html.includes('2 adults'));
  assert.match(html, /data-field="extra-name" data-id="4" value="Jollywood"/);
  assert.match(html, /data-field="extra-date" data-id="4" value="2026-12-23"/);
  assert.match(html, /value="423.88"[^>]*data-field="extra-amount" data-id="4"/);
  assert.match(html, /data-field="extra-name" data-id="5" value="Spa"/);
  assert.match(html, /data-field="extra-date" data-id="5" value=""/);
  assert.equal((html.match(/data-act="extra-remove"/g) || []).length, 2);
  assert.match(html, /data-act="extra-add-custom">\+ Add your own extra</);
  assert.ok(!html.includes('<b>Party <b>'), 'text is escaped');
});

test('with nothing to show the editor says so and still offers "Add your own extra"', () => {
  const html = r.pbExtrasHtml({ head: head({ title: 'Events & extras', amount: 0, math: 'Nothing added yet' }), party: '2 adults', suggestions: [], groups: { events: [], custom: [] } });
  assert.ok(html.includes('pb-empty-card'));
  assert.match(html, /data-act="extra-add-custom"/);
});

test('Events & extras offers "Scan a receipt"; its status is a live region with escaped text', () => {
  const html = receipt => r.pbExtrasHtml({ head: head({ title: 'Events & extras', amount: 0, math: '' }), party: '', suggestions: [], groups: { events: [], custom: [] }, receipt });
  assert.match(html({ text: '' }), /data-act="receipt-scan">.*Scan a receipt<\/button><div role="status" data-live="receipt"><\/div>/);
  assert.match(html({ text: 'At <b>', error: true }), /<p class="pb-scan-msg is-error">At &lt;b&gt;<\/p>/);
});

test('a scanned receipt: "N items" opens the list; discounts are last and not counted; names only says why; other extras have no list', () => {
  const html = items => r.pbExtrasHtml({ head: head({ title: 'Events & extras', amount: 0, math: '' }), party: '', suggestions: [], groups: { events: [], custom: [{ id: 1, kind: 'custom', name: 'Shop', amount: 9, items }] } });
  const priced = html([{ name: 'AP', qty: 2, amount: -4 }, { name: 'Mug <b>', qty: 2, amount: 39.98 }]);
  assert.match(priced, /<details class="pb-items"><summary>2 items<\/summary><ul><li><span>2 × Mug &lt;b&gt;<\/span><b>\$39\.98<\/b><\/li><li><span>AP<\/span><b>−\$4\.00<\/b><\/li><\/ul><\/details>/);
  assert.match(html([{ name: 'Mug', qty: 1 }]), /1 item<\/summary><ul><li><span>Mug<\/span><\/li><\/ul><small>Prices are left out/);
  assert.doesNotMatch(html(undefined), /pb-items/);
});

test('Annual Pass: the overview tile shows the logo for the amount; the editor header shows "$0" with the logo as a badge beside the title', () => {
  const tile = r.pbOverviewHtml({ rows: [{ key: 'tickets', name: 'Tickets', amount: 0, sub: 'Annual Pass', logo: true }], bar: [], barLabel: '', guests: '' });
  assert.match(tile, /<b><img src="icons\/annual-pass.png" class="ap-logo" alt="Annual Pass"><\/b>/);
  const apHead = { title: 'Tickets', amount: 0, math: 'x', logo: true };
  const head = r.pbTicketsHtml({ head: apHead, annualPass: true, price: 0, childPrice: 0, hasChildren: false, parkDays: { days: [], text: '' } });
  assert.match(head, /Tickets<\/h1><span class="pb-title-badge"><img src="icons\/annual-pass.png" class="ap-logo" alt="Annual Pass"><\/span><span class="pb-amount" data-live="amount">\$0<\/span>/);
  const desk = r.pbTicketsHtml({ head: { ...apHead, back: null }, annualPass: true, price: 0, childPrice: 0, hasChildren: false, parkDays: { days: [], text: '' } });
  assert.match(desk, /Tickets<\/h2><span class="pb-title-badge"><img [^>]+><\/span><span class="pb-amount" data-live="amount">\$0<\/span><\/div>/);
  assert.doesNotMatch(r.pbTicketsHtml({ head: head0(), annualPass: false, price: 150, parkDays: PARK_DAYS }), /pb-title-badge/);
});

test('tickets: Park Hopper is the price card\'s first row; an Annual Pass shows it on, locked and "Included"', () => {
  const off = r.pbTicketsHtml({ head: head0(), annualPass: false, parkHopper: false, price: 150, parkDays: PARK_DAYS });
  assert.match(off, /<section class="pb-card"><label class="pb-row pb-hopper"><span class="pb-row-text"><b>Park Hopper<\/b><small>Visit more than one park a day<\/small><\/span><input type="checkbox" role="switch" data-field="park-hopper"><\/label><label class="pb-field">/);
  const on = r.pbTicketsHtml({ head: head0(), annualPass: false, parkHopper: true, price: 181, parkDays: PARK_DAYS });
  assert.match(on, /data-field="park-hopper" checked>/);
  assert.match(on, /Price per guest per day/, 'the labels stay the same: the boxes take the Park Hopper price');
  const ap = r.pbTicketsHtml({ head: head0(), annualPass: true, parkHopper: false, price: 0, parkDays: PARK_DAYS });
  assert.match(ap, /class="pb-row pb-hopper is-locked">.*Included with your Annual Pass.*data-field="park-hopper" checked disabled>/);
});

test('Annual Pass discount: the icon opens a note with the discount and its terms (a <details> on a card, hover-only spans in a search result)', () => {
  const ap = { label: 'Annual Pass: 10% off', terms: 'Lunch <only>.' };
  assert.equal(r.prApHtml(null), '');
  const card = r.prApHtml(ap);
  assert.match(card, /^<details class="pb-ap"><summary aria-label="Annual Pass: 10% off"><img class="pb-ap-icon" src="icons\/annual-pass.png" alt=""/);
  assert.match(card, /<span class="pb-ap-note"><b>Annual Pass: 10% off<\/b> Lunch &lt;only&gt;.<\/span><\/summary><\/details>$/);
  const inButton = r.prApHtml(ap, true);
  assert.doesNotMatch(inButton, /<details|<summary|<button/, 'a search result is a <button>: nothing interactive inside it');
  assert.match(inButton, /^<span class="pb-ap" role="img" aria-label="Annual Pass: 10% off">/);
  const item = { id: 3, name: 'Hollywood & Vine', sub: 'Hollywood Studios · Dinner', amount: 138, party: '2 adults × $69', badges: ['Reservation'], ap, chosen: true };
  const view = { head: head({ title: 'Dining' }), chrome: { tabs: [{ id: 'res', label: 'Reservations' }], tab: 'res', chips: [] }, plan: null, groups: { days: [{ date: '2026-12-24', heading: 'Thu, Dec 24', items: [item] }], other: [] } };
  assert.match(r.pbDiningHtml(view), /<div class="pb-res-l2"><small><\/small><details class="pb-ap">/, 'the icon sits on line 2');
  assert.match(r.pbDiningResultsHtml([{ id: 'a', name: 'X', sub: 'Y', estimate: 10, badges: [], ap }], true), /<small>Y<span class="pb-ap" role="img"/);
});

test('the phone compact card: two lines, a Delete button behind it, the short name, "8 credits", guests only when set, a chevron that opens the edit screen, none of the old parts', () => {
  const item = { id: 3, name: 'Story Book Dining at Artist Point with Snow White', shortName: 'Story Book Dining', characters: true, time: '6:00 PM', mealPark: 'Dinner · Wilderness Lodge', guests: '3 guests',
    amount: 0, credits: { n: 8, kind: 'table' }, party: 'Cash value $276', sub: 'x', badges: ['Reservation'], warnings: ['w'], ap: null, chars: null };
  const html = r.prReservationHtml(item);
  assert.match(html, /^<div class="pb-swipe"><section class="pb-card pb-res" data-act="dining-edit" data-id="3">/);
  assert.match(html, /<\/section><button type="button" class="pb-swipe-del" data-id="3" aria-label="Delete Story Book Dining at Artist Point with Snow White">Delete<\/button><\/div>$/,
    'swipe to delete: the Delete button sits after the card, with no data-act (phone-budget.js leaves it to swipe-delete.js)');
  assert.match(html, /<b class="pb-res-name">Story Book <span class="pb-nowrap">Dining<svg class="pb-char"/);
  assert.ok(!html.match(/<div class="pb-res-l1">.*?<\/div>/)[0].includes('Artist Point'), 'the short name only on line 1');
  assert.match(html, /<b class="pb-res-amt is-credits">8 credits<\/b>/);
  assert.match(html, /<small>6:00 PM · Dinner · Wilderness Lodge · 3 guests<\/small>/);
  assert.match(html, /<button type="button" class="pb-chev" data-act="dining-edit" data-id="3" aria-label="Edit Story Book Dining at Artist Point with Snow White">/);
  assert.ok(!/pb-badge|pb-edit|pb-res-foot|Cash value|Reservation/.test(html), 'no badges, Edit button, party line');
  const plain = r.prReservationHtml({ ...item, shortName: '', credits: null, amount: 138, guests: '' });
  assert.match(plain, /Story Book Dining at Artist Point with Snow <span class="pb-nowrap">White<svg/, 'no short name: the full name, mark glued to the last word');
  assert.match(plain, /<b class="pb-res-amt">\$138<\/b>/);
  assert.match(plain, /<small>6:00 PM · Dinner · Wilderness Lodge<\/small>/);
  assert.equal(r.prResAmountText({ credits: { n: 1, kind: 'snack' } }, true), '1 credit');
  assert.equal(r.prResAmountText({ credits: { n: 2, kind: 'snack' } }, false), '2 snack credits');
});

test('Lightning Lane header: a tile per pass with its logo, label and amount, no "Picked on Plan", text when nothing is picked', () => {
  const passes = [{ kind: 'multi', label: 'Multi', amount: 140 }, { kind: 'single', label: 'Single', amount: 200 }, { kind: 'premier', label: 'Premier', amount: 1240 }];
  const html = r.pbLlHtml({ head: head({ title: 'Lightning Lane', amount: 1580, math: 'Multi Pass $140 · Single Pass $200 · Premier Pass $1,240', passes }), groups: { loaded: true, days: [], idle: '' } });
  assert.match(html, /<span class="pb-math pb-passes" data-live="math">/);
  assert.match(html, /<span class="pb-pass is-multi"><img src="icons\/ll-multi-source\.png" alt=""><span class="pb-pass-text"><span class="pb-pass-lab">Multi<\/span><b>\$140<\/b><\/span><\/span>/);
  assert.match(html, /is-single"><img src="icons\/ll-single-source\.png" alt=""><span class="pb-pass-text"><span class="pb-pass-lab">Single<\/span><b>\$200<\/b>/);
  assert.match(html, /is-premier"><img src="icons\/ll-premier-source\.png" alt=""><span class="pb-pass-text"><span class="pb-pass-lab">Premier<\/span><b>\$1,240<\/b>/);
  assert.doesNotMatch(html, /Picked on Plan/);

  const none = r.pbLlHtml({ head: head({ title: 'Lightning Lane', amount: 0, math: 'Nothing picked yet', passes: [] }), groups: { loaded: true, days: [], idle: '' } });
  assert.match(none, /data-live="math">Nothing picked yet<\/span>/);
  assert.doesNotMatch(none, /pb-pass /);
  assert.match(r.pbLlHtml({ head: head(), groups: { loaded: true, days: [], idle: '' } }), /<span class="pb-math" data-live="math">4 nights × \$390<\/span>/); // other editors: plain text
});
