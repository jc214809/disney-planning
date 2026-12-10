const test = require('node:test');
const assert = require('node:assert/strict');
const { phoneStrip, defaultParkName, keepParkName, tripWideEvents, buildAgenda, countdownInfo, formatDayHeading, formatTripRange, daysBetween, datesInRange, pickChip, premierWarning, priceText } = require('../js/planner/agenda-model.js');
const { llspCost, llmpCost, llppCost, computeCosts } = require('../js/budget/budget-costs.js');
const { processParkSchedules } = require('../js/planner/planner-data.js');

// A two-day, two-park planner map built through the real schedule processor.
function sampleData() {
  const results = {};
  const day = (date, purchases, extra = []) => ({
    schedule: [
      { date, type: 'OPERATING', openingTime: `${date}T09:00:00-05:00`, closingTime: `${date}T21:00:00-05:00`, purchases },
      ...extra.map(e => ({ date, ...e })),
    ],
  });
  const ride = (name, amount) => ({ name: `Lightning Lane for ${name}`, type: 'ATTRACTION', available: true, price: { amount, formatted: `$${amount / 100}` } });
  const multi = amount => ({ name: 'Lightning Lane Multi Pass', type: 'PACKAGE', available: true, price: { amount, formatted: `$${amount / 100}` } });
  const mk = { name: 'Magic Kingdom' };
  const epcot = { name: 'EPCOT' };
  processParkSchedules(results, mk, [day('2026-12-22', [ride('Seven Dwarfs', 1700), multi(2600)], [{ type: 'EXTRA_HOURS', description: 'Early Entry', openingTime: '2026-12-22T08:30:00-05:00', closingTime: '2026-12-22T09:00:00-05:00' }]),
    day('2026-12-23', [ride('Seven Dwarfs', 1800), multi(2700)])], '2026-12-22', '2026-12-23');
  processParkSchedules(results, epcot, [day('2026-12-22', [multi(2500)]), day('2026-12-23', [multi(2400)])], '2026-12-22', '2026-12-23');
  return results;
}

const EVENTS = {
  '2026-12-22': [
    { name: "Mickey's Very Merry Christmas Party", park: 'Magic Kingdom', requiresTicket: true, priceAdult: 243.89, priceChild: 233.24 },
    { name: 'Festival of the Holidays', park: 'EPCOT', requiresTicket: false },
    { name: 'Second Party', park: 'EPCOT', requiresTicket: true, priceNote: 'TBD' },
  ],
  '2026-12-24': [{ name: 'Christmas Eve', park: '', requiresTicket: false, priceNote: null }],
};

const baseCtx = (over = {}) => ({
  eventsFor: date => EVENTS[date] || [], riders: new Map(), included: new Map(), travelers: 2, tierOnDate: () => '',
  showPremier: false, parks: new Set(['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom']), fmtTime: iso => (iso ? iso.slice(11, 16) : '—'), ...over,
});

test('one section per date, with numbered days and a readable heading', () => {
  const days = buildAgenda(sampleData(), baseCtx());
  assert.deepEqual(days.map(d => [d.date, d.number, d.heading]), [['2026-12-22', 1, 'Tuesday, Dec 22'], ['2026-12-23', 2, 'Wednesday, Dec 23']]);
});

test('parks follow the fixed order, honour the park filter, and skip parks with no record for the day', () => {
  assert.deepEqual(buildAgenda(sampleData(), baseCtx())[0].parks.map(p => p.name), ['Magic Kingdom', 'EPCOT']);
  assert.deepEqual(buildAgenda(sampleData(), baseCtx({ parks: new Set(['EPCOT']) }))[0].parks.map(p => p.name), ['EPCOT']);
});

test('hours, Early Entry for resort guests, and notes under the park', () => {
  const [d1] = buildAgenda(sampleData(), baseCtx());
  assert.equal(d1.parks[0].hours, '09:00 – 21:00');
  const resort = buildAgenda(sampleData(), baseCtx({ tierOnDate: () => 'value' }))[0];
  assert.equal(resort.parks[0].hours, '08:30 – 21:00');
  assert.equal(resort.parks[0].earlyEntry, true);
  assert.equal(d1.parks[0].earlyEntry, false, 'not staying at a resort: regular opening, no Early Entry flag');
  assert.equal(resort.parks[1].earlyEntry, false, 'no Early Entry that day at this park');
  assert.deepEqual(d1.parks[1].notes, ['Festival of the Holidays']);
});

