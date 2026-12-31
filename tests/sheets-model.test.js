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

test('migrateState upgrades v1 trips (no stateVersion) to v8 and keeps their fields', () => {
  assert.deepEqual(m.migrateState({}), { stateVersion: 8, llppIncluded: [], guests: ONE_ADULT, diningPlan: null, transportItems: [], llTimes: [] });
  assert.deepEqual(m.migrateState({ travelers: 3 }), { travelers: 3, stateVersion: 8, llppIncluded: [], guests: { ages10plus: 3, ages3to9: 0, under3: 0 }, diningPlan: null, transportItems: [], llTimes: [] });
  const withMears = { travelers: 4, transport: 0, mears: { enabled: true, under3: 0, ages3to9: 1, ages10plus: 3, ways: 2 } };
  assert.deepEqual(m.migrateState(withMears), {
    travelers: 4, transport: 0, stateVersion: 8, llppIncluded: [], guests: { ages10plus: 3, ages3to9: 1, under3: 0 }, diningPlan: null, transportItems: [{ id: 1, kind: 'mears', ways: 2 }], llTimes: [],
  });
  const mearsOff = { travelers: 2, transport: 80, mears: { enabled: false, under3: 0, ages3to9: 0, ages10plus: 0, ways: 2 } };
  assert.deepEqual(m.migrateState(mearsOff), {
    travelers: 2, transport: 80, stateVersion: 8, llppIncluded: [], guests: { ages10plus: 2, ages3to9: 0, under3: 0 }, diningPlan: null,
    transportItems: [{ id: 1, kind: 'other', name: 'Other transport', amount: 80 }], llTimes: [],
  });
});

test('a v7 trip gets an empty llTimes list; times already saved are kept', () => {
  assert.deepEqual(m.migrateState({ stateVersion: 7, guests: ONE_ADULT }).llTimes, []);
  const times = [{ date: '2027-01-10', park: 'EPCOT', ride: 'Soarin', pass: 'single', time: '14:35' }];
  assert.deepEqual(m.migrateState({ stateVersion: 7, llTimes: times }).llTimes, times);
  assert.equal(m.migrateState({ stateVersion: 7 }).stateVersion, 8);
});

test('stateFingerprint: return times in another order are no change; a different time is', () => {
  const a = { date: '2027-01-10', park: 'EPCOT', ride: 'Soarin', pass: 'single', time: '14:35' };
  const b = { date: '2027-01-10', park: 'EPCOT', ride: 'Test Track', pass: 'multi', time: '10:00' };
  assert.equal(m.stateFingerprint({ llTimes: [a, b] }), m.stateFingerprint({ llTimes: [b, a] }));
  assert.notEqual(m.stateFingerprint({ llTimes: [a, b] }), m.stateFingerprint({ llTimes: [a, { ...b, time: '10:05' }] }));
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
  const saved = { stateVersion: 8, travelers: 2, guests: { ages10plus: 1, ages3to9: 1, under3: 0 }, transportItems: [{ id: 1, kind: 'other', name: 'Taxi', amount: 25 }] };
  assert.deepEqual(m.migrateState(saved), saved);
  assert.deepEqual(m.migrateState(m.migrateState(saved)), saved);
});

test('migrateState survives a stateVersion round trip through the sheet rows', () => {
  const rows = m.stateToRows({ stateVersion: m.STATE_VERSION, travelers: 2 });
  assert.deepEqual(m.migrateState(m.rowsToState(rows)), { stateVersion: 8, travelers: 2 }); // already current: nothing is added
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
  assert.equal(m.migrateState(v2({})).stateVersion, 8);
});

test('a trip that already has guests keeps them through migration', () => {
  const guests = { ages10plus: 2, ages3to9: 0, under3: 3 };
  assert.deepEqual(m.migrateState({ stateVersion: 2, travelers: 2, guests }).guests, guests);
});

