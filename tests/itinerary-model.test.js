const test = require('node:test');
const assert = require('node:assert/strict');
const { buildItinerary, itinClock, itinDayHeading, itinMainPark, llPicks } = require('../js/planner/itinerary-model.js');
const { buildAgenda } = require('../js/planner/agenda-model.js');
const { processParkSchedules } = require('../js/planner/planner-data.js');

// A three-day trip (Jan 6-8, 2027) at Magic Kingdom and Hollywood Studios, built through the real schedule processor.
function sampleData() {
  const results = {};
  const day = (date, purchases, extra = []) => ({
    schedule: [
      { date, type: 'OPERATING', openingTime: `${date}T09:00:00-05:00`, closingTime: `${date}T22:00:00-05:00`, purchases },
      ...extra.map(e => ({ date, ...e })),
    ],
  });
  const ride = name => ({ name: `Lightning Lane for ${name}`, type: 'ATTRACTION', available: true, price: { amount: 2000, formatted: '$20' } });
  const multi = { name: 'Lightning Lane Multi Pass', type: 'PACKAGE', available: true, price: { amount: 3500, formatted: '$35' } };
  const early = date => ({ type: 'EXTRA_HOURS', description: 'Early Entry', openingTime: `${date}T08:30:00-05:00`, closingTime: `${date}T09:00:00-05:00` });
  const party = date => ({ type: 'TICKETED_EVENT', description: 'Special Ticketed Event', openingTime: `${date}T19:00:00-05:00`, closingTime: `${date}T23:59:00-05:00` });
  const dates = ['2027-01-06', '2027-01-07', '2027-01-08'];
  processParkSchedules(results, { name: 'Magic Kingdom' }, dates.map(d => day(d, [ride('TRON'), multi], [early(d), party(d)])), dates[0], dates[2]);
  processParkSchedules(results, { name: 'Hollywood Studios' }, dates.map(d => day(d, [ride('Rise of the Resistance'), multi], [early(d)])), dates[0], dates[2]);
  return results;
}

const EVENTS = { '2027-01-07': [{ name: "Mickey's Very Merry Christmas Party", park: 'Magic Kingdom', requiresTicket: true, priceAdult: 200 }] };
const RESTAURANTS = { 1: { id: 1, name: "'Ohana", location: 'Polynesian' }, 2: { id: 2, name: 'Be Our Guest', location: 'Magic Kingdom' }, 3: { id: 3, name: 'Sci-Fi Dine-In Theater', location: 'Hollywood Studios' } };

function agendaDays(over = {}) {
  return buildAgenda(sampleData(), {
    eventsFor: date => EVENTS[date] || [], riders: new Map(), included: new Map(), travelers: 4, tierOnDate: () => 'deluxe', showPremier: false,
    parks: new Set(['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom']), fmtTime: iso => iso, extras: [], ...over,
  });
}

const itinCtx = (over = {}) => ({
  dining: [], restaurantFor: id => RESTAURANTS[id] || null, hotels: [], extras: [], arriveAt: '', departAt: '', travelers: 4, today: '2026-12-16', ...over,
});

const build = (agendaOver = {}, ctxOver = {}) => buildItinerary(agendaDays(agendaOver), sampleData(), itinCtx(ctxOver));
const rows = day => day.items.map(i => [i.time, i.title]);

test('itinClock reads the clock time as written (park local time, never converted) and rejects bad values', () => {
  assert.deepEqual(itinClock('2027-01-06T08:30:00-05:00'), { min: 510, text: '8:30 AM' });
  assert.deepEqual(itinClock('2027-01-06T00:05'), { min: 5, text: '12:05 AM' });
  assert.deepEqual(itinClock('2027-01-06T12:00'), { min: 720, text: '12:00 PM' });
  assert.equal(itinClock('2027-01-06'), null);
  assert.equal(itinClock('2027-01-06T25:00'), null);
  assert.equal(itinClock(undefined), null);
});