test('park events for the phone panel: free shows as a name only, Extended Evening only on a Deluxe night, Early Entry never', () => {
  const results = {};
  const extended = { type: 'EXTRA_HOURS', description: 'Extended Evening', openingTime: '2026-12-22T21:00:00-05:00', closingTime: '2026-12-22T23:00:00-05:00' };
  const early = { type: 'EXTRA_HOURS', description: 'Early Entry', openingTime: '2026-12-22T08:30:00-05:00', closingTime: '2026-12-22T09:00:00-05:00' };
  processParkSchedules(results, { name: 'EPCOT' }, [{ schedule: [
    { date: '2026-12-22', type: 'OPERATING', openingTime: '2026-12-22T09:00:00-05:00', closingTime: '2026-12-22T21:00:00-05:00', purchases: [] },
    { date: '2026-12-22', ...extended }, { date: '2026-12-22', ...early },
  ] }], '2026-12-22', '2026-12-22');
  const events = { '2026-12-22': [{ name: 'Candlelight', park: 'EPCOT', requiresTicket: false, priceNote: 'Included with Epcot admission' }, { name: 'Paid', park: 'EPCOT', requiresTicket: true }] };
  const at = tier => buildAgenda(results, baseCtx({ eventsFor: d => events[d] || [], tierOnDate: () => tier }))[0].parks[0].events;
  const show = { kind: 'show', name: 'Candlelight', detail: '' };
  assert.deepEqual(at('deluxe'), [show, { kind: 'evening', name: 'Extended Evening', detail: 'Deluxe & DVC guests · 21:00 – 23:00' }]);
  assert.deepEqual(at('moderate'), [show], 'a Moderate night does not get Extended Evening');
  assert.deepEqual(at(''), [show]);
  // Desktop's notes are unchanged: Extended Hours for every tier.
  assert.ok(buildAgenda(results, baseCtx({ eventsFor: d => events[d] || [] }))[0].parks[0].notes.includes('Extended Hours 21:00 – 23:00'));
});

test('the schedule\'s unnamed ticketed event is left out when the events file names a paid event at that park (Jollywood Nights), kept otherwise', () => {
  const results = {};
  processParkSchedules(results, { name: 'Hollywood Studios' }, [{ schedule: [
    { date: '2026-12-12', type: 'OPERATING', openingTime: '2026-12-12T09:00:00-05:00', closingTime: '2026-12-12T18:00:00-05:00', purchases: [] },
    { date: '2026-12-12', type: 'TICKETED_EVENT', description: 'Special Ticketed Event', openingTime: '2026-12-12T19:00:00-05:00', closingTime: '2026-12-13T00:00:00-05:00' },
  ] }], '2026-12-12', '2026-12-12');
  const party = { name: 'Disney Jollywood Nights', park: 'Hollywood Studios', requiresTicket: true, priceAdult: 211.94, priceChild: 201.29 };
  const build = list => buildAgenda(results, baseCtx({ eventsFor: () => list }))[0];
  const named = build([party]);
  assert.deepEqual(named.parks[0].events, [], 'no generic duplicate of the named party');
  assert.equal(named.featured.name, 'Disney Jollywood Nights', 'the party itself is still the paid event above the tiles');
  assert.deepEqual(build([]).parks[0].events, [{ kind: 'after', name: 'Special ticketed event', detail: '19:00 – 00:00' }]);
  assert.deepEqual(build([{ ...party, park: 'Magic Kingdom' }]).parks[0].events.map(e => e.kind), ['after'], 'a paid event at another park does not hide it');
});

test('the first ticketed event is featured, other ticketed ones are rows, non-park free events are notes', () => {
  const days = buildAgenda(sampleData(), baseCtx());
  assert.equal(days[0].featured.name, "Mickey's Very Merry Christmas Party");
  assert.equal(days[0].featured.price, '$243.89 adult · $233.24 child');
  assert.deepEqual(days[0].ticketed.map(e => [e.name, e.price]), [['Second Party', 'TBD']]);
  assert.equal(days[1].featured, null);
  const withDay3 = buildAgenda({ ...sampleData(), '2026-12-24': {} }, baseCtx());
  assert.deepEqual(withDay3[2].notes, [{ name: 'Christmas Eve', detail: '' }]);
  assert.deepEqual(withDay3[2].parks, []);
});

