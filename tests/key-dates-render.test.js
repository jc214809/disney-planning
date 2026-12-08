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

test('budget badge: main badge and smaller chips; the editor header shows it under the math line', () => {
  const badge = { main: 'Booking opens Tue, May 11, 7am · 155 days', chips: ['May 22–23: May 15'] };
  assert.match(r.kdBadgeHtml(badge), /<span class="kd-badge"><svg[^>]*>.*<\/svg>Booking opens Tue, May 11, 7am · 155 days<\/span><span class="kd-chip">May 22–23: May 15<\/span>/);
  assert.equal(r.kdBadgeHtml(null), '');
  const head = { title: 'Lightning Lane', amount: 0, math: 'No picks yet', booking: badge };
  assert.match(pbLlHtml({ head, groups: { loaded: false, days: [] } }), /data-live="math">No picks yet<\/span><div class="kd-badges">/);
  assert.doesNotMatch(pbLlHtml({ head: { ...head, booking: null }, groups: { loaded: false, days: [] } }), /kd-badges/);
});
