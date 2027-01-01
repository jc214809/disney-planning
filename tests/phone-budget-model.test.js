const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/budget/phone-budget-model.js');
const { computeCosts } = require('../js/budget/budget-costs.js');
const { deskBudgetLines } = require('../js/planner/desk-model.js');

const hotel = (id, checkIn, checkOut, rateValue, extra = {}) => ({ id, resort: 'Yacht Club Resort', checkIn, checkOut, rateValue, rateMode: 'night', ...extra });
const baseBudget = (over = {}) => ({
  travelers: 2, hotels: [], flights: 0, flightsMode: 'person', transportItems: [], ticketPerPersonPerDay: 0, annualPass: false,
  dining: [],
  cruise: { enabled: false, ship: '', sailDate: '', nights: 0, cabinCost: 0, portFees: 0, onboard: 0 }, ...over,
});
const parkDay = ({ llsp = [], llmp = [], llpp = [] } = {}) => ({ llsp, llmp, llpp });
const data = {
  '2026-12-22': { 'Magic Kingdom': parkDay({ llsp: [{ name: 'TRON', priceAmount: 1800 }], llmp: [{ priceAmount: 2600 }] }) },
  '2026-12-23': { EPCOT: parkDay({ llmp: [{ priceAmount: 2700 }], llpp: [{ priceAmount: 18900 }] }) },
  '2026-12-24': { EPCOT: parkDay() },
  '2026-12-25': { EPCOT: parkDay() },
};

test('overview rows come from the shared budget lines and the amounts are computeCosts results', () => {
  const b = baseBudget({ hotels: [hotel(1, '2026-12-22', '2026-12-26', 390)], flights: 420, ticketPerPersonPerDay: 150 });
  const costs = computeCosts(b, 5, { riders: new Map(), included: new Map(), plannerData: null });
  const rows = m.pbOverviewRows(deskBudgetLines(costs, b, 5), 3);
  assert.deepEqual(rows.map(r => r.key), ['hotels', 'tickets', 'flights', 'll', 'dining', 'transport', 'extras']);
  assert.equal(rows.find(r => r.key === 'hotels').amount, 1560);
  assert.equal(rows.find(r => r.key === 'tickets').amount, 1500);
  assert.equal(rows.find(r => r.key === 'll').sub, 'Set on Plan · 3 picks');
  const withCruise = m.pbOverviewRows(deskBudgetLines({ ...costs, cruise: 2950 }, baseBudget({ cruise: { ...b.cruise, enabled: true } }), 5), 0);
  assert.equal(withCruise[withCruise.length - 1].key, 'cruise');
});

test('the bar skips empty items, weights by amount, and its label gives rounded shares', () => {
  const rows = [{ key: 'hotels', name: 'Hotels', amount: 750 }, { key: 'tickets', name: 'Tickets', amount: 250 }, { key: 'flights', name: 'Flights', amount: 0 }];
  assert.deepEqual(m.pbBarSegments(rows), [{ key: 'hotels', flex: 75000 }, { key: 'tickets', flex: 25000 }]);
  assert.equal(m.pbBarLabel(rows), 'Hotels 75%, Tickets 25%');
  assert.equal(m.pbBarLabel([{ key: 'hotels', name: 'Hotels', amount: 0 }]), 'Nothing in the budget yet');
});

test('pick count counts Single Pass rides with riders and Multi Pass days', () => {
  assert.equal(m.pbPickCount(new Map([['a|d', 2], ['b|d', 0]]), new Map([['MK|d', true], ['EP|d', false]])), 2);
});

test('pick count includes Premier days', () => {
  assert.equal(m.pbPickCount(new Map([['a|d', 2]]), new Map([['MK|d', true]]), new Map([['EP|d', true], ['AK|d', false]])), 3);
});

