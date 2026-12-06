const test = require('node:test');
const assert = require('node:assert/strict');
const r = require('../js/planner/desk-render.js');

const card = (over = {}) => ({ date: '2026-12-22', weekday: 'TUE', label: 'Dec 22', chips: [{ name: 'Party <b>', kind: 'tk', price: '' }], more: 0, ll: { text: 'LL $52', tone: 'picked' }, selected: false, today: false, ...over });

test('day cards are buttons with aria-pressed; the selected one is pressed and today is aria-current; text is escaped', () => {
  const html = r.weekStripHtml([card({ selected: true, today: true }), card({ date: '2026-12-23' })], null);
  assert.equal((html.match(/<button type="button" class="dk-card"/g) || []).length, 2);
  assert.match(html, /data-date="2026-12-22" aria-pressed="true" aria-current="date"/);
  assert.match(html, /data-date="2026-12-23" aria-pressed="false">/);
  assert.ok(html.includes('Party &lt;b&gt;'));
  assert.ok(!html.includes('dk-page'));
});

test('a long trip gets paging buttons, disabled at the ends', () => {
  const first = r.weekStripHtml([card()], { canPrev: false, canNext: true });
  assert.match(first, /data-dir="-1" aria-label="Earlier days" disabled/);
  assert.ok(!/data-dir="1" aria-label="Later days" disabled/.test(first));
});

const park = (over = {}) => ({
  name: 'Magic Kingdom', slug: 'mk', hours: '9:00 AM – 9:00 PM', notes: [], premier: [], picks: false, hasLl: true,
  singles: [{ name: 'Seven Dwarfs', key: 'Seven Dwarfs|2026-12-22', price: '$17', available: true, riders: 1 }],
  multi: { key: 'Magic Kingdom|2026-12-22', date: '2026-12-22', price: '$26', available: true, included: true }, ...over,
});
const view = (over = {}) => ({ header: { heading: 'Tuesday, Dec 22', sub: 'Day 1 of 5' }, dayChips: [], parks: [{ park: park(), chips: [] }], travelers: 2, canPrevDay: false, canNextDay: true, ...over });

test('a park panel has hours, a stepper per Single Pass ride and the Multi Pass box wired to the shared keys', () => {
  const html = r.dayDetailHtml(view());
  assert.match(html, /aria-label="Magic Kingdom"/);
  assert.match(html, /9:00 AM – 9:00 PM/);
  assert.match(html, /data-act="riders" data-key="Seven Dwarfs\|2026-12-22" data-delta="1" aria-label="More riders for Seven Dwarfs"/);
  assert.match(html, /<output>1<\/output>/);
  assert.match(html, /data-act="multi" data-key="Magic Kingdom\|2026-12-22" data-date="2026-12-22" checked/);
  assert.match(html, /\$26 × 2/);
  assert.match(html, /data-slot="price-by-day"/);
});

test('the stepper stops at 0 and at the traveler count', () => {
  const at0 = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [{ name: 'A', key: 'A|d', price: '$1', available: true, riders: 0 }] }), chips: [] }] }));
  assert.match(at0, /data-delta="-1" aria-label="Fewer riders for A" disabled/);
  const atMax = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [{ name: 'A', key: 'A|d', price: '$1', available: true, riders: 2 }] }), chips: [] }] }));
  assert.match(atMax, /data-delta="1" aria-label="More riders for A" disabled/);
});

test('sold-out rides, parks without prices, Premier Pass and the day navigation render their own states', () => {
  const html = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [{ name: 'A', key: 'A|d', price: '', available: false, riders: 0 }], multi: null, premier: [{ key: 'Magic Kingdom|d', date: 'd', price: '$189', available: true, included: false }] }), chips: [] },
    { park: park({ name: 'EPCOT', slug: 'epcot', singles: [], multi: null }), chips: [] }] }));
  assert.match(html, /is-sold-out/);
  assert.match(html, /Sold out/);
  assert.match(html, /data-act="premier" data-key="Magic Kingdom\|d" data-date="d"><span>Premier Pass<\/span><\/label><b>\$189 × 2/);
  assert.match(html, /No Lightning Lane prices yet\./);
  assert.match(html, /aria-label="Previous day" disabled/);
  assert.ok(!/aria-label="Next day" disabled/.test(html));
  assert.match(r.dayDetailHtml(view({ parks: [] })), /No park hours for this day\./);
});

