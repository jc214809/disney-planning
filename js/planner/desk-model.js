/**
 * Pure rules for the desktop Layout 2 (week strip + day detail + budget column), viewport 1000px and wider.
 * Works on the days buildAgenda (agenda-model.js) returns, so the desktop and the phone agenda show the same numbers.
 * No DOM, no fetch: Node-testable (`npm test`). The strings are in desk-render.js, the DOM side in desk.js. See docs/dev/redesign.md.
 */

const DESK_WEEK_SIZE = 5; // day cards visible at once; longer trips page through

// The day to show first: today when it is a trip day, else the first day ('' for an empty trip).
function defaultSelectedDate(dates, today) {
  return dates.includes(today) ? today : (dates[0] || '');
}

// A selection that is still a trip day is kept (so a reload or a pick does not jump back); otherwise the default.
function keepSelectedDate(dates, selected, today) {
  return dates.includes(selected) ? selected : defaultSelectedDate(dates, today);
}

// Index of the first visible day card, clamped to the trip, after moving the selection or paging.
function weekOffsetFor(count, selectedIndex, offset, size = DESK_WEEK_SIZE) {
  const max = Math.max(0, count - size);
  let next = Math.min(max, Math.max(0, offset));
  if (selectedIndex < next) next = selectedIndex;
  else if (selectedIndex >= next + size) next = selectedIndex - size + 1;
  return Math.min(max, Math.max(0, next));
}

// Paging by a whole strip (+1 / -1), clamped.
function pagedOffset(count, offset, direction, size = DESK_WEEK_SIZE) {
  return Math.min(Math.max(0, count - size), Math.max(0, offset + direction * size));
}

// The day `step` away from `date` (stays put at either end of the trip).
function adjacentDate(dates, date, step) {
  const i = dates.indexOf(date);
  if (i < 0) return dates[0] || '';
  return dates[Math.min(dates.length - 1, Math.max(0, i + step))];
}

// A ticketed event's chip also carries the event row (date, "Add to budget" amount, `added`), which the day detail's budget control reads.
const deskChip = (ev, kind) => ({ name: ev.name, kind, price: ev.price || '', ...(kind === 'tk' && ev.date ? { event: ev } : {}) });

// Every ticketed event of the day (featured first), as { name, park, price }.
function deskTicketed(day) {
  return [day.featured, ...day.ticketed].filter(Boolean);
}

// Chips for a day card: ticketed events ('tk') then holidays/notes ('inc'). At most `max` are shown, `more` counts the rest.
function deskCardChips(day, max = 2) {
  const all = [...deskTicketed(day).map(ev => deskChip(ev, 'tk')), ...day.notes.map(n => deskChip(n, 'inc'))];
  return { chips: all.slice(0, max), more: Math.max(0, all.length - max) };
}

// The LL line on a day card: the day's pick total, or why there is none.
function deskCardLl(day) {
  if (day.llTotal > 0) return { text: `LL $${Math.round(day.llTotal).toLocaleString('en-US')}`, tone: 'picked' };
  if (day.parks.some(p => p.hasLl)) return { text: 'No LL picked', tone: 'none' };
  return { text: 'No LL yet', tone: 'none' };
}

// Short weekday for a card: "TUE".
const deskWeekday = day => day.heading.slice(0, 3).toUpperCase();
// "Dec 22" from "Tuesday, Dec 22".
const deskDate = day => day.heading.split(', ')[1] || day.heading;

// `cheapestDate`: the trip's cheapest Lightning Lane day (cheapestLlDay in price-model.js), which gets a "Cheapest LL day" chip that is never
// the one folded into "+N more".
function deskDayCard(day, selected, today, cheapestDate = '') {
  const cheapest = day.date === cheapestDate;
  const { chips, more } = deskCardChips(day, cheapest ? 1 : 2);
  if (cheapest) chips.push(deskChip({ name: 'Cheapest LL day' }, 'inc'));
  return { date: day.date, weekday: deskWeekday(day), label: deskDate(day), chips, more, flights: day.flights || [], ll: deskCardLl(day), selected: day.date === selected, today: day.date === today };
}

// Ticketed events of one park, then its free notes, as chips for that park's panel.
function deskParkChips(day, park) {
  const ticketed = deskTicketed(day).filter(ev => ev.park === park.name).map(ev => deskChip(ev, 'tk'));
  return [...ticketed, ...park.notes.map(name => deskChip({ name }, 'inc'))];
}

