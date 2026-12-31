/**
 * What the Sheets scripts save and load, and the pure rules around it. No DOM, no gapi, so it can be
 * unit-tested in Node: `npm test`. Loaded in the browser before the other sheets scripts.
 */

// App state -> the two-column sheet: a key/value header, then one row per state key (objects as JSON).
function stateToRows(state) {
  const rows = [['key', 'value']];
  for (const [k, v] of Object.entries(state)) {
    rows.push([k, typeof v === 'string' ? v : JSON.stringify(v)]);
  }
  return rows;
}

// Sheet rows (header first) -> app state. Values that are not JSON stay strings; rows without a key are skipped.
function rowsToState(rows) {
  const state = {};
  for (let i = 1; i < rows.length; i++) {
    const [k, v] = rows[i];
    if (!k) continue;
    try { state[k] = JSON.parse(v); } catch { state[k] = v; }
  }
  return state;
}

// Saved-trip format version. A tab saved without `stateVersion` is v1.
const STATE_VERSION = 8;

// Who's going for a trip saved before `guests` existed (v2): the Mears ages when Mears is on and has any (they were the only age data),
// else every traveler as ages 10+. (budget-costs.js has the browser-side helpers; this file stays standalone for Node.)
function guestsForV2(state) {
  const m = state.mears || {};
  const ages = { ages10plus: Number(m.ages10plus) || 0, ages3to9: Number(m.ages3to9) || 0, under3: Number(m.under3) || 0 };
  const hasAges = ages.ages10plus + ages.ages3to9 + ages.under3 > 0;
  if (m.enabled && hasAges) return { ...ages, ages10plus: Math.max(1, ages.ages10plus) }; // at least one guest aged 10+
  return { ages10plus: Number(state.travelers) || 1, ages3to9: 0, under3: 0 };
}

// v5 folded the per-room `diningPlans` list into one `diningPlan` for the party: adults and children add up (clamped like a saved plan: the limits
// are budget-costs.js's DINING_PLAN_PEOPLE_MAX / NIGHTS_MAX, repeated here because this file stays standalone), nights = the largest, type and
// prices = the first plan's. Only the reservations a folded plan was paying keep their credit; `planId` goes away everywhere.
const V5_PEOPLE_MAX = 20;
const V5_NIGHTS_MAX = 60;
const V5_CREDITS = ['table', 'quick', 'snack'];

function foldDiningPlans(plans) {
  const list = plans.filter(p => p && typeof p === 'object');
  if (!list.length) return null;
  const sum = key => Math.min(V5_PEOPLE_MAX, list.reduce((n, p) => n + (Number(p[key]) || 0), 0));
  const [first] = list;
  return {
    type: first.type, adults: sum('adults'), children: sum('children'),
    nights: Math.min(V5_NIGHTS_MAX, Math.max(...list.map(p => Number(p.nights) || 0))),
    adultPerNight: Number(first.adultPerNight) || 0, childPerNight: Number(first.childPerNight) || 0,
  };
}

function migrateDiningPlans(state) {
  const { diningPlans, ...rest } = state;
  const plans = Array.isArray(diningPlans) ? diningPlans : [];
  const diningPlan = plans.length ? foldDiningPlans(plans) : (rest.diningPlan ?? null);
  const ids = new Set(plans.filter(p => p && typeof p === 'object').map(p => p.id));
  const dining = Array.isArray(rest.dining) ? rest.dining.map(res => {
    if (!res || typeof res !== 'object') return res;
    const { planId, ...r } = res;
    if (!(diningPlan && planId != null && ids.has(planId) && V5_CREDITS.includes(r.credit))) { delete r.credit; delete r.twoCredits; }
    return r;
  }) : rest.dining;
  return { ...rest, diningPlan, ...(dining === undefined ? {} : { dining }) };
}

function migrateHotelV6(h) {
  if (!h || typeof h !== 'object') return h;
  return { ...h, custom: Boolean(h.custom), earlyEntry: Boolean(h.earlyEntry) };
}

