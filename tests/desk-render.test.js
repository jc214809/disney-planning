const test = require('node:test');
const assert = require('node:assert/strict');
const r = require('../js/planner/desk-render.js');

const card = (over = {}) => ({ date: '2026-12-22', weekday: 'TUE', label: 'Dec 22', chips: [{ name: 'Party <b>', kind: 'paid' }], more: 0, ll: { text: 'LL $52', tone: 'picked' }, selected: false, today: false, ...over });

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
  name: 'Magic Kingdom', slug: 'mk', hours: '9:00 AM – 9:00 PM', premier: [], picks: false, hasLl: true,
  singles: [{ name: 'Seven Dwarfs', key: 'Seven Dwarfs|2026-12-22', price: '$17', available: true, riders: 1 }],
  multi: { key: 'Magic Kingdom|2026-12-22', date: '2026-12-22', price: '$26', available: true, included: true }, ...over,
});
const view = (over = {}) => ({ header: { heading: 'Tuesday, Dec 22', sub: 'Day 1 of 5' }, events: [], parks: [{ park: park() }], travelers: 2, canPrevDay: false, canNextDay: true, ...over });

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
  const at0 = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [{ name: 'A', key: 'A|d', price: '$1', available: true, riders: 0 }] }) }] }));
  assert.match(at0, /data-delta="-1" aria-label="Fewer riders for A" disabled/);
  const atMax = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [{ name: 'A', key: 'A|d', price: '$1', available: true, riders: 2 }] }) }] }));
  assert.match(atMax, /data-delta="1" aria-label="More riders for A" disabled/);
});

test('sold-out rides, parks without prices, Premier Pass and the day navigation render their own states', () => {
  const html = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [{ name: 'A', key: 'A|d', price: '', available: false, riders: 0 }], multi: null, premier: [{ key: 'Magic Kingdom|d', date: 'd', price: '$189', available: true, included: false }] }) },
    { park: park({ name: 'EPCOT', slug: 'epcot', singles: [], multi: null, hasLl: false }) }] }));
  assert.match(html, /is-sold-out/);
  assert.match(html, /Sold out/);
  assert.match(html, /data-act="premier" data-key="Magic Kingdom\|d" data-date="d"><span>Premier Pass<\/span><\/label><b>\$189 × 2/);
  assert.match(html, /<p class="dk-none">Lightning Lane prices aren't available yet\. Check back closer to your trip\.<\/p>/);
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
  const hinted = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [item] }), hints: { 'Seven Dwarfs': { cheapest: false, text: 'Fri $15 cheapest' } } }] }));
  assert.match(hinted, /<button type="button" class="dk-price" data-slot="price-by-day" data-act="compare" data-kind="ride" data-park="Magic Kingdom" data-name="Seven Dwarfs" data-date="2026-12-22" aria-haspopup="dialog" aria-label="Seven Dwarfs: \$17, Fri \$15 cheapest\. Compare prices by day">\$17<\/button>/);
  assert.match(hinted, /<span class="dk-hint">Fri \$15 cheapest<\/span>/);
  const best = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [item] }), hints: { 'Seven Dwarfs': { cheapest: true, text: '' } } }] }));
  assert.match(best, /class="dk-price is-cheapest"/);
  assert.ok(!best.includes('dk-hint'));
  const plain = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [item] }) }] }));
  assert.ok(!plain.includes('dk-hint') && !plain.includes('is-cheapest'));
});

test('the Multi Pass price is its own button beside the checkbox label', () => {
  const multi = { key: 'Magic Kingdom|2026-12-22', park: 'Magic Kingdom', date: '2026-12-22', price: '$26', available: true, included: true };
  const html = r.dayDetailHtml(view({ parks: [{ park: park({ singles: [], multi }) }] }));
  assert.match(html, /<label class="dk-multi-pick"><input type="checkbox" data-act="multi"[^>]* checked><span>Multi Pass<\/span><\/label><button type="button" class="dk-price" data-slot="price-by-day" data-act="compare" data-kind="multi"/);
  assert.match(html, /\$26 × 2<\/button>/);
});

