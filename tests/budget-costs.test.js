const test = require('node:test');
const assert = require('node:assert/strict');
const {
  nightsBetween, overlappingHotelIds, hotelEffectiveRate, hotelsCost, hotelTier, diningMealPrice, diningSubtotal, diningCost,
  isoDatesBetween, parkDayCount, toggledParkDays, ticketsMath,
  flightsCost, ticketsCost, cruiseCost, splitLlKey, llspCost, llmpCost, llppCost, computeCosts, mearsTotal, transportCost,
  transportItemCost, normalizeTransportItem, normalizeTransportItems,
  guestTotal, normalizeGuests, guestsFromTravelers, payingGuests, steppedGuests, GUESTS_MAX,
  eventExtraAmount, extrasCost, findEventExtra, nextExtraId, normalizeExtra, normalizeExtras,
} = require('../js/budget/budget-costs.js');

// Small synthetic fixtures shaped like the app's budget and planner data.
const hotel = (id, checkIn, checkOut, rateValue, rateMode = 'night') => ({ id, checkIn, checkOut, rateValue, rateMode });
const parkDay = ({ llsp = [], llmp = [] } = {}) => ({ llsp, llmp });
const plannerData = {
  '2026-09-05': {
    'Magic Kingdom': parkDay({ llsp: [{ name: 'Seven Dwarfs Mine Train', priceAmount: 1500 }, { name: 'No Price', priceAmount: 0 }], llmp: [{ priceAmount: 2000 }] }),
    EPCOT: parkDay({ llmp: [{ priceAmount: 1800 }] }),
  },
  '2026-09-06': { 'Magic Kingdom': parkDay({ llsp: [{ name: 'Seven Dwarfs Mine Train', priceAmount: 1100 }] }) },
};

test('nightsBetween counts nights and clamps bad ranges to 0', () => {
  assert.equal(nightsBetween('2026-09-05', '2026-09-08'), 3);
  assert.equal(nightsBetween('2026-09-08', '2026-09-05'), 0);
  assert.equal(nightsBetween('', '2026-09-05'), 0);
});

test('overlappingHotelIds flags both stays, ignores back-to-back and undated stays', () => {
  const hotels = [hotel(1, '2026-09-05', '2026-09-07', 1), hotel(2, '2026-09-06', '2026-09-08', 1), hotel(3, '2026-09-08', '2026-09-09', 1), hotel(4, '', '', 1)];
  assert.deepEqual([...overlappingHotelIds(hotels)].sort(), [1, 2]);
});

test('hotelEffectiveRate converts a total rate to per night', () => {
  assert.equal(hotelEffectiveRate(hotel(1, '2026-09-05', '2026-09-07', 500)), 500);
  assert.equal(hotelEffectiveRate(hotel(1, '2026-09-05', '2026-09-07', 1000, 'total')), 500);
  assert.equal(hotelEffectiveRate(hotel(1, '2026-09-05', '2026-09-05', 1000, 'total')), 0);
});

test('hotelTier: a listed resort uses its Disney tier; a typed-in hotel is "early" only with its Early Entry box ticked', () => {
  const tierOf = name => ({ 'Pop Century Resort': 'value', 'Contemporary Resort': 'deluxe' })[name] || '';
  assert.equal(hotelTier({ resort: 'Contemporary Resort' }, tierOf), 'deluxe');
  assert.equal(hotelTier({ resort: 'Off-site / Day Guest' }, tierOf), '');
  assert.equal(hotelTier({}, tierOf), '', 'no resort picked yet');
  assert.equal(hotelTier({ resort: 'Four Seasons', custom: true, earlyEntry: true }, tierOf), 'early');
  assert.equal(hotelTier({ resort: 'Four Seasons', custom: true, earlyEntry: false }, tierOf), '');
  assert.equal(hotelTier({ resort: 'Contemporary Resort', custom: true, earlyEntry: false }, tierOf), '', 'a typed name matching a Disney resort is still typed in');
});

test('hotelsCost skips overlapping stays', () => {
  const hotels = [hotel(1, '2026-09-05', '2026-09-07', 600), hotel(2, '2026-09-06', '2026-09-08', 150), hotel(3, '2026-09-08', '2026-09-09', 200)];
  assert.equal(hotelsCost(hotels), 200);
  assert.equal(hotelsCost([hotel(3, '2026-09-08', '2026-09-10', 1000, 'total')]), 1000);
});