// v7 turned Getting around into a list of items (`transportItems`): Mears on becomes a Mears item (its one way / round trip kept), a hand-entered
// `otherTransport` amount an Other item. `mears` and `otherTransport` go away. A state that already has the list keeps it (idempotent).
function migrateTransportV7(state) {
  const { mears, otherTransport, ...rest } = state;
  if (Array.isArray(rest.transportItems)) return rest;
  const items = [];
  if (mears?.enabled) items.push({ id: 1, kind: 'mears', ways: Number(mears.ways) === 1 ? 1 : 2 });
  const other = Number(otherTransport) || 0;
  if (other > 0) items.push({ id: items.length + 1, kind: 'other', name: 'Other transport', amount: other });
  return { ...rest, transportItems: items };
}

// One step per version: MIGRATIONS[n] upgrades a vN state to v(N+1). A later PR adds a field + default here.
const MIGRATIONS = {
  1: state => ({ ...state, llppIncluded: state.llppIncluded ?? [] }),
  2: state => ({ ...state, guests: state.guests ?? guestsForV2(state) }),
  // v3 saved one `transport` amount: Mears' computed price while Mears was on, else a hand-entered amount. v4 keeps Mears computed and the
  // hand-entered amount as `otherTransport`.
  3: state => ({ ...state, otherTransport: state.otherTransport ?? (state.mears?.enabled ? 0 : Number(state.transport) || 0) }),
  4: migrateDiningPlans,
  // v6 lets a stay be a typed-in hotel ("Other hotel…"): `custom` and `earlyEntry` on each hotel; every older stay is a listed resort.
  5: state => ({ ...state, ...(Array.isArray(state.hotels) ? { hotels: state.hotels.map(migrateHotelV6) } : {}) }),
  6: migrateTransportV7,
  // v8 adds `llTimes`: manual Lightning Lane return times from the Itinerary (js/planner/ll-times-model.js).
  7: state => ({ ...state, llTimes: state.llTimes ?? [] }),
};

// Upgrade a loaded state to STATE_VERSION. Pure; never mutates its input; a current-version state comes back equal.
function migrateState(state) {
  let current = { ...state };
  let version = Number(current.stateVersion) || 1;
  while (version < STATE_VERSION && MIGRATIONS[version]) {
    current = MIGRATIONS[version](current);
    version++;
  }
  if (version >= STATE_VERSION) current.stateVersion = Math.max(version, Number(state.stateVersion) || 0);
  return current;
}

// The cells below the rows just written, to clear (saved state shrinks when fields are removed).
function staleRowsRange(sheetName, rowCount) {
  return sheetRange(sheetName, `A${rowCount + 1}:B1000`);
}

// An A1 range on a named tab. The name is quoted, and an apostrophe inside it is doubled ("Foster's Birthday" -> 'Foster''s Birthday'!A1);
// an unescaped one is a Google parse error. Build every range with this, never by hand.
function sheetRange(sheetName, a1) {
  return `'${String(sheetName).replace(/'/g, "''")}'!${a1}`;
}

// App state for a brand-new trip from the New Trip form: its dates and who's going (`guests` = { ages10plus, ages3to9, under3 }, at
// least one guest aged 10+). `travelers` is the guest total, which the saved format keeps beside `guests`. No hotel: add it on the Budget tab.
function starterState(startDate, endDate, guests) {
  const count = n => Math.max(0, Math.floor(Number(n)) || 0);
  const g = { ages10plus: Math.max(1, count(guests?.ages10plus)), ages3to9: count(guests?.ages3to9), under3: count(guests?.under3) };
  return { startDate, endDate, travelers: g.ages10plus + g.ages3to9 + g.under3, guests: g, hotels: [] };
}

// Save guard: the data on screen may only be written to the tab it was loaded from (or created for). `loaded` is the tab the screen's data
// came from (null while a load is half-applied or before any load), `current` the tab the app points at. A mismatch silently overwrote another
// trip once (a failed load left the app pointing at the new tab with the old trip's data).
function canSaveTo(loaded, current) {
  return Boolean(current) && loaded === current;
}