test('extras round-trip through the sheet rows, and a current trip saved without them loads with none (no migration step)', () => {
  const extras = [{ id: 1, kind: 'event', name: "Mickey's Very Merry Christmas Party", date: '2026-12-22', amount: 487.78 }, { id: 2, kind: 'custom', name: 'Spa', amount: 90 }];
  assert.deepEqual(m.rowsToState(m.stateToRows({ stateVersion: 8, extras })).extras, extras);
  const old = { stateVersion: 8, travelers: 2 };
  assert.deepEqual(m.migrateState(old), old, 'a default of [] comes from blankAppState, so nothing is added here');
});

// The v3 -> v4 step split one `transport` amount into Mears + `otherTransport`; v7 then makes both items, so the chain is checked on the items.
const mearsItem = ways => ({ id: 1, kind: 'mears', ways });
const otherItem = (amount, id = 1) => ({ id, kind: 'other', name: 'Other transport', amount });

test('v3 trips (one `transport` amount): Mears on gives a Mears item only (transport was its computed price), Mears off an Other item of the old transport', () => {
  const v3 = over => ({ stateVersion: 3, travelers: 2, guests: ONE_ADULT, llppIncluded: [], ...over });
  const mears = enabled => ({ mears: { enabled, under3: 0, ages3to9: 0, ages10plus: 2, ways: 2 } });
  const on = m.migrateState(v3({ transport: 64, ...mears(true) }));
  assert.deepEqual(on.transportItems, [mearsItem(2)], "Mears on: transport was Mears' price, not an extra amount");
  assert.equal(on.transport, 64, 'the saved transport is left as it was');
  assert.deepEqual(m.migrateState(v3({ transport: 40, ...mears(false) })).transportItems, [otherItem(40)], 'Mears off: the hand-entered amount');
  assert.deepEqual(m.migrateState(v3({ ...mears(false) })).transportItems, [], 'no transport saved');
  assert.deepEqual(m.migrateState(v3({ transport: 'abc', ...mears(false) })).transportItems, [], 'not a number');
  assert.deepEqual(m.migrateState(v3({ transport: 40 })).transportItems, [otherItem(40)], 'no mears block at all');
  assert.equal(m.migrateState(v3({ transport: 40, ...mears(false) })).stateVersion, 8);
});

test('the v3 -> v4 step keeps an otherTransport already saved; v1 and v2 chain through to the items', () => {
  const once = m.migrateState({ stateVersion: 3, transport: 40, mears: { enabled: false } });
  assert.deepEqual(m.migrateState(once), once);
  assert.deepEqual(m.migrateState({ stateVersion: 3, transport: 40, otherTransport: 15, mears: { enabled: false } }).transportItems, [otherItem(15)]);
  assert.deepEqual(m.migrateState({ travelers: 2, transport: 80, mears: { enabled: false } }).transportItems, [otherItem(80)], 'v1');
  assert.deepEqual(m.migrateState({ stateVersion: 2, travelers: 2, transport: 80, mears: { enabled: false } }).transportItems, [otherItem(80)], 'v2');
  assert.deepEqual(m.migrateState({ stateVersion: 2, travelers: 2, transport: 64, mears: { enabled: true, ages10plus: 2, ways: 2 } }).transportItems, [mearsItem(2)], 'v2, Mears on');
});

// ── v4 -> v5: the per-room diningPlans list becomes one diningPlan for the party ──
const plan = (over = {}) => ({ id: 1, label: 'Room', hotelId: 1, type: 'standard', adults: 2, children: 1, nights: 4, adultPerNight: 62.5, childPerNight: 21.25, ...over });
const v4 = extra => ({ stateVersion: 4, guests: ONE_ADULT, otherTransport: 0, llppIncluded: [], ...extra });

