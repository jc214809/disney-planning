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

test('sheetRange quotes the name and doubles apostrophes', () => {
  assert.equal(m.sheetRange('Trip A', 'A1'), "'Trip A'!A1");
  assert.equal(m.sheetRange("Foster's Birthday", 'A1:B1000'), "'Foster''s Birthday'!A1:B1000");
  assert.equal(m.sheetRange("It's Foster's", 'A1'), "'It''s Foster''s'!A1");
  assert.equal(m.sheetRange("'", 'A1'), "''''!A1");
  assert.equal(m.sheetRange('Gretchen\u2019s Birthday', 'A1'), "'Gretchen\u2019s Birthday'!A1"); // a curly apostrophe is left alone
});

test('staleRowsRange escapes apostrophes in the tab name', () => {
  assert.equal(m.staleRowsRange("Foster's Birthday", 2), "'Foster''s Birthday'!A3:B1000");
});

test('staleRowsRange starts just below the written rows', () => {
  assert.equal(m.staleRowsRange('Trip A', 12), "'Trip A'!A13:B1000");
});

test('starterState: dates, guests, their total as travelers, no hotel', () => {
  assert.deepEqual(m.starterState('2027-05-01', '2027-05-05', { ages10plus: 2, ages3to9: 1, under3: 0 }), {
    startDate: '2027-05-01', endDate: '2027-05-05', travelers: 3, guests: { ages10plus: 2, ages3to9: 1, under3: 0 }, hotels: [],
  });
});

test('starterState: always at least one guest aged 10+, never negative or fractional counts', () => {
  assert.deepEqual(m.starterState('', '', undefined).guests, { ages10plus: 1, ages3to9: 0, under3: 0 });
  assert.deepEqual(m.starterState('', '', { ages10plus: 0, ages3to9: 2 }).guests, { ages10plus: 1, ages3to9: 2, under3: 0 });
  const odd = m.starterState('', '', { ages10plus: 2.7, ages3to9: -1, under3: 'x' });
  assert.deepEqual(odd.guests, { ages10plus: 2, ages3to9: 0, under3: 0 });
  assert.equal(odd.travelers, 2);
});

test('sheetsErrorMessage prefers the gapi error message, then Error.message', () => {
  assert.equal(m.sheetsErrorMessage({ result: { error: { message: 'Quota exceeded' } }, message: 'x' }), 'Quota exceeded');
  assert.equal(m.sheetsErrorMessage({ result: {}, message: 'Network down' }), 'Network down');
  assert.equal(m.sheetsErrorMessage(new Error('boom')), 'boom');
});

const ONE_ADULT = { ages10plus: 1, ages3to9: 0, under3: 0 };

test('migrateState upgrades v1 trips (no stateVersion) to v4 and keeps their fields', () => {
  assert.deepEqual(m.migrateState({}), { stateVersion: 4, llppIncluded: [], guests: ONE_ADULT, otherTransport: 0 });
  assert.deepEqual(m.migrateState({ travelers: 3 }), { travelers: 3, stateVersion: 4, llppIncluded: [], guests: { ages10plus: 3, ages3to9: 0, under3: 0 }, otherTransport: 0 });
  const withMears = { travelers: 4, transport: 0, mears: { enabled: true, under3: 0, ages3to9: 1, ages10plus: 3, ways: 2 } };
  assert.deepEqual(m.migrateState(withMears), { ...withMears, stateVersion: 4, llppIncluded: [], guests: { ages10plus: 3, ages3to9: 1, under3: 0 }, otherTransport: 0 });
  const mearsOff = { travelers: 2, transport: 80, mears: { enabled: false, under3: 0, ages3to9: 0, ages10plus: 0, ways: 2 } };
  assert.deepEqual(m.migrateState(mearsOff), { ...mearsOff, stateVersion: 4, llppIncluded: [], guests: { ages10plus: 2, ages3to9: 0, under3: 0 }, otherTransport: 80 });
});

test('a v1 trip gets empty Premier picks; picks already saved are kept', () => {
  assert.deepEqual(m.migrateState({ travelers: 2 }).llppIncluded, []);
  assert.deepEqual(m.migrateState({ llppIncluded: [['EPCOT|2026-12-22', true]] }).llppIncluded, [['EPCOT|2026-12-22', true]]);
});

test('migrateState does not mutate its input and is idempotent on the current version', () => {
  const v1 = { travelers: 3, hotels: [{ id: 1 }] };
  const snapshot = JSON.parse(JSON.stringify(v1));
  const v2 = m.migrateState(v1);
  assert.deepEqual(v1, snapshot);
  assert.deepEqual(m.migrateState(v2), v2);
  const saved = { stateVersion: 4, travelers: 2, guests: { ages10plus: 1, ages3to9: 1, under3: 0 }, otherTransport: 25 };
  assert.deepEqual(m.migrateState(saved), saved);
  assert.deepEqual(m.migrateState(m.migrateState(saved)), saved);
});

