const test = require('node:test');
const assert = require('node:assert/strict');
const { rangeKey, createScheduleCache, resolveSchedule, loadErrorCopy, unsavedCopy, SAVE_FAILED_COPY } = require('../js/planner/feedback-model.js');

const OK = { failed: 0, total: 8 };
const FAILED = { failed: 2, total: 8 };

test('rangeKey identifies a date range', () => {
  assert.equal(rangeKey('2026-12-22', '2026-12-26'), '2026-12-22|2026-12-26');
});

test('a fully loaded range is cached and shown as fresh', () => {
  const cache = createScheduleCache();
  const data = { '2026-12-22': {} };
  assert.deepEqual(resolveSchedule(cache, 'k', data, OK), { data, failed: false, lastSeen: false });
  assert.equal(cache.recall('k'), data);
});

test('a failed load of a range seen before shows the last-seen data, marked', () => {
  const cache = createScheduleCache();
  const earlier = { '2026-12-22': { 'Magic Kingdom': {} } };
  resolveSchedule(cache, 'k', earlier, OK);
  const fresh = { '2026-12-22': {} };
  const shown = resolveSchedule(cache, 'k', fresh, FAILED);
  assert.equal(shown.data, earlier);
  assert.equal(shown.failed, true);
  assert.equal(shown.lastSeen, true);
  assert.equal(cache.recall('k'), earlier, 'a failed load never replaces the cached copy');
});

test('a failed load of a range never seen shows what came back, not marked last-seen', () => {
  const cache = createScheduleCache();
  const fresh = { '2026-12-22': {} };
  assert.deepEqual(resolveSchedule(cache, 'k', fresh, FAILED), { data: fresh, failed: true, lastSeen: false });
  assert.equal(cache.recall('k'), null, 'a failed load is not cached');
});

test('the cache is per range: another range falls back to its own data', () => {
  const cache = createScheduleCache();
  resolveSchedule(cache, rangeKey('a', 'b'), { a: 1 }, OK);
  const fresh = { c: 1 };
  assert.equal(resolveSchedule(cache, rangeKey('c', 'd'), fresh, FAILED).data, fresh);
});

test('error banner copy says prices are from the last load only when they are', () => {
  assert.equal(loadErrorCopy({ lastSeen: false }).title, "Couldn't load park hours and prices");
  assert.match(loadErrorCopy({ lastSeen: true }).body, /prices shown are from your last load/);
  assert.doesNotMatch(loadErrorCopy({ lastSeen: false }).body, /last load/);
  assert.match(loadErrorCopy({ lastSeen: false }).body, /picks and budget are safe/);
});

test('unsaved sheet copy names both trips', () => {
  const c = unsavedCopy('Christmas Week', 'Spring Break');
  assert.equal(c.title, 'Save Christmas Week first?');
  assert.equal(c.save, 'Save and open Spring Break');
  assert.equal(c.stay, 'Stay on Christmas Week');
  assert.equal(c.target, 'Spring Break');
  assert.equal(c.discard, 'Discard changes and open');
});

test('save-failed copy says the changes are kept', () => {
  assert.match(SAVE_FAILED_COPY.body, /still here/);
});