test('v4 -> v5 folds two plans into one: people add up, the most nights, the first plan type and prices; planId goes away', () => {
  const dining = [
    { id: 1, planId: 1, credit: 'table', twoCredits: true }, { id: 2, planId: 2, credit: 'snack' },
    { id: 3, credit: 'table' }, { id: 4, planId: 9, credit: 'quick' }, { id: 5 },
  ];
  const out = m.migrateState(v4({ dining, diningPlans: [plan(), plan({ id: 2, type: 'quick', adults: 1, children: 2, nights: 6, adultPerNight: 40, childPerNight: 10 })] }));
  assert.deepEqual(out.diningPlan, { type: 'standard', adults: 3, children: 3, nights: 6, adultPerNight: 62.5, childPerNight: 21.25 });
  assert.equal('diningPlans' in out, false);
  assert.deepEqual(out.dining, [{ id: 1, credit: 'table', twoCredits: true }, { id: 2, credit: 'snack' }, { id: 3 }, { id: 4 }, { id: 5 }], 'plan-paid keep credit; the rest go back to cash');
  assert.equal(out.stateVersion, 8);
});

test('v4 -> v5: a folded party is clamped like a saved plan', () => {
  const out = m.migrateState(v4({ diningPlans: [plan({ adults: 15 }), plan({ id: 2, adults: 15, nights: 90 })] }));
  assert.equal(out.diningPlan.adults, 20);
  assert.equal(out.diningPlan.nights, 60);
});

test('v4 -> v5: an empty list or no key gives diningPlan null, and a reservation credit with no plan is cleared', () => {
  assert.equal(m.migrateState(v4({ diningPlans: [] })).diningPlan, null);
  const none = m.migrateState(v4({ dining: [{ id: 1, credit: 'table', planId: 1 }] }));
  assert.equal(none.diningPlan, null);
  assert.deepEqual(none.dining, [{ id: 1 }]);
  assert.equal('diningPlans' in none, false);
  assert.equal('dining' in m.migrateState(v4({})), false, 'no dining list: none is invented');
});

test('v4 -> v5: a reservation pointing at a missing plan is cash; an existing diningPlan is kept when there is no list', () => {
  const out = m.migrateState(v4({ dining: [{ id: 1, planId: 7, credit: 'quick' }], diningPlans: [plan()] }));
  assert.deepEqual(out.dining, [{ id: 1 }]);
  const keep = { type: 'quick', adults: 1, children: 0, nights: 2, adultPerNight: 50, childPerNight: 0 };
  assert.deepEqual(m.migrateState(v4({ diningPlan: keep })).diningPlan, keep);
});

test('v4 -> v5: a malformed reservation or plan entry is left alone or skipped, never a crash', () => {
  const out = m.migrateState(v4({ dining: [null, { id: 1, planId: 1, credit: 'table' }], diningPlans: [null, plan()] }));
  assert.deepEqual(out.dining, [null, { id: 1, credit: 'table' }]);
  assert.equal(out.diningPlan.adults, 2);
});

test('the current version is left alone: migrating twice equals migrating once, and a v5 plan survives', () => {
  const saved = { stateVersion: 8, guests: ONE_ADULT, diningPlan: { type: 'quick', adults: 2, children: 0, nights: 3, adultPerNight: 55, childPerNight: 0 }, dining: [{ id: 1, credit: 'quick' }] };
  assert.deepEqual(m.migrateState(saved), saved);
  const once = m.migrateState(v4({ diningPlans: [plan()], dining: [{ id: 1, planId: 1, credit: 'table' }] }));
  assert.deepEqual(m.migrateState(once), once);
});