test('diningMealPrice uses flat-rate meal prices, then the price-range midpoint, then 0', () => {
  const flat = { priceRange: '$$$', pricing: { mode: 'flatRate', meals: { breakfast: { adult: 40, child: 25 }, lunch: { adult: 35 } } } };
  assert.deepEqual(diningMealPrice(flat, 'Breakfast'), { adult: 40, child: 25 });
  assert.deepEqual(diningMealPrice(flat, 'Lunch'), { adult: 35, child: 48 });
  assert.deepEqual(diningMealPrice(flat, 'Dinner'), { adult: 48, child: 48 });
  assert.deepEqual(diningMealPrice(flat, ''), { adult: 48, child: 48 });
  assert.deepEqual(diningMealPrice({ priceRange: '$' }, 'Lunch'), { adult: 12, child: 12 });
  assert.deepEqual(diningMealPrice(null, 'Lunch'), { adult: 0, child: 0 });
});

test('diningSubtotal falls back from adults to the legacy partySize to 1', () => {
  assert.equal(diningSubtotal({ adults: 2, children: 2, costPerPerson: 40, childCostPerPerson: 25 }), 130);
  assert.equal(diningSubtotal({ partySize: 3, costPerPerson: 30 }), 90);
  assert.equal(diningSubtotal({ costPerPerson: 30 }), 30);
  assert.equal(diningCost([{ adults: 1, costPerPerson: 10 }, { adults: 2, costPerPerson: 5 }]), 20);
});