test('picks come from the shared maps and the chip summarises them', () => {
  const riders = new Map([['Seven Dwarfs|2026-12-22', 2]]);
  const included = new Map([['Magic Kingdom|2026-12-22', true]]);
  const mk = buildAgenda(sampleData(), baseCtx({ riders, included }))[0].parks[0];
  assert.equal(mk.singles[0].riders, 2);
  assert.equal(mk.multi.included, true);
  assert.equal(mk.chip, 'Multi Pass + 2');
  assert.equal(mk.picks, true);
  assert.equal(buildAgenda(sampleData(), baseCtx())[0].parks[0].picks, false);
});

test('pickChip wording', () => {
  assert.equal(pickChip({ included: true }, []), 'Multi Pass');
  assert.equal(pickChip({ included: false }, [{ riders: 3 }]), '3 Single');
  assert.equal(pickChip(null, [{ riders: 0 }]), '');
});

test("a day's LL total uses the budget's own rules and sums to the budget's LL lines", () => {
  const data = sampleData();
  const riders = new Map([['Seven Dwarfs|2026-12-22', 2], ['Seven Dwarfs|2026-12-23', 1]]);
  const included = new Map([['Magic Kingdom|2026-12-22', true], ['EPCOT|2026-12-23', true]]);
  const days = buildAgenda(data, baseCtx({ riders, included }));
  assert.equal(days[0].llTotal, 17 * 2 + 26 * 2);
  assert.equal(days[1].llTotal, 18 + 24 * 2);
  const costs = computeCosts({ travelers: 2, hotels: [], flights: 0, flightsMode: 'person', transportItems: [], ticketPerPersonPerDay: 0, annualPass: false, dining: [], cruise: {} }, 0, { riders, included, plannerData: data });
  assert.equal(days[0].llTotal + days[1].llTotal, costs.llsp + costs.llmp);
  assert.equal(llspCost(riders, data) + llmpCost(included, data, 2), days[0].llTotal + days[1].llTotal);
});

test('Premier Pass rows only when it is turned on; a park with no LL data is marked', () => {
  const off = buildAgenda(sampleData(), baseCtx())[0].parks[0];
  assert.deepEqual(off.premier, []);
  assert.equal(off.hasLl, true);
  const noLl = buildAgenda({ '2026-12-22': { EPCOT: { park: 'EPCOT', date: '2026-12-22', openTime: 'a', closeTime: 'b', specialEvents: [], llsp: [], llmp: [], llpp: [] } } }, baseCtx())[0].parks[0];
  assert.equal(noLl.hasLl, false);
});

function dataWithPremier() {
  const data = sampleData();
  for (const date of ['2026-12-22', '2026-12-23']) data[date]['Magic Kingdom'].llpp = [{ price: '$189', priceAmount: 18900, available: true }];
  return data;
}

test('Premier Pass pick: item, chip, picks flag, and the day total follow the Premier map only while it is on', () => {
  const premierIncluded = new Map([['Magic Kingdom|2026-12-22', true]]);
  const days = buildAgenda(dataWithPremier(), baseCtx({ showPremier: true, premierIncluded }));
  const mk = days[0].parks[0];
  assert.deepEqual(mk.premier, [{ key: 'Magic Kingdom|2026-12-22', park: 'Magic Kingdom', date: '2026-12-22', price: '$189', available: true, included: true }]);
  assert.equal(mk.chip, 'Premier Pass');
  assert.equal(mk.picks, true);
  assert.equal(mk.warning, '');
  assert.equal(days[0].llTotal, 189 * 2);
  assert.equal(days[0].llTotal, llppCost(premierIncluded, dataWithPremier(), 2));
  assert.equal(days[1].parks[0].premier[0].included, false);
  assert.equal(days[1].llTotal, 0);
  const off = buildAgenda(dataWithPremier(), baseCtx({ showPremier: false, premierIncluded }));
  assert.deepEqual(off[0].parks[0].premier, []);
  assert.equal(off[0].llTotal, 0);
  assert.equal(off[0].parks[0].picks, false);
});

