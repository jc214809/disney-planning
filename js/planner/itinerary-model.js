/**
 * The Itinerary (phone tab, desktop view): every trip day as a timeline of what is planned, built from the Plan agenda's days
 * (buildAgenda in agenda-model.js) plus the budget's flights, hotels, dining reservations and extras.
 * Pure (no DOM), so it is Node-testable: tests/itinerary-model.test.js. HTML is itinerary-render.js; the DOM side is itinerary.js.
 * See docs/dev/redesign.md "Itinerary".
 *
 * What shows: flights, hotel check-in / check-out (on those days only), the day's park with its hours, that park's Lightning Lane picks
 * (one untimed row, plus one row per ride with a saved return time: ll-times-model.js), dining reservations, paid events in the budget and extras with a date. Free park
 * shows stay on Plan. Money stays on Budget.
 */

const ITIN_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ITIN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ITIN_PARKS = ['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom'];
// Where an item without a time sorts (minutes after midnight). The time column shows its label instead of a time.
const ITIN_CHECK_OUT_MIN = 11 * 60;   // Disney's check-out time
const ITIN_CHECK_IN_MIN = 15 * 60;    // Disney's check-in time
const ITIN_MEAL_MIN = { Breakfast: 8 * 60, Brunch: 10 * 60, Lunch: 12 * 60, Dinner: 18 * 60 }; // a reservation with a date but no time
const ITIN_LATE_MIN = 24 * 60;        // anything else without a time: end of the day

// "Wed, Jan 6", read in UTC so the time zone never shifts the day.
function itinDayHeading(date) {
  const [y, m, d] = date.split('-').map(Number);
  return `${ITIN_WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${ITIN_MONTHS[m - 1]} ${d}`;
}

// The clock time inside a 'YYYY-MM-DDTHH:MM' value or an ISO time ('…T08:30:00-05:00': the park's own local time, never converted)
// -> { min, text: '8:30 AM' }; null when there is none.
function itinClock(value) {
  const m = /T(\d{2}):(\d{2})/.exec(value || '');
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return { min: h * 60 + min, text: `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}` };
}

const itinPlural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// One timeline row. time: the time column's text (a clock time, a label like "Check-in", or ''); min: where it sorts.
const itinItem = (kind, min, time, title, detail = '', extra = {}) => ({ kind, min, time, title, detail, ...extra });

function flightItems(date, isFirst, isLast, ctx) {
  const out = [];
  const arrive = itinClock(ctx.arriveAt);
  const depart = itinClock(ctx.departAt);
  if (isFirst && arrive && ctx.arriveAt.startsWith(date)) out.push(itinItem('flight', arrive.min, arrive.text, 'Flight lands'));
  if (isLast && depart && ctx.departAt.startsWith(date)) out.push(itinItem('flight', depart.min, depart.text, 'Flight home'));
  return out;
}

// landing: when you fly in that day; check-in then sits right after "Flight lands", before the park (owner feedback 2026-12-31).
// The check-in row. On the fly-in day it follows the flight row, before a park open at landing (+0.01), and says when you get there:
// "At the hotel about 10:55 AM · Mears, ~2 hr" (no line without an airport ride in Getting around).
function checkInItem(h, landing, transportItems) {
  const nights = h.checkOut && h.checkOut > h.checkIn ? itinNights(h.checkIn, h.checkOut) : 0;
  const { LB_RESORT_PLACE: places, lbHotelArrival: arrival } = itinLeaveFns();
  const eta = landing ? arrival(landing.min, transportItems) : null;
  const extra = { place: places[h.resort] || '', anchor: true, ...(eta ? { eta } : {}) };
  const at = landing ? landing.min + 0.005 : ITIN_CHECK_IN_MIN;
  return itinItem('hotel', at, 'Check-in', h.resort || 'Your hotel', nights ? itinPlural(nights, 'night') : '', extra);
}

function hotelItems(date, hotels, landing, transportItems) {
  return (hotels || []).flatMap(h => {
    const name = h.resort || 'Your hotel';
    const out = [];
    if (h.checkIn === date) out.push(checkInItem(h, landing, transportItems));
    if (h.checkOut === date) out.push(itinItem('hotel', ITIN_CHECK_OUT_MIN, 'Check-out', name));
    return out;
  });
}

function itinNights(from, to) {
  const t = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(to) - t(from)) / 86400000);
}

