const test = require('node:test');
const assert = require('node:assert/strict');
const { priceCompareHtml } = require('../js/planner/price-render.js');
const { priceByDay } = require('../js/planner/price-model.js');
const { processParkSchedules } = require('../js/planner/planner-data.js');

function data() {
  const results = {};
  const prices = { '2026-12-22': 1700, '2026-12-23': 1500, '2026-12-24': 0 };
  const schedule = Object.entries(prices).map(([date, amount]) => ({
    date, type: 'OPERATING', openingTime: `${date}T09:00:00-05:00`, closingTime: `${date}T21:00:00-05:00`,
    purchases: [{ name: 'Lightning Lane for <Ride>', type: 'ATTRACTION', available: true, price: amount ? { amount, formatted: `$${amount / 100}` } : {} },
      { name: 'Lightning Lane Multi Pass', type: 'PACKAGE', available: true, price: { amount: 2500, formatted: '$25' } }],
  }));
  processParkSchedules(results, { name: 'EPCOT' }, [{ schedule }], '2026-12-22', '2026-12-24');
  return results;
}

const model = (subject, over = {}) => priceByDay(data(), subject, { travelers: 2, riders: new Map([['<Ride>|2026-12-22', 1]]), included: new Map(), viewing: '2026-12-22', noteFor: () => '', ...over });
const RIDE = { kind: 'ride', park: 'EPCOT', name: '<Ride>' };

test('the dialog has the heading, the banner, a row per day with a stepper keyed like the agenda, and the trip total', () => {
  const html = priceCompareHtml(model(RIDE), 2);
  assert.match(html, /<h2 class="pc-title" tabindex="-1" data-field="title">&lt;Ride&gt;<\/h2>/);
  assert.match(html, /LIGHTNING LANE SINGLE PASS · EPCOT/);
  assert.match(html, /pc-banner pc-good/);
  assert.equal((html.match(/<li class="pc-row/g) || []).length, 3);
  assert.match(html, /data-act="riders" data-key="&lt;Ride&gt;\|2026-12-22" data-delta="1" aria-label="More riders on Tue 22"/);
  assert.match(html, /<output>1<\/output>/);
  assert.match(html, /This ride, whole trip<\/span><b>\$17<\/b>/);
  assert.match(html, /data-act="close" aria-label="Close"/);
  assert.match(html, /class="pc-row is-viewing"/);
  assert.match(html, /<li class="pc-row is-cheapest" data-date="2026-12-23"/);
});

test('"Go to" is offered for the cheapest day only when it is another day', () => {
  assert.match(priceCompareHtml(model(RIDE), 2), /data-act="goto" data-date="2026-12-23">Go to Wed 23<\/button>/);
  assert.ok(!priceCompareHtml(model(RIDE, { viewing: '2026-12-23' }), 2).includes('data-act="goto"'));
});

test('a day without a price shows a dash, cannot be added to, and can still be reduced', () => {
  const html = priceCompareHtml(model(RIDE, { riders: new Map([['<Ride>|2026-12-24', 1]]) }), 2);
  const row = html.split('<li ').find(r => r.includes('2026-12-24'));
  assert.match(row, /is-empty/);
  assert.match(row, /<span class="pc-price">—<\/span>/);
  assert.match(row, /data-delta="1"[^>]* disabled/);
  assert.ok(!/data-delta="-1"[^>]* disabled/.test(row));
});

test('the stepper stops at the traveler count', () => {
  const html = priceCompareHtml(model(RIDE, { riders: new Map([['<Ride>|2026-12-23', 2]]) }), 2);
  const row = html.split('<li ').find(r => r.includes('2026-12-23'));
  assert.match(row, /data-delta="1"[^>]* disabled/);
});

test('the Multi Pass dialog uses checkboxes keyed by park and date', () => {
  const html = priceCompareHtml(model({ kind: 'multi', park: 'EPCOT' }, { included: new Map([['EPCOT|2026-12-22', true]]) }), 2);
  assert.match(html, /<input type="checkbox" class="pc-box" data-act="multi" data-key="EPCOT\|2026-12-22" data-date="2026-12-22" aria-label="Multi Pass on Tue 22" checked>/);
  assert.match(html, /Multi Pass, whole trip<\/span><b>\$50<\/b>/);
  assert.match(html, /<span>INCLUDE<\/span>/);
  assert.ok(!html.includes('data-act="riders"'));
});

test('last-seen prices are marked the same way as in the agenda', () => {
  const html = priceCompareHtml(model(RIDE, { lastSeen: true }), 2);
  assert.match(html, /<small>last seen<\/small>/);
  assert.match(html, /prices from your last successful load/);
  assert.ok(!priceCompareHtml(model(RIDE), 2).includes('last seen'));
});
