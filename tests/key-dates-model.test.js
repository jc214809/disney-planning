// Key booking dates (js/planner/key-dates-model.js): the dining / Lightning Lane windows from the trip's stays, and their text.
const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/planner/key-dates-model.js');

const POLY = { name: 'Polynesian Village Resort', checkIn: '2027-05-18', checkOut: '2027-05-21', onsite: true };
const HYATT = { name: 'Hyatt Regency', checkIn: '2027-05-21', checkOut: '2027-05-23', onsite: false };
const MOCK = { start: '2027-05-18', end: '2027-05-23', today: '2026-12-07', hotels: [POLY, HYATT] };
const brief = entries => entries.map(e => `${e.kind} ${e.date} ${e.scope} ${e.coverText} ${e.daysAway}`);

test('split stay: each on-site stay gets its window, off-site days fall back (the approved mock-up)', () => {
  assert.deepEqual(brief(m.keyDates(MOCK)), [
    'dining 2027-03-19 stay May 18–21 102',
    'dining 2027-03-23 offsite May 22–23 106',
    'll 2027-05-11 stay May 18–21 155',
    'll 2027-05-15 offsite May 22–23 159', // 3 days before the ticket's first day (the trip's), not the first off-site day
  ]);
  const [dining] = m.keyDates(MOCK);
  assert.equal(dining.time, '6:00 am');
  assert.equal(dining.scopeText, 'Polynesian Village stay');
  assert.deepEqual(m.keyDates(MOCK)[1].perDay, [{ day: '2027-05-22', opens: '2027-03-23' }, { day: '2027-05-23', opens: '2027-03-24' }]);
});

test('all off-site: dining one day at a time from the first day, Lightning Lane 3 days before the first day', () => {
  const e = m.keyDates({ ...MOCK, hotels: [] });
  assert.deepEqual(brief(e), ['dining 2027-03-19 offsite May 18–23 102', 'll 2027-05-15 offsite May 18–23 159']);
  assert.equal(e[0].perDay.length, 6);
});

test('two on-site stays each open on their own check-in; overlapping days go to the earlier stay', () => {
  const contemporary = { name: 'Contemporary Resort', checkIn: '2027-05-21', checkOut: '2027-05-23', onsite: true };
  const e = m.keyDates({ ...MOCK, hotels: [contemporary, POLY] });
  assert.deepEqual(brief(e.filter(x => x.kind === 'dining')), ['dining 2027-03-19 stay May 18–21 102', 'dining 2027-03-22 stay May 22–23 105']);
  assert.deepEqual(brief(e.filter(x => x.kind === 'll')), ['ll 2027-05-11 stay May 18–21 155', 'll 2027-05-14 stay May 22–23 158']);
});

test('caps: dining covers check-in plus 10 nights, Lightning Lane 14 days; later days fall back to off-site', () => {
  const long = { name: 'Riviera Resort', checkIn: '2027-05-01', checkOut: '2027-05-20', onsite: true };
  const e = m.keyDates({ start: '2027-05-01', end: '2027-05-20', today: '2026-12-07', hotels: [long] });
  assert.deepEqual(brief(e), [
    'dining 2027-03-02 stay May 1–11 85',
    'dining 2027-03-13 offsite May 12–20 96',
    'll 2027-04-24 stay May 1–14 138',
    'll 2027-04-28 offsite May 15–20 142',
  ]);
});

test('a typed-in hotel without Early Entry is off-site; stays with no or backwards dates are ignored', () => {
  const hotels = [{ name: 'Four Seasons', checkIn: '2027-05-18', checkOut: '2027-05-23', onsite: false }, { name: 'X', checkIn: '', checkOut: '', onsite: true },
    { name: 'Y', checkIn: '2027-05-22', checkOut: '2027-05-19', onsite: true }];
  assert.deepEqual(m.keyDates({ ...MOCK, hotels }).map(e => e.scope), ['offsite', 'offsite']);
});

test('no dates, a backwards range, or a trip that has started: nothing', () => {
  assert.deepEqual(m.keyDates({ ...MOCK, start: '' }), []);
  assert.deepEqual(m.keyDates({ ...MOCK, start: '2027-05-24' }), []);
  assert.deepEqual(m.keyDates({ ...MOCK, today: '2027-05-18' }), []);
  assert.deepEqual(m.keyDates(null), []);
});

test('past dates are open; a per-day window counts down to its next day still ahead', () => {
  const e = m.keyDates({ ...MOCK, today: '2027-03-24' });
  const offDining = e.find(x => x.kind === 'dining' && x.scope === 'offsite');
  assert.equal(e.find(x => x.kind === 'dining' && x.scope === 'stay').open, true);
  assert.equal(offDining.open, false);
  assert.equal(offDining.date, '2027-03-24');
  assert.equal(offDining.daysAway, 0);
  const later = m.keyDates({ ...MOCK, today: '2027-03-25' }).find(x => x.kind === 'dining' && x.scope === 'offsite');
  assert.equal(later.open, true);
  assert.equal(later.date, '2027-03-23');
});

test('phone banner: the next date, the time and how many more', () => {
  assert.deepEqual(m.kdBanner(m.keyDates(MOCK)), { title: 'Dining opens Fri, Mar 19', sub: '6:00 am · in 102 days · 3 more dates' });
  const today = m.kdBanner(m.keyDates({ ...MOCK, today: '2027-05-15' }));
  assert.deepEqual(today, { title: 'Lightning Lane opens Sat, May 15', sub: '7:00 am today' });
  assert.deepEqual(m.kdBanner(m.keyDates({ ...MOCK, today: '2027-05-16' })), { title: 'Dining and Lightning Lane are open', sub: 'Booking open now · see dates' });
  assert.equal(m.kdBanner([]), null);
  assert.equal(m.kdBanner(m.keyDates({ ...MOCK, today: '2027-05-14' })).sub, '7:00 am · in 1 day');
});