test('Premier plus a Multi or Single Pass at the same park and day warns about paying twice; nothing else does', () => {
  const premierIncluded = new Map([['Magic Kingdom|2026-12-22', true]]);
  const ctx = over => baseCtx({ showPremier: true, premierIncluded, ...over });
  const warn = (over) => buildAgenda(dataWithPremier(), ctx(over))[0].parks[0].warning;
  assert.equal(warn({}), '');
  assert.match(warn({ included: new Map([['Magic Kingdom|2026-12-22', true]]) }), /paying twice/);
  assert.match(warn({ included: new Map([['Magic Kingdom|2026-12-22', true]]) }), /Multi Pass would/);
  assert.match(warn({ riders: new Map([['Seven Dwarfs|2026-12-22', 1]]) }), /Single Pass would/);
  assert.match(warn({ included: new Map([['Magic Kingdom|2026-12-22', true]]), riders: new Map([['Seven Dwarfs|2026-12-22', 1]]) }), /Multi Pass and Single Pass/);
  // A Multi Pass at another park, or on another day, is not a conflict.
  assert.equal(warn({ included: new Map([['EPCOT|2026-12-22', true]]) }), '');
  assert.equal(warn({ included: new Map([['Magic Kingdom|2026-12-23', true]]) }), '');
  assert.equal(buildAgenda(dataWithPremier(), baseCtx({ showPremier: true, included: new Map([['Magic Kingdom|2026-12-22', true]]) }))[0].parks[0].warning, '');
});

test('premierWarning and the Premier chip wording', () => {
  const on = [{ included: true }];
  assert.equal(premierWarning([], { included: true }, []), '');
  assert.equal(premierWarning([{ included: false }], { included: true }, []), '');
  assert.equal(premierWarning(on, null, [{ riders: 0 }]), '');
  assert.match(premierWarning(on, null, [{ riders: 2 }]), /Single Pass would be paying twice/);
  assert.equal(pickChip(null, [], on), 'Premier Pass');
  assert.equal(pickChip({ included: true }, [{ riders: 2 }], on), 'Premier Pass + Multi Pass + 2');
});

test('empty or missing data gives no days', () => {
  assert.deepEqual(buildAgenda({}, baseCtx()), []);
  assert.deepEqual(buildAgenda(null, baseCtx()), []);
});

test('countdown text before, during and after a trip', () => {
  assert.deepEqual(countdownInfo('2026-12-22', '2026-12-26', '2026-12-03'), { number: '19', label: 'days to go', short: '19 days' });
  assert.equal(countdownInfo('2026-12-22', '2026-12-26', '2026-12-21').label, 'day to go');
  assert.deepEqual(countdownInfo('2026-12-22', '2026-12-26', '2026-12-23'), { number: 'Day 2', label: 'of 5', short: 'Day 2' });
  assert.equal(countdownInfo('2026-12-22', '2026-12-26', '2026-12-22').number, 'Day 1');
  assert.equal(countdownInfo('2026-12-22', '2026-12-26', '2026-12-27').number, 'Done');
  assert.equal(countdownInfo('', '', '2026-12-03').number, '—');
});

test('date helpers', () => {
  assert.equal(formatDayHeading('2026-12-22'), 'Tuesday, Dec 22');
  assert.equal(formatTripRange('2026-12-22', '2026-12-26'), 'Dec 22 – 26');
  assert.equal(formatTripRange('2026-12-28', '2027-01-02'), 'Dec 28 – Jan 2');
  assert.equal(formatTripRange('2026-12-22', '2026-12-22'), 'Dec 22');
  assert.equal(formatTripRange('', '2026-12-22'), '');
  assert.equal(daysBetween('2026-12-31', '2027-01-02'), 2);
});

test('event price text', () => {
  assert.equal(priceText({ priceAdult: 100, priceChild: 100 }), '$100.00 adult');
  assert.equal(priceText({ priceAdult: null, priceNote: 'Included' }), 'Included');
  assert.equal(priceText({ priceAdult: null }), '');
});