test('itinDayHeading is the short weekday and date', () => {
  assert.equal(itinDayHeading('2027-01-06'), 'Wed, Jan 6');
});

test('a trip with nothing planned is empty, and each day is still listed', () => {
  const model = build();
  assert.equal(model.empty, true);
  assert.deepEqual(model.days.map(d => [d.heading, d.label, d.items.length]), [['Wed, Jan 6', 'Arrival', 0], ['Thu, Jan 7', '', 0], ['Fri, Jan 8', 'Departure', 0]]);
});

test('flights: landing on the first day, flight home on the last; a time on another day is left out', () => {
  const model = build({}, { arriveAt: '2027-01-06T10:05', departAt: '2027-01-08T18:00' });
  assert.deepEqual(rows(model.days[0]), [['10:05 AM', 'Flight lands']]);
  assert.deepEqual(rows(model.days[2]), [['6:00 PM', 'Flight home']]);
  assert.equal(build({}, { arriveAt: '2027-01-07T10:05' }).days[0].items.length, 0);
});

test('hotel: check-in with the nights, check-out on its day, nothing on the nights between', () => {
  const hotels = [{ resort: 'Polynesian Village Resort', checkIn: '2027-01-06', checkOut: '2027-01-08' }];
  const model = build({}, { hotels });
  assert.deepEqual(model.days[0].items.map(i => [i.time, i.title, i.detail]), [['Check-in', 'Polynesian Village Resort', '2 nights']]);
  assert.equal(model.days[1].items.length, 0);
  assert.deepEqual(rows(model.days[2]), [['Check-out', 'Polynesian Village Resort']]);
  assert.equal(build({}, { hotels: [{ resort: '', checkIn: '2027-01-06', checkOut: '' }] }).days[0].items[0].title, 'Your hotel');
});

test('a park with picks: Early Entry opening row, then one Lightning Lane line with the passes and rides', () => {
  const riders = new Map([['TRON|2027-01-07', 2]]);
  const included = new Map([['Magic Kingdom|2027-01-07', true]]);
  const day = build({ riders, included }).days[1];
  assert.equal(day.label, 'Magic Kingdom');
  assert.deepEqual(day.items.map(i => [i.kind, i.time, i.title, i.detail]), [
    ['park', '8:30 AM', 'Magic Kingdom', 'Early Entry · open 9:00 AM – 10:00 PM'],
    ['ll', '', 'Lightning Lane', ''],
  ]);
  assert.deepEqual(day.items[1].ll, { premier: false, multi: true, rides: [{ name: 'TRON', riders: 2 }] });
});

test('without a resort stay the park opens at its regular time', () => {
  const day = build({ tierOnDate: () => '', included: new Map([['Magic Kingdom|2027-01-07', true]]) }).days[1];
  assert.deepEqual([day.items[0].time, day.items[0].detail], ['9:00 AM', 'Open 9:00 AM – 10:00 PM']);
});

test('no Multi Pass, rides at two parks: the park of the earliest meal is the main park, whatever the park order', () => {
  const riders = new Map([['TRON|2027-01-07', 4], ['Rise of the Resistance|2027-01-07', 4]]);
  const dining = [
    { restaurantId: 2, date: '2027-01-07T18:00', meal: 'Dinner', adults: 4 },
    { restaurantId: 3, date: '2027-01-07T12:15', meal: 'Lunch', adults: 4 },
  ];
  const day = build({ riders }, { dining }).days[1];
  assert.equal(day.label, 'Hollywood Studios · Magic Kingdom');
  assert.deepEqual(day.items.filter(i => i.kind === 'park').map(i => [i.time, i.title, i.detail]), [
    ['8:30 AM', 'Hollywood Studios', 'Early Entry · open 9:00 AM – 10:00 PM'],
    ['', 'Magic Kingdom', 'Park hop · open 9:00 AM – 10:00 PM'],
  ]);
});