test('desktop pill text', () => {
  assert.equal(m.kdPillText(m.keyDates(MOCK)), 'Dining opens Mar 19 · 102 days');
  assert.equal(m.kdPillText(m.keyDates({ ...MOCK, today: '2027-05-11' })), 'Lightning Lane opens today · 7:00 am');
  assert.equal(m.kdPillText(m.keyDates({ ...MOCK, today: '2027-05-16' })), 'Booking open now');
  assert.equal(m.kdPillText([]), null);
});

test('budget editor badges: the first window, later ones as chips', () => {
  const e = m.keyDates(MOCK);
  assert.deepEqual(m.kdBadge(e, 'dining'), { main: 'Booking opens Fri, Mar 19, 6am · 102 days', tile: { label: 'Opens', value: 'Mar 19' }, chips: ['May 22–23: Mar 23, 24'] });
  assert.deepEqual(m.kdBadge(e, 'll'), { main: 'Booking opens Tue, May 11, 7am · 155 days', tile: { label: 'Opens', value: 'May 11' }, chips: ['May 22–23: May 15'] });
  assert.deepEqual(m.kdBadge(m.keyDates({ ...MOCK, today: '2027-05-12' }), 'll'), { main: 'Booking open now', tile: { label: 'Booking', value: 'Open' }, chips: ['May 22–23: May 15'] });
  assert.deepEqual(m.kdBadge(m.keyDates({ ...MOCK, today: '2027-05-16' }), 'll'), { main: 'Booking open now', tile: { label: 'Booking', value: 'Open' }, chips: ['May 22–23: open'] });
  assert.deepEqual(m.kdBadge(m.keyDates({ ...MOCK, today: '2027-05-11' }), 'll').tile, { label: 'Opens', value: 'Today' });
  assert.equal(m.kdBadge([], 'dining'), null);
});

test('source line names each stay', () => {
  assert.equal(m.kdSourceText(m.keyDates(MOCK)), 'From your hotels: Polynesian Village May 18–21, off-site May 22–23.');
  assert.equal(m.kdSourceText([]), '');
});

test('text helpers', () => {
  assert.equal(m.kdRange('2027-05-30', '2027-06-02'), 'May 30–Jun 2');
  assert.equal(m.kdRange('2027-05-18', '2027-05-18'), 'May 18');
  assert.equal(m.kdDateList(['2027-03-31', '2027-04-01']), 'Mar 31, Apr 1');
  assert.equal(m.kdDateList(['2027-03-23', '2027-03-24', '2027-03-25', '2027-03-26']), 'Mar 23–26, daily');
  assert.deepEqual([-1, 0, 1, 5].map(m.kdCountdown), ['Open now', 'Today', '1 day', '5 days']);
  assert.equal(m.kdShortName('Grand Floridian Resort & Spa'), 'Grand Floridian');
  assert.equal(m.kdShortName('Swan Hotel'), 'Swan');
  assert.equal(m.kdShortName(''), 'Hotel');
  assert.equal(m.kdAddDays('2027-03-13', 1), '2027-03-14'); // across the DST change
});

test('.ics: one event per window (per day for off-site dining), Eastern time, CRLF, escaped text', () => {
  const [stay, offsite] = m.keyDates(MOCK);
  const one = m.kdIcs(stay, '20261207T120000Z');
  assert.equal(one.filename, 'dining-opens-2027-03-19.ics');
  assert.match(one.text, /^BEGIN:VCALENDAR\r\n/);
  assert.match(one.text, /END:VCALENDAR\r\n$/);
  assert.doesNotMatch(one.text, /[^\r]\n/);
  assert.equal(one.text.match(/BEGIN:VEVENT/g).length, 1);
  assert.match(one.text, /DTSTART;TZID=America\/New_York:20270319T060000/);
  assert.match(one.text, /TZID:America\/New_York/);
  assert.match(one.text, /DESCRIPTION:Dining for Polynesian Village stay\\, May 18–21\. Book/);
  // Two reminders per event: the day before and 15 minutes before.
  assert.equal(one.text.match(/BEGIN:VALARM/g).length, 2);
  assert.match(one.text, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Disney dining reservations open tomorrow\r\nTRIGGER:-P1D\r\nEND:VALARM/);
  assert.match(one.text, /DESCRIPTION:Disney dining reservations open in 15 minutes\r\nTRIGGER:-PT15M\r\nEND:VALARM/);
  const daily = m.kdIcs(offsite, '20261207T120000Z');
  assert.equal(daily.text.match(/BEGIN:VEVENT/g).length, 2);
  assert.match(daily.text, /DTSTART;TZID=America\/New_York:20270324T060000/);
  const ll = m.kdIcs(m.keyDates(MOCK)[2], '20261207T120000Z');
  assert.equal(ll.filename, 'lightning-lane-opens-2027-05-11.ics');
  assert.match(ll.text, /DTSTART;TZID=America\/New_York:20270511T070000/);
  // A per-day window partly open only adds the days still ahead.
  const partly = m.keyDates({ ...MOCK, today: '2027-03-24' }).find(x => x.kind === 'dining' && x.scope === 'offsite');
  assert.equal(m.kdIcs(partly, '20270324T120000Z').text.match(/BEGIN:VEVENT/g).length, 1);
});