test('Lightning Lane header and groups include Premier picks', () => {
  const b = baseBudget();
  const costs = { llsp: 36, llmp: 106, llpp: 378, dining: 0, transport: 0, cruise: 0 };
  const ll = m.pbHeader('ll', b, costs, 5);
  assert.equal(ll.amount, 520);
  assert.equal(ll.math, 'Multi Pass $106 · Single Pass $36 · Premier Pass $378');
  assert.deepEqual(ll.passes, [{ kind: 'multi', label: 'Multi', amount: 106 }, { kind: 'single', label: 'Single', amount: 36 }, { kind: 'premier', label: 'Premier', amount: 378 }]);
  const premier = new Map([['EPCOT|2026-12-23', true], ['Magic Kingdom|2026-12-22', false]]);
  const g = m.pbLlGroups(data, { riders: new Map(), included: new Map(), premier, travelers: 2 });
  assert.equal(g.days.length, 1);
  assert.equal(g.days[0].items[0].title, 'EPCOT');
  assert.equal(g.days[0].items[0].detail, 'Premier Pass · 2 riders × $189');
  assert.equal(g.days[0].items[0].kind, 'premier');
  assert.equal(g.days[0].items[0].amount, 378);
  assert.equal(g.days[0].total, 378);
  assert.equal(m.pbLlGroups(data, { riders: new Map(), included: new Map(), travelers: 2 }).days.length, 0);
});

test('pbParkDays: one button per trip day, off for the skipped ones, with the count; dates outside the trip are ignored', () => {
  const p = m.pbParkDays('2026-12-22', '2026-12-25', ['2026-12-23', '2027-02-01']);
  assert.deepEqual(p.days.map(d => [d.date, d.weekday, d.number, d.on]), [['2026-12-22', 'TUE', 22, true], ['2026-12-23', 'WED', 23, false], ['2026-12-24', 'THU', 24, true], ['2026-12-25', 'FRI', 25, true]]);
  assert.equal(p.days[0].label, 'Tue, Dec 22');
  assert.equal(p.text, '3 of 4 trip days');
  assert.deepEqual(m.pbParkDays('', '', []), { days: [], text: '0 of 0 trip days' });
  assert.equal(m.pbParkDays('2026-12-22', '2026-12-22', undefined).text, '1 of 1 trip day');
});

test('headers give the amount and the one-line math for each item', () => {
  const b = baseBudget({ hotels: [hotel(1, '2026-12-22', '2026-12-26', 390)], flights: 420, ticketPerPersonPerDay: 150 });
  const costs = { hotels: 1560, tickets: 1500, flights: 840, llsp: 36, llmp: 106, dining: 0, transport: 64, cruise: 0 };
  assert.deepEqual(m.pbHeader('hotels', b, costs, 5), { title: 'Hotels', amount: 1560, math: '4 nights × $390', logo: false });
  assert.equal(m.pbHeader('tickets', b, costs, 5).math, '5 park days · 1 park a day · 2 adults', 'the prices are in the boxes below, not repeated');
  const party = { ...b, guests: { ages10plus: 2, ages3to9: 1, under3: 1 }, travelers: 4 };
  assert.equal(m.pbHeader('tickets', party, costs, 4).math, '4 park days · 1 park a day · 2 adults, 1 child', 'under 3 are free, so not counted');
  assert.equal(m.pbHeader('tickets', { ...party, parkHopper: true }, costs, 4).math, '4 park days · Park Hopper · 2 adults, 1 child');
  assert.equal(m.pbHeader('tickets', { ...party, guests: { ages10plus: 1, ages3to9: 2, under3: 0 } }, costs, 1).math, '1 park day · 1 park a day · 1 adult, 2 children');
  assert.equal(m.pbHeader('flights', party, costs, 5).math, '$420 per person × 4 seats', 'under 3 still need a seat');
  assert.deepEqual(m.pbHeader('guests', party, costs, 5), { title: "Who's going", amount: null, math: 'Set once for the trip. Every cost below uses it.', logo: false });
  const ap = m.pbHeader('tickets', { ...b, annualPass: true, parkHopper: true }, { ...costs, tickets: 0 }, 5);
  assert.deepEqual(ap, { title: 'Tickets', amount: 0, math: 'Annual Pass · nothing to buy for this trip', logo: true }, 'the amount is a number ($0); `logo` is the badge');
  assert.equal(m.pbHeader('flights', b, costs, 5).math, '$420 per person × 2 seats');
  assert.equal(m.pbHeader('flights', { ...b, flightsMode: 'total' }, costs, 5).math, 'Price for the whole party');
  const ll = m.pbHeader('ll', b, costs, 5);
  assert.equal(ll.amount, 142);
  assert.equal(ll.math, 'Multi Pass $106 · Single Pass $36');
  assert.equal(m.pbHeader('dining', b, costs, 5).math, 'No reservations yet');
  assert.equal(m.pbHeader('transport', b, costs, 5).math, 'Nothing added yet');
  assert.equal(m.pbHeader('transport', { ...b, transportItems: [{ id: 1, kind: 'other' }] }, costs, 5).math, '1 item');
  assert.equal(m.pbHeader('transport', { ...b, transportItems: [{ id: 1, kind: 'mears' }, { id: 2, kind: 'car' }] }, costs, 5).math, '2 items');
  assert.equal(m.pbHeader('cruise', { ...b, cruise: { ...b.cruise, ship: 'Disney Wish' } }, costs, 5).math, 'Disney Wish · cabin + port fees + onboard');
  assert.equal(m.pbHeader('hotels', baseBudget(), costs, 5).math, 'No stays added');
  assert.equal(m.pbHeader('hotels', baseBudget({ hotels: [hotel(1, '2026-12-22', '2026-12-24', 100), hotel(2, '2026-12-24', '2026-12-26', 100)] }), costs, 5).math, '4 nights across 2 stays');
});