test('no Multi Pass and nothing else to go on: no main park, no Early Entry, each park without a time', () => {
  const riders = new Map([['TRON|2027-01-07', 4], ['Rise of the Resistance|2027-01-07', 4]]);
  const day = build({ riders }).days[1];
  assert.deepEqual(day.items.filter(i => i.kind === 'park').map(i => [i.time, i.title, i.detail]), [
    ['', 'Magic Kingdom', 'Open 9:00 AM – 10:00 PM'],
    ['', 'Hollywood Studios', 'Open 9:00 AM – 10:00 PM'],
  ]);
});

test('itinMainPark: the Multi Pass park wins over a meal elsewhere and over park order', () => {
  const day = { parks: [{ name: 'Magic Kingdom', singles: [{ riders: 2 }] }, { name: 'Hollywood Studios', multi: { included: true } }] };
  const dining = [{ res: { date: '2027-01-07T08:00', meal: 'Breakfast' }, restaurant: { location: 'Magic Kingdom' } }];
  assert.equal(itinMainPark(day, ['Magic Kingdom', 'Hollywood Studios'], dining), 'Hollywood Studios');
  assert.equal(itinMainPark({ parks: [{ name: 'EPCOT', premier: [{ included: true }] }] }, ['Magic Kingdom', 'EPCOT'], []), 'EPCOT');
  assert.equal(itinMainPark({ parks: [] }, ['Animal Kingdom'], []), 'Animal Kingdom');
  assert.equal(itinMainPark({ parks: [] }, [], []), '');
});

test('dining: sorted into the day by time, with meal, place and guests; a park restaurant makes that the day\'s park', () => {
  const dining = [
    { id: 1, restaurantId: 3, date: '2027-01-07T12:15', meal: 'Lunch', adults: 2, children: 2 },
    { id: 2, restaurantId: 1, date: '2027-01-07T08:00', meal: 'Breakfast', adults: 1, children: 0 },
    { id: 3, restaurantId: 2, date: '2027-01-09T12:00', meal: 'Lunch', adults: 2, children: 0 },
  ];
  const day = build({}, { dining }).days[1];
  assert.equal(day.label, 'Hollywood Studios');
  assert.deepEqual(day.items.map(i => [i.time, i.title, i.detail]), [
    ['8:00 AM', "'Ohana", 'Breakfast · Polynesian · 1 guest'],
    ['8:30 AM', 'Hollywood Studios', 'Early Entry · open 9:00 AM – 10:00 PM'],
    ['12:15 PM', 'Sci-Fi Dine-In Theater', 'Lunch · Hollywood Studios · 4 guests'],
  ]);
});

test('dining: no time sorts by meal with a blank time column; an unknown restaurant uses the typed name or a fallback', () => {
  const dining = [
    { restaurantId: null, _nameInput: 'Pizza place', date: '2027-01-06', meal: 'Dinner', adults: 2 },
    { restaurantId: 99, date: '2027-01-06', meal: 'Breakfast' },
  ];
  const items = build({}, { dining }).days[0].items;
  assert.deepEqual(items.map(i => [i.time, i.title, i.detail]), [['', 'Dining reservation', 'Breakfast'], ['', 'Pizza place', 'Dinner · 2 guests']]);
});

test('a paid event in the budget shows at its schedule start time and park; a custom extra with a date sorts last', () => {
  const extras = [
    { id: 1, kind: 'custom', name: 'Spa day', date: '2027-01-07', amount: 100 },
    { id: 2, kind: 'event', name: "Mickey's Very Merry Christmas Party", date: '2027-01-07', amount: 800 },
    { id: 3, kind: 'custom', name: 'Souvenirs', amount: 50 },
  ];
  const day = build({}, { extras }).days[1];
  assert.equal(day.label, 'Magic Kingdom');
  assert.deepEqual(day.items.map(i => [i.kind, i.time, i.title]), [
    ['park', '8:30 AM', 'Magic Kingdom'],
    ['event', '7:00 PM', "Mickey's Very Merry Christmas Party"],
    ['extra', '', 'Spa day'],
  ]);
});