// After a save: the trip is clean only if nothing was edited while the write was in flight. `editsAtStart` / `editsNow` are the edit
// counter (markDirty) when the save began and when it finished; an edit in between must stay unsaved, or it would be lost.
function savedAllEdits(editsAtStart, editsNow) {
  return editsAtStart === editsNow;
}

// A comparable string for an app state (getAppState()), so an edit that puts every value back reads as no change. Lists that are sets
// (park filters, skipped park days) are sorted, and the Lightning Lane pick maps drop their "not picked" entries (0 riders / false) and are
// sorted by key: unticking a pick leaves `[key, false]` where there was no entry, and re-adding a park appends it at the end.
const FINGERPRINT_SET_KEYS = ['activeParkFilters', 'skippedParkDays'];
const FINGERPRINT_PICK_KEYS = ['llspRiders', 'llmpIncluded', 'llppIncluded'];
function stateFingerprint(state) {
  const canon = { ...state };
  for (const k of FINGERPRINT_SET_KEYS) {
    if (Array.isArray(canon[k])) canon[k] = [...canon[k]].sort();
  }
  for (const k of FINGERPRINT_PICK_KEYS) {
    if (Array.isArray(canon[k])) canon[k] = canon[k].filter(([, v]) => v).sort(([a], [b]) => String(a).localeCompare(String(b)));
  }
  // Return times: one per date + park + ride, so their order is not a change (clearing a time and setting it again is no change).
  if (Array.isArray(canon.llTimes)) {
    const id = t => `${t?.date}|${t?.park}|${t?.ride}`;
    canon.llTimes = [...canon.llTimes].sort((a, b) => id(a).localeCompare(id(b)));
  }
  return JSON.stringify(canon);
}

// Message to show for a failed gapi call (gapi rejects with { result: { error } }) or a plain Error.
function sheetsErrorMessage(e) {
  return e.result?.error?.message || e.message;
}

// Google access token kept on the device (localStorage, key sheets_access_token) so reopening the app within its ~1 hour lifetime needs no
// token request: on iPhone Safari the page-load request opens a pop-up without a tap, which Safari blocks or asks about. The token can be read
// from storage until it expires; it is removed on sign-out and when Google rejects it.
// A token with less than TOKEN_REUSE_MARGIN_MS left is not reused: it would run out moments after the trip opens.
const TOKEN_REUSE_MARGIN_MS = 5 * 60 * 1000;

// What to store for a token Google just issued (`expiresInSec` = its expires_in), or null when there is nothing usable to store.
function tokenCacheEntry(accessToken, expiresInSec, nowMs) {
  const seconds = Number(expiresInSec);
  if (typeof accessToken !== 'string' || !accessToken || !(seconds > 0)) return null;
  return { token: accessToken, expiresAt: nowMs + seconds * 1000 };
}

// The stored entry (the raw localStorage string) -> { token, expiresAt } if it can still be used at nowMs, else null (missing, bad JSON,
// missing fields, expired or about to).
function tokenFromCache(raw, nowMs) {
  if (!raw) return null;
  let entry;
  try { entry = JSON.parse(raw); } catch { return null; }
  if (!entry || typeof entry.token !== 'string' || !entry.token || !Number.isFinite(entry.expiresAt)) return null;
  return entry.expiresAt - nowMs >= TOKEN_REUSE_MARGIN_MS ? { token: entry.token, expiresAt: entry.expiresAt } : null;
}

// True once a token issued with a known expiry has run out (a token with no known expiry is left to Google to reject).
function tokenExpired(expiresAt, nowMs) {
  return Number.isFinite(expiresAt) && nowMs >= expiresAt;
}

if (typeof module !== 'undefined') {
  module.exports = {
    stateToRows, rowsToState, staleRowsRange, sheetRange, canSaveTo, savedAllEdits, stateFingerprint, starterState, sheetsErrorMessage, STATE_VERSION, migrateState,
    tokenCacheEntry, tokenFromCache, tokenExpired, TOKEN_REUSE_MARGIN_MS,
  };
}
