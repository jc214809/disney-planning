/**
 * The Itinerary (phone tab, desktop view): every trip day as a timeline of what is planned, built from the Plan agenda's days
 * (buildAgenda in agenda-model.js) plus the budget's flights, hotels, dining reservations and extras.
 * Pure (no DOM), so it is Node-testable: tests/itinerary-model.test.js. HTML is itinerary-render.js; the DOM side is itinerary.js.
 * See docs/dev/redesign.md "Itinerary".
 *
 * What shows: flights, hotel check-in / check-out (on those days only), the day's park with its hours, that park's Lightning Lane picks
 * (one line, no time: the app has no return times), dining reservations, paid events in the budget and extras with a date. Free park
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

function hotelItems(date, hotels) {
  return (hotels || []).flatMap(h => {
    const name = h.resort || 'Your hotel';
    const out = [];
    if (h.checkIn === date) {
      const nights = h.checkOut && h.checkOut > h.checkIn ? itinNights(h.checkIn, h.checkOut) : 0;
      out.push(itinItem('hotel', ITIN_CHECK_IN_MIN, 'Check-in', name, nights ? itinPlural(nights, 'night') : ''));
    }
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

// A reservation with no time sorts by its meal; its time column stays blank.
function diningItem({ res, restaurant }) {
  const clock = itinClock(res.date);
  const name = restaurant?.name || res._nameInput || 'Dining reservation';
  const min = clock ? clock.min : (ITIN_MEAL_MIN[res.meal] ?? ITIN_LATE_MIN);
  return itinItem('dining', min, clock?.text ?? '', name, diningDetail(res, restaurant));
}

// The day's paid events by name (from the agenda day), so an event in the budget can say which park it is at.
const dayEventsByName = day => new Map([day.featured, ...(day.ticketed || [])].filter(Boolean).map(ev => [ev.name, ev]));

// When a paid event starts: the schedule's own entry for it at its park that day (not Early Entry or Extended Evening).
function eventStart(data, date, park) {
  const rec = data?.[date]?.[park];
  const entry = rec?.specialEvents?.find(e => e.description !== 'Early Entry' && e.description !== 'Extended Evening');
  return itinClock(entry?.openTime);
}

function extraItems(date, day, data, extras) {
  const events = dayEventsByName(day);
  return (extras || []).filter(x => x.date === date).map(x => {
    const ev = x.kind === 'event' ? events.get(x.name) : null;
    const start = ev?.park ? eventStart(data, date, ev.park) : null;
    const kind = x.kind === 'event' ? 'event' : 'extra';
    return itinItem(kind, start ? start.min : ITIN_LATE_MIN, start ? start.text : '', x.name || 'Extra', ev?.park || '');
  });
}

/**
 * The parks of the day, in order: the parks with Lightning Lane picks; else the park of a dining reservation; else of a paid event
 * in the budget. The app stores no "park for this day", so this is its best guess.
 */
function itinDayParks(day, dining, eventItems) {
  const picked = (day.parks || []).filter(p => p.picks).map(p => p.name);
  if (picked.length) return picked;
  const fromDining = dining.map(d => d.restaurant?.location).filter(loc => ITIN_PARKS.includes(loc));
  if (fromDining.length) return [...new Set(fromDining)];
  return [...new Set(eventItems.map(e => e.detail).filter(loc => ITIN_PARKS.includes(loc)))];
}

// The park's opening row (the Early Entry time when the hotel gets it) and, right after it, its Lightning Lane line.
function parkItems(name, day, data, ctx) {
  const rec = data?.[day.date]?.[name];
  if (!rec) return [];
  const agendaPark = (day.parks || []).find(p => p.name === name) || null;
  const row = parkRow(name, rec, Boolean(agendaPark?.earlyEntry));
  const ll = agendaPark ? llPicks(agendaPark, ctx.travelers) : null;
  return ll ? [row, itinItem('ll', row.min + 0.5, '', 'Lightning Lane', '', { ll })] : [row];
}

// The park's row: at its opening time, or the Early Entry time when the hotel gets it that day.
function parkRow(name, rec, earlyEntry) {
  const early = earlyEntry ? (rec.specialEvents || []).find(e => e.description === 'Early Entry') : null;
  const open = itinClock(early ? early.openTime : rec.openTime);
  const hours = parkHours(rec);
  return itinItem('park', open ? open.min : 0, open ? open.text : '', name, early ? `Early Entry · open ${hours}` : `Open ${hours}`);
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

function itinDay(day, index, count, data, ctx) {
  const dining = diningOn(day.date, ctx);
  const events = extraItems(day.date, day, data, ctx.extras);
  const parks = itinDayParks(day, dining, events);
  const items = [
    ...flightItems(day.date, index === 0, index === count - 1, ctx),
    ...hotelItems(day.date, ctx.hotels),
    ...parks.flatMap(name => parkItems(name, day, data, ctx)),
    ...dining.map(diningItem),
    ...events,
  ].map((item, order) => ({ item, order }))
    .sort((a, b) => a.item.min - b.item.min || a.order - b.order)
    .map(({ item }) => item);
  let label = parks.join(' · ');
  if (!label && index === 0) label = 'Arrival';
  else if (!label && index === count - 1) label = 'Departure';
  return { date: day.date, heading: itinDayHeading(day.date), label, today: day.date === ctx.today, items };
}

/**
 * days: buildAgenda's days. data: the date -> park -> record map they came from. ctx: { dining, restaurantFor(id), hotels, extras,
 * arriveAt, departAt, travelers, today ('YYYY-MM-DD') }.
 * Returns { days: [{ date, heading, label, today, items }], empty (nothing planned on any day) }.
 */
function buildItinerary(days, data, ctx) {
  const out = days.map((day, i) => itinDay(day, i, days.length, data, ctx));
  return { days: out, empty: out.every(d => d.items.length === 0) };
}

if (typeof module !== 'undefined') {
  module.exports = { buildItinerary, itinClock, itinDayHeading, itinDayParks, llPicks };
}
