const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/planner/desk-model.js');
const { buildAgenda } = require('../js/planner/agenda-model.js');
const { computeCosts } = require('../js/budget/budget-costs.js');
const { processParkSchedules } = require('../js/planner/planner-data.js');

const dates = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'];

test('the first day is selected unless today is a trip day; an empty trip selects nothing', () => {
  assert.equal(m.defaultSelectedDate(dates, '2026-12-24'), '2026-12-24');
  assert.equal(m.defaultSelectedDate(dates, '2026-11-01'), '2026-12-22');
  assert.equal(m.defaultSelectedDate([], '2026-12-24'), '');
});

test('a selection that is still a trip day survives a reload; one that is gone falls back', () => {
  assert.equal(m.keepSelectedDate(dates, '2026-12-26', '2026-12-22'), '2026-12-26');
  assert.equal(m.keepSelectedDate(dates.slice(0, 3), '2026-12-26', '2026-12-23'), '2026-12-23');
});

test('the week strip follows the selection and never leaves the trip', () => {
  assert.equal(m.weekOffsetFor(7, 0, 0), 0);
  assert.equal(m.weekOffsetFor(7, 5, 0), 1);            // day 6 selected: window slides so it is the last card
  assert.equal(m.weekOffsetFor(7, 6, 0), 2);
  assert.equal(m.weekOffsetFor(7, 1, 2), 1);            // moving back left of the window pulls it back
  assert.equal(m.weekOffsetFor(3, 2, 0), 0);            // a short trip has nothing to page
  assert.equal(m.weekOffsetFor(7, 3, 9), 2);            // a stale offset is clamped
});

test('paging moves a whole strip, clamped at both ends', () => {
  assert.equal(m.pagedOffset(12, 0, 1), 5);
  assert.equal(m.pagedOffset(12, 5, 1), 7);
  assert.equal(m.pagedOffset(12, 7, -1), 2);
  assert.equal(m.pagedOffset(12, 2, -1), 0);
  assert.equal(m.pagedOffset(4, 0, 1), 0);
});

test('previous/next day stops at the ends', () => {
  assert.equal(m.adjacentDate(dates, '2026-12-23', 1), '2026-12-24');
  assert.equal(m.adjacentDate(dates, '2026-12-22', -1), '2026-12-22');
  assert.equal(m.adjacentDate(dates, '2026-12-28', 1), '2026-12-28');
  assert.equal(m.adjacentDate(dates, 'nope', 1), '2026-12-22');
});

// A day built through the real schedule processor and buildAgenda, so the desktop reads the phone's model.
function sampleDays(over = {}) {
  const results = {};
  const day = (date, purchases) => ({ schedule: [{ date, type: 'OPERATING', openingTime: `${date}T09:00:00-05:00`, closingTime: `${date}T21:00:00-05:00`, purchases }] });
  const ride = (name, amount) => ({ name: `Lightning Lane for ${name}`, type: 'ATTRACTION', available: true, price: { amount, formatted: `$${amount / 100}` } });
  const multi = amount => ({ name: 'Lightning Lane Multi Pass', type: 'PACKAGE', available: true, price: { amount, formatted: `$${amount / 100}` } });
  processParkSchedules(results, { name: 'Magic Kingdom' }, [day('2026-12-22', [ride('Seven Dwarfs', 1700), multi(2600)]), day('2026-12-23', [])], '2026-12-22', '2026-12-23');
  const events = {
    '2026-12-22': [
      { name: 'Christmas Party', park: 'Magic Kingdom', requiresTicket: true, priceAdult: 243.89, priceChild: 233.24 },
      { name: 'Springs Show', park: 'Disney Springs', requiresTicket: true, priceNote: 'TBD' },
      { name: 'Festival', park: 'Magic Kingdom', requiresTicket: false },
    ],
    '2026-12-23': [{ name: 'Christmas Eve', park: '', requiresTicket: false }, { name: 'Extra', park: '', requiresTicket: false }, { name: 'Third', park: '', requiresTicket: false }],
  };
  const ctx = {
    eventsFor: d => events[d] || [], riders: over.riders || new Map(), included: over.included || new Map(), travelers: 2, tierOnDate: () => '',
    showPremier: false, parks: new Set(['Magic Kingdom']), fmtTime: iso => iso.slice(11, 16),
  };
  return buildAgenda(results, ctx);
}