test('migrateState survives a stateVersion round trip through the sheet rows', () => {
  const rows = m.stateToRows({ stateVersion: m.STATE_VERSION, travelers: 2 });
  assert.deepEqual(m.migrateState(m.rowsToState(rows)), { stateVersion: 4, travelers: 2 });
});

test('v2 trips (saved by the beta since #23, no guests) get guests: Mears ages when Mears is on, else every traveler as ages 10+', () => {
  const v2 = over => ({ stateVersion: 2, travelers: 4, llppIncluded: [], ...over });
  const mears = (enabled, ages) => ({ mears: { enabled, ways: 2, ...ages } });
  const kids = { under3: 1, ages3to9: 1, ages10plus: 2 };
  assert.deepEqual(m.migrateState(v2(mears(true, kids))).guests, { ages10plus: 2, ages3to9: 1, under3: 1 });
  assert.deepEqual(m.migrateState(v2(mears(false, kids))).guests, { ages10plus: 4, ages3to9: 0, under3: 0 }, 'Mears off: the ages are stale counters');
  assert.deepEqual(m.migrateState(v2(mears(true, { under3: 0, ages3to9: 0, ages10plus: 0 }))).guests, { ages10plus: 4, ages3to9: 0, under3: 0 }, 'Mears on with no ages');
  assert.deepEqual(m.migrateState(v2({})).guests, { ages10plus: 4, ages3to9: 0, under3: 0 }, 'travelers only');
  assert.deepEqual(m.migrateState(v2({ travelers: undefined })).guests, ONE_ADULT, 'empty');
  assert.deepEqual(m.migrateState(v2(mears(true, { under3: 1, ages3to9: 2, ages10plus: 0 }))).guests, { ages10plus: 1, ages3to9: 2, under3: 1 }, 'Mears ages with no one 10+: at least one 10+');
  assert.equal(m.migrateState(v2({})).stateVersion, 4);
});

test('a trip that already has guests keeps them through migration', () => {
  const guests = { ages10plus: 2, ages3to9: 0, under3: 3 };
  assert.deepEqual(m.migrateState({ stateVersion: 2, travelers: 2, guests }).guests, guests);
});

test('extras round-trip through the sheet rows, and a current trip saved without them loads with none (no migration step)', () => {
  const extras = [{ id: 1, kind: 'event', name: "Mickey's Very Merry Christmas Party", date: '2026-12-22', amount: 487.78 }, { id: 2, kind: 'custom', name: 'Spa', amount: 90 }];
  assert.deepEqual(m.rowsToState(m.stateToRows({ stateVersion: 4, extras })).extras, extras);
  const old = { stateVersion: 4, travelers: 2 };
  assert.deepEqual(m.migrateState(old), old, 'a default of [] comes from blankAppState, so nothing is added here');
});

test('v3 trips (one `transport` amount) get otherTransport: 0 when Mears was on (transport was its computed price), else the old transport', () => {
  const v3 = over => ({ stateVersion: 3, travelers: 2, guests: ONE_ADULT, llppIncluded: [], ...over });
  const mears = enabled => ({ mears: { enabled, under3: 0, ages3to9: 0, ages10plus: 2, ways: 2 } });
  const on = m.migrateState(v3({ transport: 64, ...mears(true) }));
  assert.equal(on.otherTransport, 0, "Mears on: transport was Mears' price, not an extra amount");
  assert.equal(on.transport, 64, 'the saved transport is left as it was');
  assert.equal(m.migrateState(v3({ transport: 40, ...mears(false) })).otherTransport, 40, 'Mears off: the hand-entered amount');
  assert.equal(m.migrateState(v3({ ...mears(false) })).otherTransport, 0, 'no transport saved');
  assert.equal(m.migrateState(v3({ transport: 'abc', ...mears(false) })).otherTransport, 0, 'not a number');
  assert.equal(m.migrateState(v3({ transport: 40 })).otherTransport, 40, 'no mears block at all');
  assert.equal(m.migrateState(v3({ transport: 40, ...mears(false) })).stateVersion, 4);
});

test('the v3 -> v4 step is idempotent and keeps an otherTransport already saved; v1 and v2 chain through to it', () => {
  const once = m.migrateState({ stateVersion: 3, transport: 40, mears: { enabled: false } });
  assert.deepEqual(m.migrateState(once), once);
  assert.equal(m.migrateState({ stateVersion: 3, transport: 40, otherTransport: 15, mears: { enabled: false } }).otherTransport, 15);
  assert.equal(m.migrateState({ travelers: 2, transport: 80, mears: { enabled: false } }).otherTransport, 80, 'v1');
  assert.equal(m.migrateState({ stateVersion: 2, travelers: 2, transport: 80, mears: { enabled: false } }).otherTransport, 80, 'v2');
  assert.equal(m.migrateState({ stateVersion: 2, travelers: 2, transport: 64, mears: { enabled: true, ages10plus: 2, ways: 2 } }).otherTransport, 0, 'v2, Mears on');
});