// The reservations on `date`, each { res, restaurant } (restaurantFor(id) -> the dining-data entry or null).
function diningOn(date, ctx) {
  return (ctx.dining || []).filter(res => String(res.date || '').slice(0, 10) === date)
    .map(res => ({ res, restaurant: ctx.restaurantFor(res.restaurantId) }));
}

// "Dinner · Polynesian · 4 guests"
function diningDetail(res, restaurant) {
  const guests = (res.adults ?? 0) + (res.children ?? 0);
  return [res.meal, restaurant?.location, guests ? itinPlural(guests, 'guest') : ''].filter(Boolean).join(' · ');
}

// A timed reservation fixes where you are and gets a leave-by line (leave-by-model.js); one with no time does neither.
const diningLeaveFields = (clock, restaurant) => (clock ? { place: restaurant?.location || '', anchor: true, leaveKind: 'dining' } : {});

// A reservation with no time sorts by its meal; its time column stays blank.
function diningItem({ res, restaurant }) {
  const clock = itinClock(res.date);
  const name = restaurant?.name || res._nameInput || 'Dining reservation';
  const min = clock ? clock.min : (ITIN_MEAL_MIN[res.meal] ?? ITIN_LATE_MIN);
  return itinItem('dining', min, clock?.text ?? '', name, diningDetail(res, restaurant), diningLeaveFields(clock, restaurant));
}

// The day's paid events by name (from the agenda day), so an event in the budget can say which park it is at.
const dayEventsByName = day => new Map([day.featured, ...(day.ticketed || [])].filter(Boolean).map(ev => [ev.name, ev]));

// When a paid event starts: the schedule's own entry for it at its park that day (not Early Entry or Extended Evening).
function eventStart(data, date, park) {
  const rec = data?.[date]?.[park];
  const entry = rec?.specialEvents?.find(e => e.description !== 'Early Entry' && e.description !== 'Extended Evening');
  return itinClock(entry?.openTime);
}

// A paid event with a start time fixes where you are (its park) for the leave-by times after it.
const eventAt = (start, ev) => (start ? { place: ev.park, anchor: true } : {});

function extraItems(date, day, data, extras) {
  const events = dayEventsByName(day);
  return (extras || []).filter(x => x.date === date).map(x => {
    const ev = x.kind === 'event' ? events.get(x.name) : null;
    const start = ev?.park ? eventStart(data, date, ev.park) : null;
    const kind = x.kind === 'event' ? 'event' : 'extra';
    return itinItem(kind, start ? start.min : ITIN_LATE_MIN, start ? start.text : '', x.name || 'Extra', ev?.park || '', eventAt(start, ev));
  });
}

// Every park with a plan that day: Lightning Lane picks, a dining reservation there, or a paid event there.
function plannedParks(day, dining, eventItems) {
  const names = new Set([
    ...(day.parks || []).filter(p => llPicks(p, 0)).map(p => p.name),
    ...dining.map(d => d.restaurant?.location),
    ...eventItems.map(e => e.detail),
  ]);
  return [...names].filter(name => ITIN_PARKS.includes(name));
}

/**
 * The day's main park, the only one that opens the day and gets Early Entry (owner's rule 2026-12-16: never by fixed park order): the park of the
 * day's Multi Pass; else of a Premier Pass; else the only park with a plan; else the park of the earliest meal; else '' (no main park).
 * The app stores no "park for this day", so this is its best guess.
 */
function itinMainPark(day, planned, dining) {
  const parks = day.parks || [];
  const pass = parks.find(p => p.multi?.included) || parks.find(p => (p.premier || []).some(pp => pp.included));
  if (pass) return pass.name;
  if (planned.length === 1) return planned[0];
  const meals = dining.map(d => ({ name: d.restaurant?.location, min: diningItem(d).min })).filter(m => planned.includes(m.name));
  return meals.sort((a, b) => a.min - b.min)[0]?.name || '';
}

// When the day starts for parks: the landing time on the day you fly in (null on any other day, or with no time).
function landingOn(date, isFirst, ctx) {
  const arrive = itinClock(ctx.arriveAt);
  return isFirst && arrive && ctx.arriveAt.startsWith(date) ? arrive : null;
}

