/**
 * Builds the phone Plan agenda (one section per trip day) from the same data the desktop grid renders:
 * the date -> park -> record map from processParkSchedules, the special events, and the Lightning Lane pick maps.
 * Pure (no DOM, no fetch) so it can be unit-tested in Node: `npm test`. Loaded in the browser before phone-render.js.
 * Costs reuse budget-costs.js (llspCost / llmpCost), so a day's LL total always agrees with the budget.
 */

const AGENDA_PARKS = ['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom'];
const AGENDA_PARK_SLUGS = { 'Magic Kingdom': 'mk', EPCOT: 'epcot', 'Hollywood Studios': 'hs', 'Animal Kingdom': 'ak' };
const AGENDA_PARK_ICONS = { mk: 'icons/magic-kingdom.svg', epcot: 'icons/epcot.svg', hs: 'icons/hollywood-studios.svg', ak: 'icons/animal-kingdom.svg' };
const AGENDA_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const AGENDA_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// budget-costs.js is a classic script in the browser (its functions are globals) and a module under Node.
const agendaCosts = () => (typeof require === 'function' ? require('../budget/budget-costs.js') : { llspCost, llmpCost, llppCost, splitLlKey, eventExtraAmount, findEventExtra });

// 'YYYY-MM-DD' -> { y, m (0-based), d, weekday (0 = Sunday) }, read in UTC so the time zone never shifts the day.
function parseAgendaDate(date) {
  const [y, m, d] = date.split('-').map(Number);
  return { y, m: m - 1, d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

// "Tuesday, Dec 22"
function formatDayHeading(date) {
  const p = parseAgendaDate(date);
  return `${AGENDA_WEEKDAYS[p.weekday]}, ${AGENDA_MONTHS[p.m]} ${p.d}`;
}

// "Dec 22 – 26", or "Dec 28 – Jan 2" across months; '' without both dates.
function formatTripRange(start, end) {
  if (!start || !end) return '';
  const a = parseAgendaDate(start);
  const b = parseAgendaDate(end);
  if (start === end) return `${AGENDA_MONTHS[a.m]} ${a.d}`;
  return a.m === b.m && a.y === b.y
    ? `${AGENDA_MONTHS[a.m]} ${a.d} – ${b.d}`
    : `${AGENDA_MONTHS[a.m]} ${a.d} – ${AGENDA_MONTHS[b.m]} ${b.d}`;
}

// Whole days from `from` to `to` (both 'YYYY-MM-DD').
function daysBetween(from, to) {
  const a = parseAgendaDate(from);
  const b = parseAgendaDate(to);
  return Math.round((Date.UTC(b.y, b.m, b.d) - Date.UTC(a.y, a.m, a.d)) / 86400000);
}

// The first `max` dates of start..end ('YYYY-MM-DD'), for the loading skeleton's day headings; [] for a missing or backwards range.
function datesInRange(start, end, max) {
  if (!start || !end || start > end) return [];
  const a = parseAgendaDate(start);
  const out = [];
  for (let i = 0; i < max && i <= daysBetween(start, end); i++) {
    out.push(new Date(Date.UTC(a.y, a.m, a.d + i)).toISOString().slice(0, 10));
  }
  return out;
}

/**
 * The summary card's countdown: { number, label, short }.
 * Before the trip: "19" / "days to go" / "19 days". During: "Day 2" / "of 5". After: "Done". No dates: "—".
 */
function countdownInfo(start, end, today) {
  if (!start || !end || !today) return { number: '—', label: 'No dates yet', short: '' };
  const until = daysBetween(today, start);
  if (until > 0) return { number: String(until), label: until === 1 ? 'day to go' : 'days to go', short: until === 1 ? '1 day' : `${until} days` };
  const length = daysBetween(start, end) + 1;
  const day = -until + 1;
  if (day <= length) return { number: `Day ${day}`, label: `of ${length}`, short: `Day ${day}` };
  return { number: 'Done', label: 'Trip complete', short: 'Done' };
}

const priceText = (ev) => {
  if (ev.priceAdult == null) return ev.priceNote || '';
  const child = ev.priceChild != null && ev.priceChild !== ev.priceAdult ? ` · $${ev.priceChild.toFixed(2)} child` : '';
  return `$${ev.priceAdult.toFixed(2)} adult${child}`;
};

// One day's slice of a pick map: entries whose key ends with `|date`.
function pickMapForDate(map, date) {
  const { splitLlKey } = agendaCosts();
  return new Map([...map].filter(([key]) => splitLlKey(key).date === date));
}

// What Lightning Lane picks on `date` cost, by the same rules as the budget. dayData: that day's park -> record map (all parks, or one park
// for that park's share: a ride is priced only at the parks listed in dayData).
function llTotalFor(date, dayData, ctx) {
  const { llspCost: singles, llmpCost: multis, llppCost: premiers } = agendaCosts();
  const plannerData = { [date]: dayData };
  const premier = ctx.showPremier && ctx.premierIncluded ? premiers(pickMapForDate(ctx.premierIncluded, date), plannerData, ctx.travelers) : 0;
  return singles(pickMapForDate(ctx.riders, date), plannerData) + multis(pickMapForDate(ctx.included, date), plannerData, ctx.travelers) + premier;
}

function dayLlTotal(date, data, ctx) {
  return llTotalFor(date, data[date] || {}, ctx);
}

// The notes shown under a park's hours: park-specific free events, extended hours and after-hours events.
function parkNotes(rec, events, ctx) {
  const notes = events.filter(ev => ev.park === rec.park && !ev.requiresTicket).map(ev => ev.name);
  for (const e of rec.specialEvents) {
    if (e.description === 'Early Entry') continue;
    const times = `${ctx.fmtTime(e.openTime)} – ${ctx.fmtTime(e.closeTime)}`;
    notes.push(e.description === 'Extended Evening' ? `Extended Hours ${times}` : `After-Hours Event ${times}`);
  }
  return notes;
}

// The phone park panel's events, each { kind, name, detail }: 'show' (a free event at the park; no detail: it is free and in its park's panel), 'evening'
// (Extended Evening, only on a night the hotel is Deluxe: it is a Deluxe and DVC perk) and 'after' (the schedule's unnamed "Special Ticketed
// Event"; left out when the events file names a paid event at this park that day, e.g. Disney Jollywood Nights, which is the same party and is
// already shown above the tiles with its price). Desktop keeps parkNotes.
function parkEvents(rec, date, events, ctx) {
  const shows = events.filter(ev => ev.park === rec.park && !ev.requiresTicket).map(ev => ({ kind: 'show', name: ev.name, detail: '' }));
  const paidHere = events.some(ev => ev.park === rec.park && ev.requiresTicket);
  const extra = rec.specialEvents.flatMap(e => {
    if (e.description === 'Early Entry') return [];
    const times = `${ctx.fmtTime(e.openTime)} – ${ctx.fmtTime(e.closeTime)}`;
    if (e.description !== 'Extended Evening') return paidHere ? [] : [{ kind: 'after', name: 'Special ticketed event', detail: times }];
    return ctx.tierOnDate(date) === 'deluxe' ? [{ kind: 'evening', name: 'Extended Evening', detail: `Deluxe & DVC guests · ${times}` }] : [];
  });
  return shows.concat(extra);
}

const llItem = (r, key, riders, park, date) => ({ name: r.name, key, park, date, price: r.price, available: r.available, riders: riders.get(key) ?? 0 });

// The label on a park row summarising its picks: "Multi Pass", "Multi Pass + 2" (two single-pass riders), "2 Single", or ''.
// A Premier pick leads: "Premier Pass", "Premier Pass + Multi Pass".
function pickChip(multi, singles, premier = []) {
  const riders = singles.reduce((sum, s) => sum + s.riders, 0);
  let chip = riders ? `${riders} Single` : '';
  if (multi?.included) chip = riders ? `Multi Pass + ${riders}` : 'Multi Pass';
  if (premier.some(p => p.included)) return chip ? `Premier Pass + ${chip}` : 'Premier Pass';
  return chip;
}

/**
 * The "paying twice" rule: a Premier Pass already covers the park's Lightning Lane, so picking it together with a Multi Pass or any
 * Single Pass rider at the same park on the same day earns a warning. Returns the text, or '' when there is nothing to warn about.
 */
function premierWarning(premier, multi, singles) {
  if (!premier.some(p => p.included)) return '';
  const others = [multi?.included ? 'Multi Pass' : '', singles.some(s => s.riders > 0) ? 'Single Pass' : ''].filter(Boolean);
  return others.length ? `Premier Pass already covers this park today. ${others.join(' and ')} would be paying twice.` : '';
}

// The park's Premier Pass as a one-item list (empty while Premier is off or the park has none), keyed like the Multi Pass.
function premierItems(rec, name, date, ctx) {
  const pp = rec.llpp[0];
  if (!ctx.showPremier || !pp) return [];
  const key = `${name}|${date}`;
  return [{ key, park: name, date, price: pp.price, available: pp.available, included: ctx.premierIncluded?.get(key) ?? false }];
}

function buildPark(name, rec, date, events, ctx) {
  const early = rec.specialEvents.find(e => e.description === 'Early Entry');
  const earlyEntry = Boolean(ctx.tierOnDate(date) !== '' && early);
  const open = earlyEntry ? early.openTime : rec.openTime;
  const singles = rec.llsp.map(r => llItem(r, `${r.name}|${date}`, ctx.riders, name, date));
  const mp = rec.llmp[0];
  const mpKey = `${name}|${date}`;
  const multi = mp ? { key: mpKey, park: name, date, price: mp.price, available: mp.available, included: ctx.included.get(mpKey) ?? false } : null;
  const premier = premierItems(rec, name, date, ctx);
  return {
    name, slug: AGENDA_PARK_SLUGS[name], icon: AGENDA_PARK_ICONS[AGENDA_PARK_SLUGS[name]], hours: `${ctx.fmtTime(open)} – ${ctx.fmtTime(rec.closeTime)}`, earlyEntry,
    notes: parkNotes(rec, events, ctx), events: parkEvents(rec, date, events, ctx), singles, multi, premier,
    llTotal: llTotalFor(date, { [name]: rec }, ctx),
    chip: pickChip(multi, singles, premier), hasLl: singles.length > 0 || multi !== null || premier.length > 0,
    picks: Boolean(pickChip(multi, singles, premier)),
    warning: premierWarning(premier, multi, singles),
  };
}

// "2026-12-22T10:05" (a datetime-local value) -> { date: '2026-12-22', time: '10:05 AM' }; null for a blank or malformed value.
function parseFlightTime(value) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(value || '');
  if (!m) return null;
  const h = Number(m[2]);
  if (h > 23 || Number(m[3]) > 59) return null;
  return { date: m[1], time: `${h % 12 || 12}:${m[3]} ${h < 12 ? 'AM' : 'PM'}` };
}

// The flight lines for one day: "Lands 10:05 AM" on the first trip day, "Flight home 6:00 PM" on the last. A time on any other date shows nothing.
function dayFlights(date, isFirst, isLast, ctx) {
  const out = [];
  const arrive = parseFlightTime(ctx.arriveAt);
  const depart = parseFlightTime(ctx.departAt);
  if (isFirst && arrive?.date === date) out.push(`Lands ${arrive.time}`);
  if (isLast && depart?.date === date) out.push(`Flight home ${depart.time}`);
  return out;
}

/**
 * A ticketed event as the agenda shows it: { name, park, price (text), date, addAmount, guestCount, added }. `addAmount` is what "Add to budget" would add
 * (adult price x guests aged 10+ + child price x ages 3-9 from the event's own prices; null while the event has no adult price, so there is no
 * button), `added` is { id, amount } once the budget holds an event extra for this event on this date (ctx.extras), else null.
 */
function eventRow(ev, date, ctx) {
  const { eventExtraAmount, findEventExtra } = agendaCosts();
  const guests = ctx.guests || { ages10plus: ctx.travelers || 1 };
  const extra = ev.requiresTicket ? findEventExtra(ctx.extras, ev.name, date) : null;
  return {
    name: ev.name, park: ev.park || '', price: priceText(ev), date,
    addAmount: ev.requiresTicket ? eventExtraAmount({ adult: ev.priceAdult, child: ev.priceChild }, guests) : null,
    guestCount: (guests.ages10plus || 0) + (guests.ages3to9 || 0), // the guests addAmount pays for (under-3s are free)
    added: extra ? { id: extra.id, amount: extra.amount } : null,
  };
}

function buildDay(date, index, data, ctx) {
  const events = ctx.eventsFor(date);
  const featured = events.find(ev => ev.requiresTicket) || null;
  const rest = events.filter(ev => ev !== featured);
  const parks = AGENDA_PARKS.filter(p => ctx.parks.has(p) && data[date]?.[p]).map(p => buildPark(p, data[date][p], date, events, ctx));
  return {
    date, number: index + 1, flights: [], heading: formatDayHeading(date), llTotal: dayLlTotal(date, data, ctx), parks,
    featured: featured && eventRow(featured, date, ctx),
    ticketed: rest.filter(ev => ev.requiresTicket).map(ev => eventRow(ev, date, ctx)),
    notes: rest.filter(ev => !ev.requiresTicket && !AGENDA_PARKS.includes(ev.park)).map(ev => ({ name: ev.name, detail: ev.priceNote || '' })),
  };
}

/**
 * ctx: { eventsFor(date) -> event[], riders: Map, included: Map, premierIncluded: Map (Premier picks), travelers, tierOnDate(date) -> tier,
 *        showPremier, guests ({ ages10plus, ages3to9, under3 }) and extras (budget.extras: the "Add to budget" amount and "In budget" state), parks: Set of park names to show, fmtTime(iso) -> text, arriveAt / departAt: datetime-local strings or '' (optional) }
 * Returns days in date order; each day is { date, number, flights[], heading, llTotal, parks[], featured, ticketed[], notes[] }.
 */
function buildAgenda(data, ctx) {
  const dates = Object.keys(data || {}).sort();
  return dates.map((date, i) => {
    const day = buildDay(date, i, data, ctx);
    day.flights = dayFlights(date, i === 0, i === dates.length - 1, ctx);
    return day;
  });
}

/**
 * Events on every day of a trip of 2+ days (matched by name), so the phone agenda can show them once above the first day (Marathon
 * Weekend over a Jan 6-10 trip) instead of on each day. An event with an adult price stays on its days: "Add to budget" is per date.
 * Returns { events: [{ name, park }] (no price or note text: just what the event is), eventsFor } where eventsFor(date) leaves the hoisted events out.
 */
function tripWideEvents(dates, eventsFor) {
  if (dates.length < 2) return { events: [], eventsFor };
  const later = dates.slice(1).map(d => new Set(eventsFor(d).map(ev => ev.name)));
  const found = eventsFor(dates[0]).filter(ev => ev.priceAdult == null && later.every(names => names.has(ev.name)));
  if (!found.length) return { events: [], eventsFor };
  const hoisted = new Set(found.map(ev => ev.name));
  return {
    events: found.map(ev => ({ name: ev.name, park: ev.park || '' })),
    eventsFor: date => eventsFor(date).filter(ev => !hoisted.has(ev.name)),
  };
}

// ── Phone Plan: one day at a time (a five-day strip picks the day, park tabs pick the park) ──
// The strip's pills: { date, dow ("TUE"), num, ll (that day's Lightning Lane total), event (the day has a ticketed event or a note), label, selected }.
function phoneStrip(days, selected) {
  return days.map(day => {
    const p = parseAgendaDate(day.date);
    return {
      date: day.date, dow: AGENDA_WEEKDAYS[p.weekday].slice(0, 3).toUpperCase(), num: p.d, ll: day.llTotal, label: day.heading,
      event: Boolean(day.featured || day.ticketed.length || day.notes.length), selected: day.date === selected,
    };
  });
}

// The park a day opens on: the first park with picks, else the featured event's park, else the first park ('' when the day has none).
function defaultParkName(day) {
  const picked = day.parks.find(p => p.picks);
  if (picked) return picked.name;
  const eventPark = day.featured?.park;
  if (eventPark && day.parks.some(p => p.name === eventPark)) return eventPark;
  return day.parks[0]?.name || '';
}

// The park already shown on a day stays (so removing its last pick does not jump to another park); otherwise the default.
function keepParkName(day, shown) {
  return day.parks.some(p => p.name === shown) ? shown : defaultParkName(day);
}

if (typeof module !== 'undefined') {
  module.exports = { phoneStrip, defaultParkName, keepParkName, tripWideEvents, buildAgenda, countdownInfo, formatDayHeading, formatTripRange, daysBetween, datesInRange, pickChip, premierWarning, parseFlightTime, dayFlights, priceText };
}
