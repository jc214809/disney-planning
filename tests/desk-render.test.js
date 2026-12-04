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
  const html = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [{ name: 'A', key: 'A|d', price: '', available: false, riders: 0 }], multi: null, premier: [{ price: '$189', available: true }] }), chips: [] },
    { park: park({ name: 'EPCOT', slug: 'epcot', singles: [], multi: null }), chips: [] }] }));
  assert.match(html, /is-sold-out/);
  assert.match(html, /Sold out/);
  assert.match(html, /Premier Pass<\/span><b>\$189/);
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