// A park's row and, right after, its Lightning Lane rows. The main park opens the day; with a main park, any other is a park hop (no time, just
// before its first meal there, else after lunch); with none, every park shows its hours with no time.
function parkItems(name, day, data, ctx, opts) {
  const rec = data?.[day.date]?.[name];
  if (!rec) return [];
  const agendaPark = (day.parks || []).find(p => p.name === name) || null;
  // The main park's row fixes where you are when it has a time, or when you go there right after landing; a park hop or another untimed row does not.
  const row = { ...parkRowFor(name, rec, Boolean(agendaPark?.earlyEntry), opts), place: name };
  row.anchor = Boolean(row.time || row.afterLanding);
  const ll = agendaPark ? llPicks(agendaPark, ctx.travelers) : null;
  return ll ? [row, ...llItems(row.min, day.date, name, ll, ctx.llTimes)] : [row];
}

// The park's Lightning Lane rows. A ride with a saved return time (js/planner/ll-times-model.js) is its own row at that time, back-window in the
// detail; a time whose pick is gone (Single Pass ride dropped, Multi Pass unticked) is not shown. Everything else stays on one untimed row, which
// is tappable (it opens the return-time sheet) while there is an untimed Multi Pass or Single Pass ride to put a time on. Once any Multi Pass ride
// has a time the Multi Pass leaves that row (more rides are added from a timed row's sheet).
// The saved times that show for a park on a day: those whose pick is still there.
function llShownTimes(date, park, ll, times) {
  return (times || []).filter(t => t.date === date && t.park === park && (t.pass === 'multi' ? ll.multi : ll.rides.some(r => r.name === t.ride)));
}

function llItems(parkMin, date, park, ll, times) {
  const timed = llShownTimes(date, park, ll, times);
  const multi = ll.multi && !timed.some(t => t.pass === 'multi');
  const left = { ...ll, multi, rides: ll.rides.filter(r => !timed.some(t => t.pass === 'single' && t.ride === r.name)) };
  const rows = timed.map(t => timedLlItem(t, ll)).sort((a, b) => a.min - b.min);
  if (!(left.premier || left.multi || left.rides.length)) return rows;
  const tap = left.multi || left.rides.length ? { date, park, ride: '', pass: '' } : null;
  return [itinItem('ll', parkMin + 0.05, '', 'Lightning Lane', '', { ll: left, llTap: tap }), ...rows];
}

// The clock helpers are browser globals from ll-times-model.js, and a require() under Node.
const itinLlFns = () => (typeof require === 'function' ? require('./ll-times-model.js') : { lltToMin, lltClock, lltWindow });
// The leave-by rules (leave-by-model.js), the same way.
const itinLeaveFns = () => (typeof require === 'function' ? require('./leave-by-model.js') : { lbAddLeaveTimes, lbStartPlace, lbHotelArrival, LB_RESORT_PLACE });

// A timed ride's row. llWindow: the return window in full ("10:30 AM – 11:30 AM"; the screen shows it after the pass logo, on one line);
// llRiders: the Single Pass riders when not the whole party (shown under the time), else 0. detail: the same in words, for Copy text.
function timedLlItem(t, ll) {
  const { lltToMin: toMin, lltClock: clock } = itinLlFns();
  const min = toMin(t.time);
  const riders = (t.pass === 'single' ? ll.rides.find(r => r.name === t.ride)?.riders : 0) || 0;
  const window = `${clock(min)} – ${clock(min + 60)}`;
  const pass = t.pass === 'multi' ? 'Multi Pass' : `Single Pass${riders ? ` · ${itinPlural(riders, 'rider')}` : ''}`;
  const tap = { date: t.date, park: t.park, ride: t.ride, pass: t.pass };
  const at = { place: t.park, anchor: true, leaveKind: 'll' };
  return itinItem('ll', min + 0.02, clock(min), t.ride, `${pass} · ${window}`, { llPass: t.pass, llWindow: window, llRiders: riders, llTap: tap, ...at });
}

// The Early Entry opening time, when the hotel gets it that day and you are not still in the air; else null.
function earlyOpenFor(rec, earlyEntry, landing) {
  if (!earlyEntry) return null;
  const open = itinClock((rec.specialEvents || []).find(e => e.description === 'Early Entry')?.openTime);
  return open && !(landing && landing.min >= open.min) ? open : null;
}

function parkRowFor(name, rec, earlyEntry, opts) {
  if (name === opts.main) return mainParkRow(name, rec, earlyEntry, opts.landing);
  if (opts.main) return hopRow(name, rec, opts.mealMin);
  return itinItem('park', itinClock(rec.openTime)?.min ?? 0, '', name, `Open ${parkHours(rec)}`);
}

const ITIN_HOP_MIN = 13 * 60; // a park hop with no meal there: after lunch