test('the budget column shows the total, per person and one button per line with its target', () => {
  const html = r.budgetColumnHtml({ total: 4244.4, perPerson: 2122.2, travelers: 2, lines: [{ key: 'hotels', name: 'Hotels', sub: 'Yacht Club', amount: 1560, target: 'b-hotel' }] });
  assert.match(html, /\$4,244/);
  assert.match(html, /\$2,122 per person · 2 guests/);
  assert.match(html, /data-act="budget-line" data-line="hotels" data-target="b-hotel"/);
  assert.match(html, /<b>\$1,560<\/b>/);
  assert.match(r.budgetColumnHtml({ total: 0, perPerson: 0, travelers: 1, lines: [] }), /per person · 1 guest</);
});

test('empty and no-data states each offer the way forward', () => {
  assert.match(r.deskEmptyHtml(), /No trip loaded yet[\s\S]*data-act="open-settings"/);
  assert.match(r.deskNoDataHtml(), /No data found[\s\S]*data-act="open-settings"/);
});

test('the price is a button that opens the price-by-day popover; the hint and the green cheapest price come from the ride hint', () => {
  const item = { name: 'Seven Dwarfs', key: 'Seven Dwarfs|2026-12-22', park: 'Magic Kingdom', date: '2026-12-22', price: '$17', available: true, riders: 0 };
  const hinted = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [item] }), chips: [], hints: { 'Seven Dwarfs': { cheapest: false, text: 'Fri $15 cheapest' } } }] }));
  assert.match(hinted, /<button type="button" class="dk-price" data-slot="price-by-day" data-act="compare" data-kind="ride" data-park="Magic Kingdom" data-name="Seven Dwarfs" data-date="2026-12-22" aria-haspopup="dialog" aria-label="Seven Dwarfs: \$17, Fri \$15 cheapest\. Compare prices by day">\$17<\/button>/);
  assert.match(hinted, /<span class="dk-hint">Fri \$15 cheapest<\/span>/);
  const best = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [item] }), chips: [], hints: { 'Seven Dwarfs': { cheapest: true, text: '' } } }] }));
  assert.match(best, /class="dk-price is-cheapest"/);
  assert.ok(!best.includes('dk-hint'));
  const plain = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [item] }), chips: [] }] }));
  assert.ok(!plain.includes('dk-hint') && !plain.includes('is-cheapest'));
});

test('the Multi Pass price is its own button beside the checkbox label', () => {
  const multi = { key: 'Magic Kingdom|2026-12-22', park: 'Magic Kingdom', date: '2026-12-22', price: '$26', available: true, included: true };
  const html = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [], multi }), chips: [] }] }));
  assert.match(html, /<label class="dk-multi-pick"><input type="checkbox" data-act="multi"[^>]* checked><span>Multi Pass<\/span><\/label><button type="button" class="dk-price" data-slot="price-by-day" data-act="compare" data-kind="multi"/);
  assert.match(html, /\$26 × 2<\/button>/);
});