test('a day card shows its ticketed events first, then holidays, capped with a count of the rest', () => {
  const [d1, d2] = sampleDays();
  const card = m.deskDayCard(d1, '2026-12-22', '2026-12-22');
  assert.deepEqual([card.weekday, card.label, card.selected, card.today], ['TUE', 'Dec 22', true, true]);
  assert.deepEqual(card.chips.map(c => [c.name, c.kind]), [['Christmas Party', 'paid'], ['Springs Show', 'paid']]);
  assert.equal(card.more, 0);
  const card2 = m.deskDayCard(d2, '2026-12-22', '2026-12-22');
  assert.deepEqual(card2.chips.map(c => [c.name, c.kind]), [['Christmas Eve', 'holiday'], ['Extra', 'holiday']]);
  assert.equal(card2.more, 1);
  assert.equal(card2.selected, false);
});

test('the LL line is the day total, or says there are no picks / no prices yet', () => {
  const picked = sampleDays({ riders: new Map([['Seven Dwarfs|2026-12-22', 2]]) });
  assert.deepEqual(m.deskCardLl(picked[0]), { text: 'LL $34', tone: 'picked' });
  assert.deepEqual(m.deskCardLl(sampleDays()[0]), { text: 'No LL picked', tone: 'none' });
  assert.deepEqual(m.deskCardLl(sampleDays()[1]), { text: 'No LL yet', tone: 'none' });
});

test('the day\'s events line: paid events (with their row), then holidays, then each park\'s events with the park named first', () => {
  const [d1, d2] = sampleDays();
  const evs = m.deskDayEvents(d1);
  assert.deepEqual(evs.map(e => [e.kind, e.event?.name || e.name]), [['paid', 'Christmas Party'], ['paid', 'Springs Show'], ['show', 'Festival']]);
  assert.equal(evs[0].event.addAmount, 487.78, 'a paid event carries its eventRow, so the pill can add it');
  assert.deepEqual([evs[2].park, evs[2].icon, evs[2].detail], ['Magic Kingdom', 'icons/magic-kingdom.svg', '']);
  assert.deepEqual([evs[0].park, evs[0].icon], ['Magic Kingdom', 'icons/magic-kingdom.svg'], 'a paid event at a shown park gets its icon');
  assert.deepEqual([evs[1].park, evs[1].icon], ['Disney Springs', ''], 'no icon for a place that is not a park column');
  assert.deepEqual(m.deskDayEvents(d2).map(e => [e.kind, e.name, e.detail]), [['holiday', 'Christmas Eve', ''], ['holiday', 'Extra', ''], ['holiday', 'Third', '']]);
});

test('a park event\'s ": subtitle" moves to the grey detail, the park and its icon come separately; an event with its own detail keeps it', () => {
  assert.deepEqual(m.deskSplitName('Candlelight Processional: Jodi Benson'), ['Candlelight Processional', 'Jodi Benson']);
  assert.deepEqual(m.deskSplitName('Candlelight'), ['Candlelight', '']);
  assert.deepEqual(m.deskSplitName(': x'), [': x', '']);
  const day = { featured: null, ticketed: [], notes: [], parks: [{ name: 'EPCOT', icon: 'icons/epcot.svg', events: [
    { kind: 'show', name: 'Candlelight Processional: Jodi Benson', detail: '' },
    { kind: 'evening', name: 'Extended Evening', detail: 'Deluxe & DVC guests · 9:00 PM – 11:00 PM' }] }, { name: 'Magic Kingdom' }] };
  assert.deepEqual(m.deskDayEvents(day).map(e => [e.name, e.park, e.icon, e.detail]), [
    ['Candlelight Processional', 'EPCOT', 'icons/epcot.svg', 'Jodi Benson'], ['Extended Evening', 'EPCOT', 'icons/epcot.svg', 'Deluxe & DVC guests · 9:00 PM – 11:00 PM']]);
});

