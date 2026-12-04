const test = require('node:test');
const assert = require('node:assert/strict');
const { processParkSchedules } = require('../js/planner/planner-data.js');

// All fixtures are small, synthetic responses shaped like themeparks.wiki schedule payloads.
const PARK = { name: 'Magic Kingdom', id: 'p1' };
const run = (schedules, start = '2026-06-01', end = '2026-06-30', results = {}) => {
  processParkSchedules(results, PARK, schedules, start, end);
  return results;
};
const op = (date, extra = {}) => ({
  date, type: 'OPERATING', openingTime: `${date}T09:00:00-04:00`, closingTime: `${date}T23:00:00-04:00`, ...extra,
});

test('operating entry becomes a park record with hours and empty lists', () => {
  assert.deepEqual(run([{ schedule: [op('2026-06-10')] }]), {
    '2026-06-10': {
      'Magic Kingdom': {
        park: 'Magic Kingdom', date: '2026-06-10',
        openTime: '2026-06-10T09:00:00-04:00', closeTime: '2026-06-10T23:00:00-04:00',
        specialEvents: [], llsp: [], llmp: [], llpp: [],
      },
    },
  });
});

test('entries outside the date range, non-OPERATING entries, and entries without a date are skipped', () => {
  const out = run([{ schedule: [
    op('2026-05-31'), op('2026-07-01'), { date: '2026-06-05', type: 'EXTRA_EVENING' }, { type: 'OPERATING' },
    { date: null, type: 'OPERATING' }, op('2026-06-01'), op('2026-06-30'),
  ] }]);
  assert.deepEqual(Object.keys(out), ['2026-06-01', '2026-06-30']);
});

test('special events on the same date attach to the park, with description fallbacks', () => {
  const out = run([{ schedule: [
    op('2026-06-10'),
    { date: '2026-06-10T00:00:00', type: 'EARLY_ENTRY', description: 'Early Entry', openingTime: 'a', closingTime: 'b' },
    { date: '2026-06-10', type: 'SPECIAL_EVENT', name: 'Party' },
    { date: '2026-06-10', type: 'EXTRA_EVENING' },
    { date: '2026-06-11', type: 'EARLY_ENTRY', description: 'other day' },
  ] }]);
  assert.deepEqual(out['2026-06-10']['Magic Kingdom'].specialEvents, [
    { type: 'EARLY_ENTRY', description: 'Early Entry', openTime: 'a', closeTime: 'b' },
    { type: 'SPECIAL_EVENT', description: 'Party', openTime: undefined, closeTime: undefined },
    { type: 'EXTRA_EVENING', description: 'EXTRA_EVENING', openTime: undefined, closeTime: undefined },
  ]);
  assert.equal(out['2026-06-11'], undefined);
});

test('special events only come from the same payload as the operating entry', () => {
  const out = run([
    { schedule: [op('2026-06-10')] },
    { schedule: [{ date: '2026-06-10', type: 'SPECIAL_EVENT', description: 'Elsewhere' }] },
  ]);
  assert.deepEqual(out['2026-06-10']['Magic Kingdom'].specialEvents, []);
});

test('ATTRACTION purchases become Single Pass entries; prefix stripped, missing fields defaulted', () => {
  const out = run([{ schedule: [op('2026-06-10', { purchases: [
    { type: 'ATTRACTION', name: 'Lightning Lane for TRON', available: true, price: { formatted: '$20.00', amount: 2000 } },
    { type: 'ATTRACTION', name: 'Plain Ride', available: false },
    { type: 'ATTRACTION' },
    { type: 'ATTRACTION', name: 'Zero', available: 1, price: { formatted: '', amount: 0 } },
    { type: 'PACKAGE', name: 'Not a ride' },
  ] })] }]);
  assert.deepEqual(out['2026-06-10']['Magic Kingdom'].llsp, [
    { name: 'TRON', available: true, price: '$20.00', priceAmount: 2000 },
    { name: 'Plain Ride', available: false, price: null, priceAmount: null },
    { name: 'Unknown', available: false, price: null, priceAmount: null },
    { name: 'Zero', available: true, price: null, priceAmount: null },
  ]);
});

test('Multi Pass and Premier Pass purchases go to llmp and llpp; other names are ignored', () => {
  const out = run([{ schedule: [op('2026-06-10', { purchases: [
    { name: 'Lightning Lane Multi Pass', available: true, price: { formatted: '$24.00', amount: 2400 } },
    { name: 'Lightning Lane Premier Pass', available: true, price: { formatted: '$449.00', amount: 44900 } },
    { name: 'Lightning Lane Premier Pass' },
    { name: 'Lightning Lane Multi Pass' },
    { name: 'Something Else', price: { formatted: '$1', amount: 1 } },
  ] })] }]);
  const rec = out['2026-06-10']['Magic Kingdom'];
  assert.deepEqual(rec.llmp, [
    { name: 'Lightning Lane Multi Pass', available: true, price: '$24.00', priceAmount: 2400 },
    { name: 'Lightning Lane Multi Pass', available: false, price: null, priceAmount: null },
  ]);
  assert.deepEqual(rec.llpp, [
    { available: true, price: '$449.00', priceAmount: 44900 },
    { available: false, price: null, priceAmount: null },
  ]);
  assert.deepEqual(rec.llsp, []);
});

test('an ATTRACTION purchase named like a Multi Pass lands in both llsp and llmp (current behavior)', () => {
  const out = run([{ schedule: [op('2026-06-10', { purchases: [
    { type: 'ATTRACTION', name: 'Lightning Lane Multi Pass', available: true, price: { formatted: '$24.00', amount: 2400 } },
  ] })] }]);
  const rec = out['2026-06-10']['Magic Kingdom'];
  assert.equal(rec.llsp.length, 1);
  assert.equal(rec.llmp.length, 1);
});

test('a second operating entry on the same date keeps the first hours but appends events and purchases again (current behavior)', () => {
  const out = run([{ schedule: [
    op('2026-06-10', { openingTime: 'first' }),
    op('2026-06-10', { openingTime: 'second', purchases: [{ name: 'Lightning Lane Premier Pass' }] }),
    { date: '2026-06-10', type: 'SPECIAL_EVENT', description: 'Party' },
  ] }]);
  const rec = out['2026-06-10']['Magic Kingdom'];
  assert.equal(rec.openTime, 'first');
  assert.equal(rec.specialEvents.length, 2);
  assert.equal(rec.llpp.length, 1);
});

test('multiple payloads (months) merge into one map, and several parks share one results object', () => {
  const results = {};
  processParkSchedules(results, PARK, [{ schedule: [op('2026-06-30')] }, { schedule: [op('2026-07-01')] }], '2026-06-30', '2026-07-01');
  processParkSchedules(results, { name: 'EPCOT', id: 'p2' }, [{ schedule: [op('2026-06-30')] }], '2026-06-30', '2026-07-01');
  assert.deepEqual(Object.keys(results), ['2026-06-30', '2026-07-01']);
  assert.deepEqual(Object.keys(results['2026-06-30']), ['Magic Kingdom', 'EPCOT']);
});

test('empty, error and odd payloads produce nothing and do not throw', () => {
  assert.deepEqual(run([]), {});
  assert.deepEqual(run([{ error: 'Schedule fetch failed: 500', schedule: [] }]), {});
  assert.deepEqual(run([{}, { schedule: null }, { schedule: [] }]), {});
  assert.deepEqual(run([{ schedule: [op('2026-06-10', { purchases: null })] }])['2026-06-10']['Magic Kingdom'].llsp, []);
});
