const test = require('node:test');
const assert = require('node:assert/strict');
const t = require('../js/sheets/trip-sort.js');

test.beforeEach(() => { t.tripStartDates.clear(); t.tripEndDates.clear(); });

test('sorts by saved full start date across years, not month/day', () => {
  t.tripStartDates.set('Jan 5 – Jan 9 · A', '2027-01-05');
  t.tripStartDates.set('Dec 28 – Jan 3 · B', '2026-12-28');
  t.tripStartDates.set('Mar 1 – Mar 5 · C', '2026-03-01');
  assert.deepEqual(
    t.sortSheetNames(['Jan 5 – Jan 9 · A', 'Dec 28 – Jan 3 · B', 'Mar 1 – Mar 5 · C']),
    ['Mar 1 – Mar 5 · C', 'Dec 28 – Jan 3 · B', 'Jan 5 – Jan 9 · A'],
  );
});

test('tabs without saved data fall back to title month/day; unparseable names go last', () => {
  t.tripStartDates.set('Sep 1 – Sep 5 · X', '2026-09-01');
  const names = ['Misc notes', 'Sep 1 – Sep 5 · X', 'Jan 2 – Jan 6 · Legacy'];
  const sorted = t.sortSheetNames(names);
  assert.equal(sorted[sorted.length - 1], 'Misc notes');
  assert.equal(sorted.length, 3);
});

test('groups options under a year heading by start year', () => {
  t.tripStartDates.set('Dec 28 – Jan 3 · B', '2026-12-28');
  t.tripStartDates.set('Jan 5 – Jan 9 · A', '2027-01-05');
  const html = t.tripOptionsHtml(['Jan 5 – Jan 9 · A', 'Dec 28 – Jan 3 · B', 'Misc']);
  assert.match(html, /<optgroup label="2026">.*Dec 28.*<\/optgroup><optgroup label="2027">.*Jan 5.*<\/optgroup><option value="Misc">/);
});

test('escapes quotes and ampersands in option values', () => {
  t.tripStartDates.set('Jun 1 – Jun 5 · Beach & "Club"', '2026-06-01');
  const html = t.tripOptionsHtml(['Jun 1 – Jun 5 · Beach & "Club"']);
  assert.ok(html.includes('value="Jun 1 – Jun 5 · Beach &amp; &quot;Club&quot;"'));
});

test('tripGroups: years oldest first, each in date order, undated tabs apart', () => {
  t.tripStartDates.set('Dec 28 – Jan 3 · B', '2026-12-28');
  t.tripStartDates.set('Jan 5 – Jan 9 · A', '2027-01-05');
  t.tripStartDates.set('Mar 1 – Mar 5 · C', '2026-03-01');
  assert.deepEqual(t.tripGroups(['Jan 5 – Jan 9 · A', 'Misc', 'Dec 28 – Jan 3 · B', 'Mar 1 – Mar 5 · C']), {
    years: [{ year: 2026, names: ['Mar 1 – Mar 5 · C', 'Dec 28 – Jan 3 · B'] }, { year: 2027, names: ['Jan 5 – Jan 9 · A'] }],
    undated: ['Misc'],
  });
});

test('tripDatesText: one month once, two months both, no year; start only without a usable end; nothing without a start', () => {
  t.setTripDates('Same', '2027-05-22', '2027-05-26');
  assert.equal(t.tripDatesText('Same'), 'May 22–26');
  t.setTripDates('Cross', '2026-12-29', '2027-01-02');
  assert.equal(t.tripDatesText('Cross'), 'Dec 29 – Jan 2');
  t.setTripDates('Months', '2027-05-30', '2027-06-03');
  assert.equal(t.tripDatesText('Months'), 'May 30 – Jun 3');
  t.setTripDates('NoEnd', '2026-12-22', null);
  assert.equal(t.tripDatesText('NoEnd'), 'Dec 22');
  t.setTripDates('OneDay', '2026-12-22', '2026-12-22');
  assert.equal(t.tripDatesText('OneDay'), 'Dec 22');
  t.setTripDates('Backwards', '2026-12-22', '2026-12-20');
  assert.equal(t.tripDatesText('Backwards'), 'Dec 22');
  t.tripStartDates.set('Bad', 'nonsense');
  assert.equal(t.tripDatesText('Bad'), '');
  assert.equal(t.tripDatesText('Unknown'), '');
});

test('setTripDates clears a stale end date; renameTripDates moves both dates', () => {
  t.setTripDates('A', '2027-05-22', '2027-05-26');
  t.setTripDates('A', '2027-05-22', '');
  assert.equal(t.tripEndDates.has('A'), false);
  t.setTripDates('A', '2027-05-22', '2027-05-26');
  t.renameTripDates('A', 'B');
  assert.equal(t.tripDatesText('B'), 'May 22–26');
  assert.equal(t.tripStartDates.has('A') || t.tripEndDates.has('A'), false);
});