// ── v5 -> v6: a stay may be a typed-in hotel ("Other hotel…") ──
test('v5 -> v6: every saved stay is a listed resort (custom and earlyEntry false); other fields and odd entries are kept', () => {
  const hotels = [{ id: 1, resort: 'Pop Century Resort', checkIn: '2026-12-22', rateValue: 120 }, null, { id: 2, resort: '' }];
  const out = m.migrateState({ stateVersion: 5, hotels });
  assert.deepEqual(out.hotels, [{ id: 1, resort: 'Pop Century Resort', checkIn: '2026-12-22', rateValue: 120, custom: false, earlyEntry: false }, null, { id: 2, resort: '', custom: false, earlyEntry: false }]);
  assert.equal(out.stateVersion, 8);
  assert.equal(hotels[0].custom, undefined, 'the input is not mutated');
  assert.equal('hotels' in m.migrateState({ stateVersion: 5 }), false, 'no hotels list: none is invented');
  const custom = { stateVersion: 8, hotels: [{ id: 1, resort: 'Four Seasons', custom: true, earlyEntry: true }] };
  assert.deepEqual(m.migrateState(custom), custom, 'a v6 typed-in hotel is left alone');
  assert.deepEqual(m.rowsToState(m.stateToRows(custom)).hotels, custom.hotels, 'and round-trips through the sheet rows');
});

// ── v6 -> v7: Getting around becomes a list of items ──
test('v6 -> v7: Mears on becomes a Mears item with its ways, a hand-entered amount an Other item; mears and otherTransport go away', () => {
  const v6 = over => ({ stateVersion: 6, guests: ONE_ADULT, transport: 0, ...over });
  const mears = (enabled, ways) => ({ enabled, under3: 0, ages3to9: 0, ages10plus: 1, ways });
  const both = v6({ mears: mears(true, 1), otherTransport: 30, transport: 46 });
  const snapshot = JSON.parse(JSON.stringify(both));
  const out = m.migrateState(both);
  assert.deepEqual(out.transportItems, [mearsItem(1), otherItem(30, 2)]);
  assert.equal('mears' in out || 'otherTransport' in out, false);
  assert.equal(out.transport, 46, 'the older total is kept');
  assert.deepEqual(both, snapshot, 'the input is not mutated');
  assert.deepEqual(m.migrateState(v6({ mears: mears(false, 2), otherTransport: 0 })).transportItems, [], 'Mears off and no amount: nothing');
  assert.deepEqual(m.migrateState(v6({ mears: mears(true, 'x') })).transportItems, [mearsItem(2)], 'odd ways: round trip');
  assert.deepEqual(m.migrateState(v6({ otherTransport: '12.5' })).transportItems, [otherItem(12.5)], 'an amount saved as text');
  assert.deepEqual(m.migrateState(v6({ otherTransport: -5 })).transportItems, [], 'a negative amount is dropped');
  const kept = v6({ transportItems: [{ id: 4, kind: 'rental', rate: 60, count: 3 }], mears: mears(true, 2) });
  assert.deepEqual(m.migrateState(kept).transportItems, kept.transportItems, 'a list already saved is kept (idempotent)');
  const current = { stateVersion: 8, transportItems: [{ id: 1, kind: 'rideshare', rate: 40, count: 2 }] };
  assert.deepEqual(m.migrateState(current), current);
  assert.deepEqual(m.rowsToState(m.stateToRows(current)).transportItems, current.transportItems, 'the items round-trip through the sheet rows');
});

test('savedAllEdits: an edit made while the save was writing keeps the trip unsaved (regression: it was marked saved)', () => {
  assert.equal(m.savedAllEdits(3, 3), true);
  assert.equal(m.savedAllEdits(3, 4), false);
});