test('flight lines show on the day card and lead the day\'s events line, and only when there are some', () => {
  const strip = r.weekStripHtml([card({ flights: ['Lands 10:05 AM'] }), card({ date: '2026-12-23' })], null);
  assert.equal((strip.match(/class="dk-cflight"/g) || []).length, 1);
  assert.match(strip, /<span class="dk-cflight"><svg[^>]*>.*?<\/svg>Lands 10:05 AM<\/span><span class="dk-card-ll/);
  assert.match(r.dayDetailHtml(view({ flights: ['Flight home 6:00 PM'] })), /<ul class="dk-today" aria-label="Today"><li class="dk-ti is-flight"><svg[^>]*>.*?<\/svg><b>Flight home 6:00 PM<\/b><\/li><\/ul>/);
  assert.ok(!r.dayDetailHtml(view({ flights: [] })).includes('dk-today'));
});

test('day card lines: events with their icon, the cheapest day and "+N more" without one; each line has its kind', () => {
  const html = r.weekStripHtml([card({ chips: [{ name: 'Party', kind: 'paid' }, { name: 'Christmas Eve', kind: 'holiday' }, { name: 'Cheapest LL day', kind: 'cheap' }], more: 2 })], null);
  assert.match(html, /<span class="dk-cev is-paid"><svg[^>]*>.*?<\/svg>Party<\/span>/);
  assert.match(html, /<span class="dk-cev is-holiday"><svg/);
  assert.match(html, /<span class="dk-cev is-cheap">Cheapest LL day<\/span>/);
  assert.match(html, /<span class="dk-cev is-more">\+2 more<\/span>/);
  assert.ok(!html.includes('dk-chip'));
});

test('a picked Premier Pass is checked and a conflicting pick shows the warning', () => {
  const premier = [{ key: 'Magic Kingdom|d', date: 'd', price: '$189', available: true, included: true }];
  const html = r.dayDetailHtml(view({ parks: [{ park: park({ premier, warning: 'Premier Pass already covers this park today. Single Pass would be paying twice.' }) }] }));
  assert.match(html, /data-act="premier"[^>]* checked/);
  assert.match(html, /dk-premier is-on/);
  assert.match(html, /class="dk-warn" role="status">Premier Pass already covers/);
  assert.ok(!/dk-warn/.test(r.dayDetailHtml(view({ parks: [{ park: park({ premier }) }] }))));
});

test('the day\'s events line: the park (icon right beside its name) then the grey detail; paid events add the party total and the pill', () => {
  const event = { name: 'Party', park: 'Magic Kingdom', price: '$243.89 adult', date: '2026-12-22', addAmount: 487.78, guestCount: 2, added: null };
  const events = [{ kind: 'paid', event, park: 'Magic Kingdom', icon: 'icons/magic-kingdom.svg' }, { kind: 'holiday', name: 'Christmas Eve', detail: '' },
    { kind: 'show', name: 'Candlelight <b>', park: 'EPCOT', icon: 'icons/epcot.svg', detail: 'Jodi Benson' }, { kind: 'show', name: 'Springs show', park: 'Disney Springs', icon: '', detail: '' }];
  const add = r.dayDetailHtml(view({ events }));
  const place = (icon, park) => `<span class="dk-ti-park"><img class="dk-ti-icon" src="${icon}" alt="">${park}</span>`;
  const sep = '<span class="dk-ti-sep" aria-hidden="true">·</span>';
  assert.ok(add.includes(`<b>Party</b><small>${place('icons/magic-kingdom.svg', 'Magic Kingdom')}${sep}$487.78 for 2 guests</small><button type="button" class="ph-pill" data-act="extra-add" data-date="2026-12-22" data-name="Party"`));
  assert.match(add, /<li class="dk-ti is-holiday"><svg[^>]*>.*?<\/svg><b>Christmas Eve<\/b><\/li>/);
  assert.ok(add.includes(`<b>Candlelight &lt;b&gt;</b><small>${place('icons/epcot.svg', 'EPCOT')}${sep}Jodi Benson</small></li>`));
  assert.ok(add.includes('<b>Springs show</b><small><span class="dk-ti-park">Disney Springs</span></small></li>'), 'no icon, no separator without a detail');
  assert.ok(add.indexOf('dk-today') < add.indexOf('dk-parks'), 'the line sits above the park columns');
  const added = r.dayDetailHtml(view({ events: [{ kind: 'paid', event: { ...event, added: { id: 3, amount: 500 } }, park: 'Magic Kingdom', icon: '' }] }));
  assert.ok(added.includes(`<span class="dk-ti-park">Magic Kingdom</span>${sep}$500.00 for 2 guests`));
  assert.match(added, /class="ph-pill is-in" data-act="extra-open"/);
  assert.ok(!added.includes('extra-add') && !added.includes('extra-remove'));
  const noPrice = r.dayDetailHtml(view({ events: [{ kind: 'paid', event: { ...event, addAmount: null, guestCount: 1 }, park: '', icon: '' }] }));
  assert.match(noPrice, /<small>\$243\.89 adult<\/small><\/li>/);
});

test('the every-day events row is the phone\'s, and empty without any', () => {
  assert.match(r.deskTripWideHtml([{ name: 'Festival', park: 'EPCOT' }]), /class="ph-ev is-trip".*<b>Festival<\/b><small>EPCOT · Every day of your trip<\/small>/);
  assert.equal(r.deskTripWideHtml([]), '');
});

test('the budget column shows the Annual Pass logo (with alt text) instead of the Tickets amount', () => {
  const line = logo => ({ key: 'tickets', name: 'Tickets', sub: 'Annual Pass', amount: 0, logo, target: 'b-tickets' });
  const on = r.budgetColumnHtml({ total: 0, perPerson: 0, travelers: 1, lines: [line(true)] });
  assert.match(on, /<b><img src="icons\/annual-pass.png" class="ap-logo" alt="Annual Pass"><\/b>/);
  assert.match(r.budgetColumnHtml({ total: 0, perPerson: 0, travelers: 1, lines: [line(false)] }), /<b>\$0<\/b>/);
});

test('a park column is its name, then its hours with a clock (no Early Entry), then the ride rows; no events in the column', () => {
  const html = r.dayDetailHtml(view({ parks: [{ park: park({ earlyEntry: true }) }] }));
  assert.match(html, /<div class="dk-park-head"><h3 class="dk-park-name">.*<\/h3><span class="dk-hours"><svg class="ph-clock"[^>]*>.*?<\/svg><span>9:00 AM – 9:00 PM<\/span><\/span><\/div><div class="dk-park-body"><hr>/);
  assert.ok(!html.includes('Early Entry') && !html.includes('dk-events') && !html.includes('No events'));
});

test('a ride\'s name and price: the price is the price-by-day button (styled as plain text with a chevron in css/desk.css)', () => {
  const html = r.dayDetailHtml(view());
  assert.match(html, /<span class="dk-ride-name">Seven Dwarfs<\/span><div class="dk-ride-row"><button type="button" class="dk-price" data-slot="price-by-day"/);
});

test('the park column header shows the decorative park icon, or the dot when there is none', () => {
  const withIcon = r.dayDetailHtml(view({ parks: [{ park: { ...park(), icon: 'icons/epcot.svg' } }] }));
  assert.match(withIcon, /<h3 class="dk-park-name"><img class="dk-icon" src="icons\/epcot.svg" alt="">/);
  assert.match(r.dayDetailHtml(view({ parks: [{ park: park() }] })), /<span class="dk-dot" aria-hidden="true"><\/span>/);
});