test('hotel nights: covered, gap and overlap, and the last trip day is not a night', () => {
  const full = m.pbNightCoverage('2026-12-22', '2026-12-26', [hotel(1, '2026-12-22', '2026-12-26', 1)]);
  assert.equal(full.nights.length, 4);
  assert.deepEqual(full.nights.map(n => n.count), [1, 1, 1, 1]);
  assert.equal(full.nights[0].label, 'TUE 22');
  assert.deepEqual([full.text, full.tone], ['All 4 covered', 'ok']);
  const gap = m.pbNightCoverage('2026-12-22', '2026-12-26', [hotel(1, '2026-12-22', '2026-12-24', 1)]);
  assert.deepEqual([gap.text, gap.tone], ['2 of 4 covered', 'gap']);
  const over = m.pbNightCoverage('2026-12-22', '2026-12-26', [hotel(1, '2026-12-22', '2026-12-25', 1), hotel(2, '2026-12-24', '2026-12-26', 1)]);
  assert.deepEqual([over.text, over.tone], ['1 night counted twice', 'overlap']);
  assert.deepEqual(m.pbNightCoverage('', '', []).nights, []);
  const blank = m.pbNightCoverage('2026-12-22', '2026-12-24', [hotel(1, '', '', 1)]);
  assert.equal(blank.tone, 'gap');
});

test('Lightning Lane groups price each pick with the budget functions and total the same as computeCosts', () => {
  const riders = new Map([['TRON|2026-12-22', 2]]);
  const included = new Map([['Magic Kingdom|2026-12-22', true], ['EPCOT|2026-12-23', true], ['EPCOT|2026-12-99', true]]);
  const g = m.pbLlGroups(data, { riders, included, travelers: 2 });
  assert.equal(g.loaded, true);
  assert.deepEqual(g.days.map(d => d.heading), ['Tue, Dec 22', 'Wed, Dec 23']);
  // One shape for every pick: what was picked, then "<pass> · riders × price", with the pass kind for its logo (regression: Multi Pass put
  // the pass in the title and Single Pass put it in the detail)
  assert.equal(g.days[0].items[0].title, 'Magic Kingdom');
  assert.equal(g.days[0].items[0].detail, 'Multi Pass · 2 riders × $26');
  assert.equal(g.days[0].items[0].kind, 'multi');
  assert.equal(g.days[0].items[1].detail, 'Single Pass · 2 riders × $18');
  assert.equal(g.days[0].items[1].kind, 'single');
  assert.equal(g.days[0].total, 52 + 36);
  assert.equal(g.idle, 'Thu 24 – Fri 25');
  const costs = computeCosts(baseBudget(), 4, { riders, included, plannerData: data });
  assert.equal(g.days.reduce((s, d) => s + d.total, 0), costs.llsp + costs.llmp);
  assert.deepEqual(m.pbLlGroups(null, { riders, included, travelers: 2 }), { loaded: false, days: [], idle: '' });
});

const restaurants = [
  { id: 'a', name: 'Chef Mickey\'s', location: 'Contemporary', type: 'Buffet', cuisine: 'American', characters: true, reservations: true, priceRange: '$$$', pricing: { mode: 'flatRate', meals: { dinner: { adult: 69, child: 40 } } } },
  { id: 'b', name: 'Cape May Cafe', location: 'Beach Club', type: 'Buffet', cuisine: 'Seafood', characters: false, priceRange: '$$' },
];