test('datesInRange lists the first days of a trip, across month ends, and nothing for a bad range', () => {
  assert.deepEqual(datesInRange('2026-12-22', '2026-12-26', 3), ['2026-12-22', '2026-12-23', '2026-12-24']);
  assert.deepEqual(datesInRange('2026-12-30', '2027-01-01', 5), ['2026-12-30', '2026-12-31', '2027-01-01']);
  assert.deepEqual(datesInRange('2026-12-22', '2026-12-22', 3), ['2026-12-22']);
  assert.deepEqual(datesInRange('2026-12-26', '2026-12-22', 3), []);
  assert.deepEqual(datesInRange('', '2026-12-22', 3), []);
});

test('flight times: "Lands" on the first day, "Flight home" on the last, nothing for a time outside the trip', () => {
  const lines = over => buildAgenda(sampleData(), baseCtx(over)).map(d => d.flights);
  assert.deepEqual(lines(), [[], []]);
  assert.deepEqual(lines({ arriveAt: '2026-12-22T10:05', departAt: '2026-12-23T18:00' }), [['Lands 10:05 AM'], ['Flight home 6:00 PM']]);
  assert.deepEqual(lines({ arriveAt: '2026-12-22T00:00', departAt: '2026-12-23T12:30' }), [['Lands 12:00 AM'], ['Flight home 12:30 PM']]);
  assert.deepEqual(lines({ arriveAt: '2026-12-21T09:00', departAt: '2026-12-24T07:30' }), [[], []]); // the day before / after the trip
  assert.deepEqual(lines({ arriveAt: '2026-12-23T09:00', departAt: '2026-12-22T09:00' }), [[], []]); // right date, wrong end of the trip
  assert.deepEqual(lines({ arriveAt: 'nonsense', departAt: '2026-12-22T25:00' }), [[], []]);
});

test('parseFlightTime reads a datetime-local value and rejects blanks and bad times', () => {
  const { parseFlightTime } = require('../js/planner/agenda-model.js');
  assert.deepEqual(parseFlightTime('2026-12-22T13:07'), { date: '2026-12-22', time: '1:07 PM' });
  assert.deepEqual(parseFlightTime('2026-12-22T09:00:00'), { date: '2026-12-22', time: '9:00 AM' });
  for (const bad of ['', undefined, null, '2026-12-22', '2026-12-22T24:00', '2026-12-22T10:60']) assert.equal(parseFlightTime(bad), null);
});

test('a ticketed event offers "Add to budget" with the amount for the party, and shows In budget once an extra holds it', () => {
  const guests = { ages10plus: 2, ages3to9: 1, under3: 1 };
  const plain = buildAgenda(sampleData(), baseCtx({ guests }));
  assert.equal(plain[0].featured.date, '2026-12-22');
  assert.equal(plain[0].featured.addAmount, 721.02, '2 x $243.89 + 1 x $233.24; the baby is free');
  assert.equal(plain[0].featured.guestCount, 3, 'the guests the amount pays for: the baby is not counted');
  assert.equal(plain[0].featured.added, null);
  assert.equal(plain[0].ticketed[0].addAmount, null, 'an event with only a price note has nothing to add');
  const extras = [{ id: 4, kind: 'event', name: "Mickey's Very Merry Christmas Party", date: '2026-12-22', amount: 500 }];
  const added = buildAgenda(sampleData(), baseCtx({ guests, extras }));
  assert.deepEqual(added[0].featured.added, { id: 4, amount: 500 });
  assert.equal(added[0].ticketed[0].added, null);
  const otherDate = buildAgenda(sampleData(), baseCtx({ guests, extras: [{ ...extras[0], date: '2026-12-23' }] }));
  assert.equal(otherDate[0].featured.added, null, 'the same event on another date is a different extra');
});

test('without guests in the context the amount is every traveler as an adult', () => {
  const days = buildAgenda(sampleData(), baseCtx({ travelers: 3 }));
  assert.equal(days[0].featured.addAmount, 731.67);
});

test('tripWideEvents hoists events on every day of the trip and leaves them out of each day', () => {
  const marathon = { name: 'Walt Disney World Marathon Weekend', park: null, requiresTicket: true, priceAdult: null, priceChild: null, priceNote: 'Registration required' };
  const party = { name: 'Jollywood Nights', park: 'Hollywood Studios', requiresTicket: true, priceAdult: 150, priceChild: 140 };
  const byDate = {
    '2027-01-06': [marathon, party], '2027-01-07': [marathon, party], '2027-01-08': [marathon, { name: 'One night only', park: '', requiresTicket: false }],
  };
  const eventsFor = d => byDate[d] || [];
  const { events, eventsFor: rest } = tripWideEvents(Object.keys(byDate), eventsFor);
  assert.deepEqual(events, [{ name: 'Walt Disney World Marathon Weekend', park: '' }]);
  assert.deepEqual(rest('2027-01-06').map(e => e.name), ['Jollywood Nights']);
  assert.deepEqual(rest('2027-01-08').map(e => e.name), ['One night only']);
});

