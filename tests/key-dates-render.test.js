// Key booking dates markup (js/planner/key-dates-render.js) and the badge in the budget editor header (phone-budget-render.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/planner/key-dates-model.js');
const r = require('../js/planner/key-dates-render.js');
const { pbLlHtml } = require('../js/budget/phone-budget-render.js');

const MOCK = {
  start: '2027-05-18', end: '2027-05-23', today: '2026-12-07',
  hotels: [{ name: 'Polynesian Village Resort', checkIn: '2027-05-18', checkOut: '2027-05-21', onsite: true }],
};
const FNS = { kdCountdown: m.kdCountdown, kdShort: m.kdShort, kdDayLabel: m.kdDayLabel };

test('phone banner is a dialog button with the next date; nothing without dates', () => {
  const html = r.kdBannerHtml(m.kdBanner(m.keyDates(MOCK)));
  assert.match(html, /^<button type="button" class="kd-banner" data-act="key-dates" aria-haspopup="dialog">/);
  assert.match(html, /<b>Dining opens Fri, Mar 19<\/b><small>6:00 am · in 102 days · 3 more dates<\/small>/);
  assert.equal(r.kdBannerHtml(null), '');
});

test('the list: a row per date with its add-to-calendar button; open rows have none', () => {
  const entries = m.keyDates(MOCK);
  const html = r.kdListHtml(entries, m.kdSourceText(entries), FNS);
  assert.match(html, /<h2 class="kd-title" tabindex="-1">Key dates<\/h2>/);
  assert.equal(html.match(/<li class="kd-row">/g).length, 4);
  assert.match(html, /<small>MAR<\/small><b>19<\/b>/);
  assert.match(html, /<b class="kd-tag kd-dining">Dining<\/b> Polynesian Village stay/);
  assert.match(html, /<small>Fri 6:00 am · May 18–21 · 102 days<\/small>/);
  assert.match(html, /One day at a time: May 22 → Mar 23, May 23 → Mar 24 · 106 days/);
  assert.match(html, /data-act="ics" data-i="0" aria-label="Add to calendar: Dining opens Fri, Mar 19"/);
  const open = r.kdListHtml(m.keyDates({ ...MOCK, today: '2027-03-20' }), '', FNS);
  assert.match(open, /<li class="kd-row is-open">[\s\S]*?May 18–21 · Open now/);
  assert.equal(open.match(/data-act="ics"/g).length, 3);
});

test('text is escaped', () => {
  const entries = m.keyDates({ ...MOCK, hotels: [{ ...MOCK.hotels[0], name: '<b>Inn</b>' }] });
  assert.doesNotMatch(r.kdListHtml(entries, m.kdSourceText(entries), FNS), /<b>Inn/);
});

test('budget badge: main badge and smaller chips; the editor header shows it before the math text, on one row', () => {
  const badge = { main: 'Booking opens Tue, May 11, 7am · 155 days', tile: { label: 'Opens', value: 'May 11' }, chips: ['May 22–23: May 15'] };
  assert.match(r.kdBadgeHtml(badge), /<span class="kd-badge"><svg[^>]*>.*<\/svg>Booking opens Tue, May 11, 7am · 155 days<\/span><span class="kd-chip">May 22–23: May 15<\/span>/);
  assert.equal(r.kdBadgeHtml(null), '');
  const head = { title: 'Lightning Lane', amount: 0, math: 'No picks yet', booking: badge };
  assert.match(pbLlHtml({ head, groups: { loaded: false, days: [] } }), /<div class="pb-math-row pb-booking-row"><div class="kd-badges">.*?<\/div><span class="pb-math" data-live="math">No picks yet<\/span><\/div>/, 'badge first, then the math, one row');
  assert.doesNotMatch(pbLlHtml({ head: { ...head, booking: null }, groups: { loaded: false, days: [] } }), /kd-badges/);
});

test('Lightning Lane: with one or two pass tiles the booking date is the next tile; none or three (Premier): the full line below', () => {
  const badge = { main: 'Booking opens Thu, Dec 17, 7am · 10 days', tile: { label: 'Opens', value: 'Dec 17' }, chips: [] };
  const pass = (kind, label) => ({ kind, label, amount: 100 });
  const head = passes => ({ title: 'Lightning Lane', amount: 380, math: 'No picks yet', passes, booking: badge });
  const two = pbLlHtml({ head: head([pass('multi', 'Multi'), pass('single', 'Single')]), groups: { loaded: false, days: [] } });
  assert.match(two, /<span class="pb-pass is-single">[\s\S]*?<\/span><\/span><span class="pb-pass is-booking" role="group" aria-label="Booking opens Thu, Dec 17, 7am · 10 days"><svg/);
  assert.match(two, /<span class="pb-pass-lab">Opens<\/span><b>Dec 17<\/b>/);
  assert.doesNotMatch(two, /kd-badges/, 'no second line without chips');
  const three = pbLlHtml({ head: head([pass('multi', 'Multi'), pass('single', 'Single'), pass('premier', 'Premier')]), groups: { loaded: false, days: [] } });
  assert.doesNotMatch(three, /is-booking/);
  assert.match(three, /<div class="kd-badges"><span class="kd-badge">/);
  const none = pbLlHtml({ head: head([]), groups: { loaded: false, days: [] } });
  assert.match(none, /pb-booking-row"><div class="kd-badges"><span class="kd-badge">.*?No picks yet<\/span><\/div>/);
  // A later window (off-site days) keeps its chip on a line under the tiles.
  const chips = pbLlHtml({ head: { ...head([pass('multi', 'Multi')]), booking: { ...badge, chips: ['May 22–23: May 15'] } }, groups: { loaded: false, days: [] } });
  assert.match(chips, /is-booking[\s\S]*<div class="kd-badges"><span class="kd-chip">May 22–23: May 15<\/span><\/div>/);
  assert.equal(r.kdBadgeHtml(badge, true), '');
});

