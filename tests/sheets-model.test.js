const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/sheets/sheets-model.js');

test('stateToRows writes a header, strings as-is and everything else as JSON', () => {
  const rows = m.stateToRows({ startDate: '2027-06-28', travelers: 3, annualPass: false, hotels: [{ id: 1 }], mears: null });
  assert.deepEqual(rows, [
    ['key', 'value'],
    ['startDate', '2027-06-28'],
    ['travelers', '3'],
    ['annualPass', 'false'],
    ['hotels', '[{"id":1}]'],
    ['mears', 'null'],
  ]);
});

test('stateToRows of an empty state is just the header', () => {
  assert.deepEqual(m.stateToRows({}), [['key', 'value']]);
});

test('rowsToState parses JSON values, keeps plain strings, skips the header and keyless rows', () => {
  const state = m.rowsToState([
    ['key', 'value'],
    ['startDate', '2027-06-28'], // not valid JSON: stays a string
    ['travelers', '3'],
    ['hotels', '[{"id":1}]'],
    ['', 'orphan'],
    [undefined, 'orphan'],
    ['flightsMode', 'person'],
  ]);
  assert.deepEqual(state, { startDate: '2027-06-28', travelers: 3, hotels: [{ id: 1 }], flightsMode: 'person' });
});

test('rowsToState keeps a key whose value cell is missing', () => {
  // JSON.parse(undefined) throws, so the value falls back to the raw cell (undefined)
  assert.deepEqual(m.rowsToState([['key', 'value'], ['flights']]), { flights: undefined });
});

test('rowsToState round-trips stateToRows for state whose strings are not JSON', () => {
  const state = { travelers: 2, hotels: [{ id: 1, resort: 'Yacht Club Resort' }], showPremierPass: true, startDate: '2027-03-01' };
  assert.deepEqual(m.rowsToState(m.stateToRows(state)), state);
});

test('staleRowsRange starts just below the written rows', () => {
  assert.equal(m.staleRowsRange('Trip A', 12), "'Trip A'!A13:B1000");
});

test('starterState adds one hotel unless off-site or blank', () => {
  assert.deepEqual(m.starterState('2027-05-01', '2027-05-05', 4, 'Yacht Club Resort'), {
    startDate: '2027-05-01', endDate: '2027-05-05', travelers: 4,
    hotels: [{ id: 1, resort: 'Yacht Club Resort', checkIn: '2027-05-01', checkOut: '2027-05-05', ratePerNight: 0 }],
  });
  assert.deepEqual(m.starterState('2027-05-01', '2027-05-05', 2, m.OFF_SITE_RESORT).hotels, []);
  assert.deepEqual(m.starterState('', '', 1, '').hotels, []);
});

test('sheetsErrorMessage prefers the gapi error message, then Error.message', () => {
  assert.equal(m.sheetsErrorMessage({ result: { error: { message: 'Quota exceeded' } }, message: 'x' }), 'Quota exceeded');
  assert.equal(m.sheetsErrorMessage({ result: {}, message: 'Network down' }), 'Network down');
  assert.equal(m.sheetsErrorMessage(new Error('boom')), 'boom');
});

test('migrateState upgrades v1 trips (no stateVersion) to v2 and keeps their fields', () => {
  assert.deepEqual(m.migrateState({}), { stateVersion: 2, llppIncluded: [] });
  assert.deepEqual(m.migrateState({ travelers: 3 }), { travelers: 3, stateVersion: 2, llppIncluded: [] });
  const withMears = { travelers: 4, transport: 0, mears: { enabled: true, under3: 0, ages3to9: 1, ages10plus: 3, ways: 2 } };
  assert.deepEqual(m.migrateState(withMears), { ...withMears, stateVersion: 2, llppIncluded: [] });
  const mearsOff = { travelers: 2, transport: 80, mears: { enabled: false, under3: 0, ages3to9: 0, ages10plus: 0, ways: 2 } };
  assert.deepEqual(m.migrateState(mearsOff), { ...mearsOff, stateVersion: 2, llppIncluded: [] });
});

test('a v1 trip gets empty Premier picks; picks already saved are kept', () => {
  assert.deepEqual(m.migrateState({ travelers: 2 }).llppIncluded, []);
  assert.deepEqual(m.migrateState({ llppIncluded: [['EPCOT|2026-12-22', true]] }).llppIncluded, [['EPCOT|2026-12-22', true]]);
});

test('migrateState does not mutate its input and is idempotent on v2', () => {
  const v1 = { travelers: 3, hotels: [{ id: 1 }] };
  const snapshot = JSON.parse(JSON.stringify(v1));
  const v2 = m.migrateState(v1);
  assert.deepEqual(v1, snapshot);
  assert.deepEqual(m.migrateState(v2), v2);
  const saved = { stateVersion: 2, travelers: 2 };
  assert.deepEqual(m.migrateState(saved), saved);
});

test('migrateState survives a stateVersion round trip through the sheet rows', () => {
  const rows = m.stateToRows({ stateVersion: m.STATE_VERSION, travelers: 2 });
  assert.deepEqual(m.migrateState(m.rowsToState(rows)), { stateVersion: 2, travelers: 2 });
});