function hopRow(name, rec, mealMin) {
  return itinItem('park', mealMin != null ? mealMin - 0.1 : ITIN_HOP_MIN, '', name, `Park hop · open ${parkHours(rec)}`);
}

// The main park's row: at its opening time, or the Early Entry time when the hotel gets it that day. On the day you fly in, Early Entry
// only counts when you land before it starts, and a park already open when you land comes right after the flight, with no time.
function mainParkRow(name, rec, earlyEntry, landing) {
  const hours = parkHours(rec);
  const early = earlyOpenFor(rec, earlyEntry, landing);
  const open = early || itinClock(rec.openTime);
  const detail = early ? `Early Entry · open ${hours}` : `Open ${hours}`;
  if (landing && (!open || landing.min >= open.min)) return itinItem('park', landing.min + 0.01, '', name, detail, { afterLanding: true });
  return itinItem('park', open ? open.min : 0, open ? open.text : '', name, detail);
}

// "9:00 AM – 10:00 PM" (the regular hours; "?" for a missing time).
const parkHours = rec => `${itinClock(rec.openTime)?.text ?? '?'} – ${itinClock(rec.closeTime)?.text ?? '?'}`;

// { premier, multi, rides: [{ name, riders (0 when the whole party rides) }] }, or null with no picks at the park.
function llPicks(park, travelers) {
  const premier = (park.premier || []).some(p => p.included);
  const multi = Boolean(park.multi?.included);
  const rides = (park.singles || []).filter(s => s.riders > 0).map(s => ({ name: s.name, riders: s.riders < travelers ? s.riders : 0 }));
  return premier || multi || rides.length ? { premier, multi, rides } : null;
}

// The start minutes of the return times that show at a park that day.
function firstLlMins(day, name, ctx) {
  const agendaPark = (day.parks || []).find(p => p.name === name);
  const ll = agendaPark ? llPicks(agendaPark, ctx.travelers) : null;
  return ll ? llShownTimes(day.date, name, ll, ctx.llTimes).map(t => itinLlFns().lltToMin(t.time)) : [];
}

function itinDay(day, index, count, data, ctx) {
  const dining = diningOn(day.date, ctx);
  const events = extraItems(day.date, day, data, ctx.extras);
  const planned = plannedParks(day, dining, events);
  const main = itinMainPark(day, planned, dining);
  const landing = landingOn(day.date, index === 0, ctx);
  // A park hop goes just before the first thing planned there: a meal or a Lightning Lane return time.
  const firstMeal = name => {
    const mins = [...dining.filter(d => d.restaurant?.location === name).map(d => diningItem(d).min), ...firstLlMins(day, name, ctx)];
    return mins.length ? Math.min(...mins) : null;
  };
  const items = [
    ...flightItems(day.date, index === 0, index === count - 1, ctx),
    ...hotelItems(day.date, ctx.hotels, landing, ctx.transportItems),
    ...planned.flatMap(name => parkItems(name, day, data, ctx, { main, landing, mealMin: firstMeal(name) })),
    ...dining.map(diningItem),
    ...events,
  ].map((item, order) => ({ item, order }))
    .sort((a, b) => a.item.min - b.item.min || a.order - b.order)
    .map(({ item }) => item);
  const { lbAddLeaveTimes: addLeave, lbStartPlace: startPlace } = itinLeaveFns();
  addLeave(items, startPlace(day.date, ctx.hotels)); // "Leave 9:15 AM · Skyliner, ~25 min" on timed returns and reservations
  let label = items.filter(i => i.kind === 'park').map(i => i.title).join(' · '); // the parks in the order you get to them
  if (!label && index === 0) label = 'Arrival';
  else if (!label && index === count - 1) label = 'Departure';
  return { date: day.date, heading: itinDayHeading(day.date), label, today: day.date === ctx.today, items };
}

/**
 * days: buildAgenda's days. data: the date -> park -> record map they came from. ctx: { dining, restaurantFor(id), hotels, extras,
 * arriveAt, departAt, transportItems (budget.transportItems, optional), travelers, llTimes (saved return times, optional), today ('YYYY-MM-DD') }.
 * Returns { days: [{ date, heading, label, today, items }], empty (nothing planned on any day) }.
 */
function buildItinerary(days, data, ctx) {
  const out = days.map((day, i) => itinDay(day, i, days.length, data, ctx));
  return { days: out, empty: out.every(d => d.items.length === 0) };
}

if (typeof module !== 'undefined') {
  module.exports = { buildItinerary, itinClock, itinDayHeading, itinMainPark, llPicks };
}
