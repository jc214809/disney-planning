/**
 * What the Sheets scripts save and load, and the pure rules around it. No DOM, no gapi, so it can be
 * unit-tested in Node: `npm test`. Loaded in the browser before the other sheets scripts.
 */

const OFF_SITE_RESORT = 'Off-site / Day Guest';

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

// The cells below the rows just written, to clear (saved state shrinks when fields are removed).
function staleRowsRange(sheetName, rowCount) {
  return `'${sheetName}'!A${rowCount + 1}:B1000`;
}

// App state for a brand-new trip from the New Trip form: its dates, travelers and (unless off-site) one hotel.
function starterState(startDate, endDate, travelers, resortName) {
  const hotels = (resortName && resortName !== OFF_SITE_RESORT)
    ? [{ id: 1, resort: resortName, checkIn: startDate, checkOut: endDate, ratePerNight: 0 }]
    : [];
  return { startDate, endDate, travelers, hotels };
}

// Message to show for a failed gapi call (gapi rejects with { result: { error } }) or a plain Error.
function sheetsErrorMessage(e) {
  return e.result?.error?.message || e.message;
}

if (typeof module !== 'undefined') {
  module.exports = { OFF_SITE_RESORT, stateToRows, rowsToState, staleRowsRange, starterState, sheetsErrorMessage };
}