test('park days: every trip day except the skipped ones, ignoring skipped dates outside the range', () => {
  assert.deepEqual(isoDatesBetween('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(isoDatesBetween('2026-12-05', '2026-12-04'), []);
  assert.deepEqual(isoDatesBetween('', '2026-12-04'), []);
  assert.equal(parkDayCount('2026-12-22', '2026-12-26', []), 5);
  assert.equal(parkDayCount('2026-12-22', '2026-12-26', undefined), 5);
  assert.equal(parkDayCount('2026-12-22', '2026-12-26', ['2026-12-22', '2026-12-26']), 3);
  assert.equal(parkDayCount('2026-12-22', '2026-12-26', ['2026-12-01', '2027-01-01']), 5, 'dates outside the trip are ignored');
  assert.equal(parkDayCount('2026-12-22', '2026-12-26', ['2026-12-23', '2026-12-23']), 4);
  assert.equal(parkDayCount('', '', ['2026-12-23']), 0);
});

test('toggledParkDays: sorted, no duplicates, the input is not changed', () => {
  const start = ['2026-12-24'];
  assert.deepEqual(toggledParkDays(start, '2026-12-23', false), ['2026-12-23', '2026-12-24']);
  assert.deepEqual(toggledParkDays(start, '2026-12-24', false), ['2026-12-24']);
  assert.deepEqual(toggledParkDays(start, '2026-12-24', true), []);
  assert.deepEqual(toggledParkDays(undefined, '2026-12-24', false), ['2026-12-24']);
  assert.deepEqual(start, ['2026-12-24']);
});

test('tickets: adults and children pay their own price per park day; no child price means the adult price; under 3 free', () => {
  const party = { annualPass: false, ticketPerPersonPerDay: 150, ticketChildPerDay: 120, guests: { ages10plus: 2, ages3to9: 1, under3: 1 }, travelers: 4 };
  assert.equal(ticketsCost(party, 4), 4 * (150 * 2 + 120));
  assert.equal(ticketsCost({ ...party, ticketChildPerDay: 0 }, 4), 4 * 150 * 3, 'a child with no price of their own pays the adult price');
  assert.equal(ticketsCost({ ...party, ticketChildPerDay: undefined }, 4), 4 * 150 * 3, 'older state without the key');
  assert.equal(ticketsCost({ ...party, guests: { ages10plus: 2, ages3to9: 0, under3: 0 } }, 4), 4 * 150 * 2, 'the child price is unused without children');
  assert.equal(ticketsCost({ ...party, annualPass: true }, 4), 0);
  assert.equal(ticketsCost(party, 0), 0);
  const money = n => `$${n}`;
  assert.equal(ticketsMath(party, 4, money), '$150 × 2 adults × 4 park days + $120 × 1 child × 4');
  assert.equal(ticketsMath({ ...party, guests: { ages10plus: 1, ages3to9: 2, under3: 0 } }, 1, money), '$150 × 1 adult × 1 park day + $120 × 2 children × 1');
  assert.equal(ticketsMath({ ...party, guests: { ages10plus: 2, ages3to9: 0, under3: 0 } }, 5, money), '$150 × 2 guests × 5 park days');
});

test('computeCosts prices tickets by the park days it is given', () => {
  const budget = { travelers: 2, guests: { ages10plus: 2, ages3to9: 0, under3: 0 }, hotels: [], flights: 0, flightsMode: 'person', transportItems: [], ticketPerPersonPerDay: 100, annualPass: false, cruise: { enabled: false }, dining: [] };
  const ll = { riders: new Map(), included: new Map(), plannerData: null };
  assert.equal(computeCosts(budget, 5, ll).tickets, 1000);
  assert.equal(computeCosts(budget, 3, ll).tickets, 600);
  assert.equal(computeCosts(budget, 3, ll).total, 600);
});

test('flights, tickets and cruise lines', () => {
  assert.equal(flightsCost({ flights: 350, flightsMode: 'person', travelers: 4 }), 1400);
  assert.equal(flightsCost({ flights: 700, flightsMode: 'total', travelers: 4 }), 700);
  assert.equal(ticketsCost({ annualPass: false, ticketPerPersonPerDay: 120, travelers: 4 }, 5), 2400);
  assert.equal(ticketsCost({ annualPass: true, ticketPerPersonPerDay: 120, travelers: 4 }, 5), 0);
  assert.equal(cruiseCost({ enabled: true, cabinCost: 2400, portFees: 300, onboard: 250 }), 2950);
  assert.equal(cruiseCost({ enabled: false, cabinCost: 2400 }), 0);
  assert.equal(cruiseCost({ enabled: true }), 0);
});

test('splitLlKey splits on the last pipe', () => {
  assert.deepEqual(splitLlKey('TRON | Run|2026-09-05'), { name: 'TRON | Run', date: '2026-09-05' });
});

test('llspCost multiplies price by riders, skipping zero riders, unknown dates and unpriced rides', () => {
  const riders = new Map([
    ['Seven Dwarfs Mine Train|2026-09-05', 2], ['Seven Dwarfs Mine Train|2026-09-06', 1], ['No Price|2026-09-05', 3],
    ['Seven Dwarfs Mine Train|2026-09-07', 4], ['Seven Dwarfs Mine Train|2026-09-08', 0],
  ]);
  assert.equal(llspCost(riders, plannerData), 15 * 2 + 11);
  assert.equal(llspCost(riders, null), 0);
});

test('llmpCost charges the first Multi Pass price per traveler for included days only', () => {
  const included = new Map([
    ['Magic Kingdom|2026-09-05', true], ['EPCOT|2026-09-05', false], ['EPCOT|2026-09-06', true],
    ['Animal Kingdom|2026-09-05', true], ['Magic Kingdom|2026-09-09', true],
  ]);
  assert.equal(llmpCost(included, plannerData, 4), 20 * 4);
  assert.equal(llmpCost(included, null, 4), 0);
});

test('llppCost charges the first Premier price per traveler for picked park days only', () => {
  const data = { '2026-09-05': { 'Magic Kingdom': { llpp: [{ priceAmount: 18900 }, { priceAmount: 1 }] }, EPCOT: { llpp: [] } }, '2026-09-06': { EPCOT: { llpp: [{ priceAmount: null }] } } };
  const picked = new Map([
    ['Magic Kingdom|2026-09-05', true], ['EPCOT|2026-09-05', true], ['EPCOT|2026-09-06', true], ['Magic Kingdom|2026-09-05x', true],
    ['Animal Kingdom|2026-09-05', true], ['Magic Kingdom|2026-09-07', true],
  ]);
  assert.equal(llppCost(picked, data, 2), 189 * 2);
  assert.equal(llppCost(new Map([['Magic Kingdom|2026-09-05', false]]), data, 2), 0);
  assert.equal(llppCost(picked, null, 2), 0);
});

test('computeCosts counts Premier picks only while Premier is on, and keeps them in the total', () => {
  const data = { '2026-09-05': { 'Magic Kingdom': { llpp: [{ priceAmount: 18900 }], llmp: [], llsp: [] } } };
  const budget = { travelers: 2, hotels: [], flights: 0, flightsMode: 'person', transportItems: [], ticketPerPersonPerDay: 0, annualPass: false, cruise: { enabled: false }, dining: [] };
  const premier = new Map([['Magic Kingdom|2026-09-05', true]]);
  const base = { riders: new Map(), included: new Map(), plannerData: data, premier };
  assert.equal(computeCosts(budget, 0, { ...base, showPremier: false }).llpp, 0);
  assert.equal(computeCosts(budget, 0, base).llpp, 0);
  const on = computeCosts(budget, 0, { ...base, showPremier: true });
  assert.equal(on.llpp, 378);
  assert.equal(on.total, 378);
  assert.equal(on.perPerson, 189);
  assert.equal(computeCosts(budget, 0, { riders: new Map(), included: new Map(), plannerData: data, showPremier: true }).llpp, 0);
});

test('computeCosts totals every line and divides by travelers', () => {
  const budget = {
    travelers: 4, hotels: [hotel(3, '2026-09-08', '2026-09-09', 200)], flights: 350, flightsMode: 'person', transportItems: [{ id: 1, kind: 'other', amount: 90 }],
    ticketPerPersonPerDay: 120, annualPass: false,
    cruise: { enabled: true, cabinCost: 2400, portFees: 300, onboard: 250 },
    dining: [{ adults: 2, children: 2, costPerPerson: 40, childCostPerPerson: 25 }],
    extras: [{ id: 1, kind: 'event', name: 'Party', date: '2026-09-05', amount: 487.78 }, { id: 2, kind: 'custom', name: 'Spa', amount: 100.22 }],
    diningPlan: { type: 'standard', adults: 2, children: 0, nights: 1, adultPerNight: 70, childPerNight: 0 },
  };
  const ll = {
    riders: new Map([['Seven Dwarfs Mine Train|2026-09-05', 2]]), included: new Map([['Magic Kingdom|2026-09-05', true]]), plannerData,
  };
  const costs = computeCosts(budget, 5, ll);
  assert.deepEqual(costs, {
    hotels: 200, flights: 1400, transport: 90, tickets: 2400, llsp: 30, llmp: 80, llpp: 0, cruise: 2950, dining: 270, diningMeals: 130, diningPlan: 140, extras: 588, total: 8008, perPerson: 2002,
  });
});

test('computeCosts is zero for an empty trip', () => {
  const budget = { travelers: 1, hotels: [], flights: 0, flightsMode: 'person', transportItems: [], ticketPerPersonPerDay: 0, annualPass: false, cruise: { enabled: false }, dining: [] };
  const costs = computeCosts(budget, 0, { riders: new Map(), included: new Map(), plannerData: null });
  assert.equal(costs.total, 0);
  assert.equal(costs.perPerson, 0);
});

// ── Who's going ───────────────────────────────────────────────────────────────
test('guest helpers: total counts everyone, paying guests are ages 3+, older state falls back to travelers', () => {
  const guests = { ages10plus: 2, ages3to9: 1, under3: 1 };
  assert.equal(guestTotal(guests), 4);
  assert.equal(payingGuests({ guests, travelers: 4 }), 3);
  assert.equal(payingGuests({ travelers: 5 }), 5);
  assert.deepEqual(guestsFromTravelers(3), { ages10plus: 3, ages3to9: 0, under3: 0 });
  assert.deepEqual(guestsFromTravelers(undefined), { ages10plus: 1, ages3to9: 0, under3: 0 });
});

test('normalizeGuests keeps whole numbers in range and never leaves an empty party', () => {
  assert.deepEqual(normalizeGuests({ ages10plus: '2', ages3to9: 1.7, under3: -3 }), { ages10plus: 2, ages3to9: 1, under3: 0 });
  assert.deepEqual(normalizeGuests({ ages10plus: 99, ages3to9: 0, under3: 0 }).ages10plus, GUESTS_MAX);
  assert.deepEqual(normalizeGuests({}), { ages10plus: 1, ages3to9: 0, under3: 0 });
  assert.deepEqual(normalizeGuests(null), { ages10plus: 1, ages3to9: 0, under3: 0 });
  assert.deepEqual(normalizeGuests({ under3: 2 }), { ages10plus: 1, ages3to9: 0, under3: 2 }, 'at least one guest aged 10+');
  assert.deepEqual(normalizeGuests({ ages10plus: 0, ages3to9: 2 }), { ages10plus: 1, ages3to9: 2, under3: 0 });
});

test('steppedGuests refuses steps below zero, past the maximum, or to a party with no guest aged 10+', () => {
  const one = { ages10plus: 1, ages3to9: 0, under3: 0 };
  assert.deepEqual(steppedGuests(one, 'ages3to9', 1), { ages10plus: 1, ages3to9: 1, under3: 0 });
  assert.equal(steppedGuests(one, 'ages3to9', -1), null);
  assert.equal(steppedGuests(one, 'ages10plus', -1), null);
  assert.equal(steppedGuests({ ages10plus: GUESTS_MAX, ages3to9: 0, under3: 0 }, 'under3', 1), null);
  assert.equal(steppedGuests({ ages10plus: 1, ages3to9: 0, under3: 1 }, 'ages10plus', -1), null, 'the last guest aged 10+ stays');
  assert.deepEqual(steppedGuests({ ages10plus: 2, ages3to9: 0, under3: 1 }, 'ages10plus', -1), { ages10plus: 1, ages3to9: 0, under3: 1 });
});

test('computeCosts: under 3 are free for tickets and Lightning Lane but fly and divide the total', () => {
  const budget = {
    travelers: 4, guests: { ages10plus: 2, ages3to9: 1, under3: 1 }, hotels: [], flights: 100, flightsMode: 'person', transportItems: [],
    ticketPerPersonPerDay: 100, annualPass: false, cruise: { enabled: false }, dining: [],
  };
  const ll = { riders: new Map(), included: new Map([['Magic Kingdom|2026-09-05', true]]), plannerData };
  const costs = computeCosts(budget, 2, ll);
  assert.equal(costs.flights, 400, 'seats: everyone');
  assert.equal(costs.tickets, 600, '3 paying guests x $100 x 2 days');
  assert.equal(costs.llmp, 60, 'Multi Pass price x 3 paying guests (20 x 3)');
  assert.equal(costs.perPerson, costs.total / 4);
});

// ── Events & extras ───────────────────────────────────────────────────────────
test('an event extra is the adult price x ages 10+ plus the child price x ages 3-9; under 3 are free', () => {
  const party = { ages10plus: 2, ages3to9: 1, under3: 1 };
  assert.equal(eventExtraAmount({ adult: 243.89, child: 233.24 }, party), 721.02, '2 x 243.89 + 233.24');
  assert.equal(eventExtraAmount({ adult: 243.89, child: 233.24 }, { ages10plus: 2, ages3to9: 0, under3: 0 }), 487.78);
  assert.equal(eventExtraAmount({ adult: 100, child: null }, party), 300, 'no child price: children pay the adult price');
  assert.equal(eventExtraAmount({ adult: 100, child: 80 }, { ages10plus: 1, ages3to9: 0, under3: 3 }), 100);
  assert.equal(eventExtraAmount({ adult: null, child: 80 }, party), null, 'no adult price: nothing to add');
  assert.equal(eventExtraAmount({}, party), null);
  assert.equal(eventExtraAmount({ adult: 10.1, child: 10.1 }, { ages10plus: 3, ages3to9: 0 }), 30.3, 'rounded to cents (no float drift)');
});

test('extrasCost adds every amount, ignoring bad ones; computeCosts counts it in the total', () => {
  assert.equal(extrasCost([{ amount: 487.78 }, { amount: 12.22 }, { amount: 'x' }, {}]), 500);
  assert.equal(extrasCost(undefined), 0);
  const budget = { travelers: 2, hotels: [], flights: 0, flightsMode: 'person', transport: 0, ticketPerPersonPerDay: 0, annualPass: false, cruise: { enabled: false }, dining: [],
    extras: [{ id: 1, kind: 'custom', name: 'Souvenirs', amount: 200 }] };
  const costs = computeCosts(budget, 0, { riders: new Map(), included: new Map(), plannerData: null });
  assert.equal(costs.extras, 200);
  assert.equal(costs.total, 200);
  assert.equal(costs.perPerson, 100);
});

test('findEventExtra matches an event by name and date only, and nextExtraId is past every id', () => {
  const extras = [{ id: 3, kind: 'event', name: 'Party', date: '2026-12-22', amount: 1 }, { id: 7, kind: 'custom', name: 'Party', date: '2026-12-22', amount: 1 }];
  assert.equal(findEventExtra(extras, 'Party', '2026-12-22').id, 3);
  assert.equal(findEventExtra(extras, 'Party', '2026-12-23'), null);
  assert.equal(findEventExtra(extras, 'Other', '2026-12-22'), null);
  assert.equal(findEventExtra(undefined, 'Party', '2026-12-22'), null);
  assert.equal(nextExtraId(extras), 8);
  assert.equal(nextExtraId([]), 1);
});

test('saved extras are cleaned: bad entries dropped, unknown kinds custom, amounts numbers >= 0, ids unique', () => {
  assert.deepEqual(normalizeExtras(undefined), []);
  assert.deepEqual(normalizeExtras('nope'), []);
  const out = normalizeExtras([
    { id: 1, kind: 'event', name: 'Party', date: '2026-12-22', amount: '487.78' }, null, 'x', 5,
    { id: 1, kind: 'weird', name: 7, amount: -4 }, { kind: 'custom', name: 'Spa', date: '', amount: 90 },
  ]);
  assert.deepEqual(out, [
    { id: 1, kind: 'event', name: 'Party', date: '2026-12-22', amount: 487.78 },
    { id: 2, kind: 'custom', name: '', amount: 0 },
    { id: 3, kind: 'custom', name: 'Spa', amount: 90 },
  ]);
  assert.equal(normalizeExtra(null), null);
  const again = normalizeExtras(JSON.parse(JSON.stringify(out)));
  assert.deepEqual(again, out, 'cleaning is idempotent (a saved list loads back unchanged)');
});

test('mearsTotal prices ages 10+ at $16 and ages 3-9 at $13 per way, under 3 free', () => {
  assert.equal(mearsTotal({ ages10plus: 2, ages3to9: 1, under3: 3, ways: 2 }), 90);
  assert.equal(mearsTotal({ ages10plus: 2, ages3to9: 0, ways: 1 }), 32);
  assert.equal(mearsTotal({ ways: 2 }), 0);
});

test('a transport item: Mears from Who\'s going and its ways; every other kind is rate x count + amount', () => {
  const guests = { ages10plus: 2, ages3to9: 1, under3: 1 };
  assert.equal(transportItemCost({ kind: 'mears', ways: 2 }, guests), 90, '(2 x 16 + 13) x 2; under 3 free');
  assert.equal(transportItemCost({ kind: 'mears', ways: 1 }, guests), 45);
  assert.equal(transportItemCost({ kind: 'mears', ways: 2, rate: 99, amount: 99 }, guests), 90, 'Mears ignores rate and amount');
  assert.equal(transportItemCost({ kind: 'rideshare', rate: 59, count: 2 }, guests), 118);
  assert.equal(transportItemCost({ kind: 'rental', rate: 62, count: 3, amount: 20 }, guests), 206);
  assert.equal(transportItemCost({ kind: 'car', amount: 45 }, guests), 45);
  assert.equal(transportItemCost({ kind: 'parking', rate: 40, count: 3 }, guests), 120);
  assert.equal(transportItemCost({ kind: 'other', amount: 12.5 }, guests), 12.5);
  assert.equal(transportItemCost({ kind: 'rideshare' }, guests), 0, 'missing fields count as 0');
});

test('the Getting around line adds every item; no list or an empty one is $0', () => {
  const guests = { ages10plus: 2, ages3to9: 0, under3: 0 };
  const transportItems = [{ kind: 'mears', ways: 2 }, { kind: 'rental', rate: 62, count: 3, amount: 20 }, { kind: 'parking', rate: 40, count: 3 }];
  assert.equal(transportCost({ guests, transportItems }), 64 + 206 + 120);
  assert.equal(transportCost({ guests, transportItems: [] }), 0);
  assert.equal(transportCost({ guests }), 0, 'no list');
  assert.equal(transportCost({ travelers: 3, transportItems: [{ kind: 'mears', ways: 1 }] }), 48, 'older state without guests: travelers ages 10+');
  const costs = computeCosts({ travelers: 2, guests, hotels: [], flights: 0, flightsMode: 'person', transportItems,
    ticketPerPersonPerDay: 0, annualPass: false, cruise: { enabled: false }, dining: [] }, 0, { riders: new Map(), included: new Map(), plannerData: null });
  assert.equal(costs.transport, 390);
  assert.equal(costs.total, 390);
});

test('normalizeTransportItem cleans a saved item: known kind, text name, ways 1 or 2, money >= 0, whole count 0..99, unit night or day', () => {
  assert.deepEqual(normalizeTransportItem({ id: 3, kind: 'rental', rate: '62.5', count: '3.7', amount: 20 }),
    { id: 3, kind: 'rental', name: '', ways: 2, rate: 62.5, count: 3, amount: 20, unit: 'day' });
  assert.deepEqual(normalizeTransportItem({ kind: 'boat', name: 42, ways: '1', rate: -4, count: 500, amount: 'x', unit: 'night' }),
    { id: 0, kind: 'other', name: '', ways: 1, rate: 0, count: 99, amount: 0, unit: 'night' });
  assert.equal(normalizeTransportItem({ kind: 'other', name: 'x'.repeat(200) }).name.length, 80);
  assert.equal(normalizeTransportItem(null), null);
  assert.equal(normalizeTransportItem('mears'), null);
});

test('normalizeTransportItems drops bad entries and gives every item a unique id; a non-list is empty', () => {
  const out = normalizeTransportItems([{ id: 2, kind: 'mears' }, null, { id: 2, kind: 'car' }, { kind: 'other' }]);
  assert.deepEqual(out.map(t => [t.id, t.kind]), [[2, 'mears'], [3, 'car'], [4, 'other']]);
  assert.deepEqual(normalizeTransportItems(out), out, 'idempotent');
  assert.deepEqual(normalizeTransportItems('nope'), []);
  assert.deepEqual(normalizeTransportItems(undefined), []);
});

test('a scanned receipt\'s items are saved cleaned, survive a round trip and never change the cost', () => {
  const extra = normalizeExtra({ id: 1, kind: 'custom', name: 'Shop', amount: 9, items: [{ name: 'Mug', qty: '2', amount: 39.98 }, { name: 'AP', qty: 1, amount: -4 }, { name: 'Pin', qty: 0, amount: 'x' }, { name: ' ' }, null] });
  assert.deepEqual(extra.items, [{ name: 'Mug', qty: 2, amount: 39.98 }, { name: 'AP', qty: 1, amount: -4 }, { name: 'Pin', qty: 1 }]);
  assert.deepEqual(normalizeExtras(JSON.parse(JSON.stringify([extra]))), [extra]);
  assert.equal(extrasCost([extra]), 9);
  for (const items of [undefined, [], 'nope', {}]) assert.equal('items' in normalizeExtra({ id: 1, name: 'Spa', amount: 9, items }), false);
  assert.equal(normalizeExtra({ id: 1, items: Array(500).fill({ name: 'x'.repeat(500) }) }).items.length, 60);
});

test('addExtra leaves the items out once the extras near Google\'s limit for one cell, and keeps the extra', () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const read = file => fs.readFileSync(require('node:path').join(__dirname, '..', 'js/budget', file), 'utf8');
  const ctx = vm.createContext({ budget: { extras: [] }, budgetChanged() {}, lastPlannerData: null });
  vm.runInContext(read('budget-costs.js'), ctx);
  const setters = read('budget-setters.js');
  vm.runInContext(setters.slice(setters.indexOf('const EXTRA_NAME_MAX'), setters.indexOf('// Adds the paid event')), ctx);
  const items = Array(60).fill({ name: 'x'.repeat(60), qty: 1, amount: 1 });
  for (let i = 0; i < 20; i++) ctx.addExtra({ kind: 'custom', name: 'Shop', amount: 5, items });
  assert.equal(ctx.budget.extras.length, 20);
  assert.equal(ctx.budget.extras[0].items.length, 60);
  assert.equal(ctx.budget.extras[19].items, undefined);
  assert.ok(JSON.stringify(ctx.budget.extras).length < 50000);
});