test('tripWideEvents keeps priced events on their days, needs 2+ days, and needs every day', () => {
  const priced = { name: 'Party', park: 'Magic Kingdom', requiresTicket: true, priceAdult: 200 };
  const daily = { name: 'Festival', park: 'EPCOT', requiresTicket: false };
  const eventsFor = d => (d === '2027-01-03' ? [daily] : [priced, daily]);
  assert.deepEqual(tripWideEvents(['2027-01-01', '2027-01-02'], eventsFor).events.map(e => e.name), ['Festival']);
  assert.deepEqual(tripWideEvents(['2027-01-01', '2027-01-02', '2027-01-03'], eventsFor).events.map(e => e.name), ['Festival']);
  assert.deepEqual(tripWideEvents(['2027-01-01'], eventsFor).events, []);
  assert.deepEqual(tripWideEvents(['2027-01-01', '2027-01-04'], d => (d === '2027-01-01' ? [daily] : [])).events, []);
  assert.deepEqual(tripWideEvents([], eventsFor).events, []);
});

test("each park's LL total is its share of the day's total, by the budget's rules", () => {
  const riders = new Map([['Seven Dwarfs|2026-12-22', 2]]);
  const included = new Map([['Magic Kingdom|2026-12-22', true], ['EPCOT|2026-12-22', true]]);
  const [d1, d2] = buildAgenda(sampleData(), baseCtx({ riders, included }));
  assert.deepEqual(d1.parks.map(p => p.llTotal), [17 * 2 + 26 * 2, 25 * 2]);
  assert.equal(d1.parks.reduce((sum, p) => sum + p.llTotal, 0), d1.llTotal);
  assert.deepEqual(d2.parks.map(p => p.llTotal), [0, 0]);
});

test('phoneStrip: weekday, date, LL total, event flag and the selected day', () => {
  const included = new Map([['EPCOT|2026-12-22', true]]);
  const strip = phoneStrip(buildAgenda(sampleData(), baseCtx({ included })), '2026-12-23');
  assert.deepEqual(strip, [
    { date: '2026-12-22', dow: 'TUE', num: 22, ll: 50, label: 'Tuesday, Dec 22', event: true, selected: false },
    { date: '2026-12-23', dow: 'WED', num: 23, ll: 0, label: 'Wednesday, Dec 23', event: false, selected: true },
  ]);
  // A note like "Christmas Eve" counts as an event.
  assert.equal(phoneStrip(buildAgenda({ ...sampleData(), '2026-12-24': {} }, baseCtx()), '')[2].event, true);
});

test('a day opens on its first park with picks, else the featured event\'s park, else the first park; a shown park stays', () => {
  const p = (name, picks = false) => ({ name, picks });
  assert.equal(defaultParkName({ parks: [p('Magic Kingdom'), p('EPCOT', true), p('Hollywood Studios', true)], featured: { park: 'Magic Kingdom' } }), 'EPCOT');
  assert.equal(defaultParkName({ parks: [p('Magic Kingdom'), p('EPCOT')], featured: { park: 'EPCOT' } }), 'EPCOT');
  assert.equal(defaultParkName({ parks: [p('EPCOT'), p('Animal Kingdom')], featured: { park: 'Magic Kingdom' } }), 'EPCOT', 'event park filtered out');
  assert.equal(defaultParkName({ parks: [p('Animal Kingdom')], featured: null }), 'Animal Kingdom');
  assert.equal(defaultParkName({ parks: [], featured: null }), '');
  const day = { parks: [p('Magic Kingdom'), p('EPCOT', true)], featured: null };
  assert.equal(keepParkName(day, 'Magic Kingdom'), 'Magic Kingdom');
  assert.equal(keepParkName(day, 'Hollywood Studios'), 'EPCOT');
  assert.equal(keepParkName(day, undefined), 'EPCOT');
});