// Events not tied to one of the day's park panels (resort, Disney Springs, holidays), shown under the heading.
function deskDayChips(day) {
  const inPanel = new Set(day.parks.map(p => p.name));
  return [...deskTicketed(day).filter(ev => !inPanel.has(ev.park)).map(ev => deskChip(ev, 'tk')), ...day.notes.map(n => deskChip(n, 'inc'))];
}

// "Day 1 of 5 · Lightning Lane $52" and the heading, for the selected day.
function deskDayHeader(day, count) {
  const ll = day.llTotal > 0 ? ` · Lightning Lane $${Math.round(day.llTotal).toLocaleString('en-US')}` : '';
  return { heading: day.heading, sub: `Day ${day.number} of ${count}${ll}` };
}

const deskMoney = n => `$${Math.round(n).toLocaleString('en-US')}`;
const deskPlural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function deskHotelSub(hotels) {
  if (!hotels.length) return 'None added';
  if (hotels.length > 1) return deskPlural(hotels.length, 'stay');
  const h = hotels[0];
  return h.resort || 'Hotel';
}

function deskFlightsSub(b) {
  if (!b.flights) return 'Not added';
  return b.flightsMode === 'total' ? 'Total fare' : `${deskMoney(b.flights)} × ${deskPlural(b.travelers, 'seat')}`;
}

// budget-costs.js is a classic script in the browser (its functions are globals) and a module under Node.
const deskTicketsMath = (b, days) => (typeof require === 'function' ? require('../budget/budget-costs.js') : { ticketsMath }).ticketsMath(b, days, deskMoney);

// `days` is the number of park days.
function deskTicketsSub(b, days) {
  if (b.annualPass) return 'Annual Pass';
  if (!b.ticketPerPersonPerDay && !b.ticketChildPerDay) return 'Not added';
  return deskTicketsMath(b, days);
}

const deskDiningPlanSub = plans => (plans?.length ? deskPlural(plans.length, 'plan') : 'None added');

const deskExtrasSub = extras => (extras?.length ? deskPlural(extras.length, 'item') : 'None added');

function deskTransportSub(b) {
  const parts = [b.mears.enabled ? 'Mears Connect' : '', b.otherTransport ? 'other transport' : ''].filter(Boolean);
  if (!parts.length) return 'Not added';
  const text = parts.join(' + ');
  return text[0].toUpperCase() + text.slice(1);
}

/**
 * The budget column's lines: [{ key, name, sub, amount, target }]. `costs` is computeCosts' result, `budget` the shared budget,
 * `days` the trip length. `target` is the budget-panel input or section a click opens (the same ids the cost bar uses). Step 7
 * replaces the click with an inline editor per line. Cruise appears only when it is switched on.
 */
function deskBudgetLines(costs, budget, days) {
  const lines = [
    { key: 'hotels', name: 'Hotels', sub: deskHotelSub(budget.hotels), amount: costs.hotels, target: 'b-hotel' },
    { key: 'tickets', name: 'Tickets', sub: deskTicketsSub(budget, days), amount: costs.tickets, logo: Boolean(budget.annualPass), target: 'b-tickets' },
    { key: 'flights', name: 'Flights', sub: deskFlightsSub(budget), amount: costs.flights, target: 'b-flights' },
    { key: 'll', name: 'Lightning Lane', sub: 'Picked by day', amount: costs.llsp + costs.llmp + (costs.llpp || 0), target: '' },
    { key: 'dining', name: 'Dining', sub: budget.dining.length ? deskPlural(budget.dining.length, 'reservation') : 'None added', amount: costs.dining, target: 'bs-dining' },
    { key: 'diningPlan', name: 'Dining plan', sub: deskDiningPlanSub(budget.diningPlans), amount: costs.diningPlan || 0, target: 'bs-dining-plan' },
    { key: 'transport', name: 'Getting around', sub: deskTransportSub(budget), amount: costs.transport, target: 'b-transport' },
    { key: 'extras', name: 'Events & extras', sub: deskExtrasSub(budget.extras), amount: costs.extras || 0, target: 'b-extras' },
  ];
  if (budget.cruise.enabled) lines.push({ key: 'cruise', name: 'Cruise', sub: budget.cruise.ship || 'Cabin and fees', amount: costs.cruise, target: 'b-cruise-cabin' });
  return lines;
}

if (typeof module !== 'undefined') {
  module.exports = {
    DESK_WEEK_SIZE, defaultSelectedDate, keepSelectedDate, weekOffsetFor, pagedOffset, adjacentDate, deskTicketed, deskCardChips, deskCardLl, deskDayCard,
    deskParkChips, deskDayChips, deskDayHeader, deskBudgetLines,
  };
}