test('dining days group by trip day, keep empty days, and gather other dates; amounts are diningSubtotal', () => {
  const dining = [
    { id: 1, restaurantId: 'a', date: '2026-12-24T18:00', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 69, childCostPerPerson: 40 },
    { id: 2, restaurantId: null, _nameInput: '', date: '2027-01-01T12:00', meal: 'Lunch', adults: 1, children: 1, costPerPerson: 10, childCostPerPerson: 5 },
  ];
  const g = m.pbDiningDays(['2026-12-23', '2026-12-24'], dining, restaurants, 2);
  assert.deepEqual(g.days.map(d => d.items.length), [0, 1]);
  const r = g.days[1].items[0];
  assert.deepEqual([r.name, r.sub, r.amount, r.party], ['Chef Mickey\'s', 'Contemporary · Dinner · 6:00 PM', 138, '2 adults × $69']);
  assert.equal(r.deskSub, '6:00 PM · Dinner · Contemporary'); // the desktop card's line 2: time first
  assert.equal(m.pbReservationWhen(dining[0], restaurants[0]), 'Contemporary · Dinner · 6:00 PM'); // the phone edit header
  assert.equal(m.pbReservationWhen({ meal: 'Lunch', date: '' }, undefined), 'Lunch');
  assert.equal(r.badges, undefined, 'the Reservation badge is gone: every card in the list is one');
  assert.deepEqual([r.time, r.mealPark, r.guests, r.shortName, r.credits], ['6:00 PM', 'Dinner · Contemporary', '', '', null], 'the compact card line 2: time, meal · park; 2 of 2 guests is not shown');
  assert.equal(r.characters, true);
  assert.equal(g.other.length, 1);
  assert.equal(g.other[0].name, 'Choose a restaurant');
  assert.equal(g.other[0].party, '1 adult × $10 + 1 child × $5');
  assert.equal(m.pbPartyText({ adults: 2, children: 2, costPerPerson: 67, childCostPerPerson: 40 }, 2), '2 adults × $67 + 2 children × $40');
  assert.equal(m.pbPartyText({ adults: 2, children: 1, costPerPerson: 67, childCostPerPerson: 0 }, 2), '2 adults × $67 + 1 child × $0');
  assert.equal(m.pbPartyText({ adults: 2, children: 0, costPerPerson: 67, childCostPerPerson: 40 }, 2), '2 adults × $67');
  assert.equal(m.pbTimeText('2026-12-24T00:05'), '12:05 AM');
  assert.equal(m.pbTimeText('2026-12-24'), '');
});

test('dining search filters by text, characters and place, and prices the chosen meal for the party', () => {
  assert.deepEqual(m.pbDiningSearch(restaurants, { meal: 'Dinner' }, { ages10plus: 2 }).map(r => r.name), ['Cape May Cafe', 'Chef Mickey\'s']);
  const chef = m.pbDiningSearch(restaurants, { meal: 'Dinner' }, { ages10plus: 2 }).find(r => r.id === 'a');
  assert.deepEqual([chef.estimate, chef.sub], [138, 'Contemporary · Buffet · $69 adult']);
  assert.deepEqual(m.pbDiningSearch(restaurants, { meal: 'Dinner', characters: true }, { ages10plus: 1 }).map(r => r.id), ['a']);
  assert.deepEqual(m.pbDiningSearch(restaurants, { meal: 'Dinner', area: 'resorts', resort: 'Beach Club' }, { ages10plus: 1 }).map(r => r.id), ['b']);
  assert.deepEqual(m.pbDiningSearch(restaurants, { meal: 'Dinner', query: 'seaf' }, { ages10plus: 1 }).map(r => r.id), ['b']);
  assert.deepEqual(m.pbDiningSearch(restaurants, { meal: 'Dinner', query: 'nothing' }, { ages10plus: 1 }), []);
  assert.equal(m.pbDiningSearch(restaurants, { meal: 'Dinner' }, { ages10plus: 2 }).find(r => r.id === 'b').estimate, 50, 'price-range midpoint for a restaurant without flat rates');
  assert.deepEqual(m.pbDiningSearch([...restaurants, { id: 'gone', name: 'Aaa Closed', closed: true }], { meal: 'Dinner' }, { ages10plus: 1 }).map(r => r.id).includes('gone'), false, 'closed restaurants are not offered');
  const family = m.pbDiningSearch(restaurants, { meal: 'Dinner' }, { ages10plus: 2, ages3to9: 2, under3: 1 });
  assert.equal(family.find(r => r.id === 'a').estimate, 2 * 69 + 2 * 40, 'children at the child price, under 3 free (regression: adults only)');
  assert.equal(family.find(r => r.id === 'b').estimate, 4 * 25, 'no flat rate: children at the price-range midpoint too');
  assert.equal(m.pbDiningSearch(Array.from({ length: 60 }, (_, i) => ({ id: String(i), name: `R${i}` })), { meal: 'Dinner' }, { ages10plus: 1 }).length, m.PB_SEARCH_LIMIT);
});

