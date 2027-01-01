/**
 * Pure model for the phone Budget screens (overview + one editor per budget item): rows, bar, headers, hotel nights, Lightning
 * Lane picks, dining days and search, Mears rows. No DOM, no fetch, so it is Node-testable (`npm test`). It reuses budget-costs.js for
 * every amount (computeCosts' result comes in as `costs`; per-pick amounts call llspCost / llmpCost on one entry), so nothing here
 * recomputes a total. Loaded before phone-budget-render.js. Every top-level name starts with `pb`: the scripts share one global scope.
 */

// budget-costs.js is a classic script in the browser (its functions are globals) and a module under Node.
const pbCosts = () => (typeof require === 'function'
  ? require('./budget-costs.js')
  : { payingGuests, steppedGuests, ticketHeads, llspCost, llmpCost, llppCost, splitLlKey, nightsBetween, overlappingHotelIds, hotelEffectiveRate, diningMealPrice, diningSubtotal, diningCashCost, isPlanPaid, reservationCredit, reservationCredits, eventExtraAmount, findEventExtra });

// dining-plan-model.js (loaded earlier) is a browser global too: the Dining header's meals + plan line and a search result's plan badge.
const pbPlanFns = () => (typeof require === 'function' ? require('./dining-plan-model.js') : { dpDiningMath, dpSearchBadge });

// character-dining-model.js is a browser global too: the character faces a reservation or a search result shows.
const pbCharFns = () => (typeof require === 'function' ? require('./character-dining-model.js') : { cdReservationView, cdSearchView });

// dining-filter-model.js is a browser global too: the add sheet's filters (kind, where, switches, price).
const pbFilterFns = () => (typeof require === 'function' ? require('./dining-filter-model.js') : { dfKind, dfMatches, dfBlank });

// agenda-model.js (loaded earlier) is a browser global too: `priceText` words an event's prices.
const pbPriceText = ev => (typeof require === 'function' ? require('../planner/agenda-model.js').priceText : priceText)(ev);

const pbMoney = n => `$${Math.round(n || 0).toLocaleString('en-US')}`;
const pbPlural = (n, word, plural = `${word}s`) => `${n} ${n === 1 ? word : plural}`;

