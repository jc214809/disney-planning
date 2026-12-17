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

// How strongly each kind of plan says "this is the day's park": a Multi Pass or Premier Pass is bought for one park, so it wins; a dining
// reservation comes next; a single Single Pass ride or a paid event the least (Guardians at EPCOT on a Hollywood Studios day is a park hop).
const ITIN_PARK_WEIGHT = { pass: 3, dining: 2, ride: 1, event: 1 };

// An agenda park's Lightning Lane weight: a pass, a ride, or 0 with no picks.
function pickWeight(park) {
  const ll = llPicks(park, 0);
  if (!ll) return 0;
  return ll.multi || ll.premier ? ITIN_PARK_WEIGHT.pass : ITIN_PARK_WEIGHT.ride;
}

function parkWeights(day, dining, eventItems) {
  const weights = new Map();
  const add = (name, w) => { if (w && ITIN_PARKS.includes(name)) weights.set(name, Math.max(weights.get(name) || 0, w)); };
  for (const p of day.parks || []) add(p.name, pickWeight(p));
  for (const d of dining) add(d.restaurant?.location, ITIN_PARK_WEIGHT.dining);
  for (const e of eventItems) add(e.detail, ITIN_PARK_WEIGHT.event);
  return weights;
}

/**
 * The parks of the day, main park first: the strongest plan there (ITIN_PARK_WEIGHT), ties in park order. Every other park with a plan is a
 * park hop. The app stores no "park for this day", so this is its best guess.
 */
function itinDayParks(day, dining, eventItems) {
  const weights = parkWeights(day, dining, eventItems);
  return ITIN_PARKS.filter(name => weights.has(name)).sort((a, b) => weights.get(b) - weights.get(a));
}

// When the day starts for parks: the landing time on the day you fly in (null on any other day, or with no time).
function landingOn(date, isFirst, ctx) {
  const arrive = itinClock(ctx.arriveAt);
  return isFirst && arrive && ctx.arriveAt.startsWith(date) ? arrive : null;
}

// A park's rows and, right after, its Lightning Lane line. The main park opens the day (hop: false); a hop park has no time and sits just before
// its first meal there, else after lunch.
function parkItems(name, day, data, ctx, opts) {
  const rec = data?.[day.date]?.[name];
  if (!rec) return [];
  const agendaPark = (day.parks || []).find(p => p.name === name) || null;
  const row = opts.hop ? hopRow(name, rec, opts.mealMin) : mainParkRow(name, rec, Boolean(agendaPark?.earlyEntry), opts.landing);
  const ll = agendaPark ? llPicks(agendaPark, ctx.travelers) : null;
  return ll ? [row, itinItem('ll', row.min + 0.05, '', 'Lightning Lane', '', { ll })] : [row];
}

// The Early Entry opening time, when the hotel gets it that day and you are not still in the air; else null.
function earlyOpenFor(rec, earlyEntry, landing) {
  if (!earlyEntry) return null;
  const open = itinClock((rec.specialEvents || []).find(e => e.description === 'Early Entry')?.openTime);
  return open && !(landing && landing.min >= open.min) ? open : null;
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
  if (landing && (!open || landing.min >= open.min)) return itinItem('park', landing.min + 0.01, '', name, detail);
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

function itinDay(day, index, count, data, ctx) {
  const dining = diningOn(day.date, ctx);
  const events = extraItems(day.date, day, data, ctx.extras);
  const parks = itinDayParks(day, dining, events);
  const landing = landingOn(day.date, index === 0, ctx);
  const firstMeal = name => {
    const mins = dining.filter(d => d.restaurant?.location === name).map(d => diningItem(d).min);
    return mins.length ? Math.min(...mins) : null;
  };
  const items = [
    ...flightItems(day.date, index === 0, index === count - 1, ctx),
    ...hotelItems(day.date, ctx.hotels),
    ...parks.flatMap((name, i) => parkItems(name, day, data, ctx, { hop: i > 0, landing, mealMin: firstMeal(name) })),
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
