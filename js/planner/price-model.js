/**
 * Price by day (step 6): one ride's Single Pass price, or one park's Multi Pass price, on every day of the trip, so the cheapest
 * day is easy to pick. Works on the loaded planner data (date -> park -> record, the same `data` renderPlanner / buildAgenda get), so
 * the prices are the ones the agenda and the budget use (the last-seen prices after a failed reload). No DOM, no fetch: Node-testable
 * (`npm test`). The strings are in price-render.js, the DOM side in price-compare.js. See docs/dev/redesign.md.
 *
 * subject: { kind: 'ride', park, name } (a Single Pass ride) or { kind: 'multi', park } (that park's Multi Pass).
 * Pick keys are the shared ones: `ride|date` for riders, `park|date` for a Multi Pass.
 */

// formatDayHeading is a browser global from agenda-model.js, and a require() under Node.
const pbdHeading = date => (typeof require === 'function' ? require('./agenda-model.js') : { formatDayHeading }).formatDayHeading(date);

// 'YYYY-MM-DD' -> { short: 'Tue 22', full: 'Tue Dec 22', weekday: 'Tue' }
function pbdDayLabels(date) {
  const [weekday, rest] = pbdHeading(date).split(', ');
  const wd = weekday.slice(0, 3);
  return { weekday: wd, short: `${wd} ${rest.split(' ')[1]}`, full: `${wd} ${rest}` };
}

// 17 -> "$17", 17.5 -> "$17.50"
const pbdMoney = n => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

// "A", "A and B", "A, B and C"
const pbdList = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

// The price entry for the subject in one park record: the ride's Single Pass, or the park's Multi Pass.
const pbdEntry = (rec, subject) => (subject.kind === 'multi' ? rec.llmp[0] : rec.llsp.find(r => r.name === subject.name));

const pbdKey = (subject, date) => `${subject.kind === 'multi' ? subject.park : subject.name}|${date}`;

// 'closed': the park has no hours that day; 'none': it is open but has no price for the subject; else 'price'.
function pbdStatus(rec, amount) {
  if (!rec) return 'closed';
  return amount === null ? 'none' : 'price';
}

// What is picked on the day: riders for a ride, true/false for a Multi Pass.
function pbdPicked(subject, key, ctx) {
  return subject.kind === 'multi' ? ctx.included.get(key) ?? false : ctx.riders.get(key) ?? 0;
}

// One trip day: { date, short, full, weekday, note, key, status, price (text), amount (dollars or null), available, picked }.
function pbdRow(date, data, subject, ctx) {
  const rec = data[date]?.[subject.park];
  const entry = rec && pbdEntry(rec, subject);
  const amount = entry?.priceAmount ? entry.priceAmount / 100 : null;
  const key = pbdKey(subject, date);
  return {
    date, ...pbdDayLabels(date), note: ctx.noteFor(date), key, status: pbdStatus(rec, amount), price: amount === null ? '' : pbdMoney(amount), amount,
    available: Boolean(entry?.available), picked: pbdPicked(subject, key, ctx),
  };
}

// Days a pick can be made on and that count for "cheapest": priced and not sold out.
const pbdBuyable = row => row.status === 'price' && row.available;

// { dates, amount, same } for the lowest buyable price; null when fewer than two days have one (nothing to compare).
function pbdCheapest(rows) {
  const buyable = rows.filter(pbdBuyable);
  if (buyable.length < 2) return null;
  const amount = Math.min(...buyable.map(r => r.amount));
  const same = buyable.every(r => r.amount === amount);
  return { amount, same, dates: same ? [] : buyable.filter(r => r.amount === amount).map(r => r.date) };
}

// The line above the table. tone 'good' (a cheapest day) or 'info' (nothing to compare).
function pbdBanner(rows, cheapest, viewing) {
  if (!rows.some(r => r.status === 'price')) return { tone: 'info', text: 'No prices for these days yet.' };
  if (!cheapest) return { tone: 'info', text: 'Not enough priced days to compare.' };
  if (cheapest.same) return { tone: 'info', text: `Same price every day: ${pbdMoney(cheapest.amount)}.` };
  const best = rows.filter(r => cheapest.dates.includes(r.date));
  const here = rows.find(r => r.date === viewing && pbdBuyable(r));
  const less = here && here.amount > cheapest.amount ? ` ${pbdMoney(here.amount - cheapest.amount)} less than ${here.weekday}.` : '';
  const holiday = best.length === 1 && best[0].note ? ` That's ${best[0].note}.` : '';
  return { tone: 'good', text: `Cheapest: ${pbdList(best.map(r => r.full))}, ${pbdMoney(cheapest.amount)}.${less}${holiday}` };
}