test('an event extra no longer in the events data still shows, without a time', () => {
  const extras = [{ id: 1, kind: 'event', name: 'Gone Party', date: '2027-01-06', amount: 10 }];
  assert.deepEqual(build({}, { extras }).days[0].items.map(i => [i.kind, i.time, i.title, i.detail]), [['event', '', 'Gone Party', '']]);
});

test('a full arrival day keeps time order: flight, check-in, dinner', () => { // check-in right after the flight
  const model = build({}, {
    arriveAt: '2027-01-06T10:05', hotels: [{ resort: 'Polynesian', checkIn: '2027-01-06', checkOut: '2027-01-08' }],
    dining: [{ restaurantId: 1, date: '2027-01-06T18:30', meal: 'Dinner', adults: 4 }],
  });
  assert.deepEqual(rows(model.days[0]), [['10:05 AM', 'Flight lands'], ['Check-in', 'Polynesian'], ['6:30 PM', "'Ohana"]]);
  assert.equal(model.empty, false);
});

test('today is marked', () => {
  assert.deepEqual(build({}, { today: '2027-01-07' }).days.map(d => d.today), [false, true, false]);
});

test('llPicks: Premier, whole-party riders shown as 0, nothing picked is null', () => {
  const park = { premier: [{ included: true }], multi: { included: false }, singles: [{ name: 'A', riders: 4 }, { name: 'B', riders: 0 }] };
  assert.deepEqual(llPicks(park, 4), { premier: true, multi: false, rides: [{ name: 'A', riders: 0 }] });
  assert.equal(llPicks({ premier: [], multi: null, singles: [] }, 4), null);
});

// Regressions from Joel's trip (2026-12-16): Early Entry on fly-in day, and a single ride at another park taking the day's Early Entry.
test('fly-in day: landing after Early Entry starts drops it, and a park already open when you land comes after the flight, with no time', () => {
  const included = new Map([['Magic Kingdom|2027-01-06', true]]);
  const day = build({ included }, { arriveAt: '2027-01-06T10:05' }).days[0];
  assert.deepEqual(day.items.map(i => [i.kind, i.time, i.title, i.detail]), [
    ['flight', '10:05 AM', 'Flight lands', ''],
    ['park', '', 'Magic Kingdom', 'Open 9:00 AM – 10:00 PM'],
    ['ll', '', 'Lightning Lane', ''],
  ]);
});

test('fly-in day: landing before Early Entry keeps it', () => {
  const included = new Map([['Magic Kingdom|2027-01-06', true]]);
  const day = build({ included }, { arriveAt: '2027-01-06T07:00' }).days[0];
  assert.deepEqual(day.items.map(i => [i.time, i.title, i.detail]).slice(0, 2), [
    ['7:00 AM', 'Flight lands', ''],
    ['8:30 AM', 'Magic Kingdom', 'Early Entry · open 9:00 AM – 10:00 PM'],
  ]);
});

test('the Multi Pass park is the day\'s park even when the ride park comes first in park order (the Guardians case)', () => {
  const riders = new Map([['TRON|2027-01-07', 2]]);
  const included = new Map([['Hollywood Studios|2027-01-07', true]]);
  const day = build({ riders, included }).days[1];
  assert.equal(day.label, 'Hollywood Studios · Magic Kingdom');
  assert.deepEqual(day.items.map(i => [i.kind, i.time, i.title, i.detail]), [
    ['park', '8:30 AM', 'Hollywood Studios', 'Early Entry · open 9:00 AM – 10:00 PM'],
    ['ll', '', 'Lightning Lane', ''],
    ['park', '', 'Magic Kingdom', 'Park hop · open 9:00 AM – 10:00 PM'],
    ['ll', '', 'Lightning Lane', ''],
  ]);
  assert.deepEqual(day.items[3].ll.rides, [{ name: 'TRON', riders: 2 }]);
});