test('dining search: bars and snacks without reservations only when picked or searched; the Filters fields apply; matches counts past the limit', () => {
  const list = [...restaurants, { id: 'bar', name: 'Aaa Pool Bar', type: 'Lounge', location: 'EPCOT' }, { id: 'kiosk', name: 'Aaa Kiosk', type: 'Snack' }, { id: 'oga', name: "Aaa Oga's Cantina", type: 'Lounge', reservations: true, location: 'Hollywood Studios' }];
  const ids = (filter, trip) => m.pbDiningSearch(list, { meal: 'Dinner', ...filter }, { ages10plus: 1 }, trip).map(r => r.id);
  assert.deepEqual(ids({}), ['oga', 'b', 'a'], 'a lounge that takes reservations still shows');
  assert.deepEqual(ids({ kinds: ['bars'] }), ['kiosk', 'bar']);
  assert.deepEqual(ids({ query: 'pool' }), ['bar'], 'typing a name finds them');
  assert.deepEqual(ids({ query: 'aaa', kinds: ['sit'] }), ['oga'], 'kinds the person picked still apply while searching');
  assert.deepEqual(ids({ area: 'parks' }), ['oga']);
  assert.deepEqual(ids({ bookable: true }), ['oga', 'a']);
  assert.deepEqual(ids({ prices: ['$$'] }), ['b']);
  assert.equal(m.pbDiningMatches(Array.from({ length: 60 }, (_, i) => ({ id: String(i), name: `R${i}` })), { meal: 'Dinner' }).length, 60, 'every match, not just the first PB_SEARCH_LIMIT');
  assert.equal(m.pbIsMinorStop(list[2]), true);
  assert.equal(m.pbIsMinorStop(list[4]), false, 'bookable');
});

test('Annual Pass discount: on reservations and search results only while the trip has an Annual Pass', () => {
  const ap = [{ ...restaurants[0], annualPassDiscount: { percent: 10, terms: 'Lunch only.' } }, restaurants[1]];
  const dining = [{ id: 1, restaurantId: 'a', date: '2026-12-24T18:00', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 69, childCostPerPerson: 0 }];
  const card = annualPass => m.pbDiningDays(['2026-12-24'], dining, ap, 2, null, annualPass).days[0].items[0];
  assert.deepEqual(card(true).ap, { label: 'Annual Pass: 10% off', terms: 'Lunch only.' });
  assert.equal(card(false).ap, null);
  const search = trip => m.pbDiningSearch(ap, { meal: 'Dinner' }, { ages10plus: 2 }, trip).map(r => r.ap?.label ?? null);
  assert.deepEqual(search({ annualPass: true }), [null, 'Annual Pass: 10% off'], 'Cape May has no discount data');
  assert.deepEqual(search({ annualPass: false }), [null, null]);
  assert.deepEqual(search(undefined), [null, null]);
});

test('pickable restaurants: open ones by name, plus a closed one a reservation already uses', () => {
  const list = [{ id: 'z', name: 'Zed' }, { id: 'c', name: 'Closed Cafe', closed: true }, { id: 'a', name: 'Alpha' }];
  assert.deepEqual(m.pbPickableRestaurants(list).map(r => r.id), ['a', 'z']);
  assert.deepEqual(m.pbPickableRestaurants(list, ['c']).map(r => r.id), ['a', 'c', 'z']);
  assert.deepEqual(m.pbPickableRestaurants(list, [undefined]).map(r => r.id), ['a', 'z'], 'a reservation with no restaurant keeps nothing extra');
  assert.equal(list[0].id, 'z', 'the input list is not reordered');
});

test('Mears rows give each age group its count, price and per-way cost', () => {
  const rows = m.pbMearsRows({ under3: 1, ages3to9: 2, ages10plus: 3 });
  assert.deepEqual(rows.map(r => [r.field, r.count, r.perWay]), [['ages10plus', 3, 48], ['ages3to9', 2, 26], ['under3', 1, 0]]);
});

