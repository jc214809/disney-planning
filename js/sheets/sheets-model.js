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
const STATE_VERSION = 4;

// Who's going for a trip saved before `guests` existed (v2): the Mears ages when Mears is on and has any (they were the only age data),
// else every traveler as ages 10+. (budget-costs.js has the browser-side helpers; this file stays standalone for Node.)
function guestsForV2(state) {
  const m = state.mears || {};
  const ages = { ages10plus: Number(m.ages10plus) || 0, ages3to9: Number(m.ages3to9) || 0, under3: Number(m.under3) || 0 };
  const hasAges = ages.ages10plus + ages.ages3to9 + ages.under3 > 0;
  if (m.enabled && hasAges) return { ...ages, ages10plus: Math.max(1, ages.ages10plus) }; // at least one guest aged 10+
  return { ages10plus: Number(state.travelers) || 1, ages3to9: 0, under3: 0 };
}

// One step per version: MIGRATIONS[n] upgrades a vN state to v(N+1). A later PR adds a field + default here.
const MIGRATIONS = {
  1: state => ({ ...state, llppIncluded: state.llppIncluded ?? [] }),
  2: state => ({ ...state, guests: state.guests ?? guestsForV2(state) }),
  // v3 saved one `transport` amount: Mears' computed price while Mears was on, else a hand-entered amount. v4 keeps Mears computed and the
  // hand-entered amount as `otherTransport`.
  3: state => ({ ...state, otherTransport: state.otherTransport ?? (state.mears?.enabled ? 0 : Number(state.transport) || 0) }),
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

// Message to show for a failed gapi call (gapi rejects with { result: { error } }) or a plain Error.
function sheetsErrorMessage(e) {
  return e.result?.error?.message || e.message;
}

if (typeof module !== 'undefined') {
  module.exports = { stateToRows, rowsToState, staleRowsRange, sheetRange, canSaveTo, starterState, sheetsErrorMessage, STATE_VERSION, migrateState };
}