test('no Multi Pass: the park with a meal is the day\'s park; the ride\'s park is a hop after lunch', () => {
  const riders = new Map([['TRON|2027-01-07', 4]]);
  const dining = [{ restaurantId: 3, date: '2027-01-07T12:15', meal: 'Lunch', adults: 4 }];
  const day = build({ riders }, { dining }).days[1];
  assert.equal(day.label, 'Hollywood Studios · Magic Kingdom');
  assert.deepEqual(rows(day), [['8:30 AM', 'Hollywood Studios'], ['12:15 PM', 'Sci-Fi Dine-In Theater'], ['', 'Magic Kingdom'], ['', 'Lightning Lane']]);
});

test('a hop park sits just before its meal there', () => {
  const included = new Map([['Hollywood Studios|2027-01-07', true]]);
  const dining = [{ restaurantId: 2, date: '2027-01-07T18:00', meal: 'Dinner', adults: 4 }];
  const day = build({ included }, { dining }).days[1];
  assert.deepEqual(rows(day), [['8:30 AM', 'Hollywood Studios'], ['', 'Lightning Lane'], ['', 'Magic Kingdom'], ['6:00 PM', 'Be Our Guest']]);
});

// ── Manual Lightning Lane return times (ll-times-model.js) ──
const T = (ride, pass, time, over = {}) => ({ date: '2027-01-07', park: 'Magic Kingdom', ride, pass, time, ...over });
const LL_PICKS = () => ({ riders: new Map([['TRON|2027-01-07', 2]]), included: new Map([['Magic Kingdom|2027-01-07', true]]) });

test('a Single Pass ride with a return time is its own row at that time; the Multi Pass stays on the untimed Lightning Lane row', () => {
  const day = build(LL_PICKS(), { llTimes: [T('TRON', 'single', '14:35')] }).days[1];
  assert.deepEqual(day.items.map(i => [i.time, i.title, i.detail]), [
    ['8:30 AM', 'Magic Kingdom', 'Early Entry · open 9:00 AM – 10:00 PM'],
    ['', 'Lightning Lane', ''],
    ['2:35 PM', 'TRON', 'Single Pass · 2 riders · 2:35 PM – 3:35 PM'],
  ]);
  assert.deepEqual(day.items[1].ll, { premier: false, multi: true, rides: [] });
  assert.equal(day.items[2].llPass, 'single');
  assert.equal(day.items[2].llWindow, '2:35 PM – 3:35 PM');
  assert.equal(day.items[2].llRiders, 2);
  assert.deepEqual(day.items[2].llTap, { date: '2027-01-07', park: 'Magic Kingdom', ride: 'TRON', pass: 'single' });
  assert.deepEqual(day.items[1].llTap, { date: '2027-01-07', park: 'Magic Kingdom', ride: '', pass: '' });
});

test('a Multi Pass ride with a time shows at that time and the Multi Pass leaves the untimed row (owner feedback 2026-12-17)', () => {
  const day = build(LL_PICKS(), { llTimes: [T('Space Mountain', 'multi', '11:30')] }).days[1];
  assert.deepEqual(day.items.map(i => [i.time, i.title, i.detail]).slice(1), [
    ['', 'Lightning Lane', ''],
    ['11:30 AM', 'Space Mountain', 'Multi Pass · 11:30 AM – 12:30 PM'],
  ]);
  assert.deepEqual(day.items[1].ll, { premier: false, multi: false, rides: [{ name: 'TRON', riders: 2 }] }, 'only the untimed Single Pass ride stays');
  assert.equal(day.items[2].llPass, 'multi');
  assert.equal(day.items[2].llWindow, '11:30 AM – 12:30 PM');
  assert.equal(day.items[2].llRiders, 0);
});