test('the day header names the day, its position and the LL total', () => {
  const [d1, d2] = sampleDays({ included: new Map([['Magic Kingdom|2026-12-22', true]]) });
  assert.deepEqual(m.deskDayHeader(d1, 2), { heading: 'Tuesday, Dec 22', sub: 'Day 1 of 2 · Lightning Lane $52' });
  assert.equal(m.deskDayHeader(d2, 2).sub, 'Day 2 of 2');
});

const BUDGET = () => ({
  travelers: 2, hotels: [{ id: 1, resort: 'Yacht Club Resort', checkIn: '2026-12-22', checkOut: '2026-12-26', rateMode: 'night', rateValue: 600 }],
  flights: 420, flightsMode: 'person', ticketPerPersonPerDay: 150, annualPass: false, guests: { ages10plus: 2, ages3to9: 0, under3: 0 },
  transportItems: [{ id: 1, kind: 'mears', ways: 2 }], cruise: { enabled: false, ship: '' }, dining: [{ id: 1, restaurantId: null, meal: 'Dinner', adults: 2, children: 0, costPerPerson: 40 }],
});
const plannerWithDays = () => ({ '2026-12-22': {} });

test('budget lines carry the cost bar\'s numbers and a target in the budget panel', () => {
  const b = BUDGET();
  const costs = computeCosts(b, 5, { riders: new Map(), included: new Map(), plannerData: plannerWithDays() });
  const lines = m.deskBudgetLines(costs, b, 5);
  assert.deepEqual(lines.map(l => l.key), ['hotels', 'tickets', 'flights', 'll', 'dining', 'transport', 'extras']);
  assert.equal(lines.some(l => l.key === 'diningPlan'), false, 'the plan is part of Dining, not a line of its own');
  assert.equal(lines.find(l => l.key === 'hotels').amount, costs.hotels);
  assert.equal(lines.find(l => l.key === 'll').amount, costs.llsp + costs.llmp);
  assert.equal(lines.reduce((sum, l) => sum + l.amount, 0), costs.total);
  assert.equal(lines.find(l => l.key === 'tickets').sub, '$150 × 2 guests × 5 park days');
  assert.equal(lines.find(l => l.key === 'flights').sub, '$420 × 2 seats');
  assert.equal(lines.find(l => l.key === 'transport').sub, 'Mears Connect');
  assert.equal(lines.find(l => l.key === 'dining').sub, '1 reservation');
  const sub = items => m.deskBudgetLines(costs, { ...b, transportItems: items }, 5).find(l => l.key === 'transport').sub;
  const items = [{ id: 1, kind: 'mears' }, { id: 2, kind: 'rental' }, { id: 3, kind: 'parking', name: 'Swan Hotel' }, { id: 4, kind: 'other', name: 'Taxi' }];
  assert.equal(sub(items.slice(0, 2)), 'Mears Connect + Rental car');
  assert.equal(sub(items), 'Mears Connect + Rental car + 2 more');
  assert.equal(sub([items[3]]), 'Taxi');
  assert.equal(sub(undefined), 'Not added', 'no list');
  assert.equal(lines.find(l => l.key === 'hotels').sub, 'Yacht Club Resort');
});

test('the Events & extras line carries the extras cost and counts its items', () => {
  const b = { ...BUDGET(), extras: [{ id: 1, kind: 'event', name: 'Party', date: '2026-12-22', amount: 487.78 }, { id: 2, kind: 'custom', name: 'Spa', amount: 100 }] };
  const costs = computeCosts(b, 5, { riders: new Map(), included: new Map(), plannerData: plannerWithDays() });
  const line = m.deskBudgetLines(costs, b, 5).find(l => l.key === 'extras');
  assert.equal(line.name, 'Events & extras');
  assert.equal(line.sub, '2 items');
  assert.equal(line.amount, costs.extras);
  assert.equal(m.deskBudgetLines(costs, b, 5).reduce((sum, l) => sum + l.amount, 0), costs.total);
  assert.equal(m.deskBudgetLines(computeCosts(BUDGET(), 5, { riders: new Map(), included: new Map(), plannerData: plannerWithDays() }), BUDGET(), 5).find(l => l.key === 'extras').sub, 'None added');
});