test('formatTripDates has no year', () => {
  assert.doesNotMatch(t.formatTripDates('2026-12-28', '2027-01-03'), /20\d\d/);
});

test('shortResortName drops the Resort/Hotel suffix', () => {
  assert.equal(t.shortResortName('Grand Floridian Resort & Spa'), 'Grand Floridian');
  assert.equal(t.shortResortName('Contemporary Hotel Tower'), 'Contemporary');
  assert.equal(t.shortResortName('Art of Animation'), 'Art of Animation');
});

test('tripTabName joins dates and hotels, falls back to New Trip', () => {
  const dates = t.formatTripDates('2027-06-28', '2027-07-04');
  assert.equal(t.tripTabName('2027-06-28', '2027-07-04', ['Grand Floridian Resort & Spa', 'Yacht Club Resort']), `${dates} · Grand Floridian + Yacht Club`);
  assert.equal(t.tripTabName('2027-06-28', '', ['Yacht Club Resort']), 'Yacht Club');
  assert.equal(t.tripTabName('2027-06-28', '2027-07-04', []), dates);
  assert.equal(t.tripTabName('', '', []), 'New Trip');
});

test('tripTabName and newTripFormName differ only when a hotel shortens to nothing', () => {
  assert.equal(t.tripTabName('', '', [' Resort']), '');
  assert.equal(t.newTripFormName('', '', [' Resort']), 'New Trip');
  assert.equal(t.newTripFormName('', '', []), 'New Trip');
  assert.equal(t.newTripFormName('2027-06-28', '2027-07-04', ['Yacht Club Resort']), `${t.formatTripDates('2027-06-28', '2027-07-04')} · Yacht Club`);
});

test('chooseDefaultTab prefers the saved tab, then the nearest upcoming trip', () => {
  t.tripStartDates.set('Past', '2026-11-01');
  t.tripStartDates.set('Soon', '2026-12-20');
  t.tripStartDates.set('Later', '2027-06-28');
  const now = new Date('2026-12-02T00:00:00');
  assert.equal(t.chooseDefaultTab(['Past', 'Soon', 'Later'], 'Later', now), 'Later');
  assert.equal(t.chooseDefaultTab(['Past', 'Soon', 'Later'], 'Gone', now), 'Soon');
  assert.equal(t.chooseDefaultTab(['Past', 'Soon', 'Later'], null, now), 'Soon');
});

test('chooseDefaultTab picks the least-past trip when all are past, and the first tab when none has a date', () => {
  t.tripStartDates.set('Old', '2025-01-01');
  t.tripStartDates.set('Recent', '2026-11-20');
  const now = new Date('2026-12-02T00:00:00');
  assert.equal(t.chooseDefaultTab(['Old', 'Recent'], null, now), 'Recent');
  assert.equal(t.chooseDefaultTab(['Notes', 'More notes'], null, now), 'Notes');
});

test('chooseDefaultTab prefers an upcoming trip over a nearer past one', () => {
  t.tripStartDates.set('Yesterday', '2026-12-01');
  t.tripStartDates.set('Next week', '2026-12-09');
  assert.equal(t.chooseDefaultTab(['Yesterday', 'Next week'], null, new Date('2026-12-02T00:00:00')), 'Next week');
});

test('startDateFromRows finds startDate by key wherever it sits in the top rows', () => {
  const head = ['key', 'value'];
  assert.equal(t.startDateFromRows([head, ['stateVersion', '2'], ['startDate', '2027-06-28']]), '2027-06-28');
  assert.equal(t.startDateFromRows([head, ['startDate', '2027-06-28'], ['endDate', '2027-07-04']]), '2027-06-28');
});

test('endDateFromRows finds endDate by key in the same top rows', () => {
  const head = ['key', 'value'];
  assert.equal(t.endDateFromRows([head, ['stateVersion', '2'], ['startDate', '2027-06-28'], ['endDate', '2027-07-04']]), '2027-07-04');
  assert.equal(t.endDateFromRows([head, ['startDate', '2027-06-28']]), null);
  assert.equal(t.endDateFromRows([head, ['endDate', 'July 4']]), null);
});

test('startDateFromRows returns null for missing, malformed or empty input', () => {
  const head = ['key', 'value'];
  assert.equal(t.startDateFromRows([head, ['stateVersion', '2'], ['endDate', '2027-07-04']]), null);
  assert.equal(t.startDateFromRows([head, ['startDate', 'June 28']]), null);
  assert.equal(t.startDateFromRows([head, ['startDate']]), null);
  assert.equal(t.startDateFromRows([head, ['startDate', 20270628]]), null);
  assert.equal(t.startDateFromRows([head, null, 'x', []]), null);
  assert.equal(t.startDateFromRows([]), null);
  assert.equal(t.startDateFromRows(undefined), null);
});