test('a timed Multi Pass ride and no untimed Single Pass ride: no untimed row', () => {
  const included = new Map([['Magic Kingdom|2027-01-07', true]]);
  assert.deepEqual(rows(build({ included }, { llTimes: [T('Space Mountain', 'multi', '11:30')] }).days[1]), [['8:30 AM', 'Magic Kingdom'], ['11:30 AM', 'Space Mountain']]);
});

test("timed rides sort by their time among the day's other rows", () => {
  const dining = [{ restaurantId: 2, date: '2027-01-07T12:00', meal: 'Lunch', adults: 4 }];
  const day = build(LL_PICKS(), { dining, llTimes: [T('TRON', 'single', '10:00'), T('Space Mountain', 'multi', '15:00')] }).days[1];
  assert.deepEqual(day.items.map(i => i.title), ['Magic Kingdom', 'TRON', 'Be Our Guest', 'Space Mountain']);
});

test('a hop park sits just before its first return time there (owner feedback 2026-12-17: a 12:50 hop ride showed under the main park)', () => {
  const included = new Map([['Hollywood Studios|2027-01-07', true]]);
  const riders = new Map([['TRON|2027-01-07', 4]]);
  const day = build({ included, riders }, { llTimes: [T('TRON', 'single', '12:50')] }).days[1];
  assert.deepEqual(rows(day), [['8:30 AM', 'Hollywood Studios'], ['', 'Lightning Lane'], ['', 'Magic Kingdom'], ['12:50 PM', 'TRON']]);
});

test('every Single Pass ride timed and no Multi Pass: the untimed row goes away', () => {
  const riders = new Map([['TRON|2027-01-07', 2]]);
  assert.deepEqual(rows(build({ riders }, { llTimes: [T('TRON', 'single', '14:35')] }).days[1]), [['8:30 AM', 'Magic Kingdom'], ['2:35 PM', 'TRON']]);
});

test('a time whose pick was removed is not shown (it stays in the saved list)', () => {
  const times = [T('Seven Dwarfs', 'single', '14:35'), T('Space Mountain', 'multi', '11:30')]; // no Multi Pass, Seven Dwarfs not picked
  const day = build({ riders: new Map([['TRON|2027-01-07', 2]]) }, { llTimes: times }).days[1];
  assert.deepEqual(day.items.map(i => i.title), ['Magic Kingdom', 'Lightning Lane']);
  assert.deepEqual(day.items[1].ll, { premier: false, multi: false, rides: [{ name: 'TRON', riders: 2 }] });
  assert.equal(times.length, 2);
});

test('times on another day or at another park are ignored', () => {
  const times = [T('TRON', 'single', '14:35', { date: '2027-01-08' }), T('TRON', 'single', '14:35', { park: 'EPCOT' })];
  assert.deepEqual(build(LL_PICKS(), { llTimes: times }).days[1].items.map(i => i.title), ['Magic Kingdom', 'Lightning Lane']);
});

test('no times at all (older trips, no llTimes in the context) leaves the single untimed row, now tappable', () => {
  const day = build(LL_PICKS()).days[1];
  assert.deepEqual(day.items.map(i => i.title), ['Magic Kingdom', 'Lightning Lane']);
  assert.equal(day.items[1].llTap.ride, '');
});

test('fly-in day: check-in says when you reach the hotel, by the airport ride in Getting around', () => {
  const eta = (kinds, arriveAt = '2027-01-06T08:55', date = 0) => {
    const ctx = { arriveAt, transportItems: kinds.map(kind => ({ kind })), hotels: [{ resort: 'Polynesian', checkIn: '2027-01-06', checkOut: '2027-01-08' }] };
    const item = build({}, ctx).days[date].items.find(i => i.time === 'Check-in');
    return item.eta ? `${item.eta.time} ${item.eta.mode} ${item.eta.mins}` : '';
  };
  assert.equal(eta(['mears']), '10:55 AM Mears 120');
  assert.equal(eta(['rental']), '10:25 AM Rental car 90');
  assert.equal(eta(['rideshare']), '10:10 AM Uber / Lyft 75');
  assert.equal(eta(['rideshare', 'mears']), '10:55 AM Mears 120'); // Mears is only ever the airport ride
  assert.equal(eta(['car', 'parking', 'other']), '');
  assert.equal(eta([]), '');
  assert.equal(eta(['mears'], ''), ''); // no flight time
  assert.equal(eta(['mears'], '2027-01-06T23:00'), ''); // past midnight
});