// What the picks on this ride (or Multi Pass) add up to across the whole trip.
function pbdTripTotal(rows, subject, travelers) {
  const count = row => (subject.kind === 'multi' ? (row.picked ? travelers : 0) : row.picked);
  return rows.reduce((sum, row) => sum + count(row) * (row.amount || 0), 0);
}

const PBD_STATUS_LABELS = { closed: 'Park closed', none: 'No price yet' };

// Row label under the day: Viewing / Lowest / why there is no price / Sold out / the day's holiday.
function pbdLabel(row, cheapest, viewing) {
  const parts = [row.date === viewing ? 'Viewing' : '', cheapest?.dates.includes(row.date) ? 'Lowest' : ''].filter(Boolean);
  if (parts.length) return parts.join(' · ');
  if (PBD_STATUS_LABELS[row.status]) return PBD_STATUS_LABELS[row.status];
  return row.available ? row.note : 'Sold out';
}

/**
 * ctx: { travelers, riders: Map, included: Map, viewing: 'YYYY-MM-DD' (the day it was opened from), noteFor(date) -> holiday text,
 *        lastSeen: the prices are from an earlier load }
 * Returns { subject, eyebrow, title, rows: [row + { cheapest, viewing, label, width (bar length 0-100, null without a price) }],
 *           banner: { tone, text }, goDate ('' or the cheapest day other than the viewed one), total, lastSeen }.
 */
function priceByDay(data, subject, ctx) {
  const rows = Object.keys(data || {}).sort().map(date => pbdRow(date, data, subject, ctx));
  const cheapest = pbdCheapest(rows);
  const top = Math.max(0, ...rows.map(r => r.amount || 0));
  const isMulti = subject.kind === 'multi';
  return {
    subject, eyebrow: `LIGHTNING LANE ${isMulti ? 'MULTI' : 'SINGLE'} PASS · ${subject.park.toUpperCase()}`, title: isMulti ? 'Multi Pass' : subject.name,
    rows: rows.map(r => ({
      ...r, cheapest: Boolean(cheapest?.dates.includes(r.date)), viewing: r.date === ctx.viewing, label: pbdLabel(r, cheapest, ctx.viewing),
      width: r.amount === null ? null : Math.round((r.amount / top) * 100),
    })),
    banner: pbdBanner(rows, cheapest, ctx.viewing), goDate: cheapest?.dates.find(d => d !== ctx.viewing) || '',
    total: pbdTripTotal(rows, subject, ctx.travelers), lastSeen: Boolean(ctx.lastSeen),
  };
}

// ── Desktop hints: the cheapest day for every ride, from the same data ─────────────────────────────────────────────────────────
// `park|ride` -> [{ date, amount }] for every day the ride is buyable.
function buyableByRide(data) {
  const seen = new Map();
  for (const date of Object.keys(data || {}).sort()) {
    for (const [park, rec] of Object.entries(data[date])) {
      for (const ride of rec.llsp.filter(r => r.available && r.priceAmount)) {
        const key = `${park}|${ride.name}`;
        seen.set(key, [...(seen.get(key) ?? []), { date, amount: ride.priceAmount / 100 }]);
      }
    }
  }
  return seen;
}

// Map of `park|ride` -> { amount, dates } for rides that are buyable on two or more days at different prices (otherwise nothing to hint).
function cheapestByRide(data) {
  const out = new Map();
  for (const [key, list] of buyableByRide(data)) {
    const amount = Math.min(...list.map(e => e.amount));
    if (list.length >= 2 && list.some(e => e.amount !== amount)) out.set(key, { amount, dates: list.filter(e => e.amount === amount).map(e => e.date) });
  }
  return out;
}

// For one ride on one day: { cheapest: this day is its cheapest, text: "Fri $15 cheapest" when another day is, else '' }.
function rideHint(cheap, park, name, date) {
  const entry = cheap.get(`${park}|${name}`);
  if (!entry) return { cheapest: false, text: '' };
  if (entry.dates.includes(date)) return { cheapest: true, text: '' };
  return { cheapest: false, text: `${pbdDayLabels(entry.dates[0]).weekday} ${pbdMoney(entry.amount)} cheapest` };
}

// The one trip day that is the cheapest for the most rides (strictly more than any other day), or ''.
function cheapestLlDay(cheap) {
  const wins = new Map();
  for (const entry of cheap.values()) for (const date of entry.dates) wins.set(date, (wins.get(date) ?? 0) + 1);
  const ranked = [...wins].sort((a, b) => b[1] - a[1]);
  return ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : '';
}

if (typeof module !== 'undefined') {
  module.exports = { priceByDay, cheapestByRide, rideHint, cheapestLlDay, pbdMoney };
}