test('stateFingerprint: changing a value and changing it back is no change (regression: the trip stayed unsaved)', () => {
  const base = {
    startDate: '2027-01-10', flights: 300, hotels: [{ id: 1, resort: 'Pop' }],
    activeParkFilters: ['Magic Kingdom', 'EPCOT'], skippedParkDays: ['2027-01-11', '2027-01-12'],
    llspRiders: [['a|2027-01-10', 2]], llmpIncluded: [['b|2027-01-10', true]], llppIncluded: [],
  };
  const same = {
    ...base,
    activeParkFilters: ['EPCOT', 'Magic Kingdom'], // a park toggled off and back on comes back at the end
    skippedParkDays: ['2027-01-12', '2027-01-11'],
    llspRiders: [['z|2027-01-11', 0], ['a|2027-01-10', 2]], // a rider count stepped up and back down to 0
    llmpIncluded: [['c|2027-01-10', false], ['b|2027-01-10', true]], // a pick ticked then unticked
    llppIncluded: [['d|2027-01-10', false]],
  };
  assert.equal(m.stateFingerprint(same), m.stateFingerprint(base));
  assert.notEqual(m.stateFingerprint({ ...base, flights: 301 }), m.stateFingerprint(base));
  assert.notEqual(m.stateFingerprint({ ...base, activeParkFilters: ['EPCOT'] }), m.stateFingerprint(base));
  assert.notEqual(m.stateFingerprint({ ...base, llspRiders: [['a|2027-01-10', 3]] }), m.stateFingerprint(base));
  assert.notEqual(m.stateFingerprint({ ...base, hotels: [{ id: 1, resort: 'Art' }] }), m.stateFingerprint(base));
  assert.equal(m.stateFingerprint({ startDate: 'x' }), m.stateFingerprint({ startDate: 'x' }), 'missing lists are left alone');
});

test('tokenCacheEntry: stores the token with its expiry; nothing for a missing token or expiry', () => {
  assert.deepEqual(m.tokenCacheEntry('tok', 3599, 1000), { token: 'tok', expiresAt: 1000 + 3599 * 1000 });
  assert.deepEqual(m.tokenCacheEntry('tok', '3599', 0), { token: 'tok', expiresAt: 3599 * 1000 }); // Google may send it as a string
  for (const [token, expiresIn] of [['', 3599], [undefined, 3599], [null, 3599], ['tok', undefined], ['tok', 0], ['tok', -5], ['tok', 'soon']]) {
    assert.equal(m.tokenCacheEntry(token, expiresIn, 0), null, `${token} / ${expiresIn}`);
  }
});

test('tokenFromCache: reuses a stored token only while it has more than the margin left', () => {
  const now = 1_000_000;
  const raw = (expiresAt) => JSON.stringify({ token: 'tok', expiresAt });
  assert.deepEqual(m.tokenFromCache(raw(now + 30 * 60 * 1000), now), { token: 'tok', expiresAt: now + 30 * 60 * 1000 });
  assert.deepEqual(m.tokenFromCache(raw(now + m.TOKEN_REUSE_MARGIN_MS), now), { token: 'tok', expiresAt: now + m.TOKEN_REUSE_MARGIN_MS });
  assert.equal(m.tokenFromCache(raw(now + m.TOKEN_REUSE_MARGIN_MS - 1), now), null); // about to run out
  assert.equal(m.tokenFromCache(raw(now - 1), now), null); // expired
});

test('tokenFromCache: nothing usable from missing, bad JSON or incomplete entries', () => {
  const later = Date.now() + 60 * 60 * 1000;
  for (const raw of [null, '', 'not json', 'null', '42', '{}', JSON.stringify({ token: 'tok' }), JSON.stringify({ expiresAt: later }),
    JSON.stringify({ token: '', expiresAt: later }), JSON.stringify({ token: 7, expiresAt: later }), JSON.stringify({ token: 'tok', expiresAt: 'later' })]) {
    assert.equal(m.tokenFromCache(raw, Date.now()), null, String(raw));
  }
});

test('tokenExpired: true at or after a known expiry; an unknown expiry never counts as expired', () => {
  assert.equal(m.tokenExpired(1000, 999), false);
  assert.equal(m.tokenExpired(1000, 1000), true);
  assert.equal(m.tokenExpired(null, 5000), false);
  assert.equal(m.tokenExpired(undefined, 5000), false);
});