test('date helpers: runs, ranges and labels', () => {
  assert.deepEqual(m.pbDatesBetween('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(m.pbDatesBetween('2026-12-05', '2026-12-01'), []);
  assert.deepEqual(m.pbRuns(['2026-12-24', '2026-12-25', '2026-12-28']), [['2026-12-24', '2026-12-25'], ['2026-12-28', '2026-12-28']]);
  assert.equal(m.pbRunText(['2026-12-24', '2026-12-24']), 'Thu 24');
  assert.equal(m.pbDayLabel('2026-12-24'), 'Thu, Dec 24');
  assert.equal(m.pbMoney(1234.5), '$1,235');
});

test("Who's going: the count text, one stepper row per age with limits, and the used-by list", () => {
  const guests = { ages10plus: 2, ages3to9: 1, under3: 0 };
  assert.equal(m.pbGuestsText(guests), '3 guests');
  assert.equal(m.pbGuestsText({ ages10plus: 1, ages3to9: 0, under3: 0 }), '1 guest');
  const rows = m.pbGuestRows({ ages10plus: 1, ages3to9: 0, under3: 0 });
  assert.deepEqual(rows.map(r => [r.field, r.count, r.canLess, r.canMore]), [['ages10plus', 1, false, true], ['ages3to9', 0, false, true], ['under3', 0, false, true]]);
  assert.equal(m.pbGuestRows({ ages10plus: 20, ages3to9: 0, under3: 0 })[1].canMore, false, 'at the maximum');
  assert.equal(m.pbGuestRows({ ages10plus: 1, ages3to9: 1, under3: 1 })[0].canLess, false, 'the last guest aged 10+ stays');
  const uses = Object.fromEntries(m.pbGuestUses(baseBudget({ guests: { ages10plus: 2, ages3to9: 1, under3: 1 }, travelers: 4 })));
  assert.equal(uses.Flights, '× 4 seats');
  assert.equal(uses.Tickets, '3 guests pay (under 3 free)');
  assert.equal(uses['Lightning Lane'], '3 riders');
  assert.equal(uses['Mears Connect'], '$45 / way');
  assert.equal(uses['Dining defaults'], '2 adults, 1 child');
  assert.equal(uses['Per-person total'], '÷ 4');
});

// ── Events & extras ───────────────────────────────────────────────────────────
const EVENTS_BY_DATE = {
  '2026-12-22': [{ name: 'Party', park: 'Magic Kingdom', requiresTicket: true, priceAdult: 243.89, priceChild: 233.24 }, { name: 'Festival', park: 'EPCOT', requiresTicket: false }],
  '2026-12-23': [{ name: 'Jollywood', park: 'Hollywood Studios', requiresTicket: true, priceAdult: 211.94, priceChild: 201.29 }, { name: 'Late', park: '', requiresTicket: true, priceNote: 'TBD' }],
};
const eventsFor = date => EVENTS_BY_DATE[date] || [];
const ADULTS = { ages10plus: 2, ages3to9: 0, under3: 0 };

test('suggestions are the ticketed events on the trip dates that are not in the budget, with the amount for the party', () => {
  const out = m.pbExtraSuggestions(['2026-12-22', '2026-12-23', '2026-12-24'], eventsFor, [], ADULTS);
  assert.deepEqual(out.map(x => [x.date, x.name, x.amount]), [['2026-12-22', 'Party', 487.78], ['2026-12-23', 'Jollywood', 423.88]], 'the unpriced event is left out');
  assert.equal(out[0].kicker, 'TUE DEC 22 · MAGIC KINGDOM');
  assert.equal(out[0].price, '$243.89 adult · $233.24 child');
  const left = m.pbExtraSuggestions(['2026-12-22', '2026-12-23'], eventsFor, [{ id: 1, kind: 'event', name: 'Party', date: '2026-12-22', amount: 1 }], ADULTS);
  assert.deepEqual(left.map(x => x.name), ['Jollywood'], 'an added event is no longer a suggestion');
  assert.deepEqual(m.pbExtraSuggestions([], eventsFor, [], ADULTS), []);
});

test('extras header math, party text and the event / custom split', () => {
  assert.equal(m.pbExtrasMath([]), 'Nothing added yet');
  assert.equal(m.pbExtrasMath([{ kind: 'event' }, { kind: 'event' }, { kind: 'custom' }]), '2 events · 1 extra');
  assert.equal(m.pbExtrasMath([{ kind: 'custom' }]), '1 extra');
  assert.equal(m.pbEventParty(ADULTS), '2 adults');
  assert.equal(m.pbEventParty({ ages10plus: 1, ages3to9: 2, under3: 1 }), '1 adult, 2 children');
  const groups = m.pbExtraGroups([{ id: 1, kind: 'custom', name: 'Spa' }, { id: 2, kind: 'event', name: 'B', date: '2026-12-23' }, { id: 3, kind: 'event', name: 'A', date: '2026-12-22' }]);
  assert.deepEqual(groups.events.map(x => x.id), [3, 2]);
  assert.deepEqual(groups.custom.map(x => x.id), [1]);
  const head = m.pbHeader('extras', { extras: [{ kind: 'custom' }] }, { extras: 20 }, 0);
  assert.deepEqual(head, { title: 'Events & extras', amount: 20, math: '1 extra', logo: false });
});

test('the Tickets header and overview row carry the Annual Pass logo flag only while the pass is on', () => {
  const base = { hotels: [], travelers: 2, guests: { ages10plus: 2, ages3to9: 0, under3: 0 }, ticketPerPersonPerDay: 0, ticketChildPerDay: 0, skippedParkDays: [] };
  const b = { ...base, annualPass: true };
  assert.equal(m.pbHeader('tickets', b, { tickets: 0 }, 3).logo, true);
  assert.equal(m.pbHeader('tickets', { ...b, annualPass: false }, { tickets: 0 }, 3).logo, false);
  assert.equal(m.pbHeader('hotels', b, { hotels: 0 }, 3).logo, false);
  const rows = m.pbOverviewRows([{ key: 'tickets', name: 'Tickets', sub: '', amount: 0, logo: true }, { key: 'hotels', name: 'Hotels', sub: '', amount: 5 }], 0);
  assert.deepEqual(rows.map(r => r.logo), [true, false]);
});

test('compact card fields: guests only when the party differs, shortName from the data, credits for a plan-paid card (kind and count)', () => {
  const place = { id: 'a', name: 'Story Book Dining at Artist Point with Snow White', shortName: 'Story Book Dining', location: 'Wilderness Lodge' };
  const card = (over, plan = null, travelers = 4) => m.pbDiningDays(['2026-12-24'], [{ id: 1, restaurantId: 'a', date: '2026-12-24T18:00', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 69, childCostPerPerson: 0, ...over }], [place], travelers, plan).days[0].items[0];
  assert.equal(card({}).guests, '2 guests', '2 of 4');
  assert.equal(card({ adults: 3, children: 1 }).guests, '', 'the whole trip party');
  assert.equal(card({ adults: 1, children: 0 }).guests, '1 guest');
  assert.equal(card({ adults: undefined, partySize: 2 }, null, 2).guests, '', 'an old saved partySize still counts');
  assert.deepEqual([card({}).shortName, card({}).name], ['Story Book Dining', place.name]);
  assert.equal(m.pbDiningDays(['2026-12-24'], [{ id: 1, restaurantId: 'zz', date: '2026-12-24T18:00', meal: 'Dinner' }], [place], 2).days[0].items[0].shortName, '', 'none without a restaurant');
  const plan = { type: 'standard', adults: 2, children: 0, nights: 2, adultPerNight: 60, childPerNight: 0 };
  assert.deepEqual(card({ credit: 'table' }, plan, 2).credits, { n: 2, kind: 'table' });
  assert.deepEqual(card({ credit: 'quick', adults: 3 }, plan, 3).credits, { n: 3, kind: 'quick' });
  assert.equal(card({}, plan, 2).credits, null, 'cash');
});

test('Lightning Lane passes: only passes with a cost, Multi then Single then Premier; nothing picked says so', () => {
  assert.deepEqual(m.pbLlPasses({ llmp: 0, llsp: 36, llpp: 0 }), [{ kind: 'single', label: 'Single', amount: 36 }]);
  assert.deepEqual(m.pbLlPasses({ llmp: 10, llsp: 0, llpp: 5 }).map(p => p.kind), ['multi', 'premier']);
  assert.deepEqual(m.pbLlPasses({ llmp: 0, llsp: 0 }), []); // llpp missing while Premier is off
  const b = { hotels: [], guests: { ages10plus: 1, ages3to9: 0, under3: 0 } };
  assert.equal(m.pbHeader('ll', b, { llmp: 0, llsp: 0, llpp: 0 }, 3).math, 'Nothing picked yet');
  assert.equal(m.pbHeader('hotels', b, { hotels: 0 }, 3).passes, undefined);
});

test('Check times: Disney booking page with the menu link slug, the party (adults + children) and the date', () => {
  const place = { id: 'a', reservations: true, menuUrl: 'https://disneyworld.disney.go.com/dining/grand-floridian-resort-and-spa/1900-park-fare/menus/' };
  const res = { id: 1, restaurantId: 'a', date: '2026-12-24T18:00', adults: 2, children: 1 };
  assert.equal(m.pbCheckTimesUrl(res, place, 4), 'https://disneyworld.disney.go.com/dine-res/restaurant/1900-park-fare/3/2026-12-24/');
  assert.match(m.pbCheckTimesUrl({ ...res, adults: undefined, children: 0 }, place, 4), /\/1900-park-fare\/4\//, 'no adults saved: the trip party');
  assert.match(m.pbCheckTimesUrl({ ...res, adults: 0, children: 0 }, place, 4), /\/1\//, 'never a party of 0');
  assert.match(m.pbCheckTimesUrl(res, { ...place, menuUrl: place.menuUrl.slice(0, -1) }, 4), /\/1900-park-fare\//, 'no trailing slash on the menu link');
  for (const [why, r, p] of [
    ['no reservations', res, { ...place, reservations: false }], ['closed', res, { ...place, closed: true }], ['no menu link', res, { ...place, menuUrl: '' }],
    ['not a menus link', res, { ...place, menuUrl: 'https://disneyworld.disney.go.com/dining/' }], ['no restaurant', res, undefined],
    ['no date', { ...res, date: '' }, place], ['bad date', { ...res, date: 'soon' }, place],
  ]) assert.equal(m.pbCheckTimesUrl(r, p, 2), '', why);
  assert.equal(m.pbDiningDays(['2026-12-24'], [res], [place], 2).days[0].items[0].checkTimes, m.pbCheckTimesUrl(res, place, 2), 'on the card view for the desktop form');
});

test('Menu link: the restaurant\'s menu page, with or without reservations or a date', () => {
  const place = { id: 'a', reservations: false, menuUrl: 'https://disneyworld.disney.go.com/dining/magic-kingdom/caseys-corner/menus/' };
  assert.equal(m.pbMenuUrl(place), place.menuUrl);
  for (const [why, p] of [['no restaurant', undefined], ['no link', { id: 'a' }], ['closed', { ...place, closed: true }], ['not https', { ...place, menuUrl: 'javascript:alert(1)' }]]) {
    assert.equal(m.pbMenuUrl(p), '', why);
  }
  const res = { id: 1, restaurantId: 'a', date: '', adults: 2, children: 0 };
  assert.equal(m.pbDiningDays(['2026-12-24'], [res], [place], 2).other[0].menu, place.menuUrl, 'on the card view for the desktop form');
});

test('a stay is complete with dates in order, and a name when typed in; the rate can wait', () => {
  assert.equal(m.pbStayComplete(hotel(1, '2026-12-22', '2026-12-24', 0)), true);
  assert.equal(m.pbStayComplete(hotel(1, '2026-12-22', '2026-12-24', 0, { resort: '' })), true, 'blank resort: Off-site, as the picker shows');
  assert.equal(m.pbStayComplete(hotel(1, '2026-12-22', '', 100)), false);
  assert.equal(m.pbStayComplete(hotel(1, '2026-12-24', '2026-12-24', 100)), false);
  assert.equal(m.pbStayComplete(hotel(1, '2026-12-22', '2026-12-24', 100, { custom: true, resort: '  ' })), false);
});

test('a saved stay card: nights, dates, nightly rate and total, in either rate mode', () => {
  assert.deepEqual(m.pbStayCard(hotel(1, '2026-12-22', '2026-12-25', 612)),
    { name: 'Yacht Club Resort', nights: 3, dates: 'Tue, Dec 22 – Fri, Dec 25', rate: '$612 a night', total: '$1,836' });
  const whole = m.pbStayCard(hotel(1, '2026-12-22', '2026-12-26', 1600, { rateMode: 'total', resort: '' }));
  assert.deepEqual([whole.name, whole.rate, whole.total], ['Off-site / Day Guest', '$400 a night', '$1,600']);
  const none = m.pbStayCard(hotel(1, '2026-12-22', '2026-12-23', 0));
  assert.deepEqual([none.nights, none.rate, none.total], [1, '', '']);
});