test('flight lines show on the day card and in the day detail, and only when there are some', () => {
  const strip = r.weekStripHtml([card({ flights: ['Lands 10:05 AM'] }), card({ date: '2026-12-23' })], null);
  assert.equal((strip.match(/class="dk-flight"/g) || []).length, 1);
  assert.match(strip, /<span class="dk-flight">Lands 10:05 AM<\/span><span class="dk-card-ll/);
  assert.match(r.dayDetailHtml(view({ flights: ['Flight home 6:00 PM'] })), /<div class="dk-flights"><span class="dk-flight">Flight home 6:00 PM<\/span><\/div>/);
  assert.ok(!r.dayDetailHtml(view({ flights: [] })).includes('dk-flights'));
});

test('a picked Premier Pass is checked and a conflicting pick shows the warning', () => {
  const premier = [{ key: 'Magic Kingdom|d', date: 'd', price: '$189', available: true, included: true }];
  const html = r.dayDetailHtml(view({ parks: [{ park: park({ premier, warning: 'Premier Pass already covers this park today. Single Pass would be paying twice.' }), chips: [] }] }));
  assert.match(html, /data-act="premier"[^>]* checked/);
  assert.match(html, /dk-premier is-on/);
  assert.match(html, /class="dk-warn" role="status">Premier Pass already covers/);
  assert.ok(!/dk-warn/.test(r.dayDetailHtml(view({ parks: [{ park: park({ premier }), chips: [] }] }))));
});

test('a ticketed event chip in the day detail carries its budget control; free chips do not', () => {
  const event = { name: 'Party', date: '2026-12-22', addAmount: 487.78, added: null };
  const add = r.dayDetailHtml(view({ dayChips: [{ name: 'Party', kind: 'tk', price: '$243.89 adult', event }, { name: 'Holiday', kind: 'inc', price: '' }] }));
  assert.match(add, /<span class="dk-evt"><span class="dk-chip dk-chip-tk">Party · \$243.89 adult<\/span>/);
  assert.match(add, /class="dk-add" data-act="extra-add" data-date="2026-12-22" data-name="Party"/);
  assert.equal((add.match(/dk-evt/g) || []).length, 1);
  const added = r.dayDetailHtml(view({ dayChips: [{ name: 'Party', kind: 'tk', price: '', event: { ...event, added: { id: 3, amount: 487.78 } } }] }));
  assert.ok(added.includes('In budget · $487.78'));
  assert.match(added, /dk-feature-btns/);
  assert.ok(!added.includes('extra-add'));
});

test('the budget column shows the Annual Pass logo (with alt text) instead of the Tickets amount', () => {
  const line = logo => ({ key: 'tickets', name: 'Tickets', sub: 'Annual Pass', amount: 0, logo, target: 'b-tickets' });
  const on = r.budgetColumnHtml({ total: 0, perPerson: 0, travelers: 1, lines: [line(true)] });
  assert.match(on, /<b><img src="icons\/annual-pass.png" class="ap-logo" alt="Annual Pass"><\/b>/);
  assert.match(r.budgetColumnHtml({ total: 0, perPerson: 0, travelers: 1, lines: [line(false)] }), /<b>\$0<\/b>/);
});

test('the park name and its hours share one header line', () => {
  const html = r.dayDetailHtml(view({ parks: [{ park: park(), chips: [] }] }));
  assert.match(html, /<div class="dk-park-head"><h3 class="dk-park-name">.*<\/h3><span class="dk-hours"[^>]*>.*<\/span><\/div>/);
});

test('park hours render a full and a short form; screen readers get the full text (the short form is aria-hidden)', () => {
  const html = r.dayDetailHtml(view({ parks: [{ park: park(), chips: [] }] }));
  assert.match(html, /<span class="dk-hours"><span class="dk-hours-full">9:00 AM – 9:00 PM<\/span><span class="dk-hours-short" aria-hidden="true">9a–9p<\/span><\/span>/);
  const closed = r.dayDetailHtml(view({ parks: [{ park: park({ hours: 'Closed' }), chips: [] }] }));
  assert.match(closed, /<span class="dk-hours">Closed<\/span>/);
});

test('shortHours drops :00 and AM/PM to a letter, keeps other minutes, and gives back "" when a time is missing or not a clock time', () => {
  assert.equal(r.shortHours('9:00 AM', '9:00 PM'), '9a–9p');
  assert.equal(r.shortHours('7:30 AM', '11:00 PM'), '7:30a–11p');
  assert.equal(r.shortHours('12:00 PM', '12:00 AM'), '12p–12a');
  assert.equal(r.shortHours('8:00 AM', '10:45 PM'), '8a–10:45p');
  assert.equal(r.shortHours('', '9:00 PM'), '');
  assert.equal(r.shortHours(undefined, undefined), '');
  assert.equal(r.shortHours('Closed', ''), '');
});

test('each park has an events section under its header: its chips, or a muted "No events"; the ride rows follow in a body', () => {
  const none = r.dayDetailHtml(view({ parks: [{ park: park(), chips: [] }] }));
  assert.match(none, /<\/div><div class="dk-events"><span class="dk-no-events">No events<\/span><\/div><div class="dk-park-body"><hr>/);
  const some = r.dayDetailHtml(view({ parks: [{ park: park(), chips: [{ name: 'Holiday', kind: 'inc', price: '' }] }] }));
  assert.match(some, /<div class="dk-events"><span class="dk-chip dk-chip-inc">Holiday<\/span><\/div>/);
  assert.ok(!some.includes('No events'));
});

test('the park column header shows the decorative park icon, or the dot when there is none', () => {
  const withIcon = r.dayDetailHtml(view({ parks: [{ park: { ...park(), icon: 'icons/epcot.svg' }, chips: [] }] }));
  assert.match(withIcon, /<h3 class="dk-park-name"><img class="dk-icon" src="icons\/epcot.svg" alt="">/);
  assert.match(r.dayDetailHtml(view({ parks: [{ park: park(), chips: [] }] })), /<span class="dk-dot" aria-hidden="true"><\/span>/);
});