test('the Lightning Lane line includes Premier picks, so the lines still add up to the total', () => {
  const b = BUDGET();
  const data = { '2026-12-22': { EPCOT: { llpp: [{ priceAmount: 18900 }], llmp: [], llsp: [] } } };
  const costs = computeCosts(b, 5, { riders: new Map(), included: new Map(), plannerData: data, premier: new Map([['EPCOT|2026-12-22', true]]), showPremier: true });
  const lines = m.deskBudgetLines(costs, b, 5);
  assert.equal(costs.llpp, 189 * b.travelers);
  assert.equal(lines.find(l => l.key === 'll').amount, costs.llsp + costs.llmp + costs.llpp);
  assert.equal(lines.reduce((sum, l) => sum + l.amount, 0), costs.total);
});

test('the cruise line appears only when the cruise is on; empty lines say so', () => {
  const b = { ...BUDGET(), hotels: [], flights: 0, dining: [], transportItems: [], ticketPerPersonPerDay: 0 };
  const costs = computeCosts(b, 0, { riders: new Map(), included: new Map(), plannerData: {} });
  const lines = m.deskBudgetLines(costs, b, 0);
  assert.ok(!lines.some(l => l.key === 'cruise'));
  assert.deepEqual(lines.filter(l => ['hotels', 'tickets', 'flights', 'dining', 'transport'].includes(l.key)).map(l => l.sub), ['None added', 'Not added', 'Not added', 'None added', 'Not added']);
  const withCruise = m.deskBudgetLines(costs, { ...b, cruise: { enabled: true, ship: 'Disney Wish' } }, 0);
  assert.equal(withCruise.at(-1).key, 'cruise');
  assert.equal(withCruise.at(-1).sub, 'Disney Wish');
});

test('the trip\'s cheapest LL day gets a "Cheapest LL day" line that survives the card\'s chip cap', () => {
  const [d1, d2] = sampleDays();
  const plain = m.deskDayCard(d2, '2026-12-22', '2026-12-22');
  assert.ok(!plain.chips.some(c => c.name === 'Cheapest LL day'));
  const card = m.deskDayCard(d2, '2026-12-22', '2026-12-22', d2.date);
  assert.deepEqual(card.chips.map(c => [c.name, c.kind]), [['Christmas Eve', 'holiday'], ['Cheapest LL day', 'cheap']]);
  assert.equal(card.more, 2);
  assert.ok(!m.deskDayCard(d1, '2026-12-22', '2026-12-22', d2.date).chips.some(c => c.name === 'Cheapest LL day'));
});

test('a day card carries the day\'s flight lines', () => {
  const [d1] = sampleDays();
  assert.deepEqual(m.deskDayCard(d1, '2026-12-22', '2026-12-22').flights, []);
  assert.deepEqual(m.deskDayCard({ ...d1, flights: ['Lands 10:05 AM'] }, '2026-12-22', '2026-12-22').flights, ['Lands 10:05 AM']);
});

test('the Tickets budget line asks for the Annual Pass logo only while the pass is on', () => {
  const b = BUDGET();
  const costs = computeCosts(b, 5, { riders: new Map(), included: new Map(), plannerData: plannerWithDays() });
  const logos = budget => m.deskBudgetLines(costs, budget, 5).map(l => [l.key, l.logo]).filter(([, logo]) => logo);
  assert.deepEqual(logos({ ...b, annualPass: true }), [['tickets', true]]);
  assert.deepEqual(logos(b), []);
});
