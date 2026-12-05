/**
 * Trip-tab naming, dating and dropdown ordering. Pure functions (no DOM, no gapi) so they can be
 * unit-tested in Node: `npm test`. Loaded in the browser before the sheets scripts.
 */

function formatTripDates(start, end) {
  const fmt = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${fmt(start)} – ${fmt(end)}`;
}

// Full start date (with year) per tab name, read from each tab's saved startDate.
// Tab titles carry no year, so this is what makes the sort year-aware.
const tripStartDates = new Map();

// Number of top rows read from each tab to find its startDate (header + a few keys; stateVersion may come first).
const START_DATE_ROWS = 5;

// The saved startDate (YYYY-MM-DD) from the top rows of a trip tab, found by key, not row position; null if absent or malformed.
function startDateFromRows(rows) {
  if (!Array.isArray(rows)) return null;
  const row = rows.find(r => Array.isArray(r) && r[0] === 'startDate');
  const v = row && row[1];
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

function parseSheetDate(name) {
  // Fallback for tabs with no saved data: month/day from the title, current year
  const m = name.match(/^([A-Za-z]+ \d+)/);
  if (!m) return null;
  const d = new Date(m[1] + ' ' + new Date().getFullYear());
  return isNaN(d) ? null : d;
}

function tripStartDate(name) {
  const iso = tripStartDates.get(name);
  if (iso) {
    const d = new Date(iso + 'T12:00:00');
    if (!isNaN(d)) return d;
  }
  return parseSheetDate(name);
}

function sortSheetNames(sheets) {
  // Chronological by full start date; names without a parseable date go last, alphabetically
  return [...sheets].sort((a, b) => {
    const da = tripStartDate(a), db = tripStartDate(b);
    if (da && db) return da - db || a.localeCompare(b);
    if (da) return -1;
    if (db) return 1;
    return a.localeCompare(b);
  });
}

// Trip names grouped by start year, oldest year first and each year in date order: { years: [{ year, names }], undated: [name] }.
// Tabs with no usable date go in `undated`.
function tripGroups(names) {
  const byYear = new Map();
  const undated = [];
  for (const n of sortSheetNames(names)) {
    const d = tripStartDate(n);
    if (!d) { undated.push(n); continue; }
    const y = d.getFullYear();
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(n);
  }
  return { years: [...byYear].map(([year, ns]) => ({ year, names: ns })), undated };
}

// <option>s for the (hidden) trip list, grouped under a year heading (<optgroup>) by start year.
// Tabs with no usable date go last, ungrouped.
function tripOptionsHtml(names) {
  const esc = n => n.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const opt = n => `<option value="${esc(n)}">${esc(n)}</option>`;
  const { years, undated } = tripGroups(names);
  const groups = years.map(g => `<optgroup label="${g.year}">${g.names.map(opt).join('')}</optgroup>`);
  return groups.join('') + undated.map(opt).join('');
}

// "Dec 22, 2026": a trip's saved start date for the trips list; '' when the tab has no saved start date.
function tripStartText(name) {
  const iso = tripStartDates.get(name);
  const d = iso ? new Date(iso + 'T12:00:00') : null;
  return d && !isNaN(d) ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
}

// "Grand Floridian Resort & Spa" -> "Grand Floridian": how a hotel appears in a trip tab name.
function shortResortName(resort) {
  return resort.replace(/ Resort.*$/, '').replace(/ Hotel.*$/, '').trim();
}

// The pieces of a trip tab name: the date range, then the hotels joined with " + ".
function tripTabParts(start, end, resorts) {
  const parts = [];
  if (start && end) parts.push(formatTripDates(start, end));
  if (resorts.length) parts.push(resorts.map(shortResortName).join(' + '));
  return parts;
}

// Suggested tab name for the open trip, e.g. "Jun 28 – Jul 4 · Grand Floridian"; "New Trip" with no pieces.
function tripTabName(start, end, resorts) {
  const parts = tripTabParts(start, end, resorts);
  return parts.length ? parts.join(' · ') : 'New Trip';
}

// Same for the New Trip form, where an empty result (not just no pieces) falls back to "New Trip".
function newTripFormName(start, end, resorts) {
  return tripTabParts(start, end, resorts).join(' · ') || 'New Trip';
}

// Tab to open on sign-in: the saved one if it still exists, else the trip starting closest to `now`,
// preferring upcoming trips, then the least-past one; the first tab when none has a usable date.
function chooseDefaultTab(sheets, savedTab, now) {
  if (savedTab && sheets.includes(savedTab)) return savedTab;
  let bestTab  = sheets[0];
  let bestDiff = Infinity;

  for (const name of sheets) {
    const d = tripStartDate(name);
    if (!d) continue;
    const diff = d - now;
    // Prefer upcoming trips (diff >= 0), then least-past
    if (Math.abs(diff) < Math.abs(bestDiff) || (diff >= 0 && bestDiff < 0)) {
      bestDiff = diff;
      bestTab  = name;
    }
  }
  return bestTab;
}

if (typeof module !== 'undefined') {
  module.exports = {
    tripStartDates, START_DATE_ROWS, startDateFromRows, formatTripDates, parseSheetDate, tripStartDate, sortSheetNames, tripOptionsHtml, tripGroups, tripStartText,
    shortResortName, tripTabName, newTripFormName, chooseDefaultTab,
  };
}