const PB_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PB_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// 'YYYY-MM-DD' -> a UTC date, so the time zone never shifts the day.
const pbUtc = date => { const [y, m, d] = date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const pbIso = utc => utc.toISOString().slice(0, 10);

// The dates start..end inclusive; [] for a missing or backwards range.
function pbDatesBetween(start, end) {
  if (!start || !end || start > end) return [];
  const out = [];
  const day = pbUtc(start);
  while (pbIso(day) <= end && out.length < 400) { out.push(pbIso(day)); day.setUTCDate(day.getUTCDate() + 1); }
  return out;
}

// "Tue, Dec 22"
function pbDayLabel(date) {
  const u = pbUtc(date);
  return `${PB_WEEKDAYS[u.getUTCDay()]}, ${PB_MONTHS[u.getUTCMonth()]} ${u.getUTCDate()}`;
}

// "TUE 22"
function pbNightLabel(date) {
  const u = pbUtc(date);
  return `${PB_WEEKDAYS[u.getUTCDay()].toUpperCase()} ${u.getUTCDate()}`;
}

// "Thu 24" for one date, "Thu 24 – Sat 26" for a run.
const pbShortDay = date => { const u = pbUtc(date); return `${PB_WEEKDAYS[u.getUTCDay()]} ${u.getUTCDate()}`; };

// The consecutive runs in a sorted date list: [[first, last], ...].
function pbRuns(dates) {
  const runs = [];
  for (const date of dates) {
    const last = runs[runs.length - 1];
    const next = last && pbIso(new Date(pbUtc(last[1]).getTime() + 86400000));
    if (last && next === date) last[1] = date;
    else runs.push([date, date]);
  }
  return runs;
}

const pbRunText = ([a, b]) => (a === b ? pbShortDay(a) : `${pbShortDay(a)} – ${pbShortDay(b)}`);

// ── Overview ──────────────────────────────────────────────────────────────────
// How many Lightning Lane picks the trip holds: Single Pass rides with riders, Multi Pass days and (while Premier is on: pass an empty Map when off) Premier days.
const pbPickCount = (riders, included, premier = new Map()) => [...riders.values()].filter(n => n > 0).length
  + [...included.values()].filter(Boolean).length + [...premier.values()].filter(Boolean).length;

/**
 * The overview tiles from the shared budget lines (deskBudgetLines in desk-model.js: key, name, sub, amount); the Lightning Lane
 * tile says how many picks there are. Returns [{ key, name, sub, amount }].
 */
function pbOverviewRows(lines, picks) {
  return lines.map(line => ({
    key: line.key, name: line.name, amount: line.amount, logo: Boolean(line.logo),
    sub: line.key === 'll' ? `Set on Plan · ${pbPlural(picks, 'pick')}` : line.sub,
  }));
}

// The breakdown bar: one segment per item that costs something, weighted by amount.
function pbBarSegments(rows) {
  return rows.filter(r => r.amount > 0).map(r => ({ key: r.key, flex: Math.round(r.amount * 100) }));
}

// "Hotels 37%, tickets 35%": the bar's text alternative.
function pbBarLabel(rows) {
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  if (total <= 0) return 'Nothing in the budget yet';
  return rows.filter(r => r.amount > 0).map(r => `${r.name} ${Math.round((r.amount / total) * 100)}%`).join(', ');
}

// ── Headers: the amount and the one-line math under each editor's title ───────
function pbHotelsMath(hotels) {
  const { nightsBetween, hotelEffectiveRate } = pbCosts();
  const nights = hotels.reduce((sum, h) => sum + nightsBetween(h.checkIn, h.checkOut), 0);
  if (!hotels.length) return 'No stays added';
  if (hotels.length === 1 && nights > 0) return `${pbPlural(nights, 'night')} × ${pbMoney(hotelEffectiveRate(hotels[0]))}`;
  return `${pbPlural(nights, 'night')} across ${pbPlural(hotels.length, 'stay')}`;
}

// The Tickets header's short line: "4 park days · 1 park a day · 2 adults, 1 child" ("· Park Hopper ·" while it is on). The prices are in
// the boxes below, so they are not repeated. Ages 10+ are adults and ages 3–9 children (ticket prices); under 3 is free, so not counted.
function pbTicketsMath(b, days) {
  if (b.annualPass) return 'Annual Pass · nothing to buy for this trip';
  const { adults, children } = pbCosts().ticketHeads(b);
  const party = [pbPlural(adults, 'adult'), children ? pbPlural(children, 'child', 'children') : ''].filter(Boolean).join(', ');
  return `${pbPlural(days, 'park day')} · ${b.parkHopper ? 'Park Hopper' : '1 park a day'} · ${party}`;
}

// ── Tickets: park days ────────────────────────────────────────────────────────
/**
 * One button per trip day for the Tickets editor: { days: [{ date, weekday, number, label, on }], text } where `text` is "4 of 5 trip days".
 * `skipped` is the saved list of days that are not park days (dates outside start..end do not count).
 */
function pbParkDays(start, end, skipped) {
  const off = new Set(skipped || []);
  const days = pbDatesBetween(start, end).map(date => {
    const u = pbUtc(date);
    return { date, weekday: PB_WEEKDAYS[u.getUTCDay()].toUpperCase(), number: u.getUTCDate(), label: pbDayLabel(date), on: !off.has(date) };
  });
  return { days, text: `${days.filter(d => d.on).length} of ${pbPlural(days.length, 'trip day')}` };
}

function pbFlightsMath(b) {
  return b.flightsMode === 'total' ? 'Price for the whole party' : `${pbMoney(b.flights)} per person × ${pbPlural(b.travelers, 'seat')}`;
}

// The Getting around header: "Nothing added yet", "2 items" (transport-model.js, a browser global loaded later; called at render time).
const pbTransportMath = b => (typeof require === 'function' ? require('./transport-model.js') : { tmHeaderMath }).tmHeaderMath(b.transportItems || []);

function pbCruiseMath(c) {
  return c.ship ? `${c.ship} · cabin + port fees + onboard` : 'Cabin + port fees + onboard';
}

function pbDiningMath(dining) {
  return dining.length ? `${pbPlural(dining.length, 'reservation')} · grouped by day` : 'No reservations yet';
}

/**
 * Title, amount and math for one editor. `costs` is computeCosts' result; `days` the number of park days.
 * Returns { title, amount, math, logo } (`logo`: the Annual Pass badge beside the Tickets title; the amount still shows, "$0"). `desktop` (the desktop editor) shortens the Dining line to "$36 meals + $580 plan".
 */
function pbHeader(key, budget, costs, days, desktop = false) {
  const maths = {
    hotels: () => ['Hotels', costs.hotels, pbHotelsMath(budget.hotels)],
    tickets: () => ['Tickets', costs.tickets, pbTicketsMath(budget, days), budget.annualPass],
    flights: () => ['Flights', costs.flights, pbFlightsMath(budget)],
    ll: () => ['Lightning Lane', costs.llsp + costs.llmp + (costs.llpp || 0), pbLlMath(costs)],
    dining: () => ['Dining', costs.dining, pbPlanFns().dpDiningMath(costs, budget.diningPlan, pbDiningMath(budget.dining), desktop)],
    transport: () => ['Getting around', costs.transport, pbTransportMath(budget)],
    extras: () => ['Events & extras', costs.extras || 0, pbExtrasMath(budget.extras)],
    cruise: () => ['Cruise', costs.cruise, pbCruiseMath(budget.cruise)],
    guests: () => ["Who's going", null, 'Set once for the trip. Every cost below uses it.'],
  };
  const [title, amount, math, logo] = maths[key]();
  return { title, amount, math, logo: Boolean(logo), ...(key === 'll' ? { passes: pbLlPasses(costs) } : {}) };
}

// ── Hotels ────────────────────────────────────────────────────────────────────
/**
 * The nights of the trip (every date but the last: you check out that day) and how many stays cover each: 0 = gap, 1 = ok, 2+ = overlap.
 * Returns { nights: [{ date, label, count, first, last }], text, tone } where tone is 'ok' | 'gap' | 'overlap'.
 */
function pbNightCoverage(start, end, hotels) {
  const dates = pbDatesBetween(start, end).slice(0, -1);
  const nights = dates.map(date => ({
    date, label: pbNightLabel(date),
    count: hotels.filter(h => h.checkIn && h.checkOut && date >= h.checkIn && date < h.checkOut).length,
  }));
  const gaps = nights.filter(n => n.count === 0).length;
  const overlaps = nights.filter(n => n.count > 1).length;
  if (!nights.length) return { nights, text: '', tone: 'ok' };
  if (overlaps) return { nights, text: `${pbPlural(overlaps, 'night')} counted twice`, tone: 'overlap' };
  if (gaps) return { nights, text: `${nights.length - gaps} of ${nights.length} covered`, tone: 'gap' };
  return { nights, text: `All ${nights.length} covered`, tone: 'ok' };
}

// A stay is done (it can show as a card) with both dates in order, and a name when it is a typed-in hotel. The rate can wait. A blank
// resort is Off-site: that is what its picker shows.
const pbStayComplete = h => Boolean(h.checkIn && h.checkOut && h.checkOut > h.checkIn && (!h.custom || (h.resort || '').trim()));

// What a saved stay's card says: { name, nights, dates, rate ("$612 a night"), total }; rate and total are '' until a rate is entered.
function pbStayCard(h) {
  const { nightsBetween, hotelEffectiveRate } = pbCosts();
  const nights = nightsBetween(h.checkIn, h.checkOut);
  const rate = hotelEffectiveRate(h);
  return {
    name: h.resort || 'Off-site / Day Guest', nights, dates: `${pbDayLabel(h.checkIn)} – ${pbDayLabel(h.checkOut)}`,
    rate: rate ? `${pbMoney(rate)} a night` : '', total: rate ? pbMoney(rate * nights) : '',
  };
}

// ── Lightning Lane ────────────────────────────────────────────────────────────
// The Lightning Lane header's pills: one per pass with a cost, in Multi, Single, Premier order ({ kind, label, amount }). costs.llpp is 0
// while Premier is off. The picks are made on Plan; the editor's "Pick more on Plan" button says so, so the header doesn't.
function pbLlPasses(costs) {
  return [['multi', 'Multi', costs.llmp], ['single', 'Single', costs.llsp], ['premier', 'Premier', costs.llpp]]
    .filter(([, , amount]) => amount > 0).map(([kind, label, amount]) => ({ kind, label, amount }));
}

// The same as text (the header shows it when nothing is picked): "Multi Pass $140 · Single Pass $200", or "Nothing picked yet".
const pbLlMath = costs => pbLlPasses(costs).map(p => `${p.label} Pass ${pbMoney(p.amount)}`).join(' · ') || 'Nothing picked yet';

// Every pick is one list entry in the same shape: { kind ('multi' | 'premier' | 'single': the pass, for its logo), title (what was picked: the
// park for a per-park pass, the ride for Single Pass), detail ("Multi Pass · 4 riders × $35"), amount }.
const pbLlItem = (kind, title, pass, riders, amount) => ({ kind, title, detail: `${pass} · ${pbPlural(riders, 'rider')} × ${pbMoney(amount / riders)}`, amount });

// One list entry per picked park day of a per-park pass (Multi Pass / Premier Pass), priced by `cost` on that one pick.
function pbParkPassItems(kind, label, picks, date, travelers, cost) {
  const { splitLlKey } = pbCosts();
  return [...picks].filter(([key, on]) => on && splitLlKey(key).date === date)
    .map(([key]) => pbLlItem(kind, splitLlKey(key).name, label, travelers, cost(new Map([[key, true]]))));
}

function pbLlPicks(date, data, ll) {
  const { llspCost, llmpCost, llppCost, splitLlKey } = pbCosts();
  const one = { [date]: data[date] };
  const items = [
    ...pbParkPassItems('multi', 'Multi Pass', ll.included, date, ll.travelers, picked => llmpCost(picked, one, ll.travelers)),
    ...pbParkPassItems('premier', 'Premier Pass', ll.premier ?? [], date, ll.travelers, picked => llppCost(picked, one, ll.travelers)),
  ];
  for (const [key, riders] of ll.riders) {
    if (!(riders > 0) || splitLlKey(key).date !== date) continue;
    items.push(pbLlItem('single', splitLlKey(key).name, 'Single Pass', riders, llspCost(new Map([[key, riders]]), one)));
  }
  return items;
}

/**
 * The trip's Lightning Lane picks by day, priced by the budget's own functions. `data` is the loaded planner data (null: not loaded),
 * `ll` is { riders, included, premier (a Map, empty while Premier is off), travelers }. Returns { loaded, days: [{ date, heading, total, items }], idle } where `idle` says which
 * days have no picks ("Thu 24 – Sat 26").
 */
function pbLlGroups(data, ll) {
  if (!data) return { loaded: false, days: [], idle: '' };
  const dates = Object.keys(data).sort();
  const days = [];
  const idle = [];
  for (const date of dates) {
    const items = pbLlPicks(date, data, ll);
    if (items.length) days.push({ date, heading: pbDayLabel(date), total: items.reduce((sum, i) => sum + i.amount, 0), items });
    else idle.push(date);
  }
  return { loaded: true, days, idle: pbRuns(idle).map(pbRunText).join(', ') };
}

// ── Dining ────────────────────────────────────────────────────────────────────
// 'T18:00' -> "6:00 PM"; '' when the reservation has no time.
function pbTimeText(dateTime) {
  const m = /T(\d{2}):(\d{2})/.exec(dateTime || '');
  if (!m) return '';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

function pbPartyText(res, travelers) {
  const adults = res.adults ?? res.partySize ?? travelers;
  const kids = res.children || 0;
  const adultText = `${pbPlural(adults, 'adult')} × ${pbMoney(res.costPerPerson)}`;
  return kids ? `${adultText} + ${pbPlural(kids, 'child', 'children')} × ${pbMoney(res.childCostPerPerson)}` : adultText;
}

// The passholder discount when the trip has an Annual Pass and the restaurant gives one (dining-data.json `annualPassDiscount`): { label, terms }
// for the Annual Pass icon and its note; else null.
function pbApDiscount(restaurant, annualPass) {
  const d = restaurant?.annualPassDiscount;
  return annualPass && d?.percent ? { label: `Annual Pass: ${d.percent}% off`, terms: d.terms || '' } : null;
}

/** The phone edit screen's header line: park · meal · time (the Restaurant dropdown no longer shows the park). */
const pbReservationWhen = (res, restaurant) => [restaurant?.location, res.meal, pbTimeText(res.date)].filter(Boolean).join(' · ');

// The card's party line: "2 adults × $50", or "Cash value $100" while the dining plan pays for it.
function pbReservationParty(res, travelers, plan, restaurant) {
  const { isPlanPaid, diningSubtotal } = pbCosts();
  return isPlanPaid(res, plan, restaurant) ? `Cash value ${pbMoney(diningSubtotal(res))}` : pbPartyText(res, travelers);
}

// "3 guests" when the reservation's party is not the whole trip party; '' otherwise (the compact card's line 2 then leaves it out).
function pbResGuestsText(res, travelers) {
  const guests = (res.adults ?? res.partySize ?? travelers) + (res.children || 0);
  return guests === travelers ? '' : pbPlural(guests, 'guest');
}

// Disney's booking page for a reservation, party size and date filled in (the "Check times" link). The slug is the menu link's, which Disney's
// dine-res pages share (every reservable restaurant checked 2026-12-07). '' when the restaurant takes no reservations, is closed, has no menu
// link, or the reservation has no date. Signed out, the page asks for a Disney sign-in first and keeps the party and date.
const pbBookingSlug = restaurant => (restaurant?.reservations && !restaurant.closed ? /\/([^/]+)\/menus\/?$/.exec(restaurant.menuUrl || '')?.[1] : '') || '';

// The restaurant's menu page on Disney's site (the "Menu" link). '' without a restaurant, for a closed one, or when the data has no https link.
const pbMenuUrl = restaurant => (!restaurant?.closed && /^https:\/\//.test(restaurant?.menuUrl || '') ? restaurant.menuUrl : '');

function pbCheckTimesUrl(res, restaurant, travelers) {
  const slug = pbBookingSlug(restaurant);
  const date = (res.date || '').slice(0, 10);
  if (!slug || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const party = Math.max(1, (res.adults ?? res.partySize ?? travelers) + (res.children || 0));
  return `https://disneyworld.disney.go.com/dine-res/restaurant/${slug}/${party}/${date}/`;
}

// What a plan-paid reservation uses, for the card's price slot: { n, kind } ('table' | 'quick' | 'snack'); null for a cash reservation.
function pbCardCredits(res, plan, restaurant) {
  const { reservationCredit, reservationCredits } = pbCosts();
  const kind = reservationCredit(res, plan, restaurant);
  return kind ? { n: reservationCredits(res, restaurant), kind } : null;
}

/**
 * One reservation card. `plan` is budget.diningPlan (or null): a plan-paid reservation costs no cash (the plan's cost covers it; its `party`
 * line is then "Cash value $N") and shows its `credits` in the price slot. `annualPass`: the trip's Annual Pass switch (`ap`: the discount
 * icon's note). `chars`: the character faces for its meal (cdReservationView, null for a restaurant without a lineup). The compact card
 * (line 1: name; line 2: `time`, `mealPark`, `guests`) leaves out the party line; `shortName` is for the phone's compact card only.
 */
function pbReservation(res, restaurant, travelers, plan, annualPass = false) {
  const { diningCashCost } = pbCosts();
  const deskSub = [pbTimeText(res.date), res.meal, restaurant?.location].filter(Boolean).join(' · '); // the open desktop form's second line: time first
  return {
    id: res.id, name: restaurant?.name || res._nameInput || 'Choose a restaurant', shortName: restaurant?.shortName || '', sub: pbReservationWhen(res, restaurant), deskSub,
    time: pbTimeText(res.date), mealPark: [res.meal, restaurant?.location].filter(Boolean).join(' · '), guests: pbResGuestsText(res, travelers),
    amount: diningCashCost(res, plan, restaurant), credits: pbCardCredits(res, plan, restaurant),
    party: pbReservationParty(res, travelers, plan, restaurant), ap: pbApDiscount(restaurant, annualPass), characters: Boolean(restaurant?.characters),
    chars: pbCharFns().cdReservationView(restaurant, res.meal), chosen: Boolean(restaurant), checkTimes: pbCheckTimesUrl(res, restaurant, travelers), menu: pbMenuUrl(restaurant),
  };
}

/**
 * Reservations grouped by trip day, one group per day (empty days included, so each has its "+ Add"), plus an `other` list of
 * reservations dated outside the trip or without a date. Returns { days: [{ date, heading, items }], other: [item] }.
 */
function pbDiningDays(dates, dining, restaurants, travelers, plan = null, annualPass = false) {
  const known = new Map(restaurants.map(r => [r.id, r]));
  const rows = dining.map(res => ({ day: (res.date || '').slice(0, 10), item: pbReservation(res, known.get(res.restaurantId), travelers, plan, annualPass) }));
  return {
    days: dates.map(date => ({ date, heading: pbDayLabel(date), items: rows.filter(r => r.day === date).map(r => r.item) })),
    other: rows.filter(r => !dates.includes(r.day)).map(r => r.item),
  };
}

const PB_MEALS = ['Breakfast', 'Lunch', 'Dinner'];
const PB_SEARCH_LIMIT = 40;

// The restaurants a picker offers, by name: the open ones, plus any closed one (`closed: true` in dining-data.json) named in keepIds,
// so a reservation already booked there still shows it.
function pbPickableRestaurants(restaurants, keepIds = []) {
  return restaurants.filter(r => !r.closed || keepIds.includes(r.id)).sort((a, b) => a.name.localeCompare(b.name));
}

// Lounges, snacks and bars that take no reservations (most of Disney's list: pool bars, kiosks; dfKind 'bars'). The add sheet's default
// kinds leave them out (dining-filter-model.js); the restaurant dropdown lists them last, in their own group (prRestaurantOptions).
const pbIsMinorStop = r => pbFilterFns().dfKind(r) === 'bars';

// One search result: { id, name, characters, sub, estimate, badges, ap, chars } (badges: the plan's credits; ap: the passholder discount, see pbDiningSearch).
function pbSearchResult(r, filter, guests, trip) {
  const { adult: price, child } = pbCosts().diningMealPrice(r, filter.meal);
  return {
    id: r.id, name: r.name, characters: Boolean(r.characters), sub: [r.location, r.type, price ? `${pbMoney(price)} adult` : 'No price yet'].filter(Boolean).join(' · '),
    estimate: price * (guests.ages10plus || 0) + child * (guests.ages3to9 || 0), badges: [pbPlanFns().dpSearchBadge(r, filter.meal, trip.plan)].filter(Boolean), ap: pbApDiscount(r, trip.annualPass),
    chars: pbCharFns().cdSearchView(r),
  };
}

/**
 * Restaurants for the add sheet. `filter` is { query, meal, characters } plus the Filters fields (dfBlank in dining-filter-model.js: kinds,
 * area, resort, switches, prices; bars and snacks are left out by default unless a name is typed). `guests` (budget.guests: ages10plus, ages3to9; under 3 eat free)
 * prices each result; `trip` is { plan, annualPass }
 * (budget.diningPlan and the Annual Pass switch: the "2 credits" badge and the Annual Pass discount icon). Returns pbSearchResult rows (estimate = adult
 * price for `meal` × ages 10+ plus child price × ages 3–9), name order, at most PB_SEARCH_LIMIT.
 */
function pbDiningSearch(restaurants, filter, guests, trip = {}) {
  return pbDiningMatches(restaurants, filter, trip).slice(0, PB_SEARCH_LIMIT).map(r => pbSearchResult(r, filter, guests, trip));
}

/** Every restaurant the add sheet's search and filters let through, by name (pbDiningSearch shows the first PB_SEARCH_LIMIT; "Show N places" counts all). */
function pbDiningMatches(restaurants, filter, trip = {}) {
  const q = (filter.query || '').trim().toLowerCase();
  const f = { ...pbFilterFns().dfBlank(), ...filter };
  const ctx = { plan: trip.plan || null, annualPass: Boolean(trip.annualPass), searching: Boolean(q) };
  return pbPickableRestaurants(restaurants).filter(r => {
    if (filter.characters && !r.characters) return false;
    if (!pbFilterFns().dfMatches(r, f, ctx)) return false;
    return !q || [r.name, r.location, r.cuisine, r.type].some(t => (t || '').toLowerCase().includes(q));
  });
}

// ── Transport ─────────────────────────────────────────────────────────────────
const PB_MEARS_AGES = [
  { field: 'ages10plus', label: 'Ages 10+', price: 16 },
  { field: 'ages3to9', label: 'Ages 3–9', price: 13 },
  { field: 'under3', label: 'Under 3', price: 0 },
];

// One row per Mears age group: { field, label, count, price, perWay }; `perWay` is the group's cost for one way.
const pbMearsRows = mears => PB_MEARS_AGES.map(a => ({ ...a, count: mears[a.field] || 0, perWay: (mears[a.field] || 0) * a.price }));

// ── Events & extras ───────────────────────────────────────────────────────────
// "2 events · 1 extra"; the header's one-line math.
function pbExtrasMath(extras) {
  const events = extras.filter(x => x.kind === 'event').length;
  const customs = extras.length - events;
  if (!extras.length) return 'Nothing added yet';
  return [events ? pbPlural(events, 'event') : '', customs ? pbPlural(customs, 'extra') : ''].filter(Boolean).join(' · ');
}

// "2 adults" / "2 adults, 1 child": who an event amount is for (under 3 are free).
function pbEventParty(guests) {
  const kids = guests.ages3to9 || 0;
  return [pbPlural(guests.ages10plus || 0, 'adult'), kids ? `${kids} ${kids === 1 ? 'child' : 'children'}` : ''].filter(Boolean).join(', ');
}

// "TUE DEC 22 · MAGIC KINGDOM"
function pbEventKicker(date, park) {
  const u = pbUtc(date);
  return `${PB_WEEKDAYS[u.getUTCDay()]} ${PB_MONTHS[u.getUTCMonth()]} ${u.getUTCDate()}${park ? ` · ${park}` : ''}`.toUpperCase();
}

/**
 * The ticketed events on the trip's dates that are not in the budget yet ("From your plan, not in budget"): [{ date, kicker, name, price, amount }].
 * `amount` is what adding it would snapshot (adult price x ages 10+ + child price x ages 3-9). An event with no adult price is left out: there
 * is nothing to add. `eventsFor(date)` is getEventsForDate.
 */
function pbExtraSuggestions(dates, eventsFor, extras, guests) {
  const { eventExtraAmount, findEventExtra } = pbCosts();
  const out = [];
  for (const date of dates) {
    for (const ev of eventsFor(date)) {
      if (!ev.requiresTicket || findEventExtra(extras, ev.name, date)) continue;
      const amount = eventExtraAmount({ adult: ev.priceAdult, child: ev.priceChild }, guests);
      if (amount == null) continue;
      out.push({ date, kicker: pbEventKicker(date, ev.park), name: ev.name, price: pbPriceText(ev), amount });
    }
  }
  return out;
}

/** The saved extras split for the editor: { events, custom }, events by date then name, custom in the order added. */
function pbExtraGroups(extras) {
  const byDate = (a, b) => (a.date || '').localeCompare(b.date || '') || a.name.localeCompare(b.name);
  return { events: extras.filter(x => x.kind === 'event').sort(byDate), custom: extras.filter(x => x.kind !== 'event') };
}

// ── Who's going ───────────────────────────────────────────────────────────────
const PB_GUEST_AGES = [
  { field: 'ages10plus', label: 'Ages 10+', sub: 'Adult prices everywhere' },
  { field: 'ages3to9', label: 'Ages 3–9', sub: 'Child tickets, dining, events' },
  { field: 'under3', label: 'Under 3', sub: 'Free: tickets, Lightning Lane, Mears' },
];

const pbGuestsText = guests => pbPlural(guests.ages10plus + guests.ages3to9 + guests.under3, 'guest');

// One stepper row per age group: { field, label, sub, count, canLess, canMore }, using budget-costs.js' limits (`steppedGuests`).
function pbGuestRows(guests) {
  const stepped = pbCosts().steppedGuests;
  return PB_GUEST_AGES.map(a => ({ ...a, count: guests[a.field], canLess: Boolean(stepped(guests, a.field, -1)), canMore: Boolean(stepped(guests, a.field, 1)) }));
}

// "Used by": what the party changes, as [label, value] pairs.
function pbGuestUses(b) {
  const g = b.guests;
  const total = g.ages10plus + g.ages3to9 + g.under3;
  const paying = pbCosts().payingGuests(b);
  const mears = pbMearsRows(g).reduce((sum, row) => sum + row.perWay, 0);
  const diners = [pbPlural(g.ages10plus, 'adult'), g.ages3to9 ? pbPlural(g.ages3to9, 'child', 'children') : ''].filter(Boolean).join(', ');
  return [
    ['Flights', `× ${pbPlural(total, 'seat')}`], ['Tickets', `${pbPlural(paying, 'guest')} pay (under 3 free)`],
    ['Lightning Lane', pbPlural(paying, 'rider')], ['Mears Connect', `${pbMoney(mears)} / way`],
    ['Dining defaults', diners], ['Per-person total', `÷ ${total}`],
  ];
}

if (typeof module !== 'undefined') {
  module.exports = {
    pbParkDays, pbTicketsMath, pbGuestsText, pbGuestRows, pbGuestUses,
    pbMoney, pbPlural, pbDatesBetween, pbDayLabel, pbNightLabel, pbRuns, pbRunText, pbPickCount, pbOverviewRows, pbBarSegments, pbBarLabel,
    pbExtrasMath, pbEventParty, pbExtraSuggestions, pbExtraGroups,
    pbHeader, pbLlPasses, pbNightCoverage, pbStayComplete, pbStayCard, pbLlGroups, pbTimeText, pbReservationWhen, pbPartyText, pbReservationParty, pbCheckTimesUrl, pbMenuUrl, pbDiningDays, pbPickableRestaurants, pbIsMinorStop, pbDiningSearch, pbDiningMatches, pbMearsRows, PB_MEALS, PB_SEARCH_LIMIT,
  };
}
