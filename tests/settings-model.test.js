const test = require('node:test');
const assert = require('node:assert/strict');
const { validateTripRange, steppedTravelers, debounce, themeOptionsHtml, TRAVELERS_MAX, SHEET_DRAG, sheetDragOffset, sheetDragCloses } = require('../js/planner/settings-model.js');

test('a start on or before the end is valid', () => {
  assert.deepEqual(validateTripRange('2026-12-22', '2026-12-26'), { ok: true });
  assert.deepEqual(validateTripRange('2026-12-22', '2026-12-22'), { ok: true });
});

test('an end before the start is an error on the end field', () => {
  assert.deepEqual(validateTripRange('2026-12-22', '2026-12-20'), { ok: false, field: 'end', message: 'Last day is before first day' });
});

test('empty or malformed dates name the missing field', () => {
  assert.equal(validateTripRange('', '2026-12-20').field, 'start');
  assert.equal(validateTripRange('2026-12-22', '').field, 'end');
  assert.equal(validateTripRange('2026-12-22', null).ok, false);
  assert.equal(validateTripRange('2026-13-40', '2026-12-26').field, 'start');
  assert.equal(validateTripRange('12/22/2026', '2026-12-26').ok, false);
});

test('the traveler stepper stays between 1 and the maximum, and recovers from NaN', () => {
  assert.equal(steppedTravelers(2, 1), 3);
  assert.equal(steppedTravelers(1, -1), 1);
  assert.equal(steppedTravelers(TRAVELERS_MAX, 1), TRAVELERS_MAX);
  assert.equal(steppedTravelers(NaN, 1), 2);
});

test('debounce fires once after the last call, with the last arguments, and can be cancelled', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [];
  const fn = debounce(x => calls.push(x), 400);
  fn(1); t.mock.timers.tick(300); fn(2); t.mock.timers.tick(300); fn(3);
  assert.deepEqual(calls, []);
  t.mock.timers.tick(400);
  assert.deepEqual(calls, [3]);
  fn(4); fn.cancel(); t.mock.timers.tick(1000);
  assert.deepEqual(calls, [3]);
});

test('theme cards: one radio per theme, the current one checked, labels escaped', () => {
  const html = themeOptionsHtml({ castle: 'Castle Morning', 'park-day': 'Park <Day>' }, 'park-day');
  assert.equal((html.match(/type="radio"/g) || []).length, 2);
  assert.match(html, /value="park-day" checked/);
  assert.ok(!/value="castle" checked/.test(html));
  assert.ok(html.includes('Park &lt;Day>'));
  assert.ok(html.includes('data-theme="castle"'));
});

test('theme cards: the radio group name defaults to the phone picker and can be set for the desktop menu', () => {
  assert.match(themeOptionsHtml({ castle: 'Castle Morning' }, 'castle'), /name="phone-theme"/);
  assert.match(themeOptionsHtml({ castle: 'Castle Morning' }, 'castle', 'desk-theme'), /name="desk-theme"/);
});

test('pull down to close: the sheet follows a downward drag fully and an upward one a quarter, never leaving the top freely', () => {
  assert.equal(sheetDragOffset(0), 0);
  assert.equal(sheetDragOffset(90), 90);
  assert.equal(sheetDragOffset(-40), -10);
});

test('pull down to close: let go past the threshold or flick down closes; short, slow or flicked up stays open', () => {
  assert.equal(sheetDragCloses(SHEET_DRAG.close), true);
  assert.equal(sheetDragCloses(SHEET_DRAG.close - 1), false);
  assert.equal(sheetDragCloses(30, SHEET_DRAG.flick), true, 'a quick flick closes from a short pull');
  assert.equal(sheetDragCloses(30, 0.2), false);
  assert.equal(sheetDragCloses(SHEET_DRAG.close + 50, -SHEET_DRAG.flick), false, 'flicking back up keeps it open');
  assert.equal(sheetDragCloses(-20), false);
});