// ── Leave-by times (leave-by-model.js) ──
const POLY = [{ resort: 'Polynesian Village Resort', checkIn: '2027-01-06', checkOut: '2027-01-08' }];
const leaves = day => day.items.map(i => [i.title, i.leave ? `${i.leave.time} ${i.leave.mode} ${i.leave.mins}` : '']);

test('leave-by: a return time and a dinner in the open park get no line (only a change of place does, owner 2026-12-17)', () => {
  const dining = [{ restaurantId: 2, date: '2027-01-07T18:00', meal: 'Dinner', adults: 4 }];
  const day = build(LL_PICKS(), { hotels: POLY, dining, llTimes: [T('TRON', 'single', '10:00')] }).days[1];
  assert.deepEqual(leaves(day), [
    ['Magic Kingdom', ''], ['Lightning Lane', ''], ['TRON', ''], ['Be Our Guest', ''],
  ]);
});

test('leave-by: a hop ride leaves from the main park, not the hop row; dinner at your own hotel has no line', () => {
  const included = new Map([['Hollywood Studios|2027-01-07', true]]);
  const riders = new Map([['TRON|2027-01-07', 4]]);
  const dining = [{ restaurantId: 1, date: '2027-01-07T19:00', meal: 'Dinner', adults: 4 }];
  const day = build({ included, riders }, { hotels: POLY, dining, llTimes: [T('TRON', 'single', '12:50')] }).days[1];
  assert.deepEqual(leaves(day), [
    ['Hollywood Studios', ''], ['Lightning Lane', ''], ['Magic Kingdom', ''], ['TRON', '12:10 PM Bus 40'], ["'Ohana", '6:30 PM Monorail 20'],
  ]);
});

test('leave-by: on the day you fly in, check-in follows the flight, then the open park, so meals there have no line', () => {
  const dining = [
    { restaurantId: 2, date: '2027-01-06T12:00', meal: 'Lunch', adults: 4 },
    { restaurantId: 2, date: '2027-01-06T18:00', meal: 'Dinner', adults: 4 },
  ];
  const day = build({}, { hotels: POLY, dining, arriveAt: '2027-01-06T10:05' }).days[0];
  assert.deepEqual(leaves(day), [['Flight lands', ''], ['Polynesian Village Resort', ''], ['Magic Kingdom', ''], ['Be Our Guest', ''], ['Be Our Guest', '']]);
});

test('fly-in day: check-in comes right after the flight, before a park that opens later; without a flight it stays at 3 PM', () => {
  const included = new Map([['Magic Kingdom|2027-01-06', true]]);
  const titles = ctx => build({ included }, { hotels: POLY, ...ctx }).days[0].items.map(i => i.title);
  assert.deepEqual(titles({ arriveAt: '2027-01-06T08:00' }).slice(0, 3), ['Flight lands', 'Polynesian Village Resort', 'Magic Kingdom']);
  assert.deepEqual(titles({}), ['Magic Kingdom', 'Lightning Lane', 'Polynesian Village Resort']);
});

test('leave-by: a reservation with no time gets no line', () => {
  const dining = [{ restaurantId: 2, date: '2027-01-07', meal: 'Dinner', adults: 4 }];
  const day = build({}, { hotels: POLY, dining }).days[1];
  assert.ok(day.items.every(i => !i.leave));
});
