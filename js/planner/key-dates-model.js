/**
 * Key booking dates (pure, Node-testable): when dining reservations and Lightning Lane open for this trip, from its hotel stays.
 * A classic script (globals), also require()-able for tests. Every top-level name starts with `kd` (shared global scope).
 * The DOM side is key-dates.js, the strings key-dates-render.js. See docs/dev/redesign.md "Key booking dates".
 *
 * Rules (Disney, checked Dec 2026), one row per kind in KD_KINDS so more kinds can be added later:
 * - Dining: an on-site stay books its whole stay (up to 10 nights) 60 days before check-in, 6am ET. Off-site days book one day at a
 *   time, 60 days before each day.
 * - Lightning Lane: an on-site stay books its whole stay (up to 14 days) 7 days before check-in, 7am ET. Off-site days book 3 days
 *   before the ticket's first day (the trip's first day).
 * On-site = a listed Disney resort (Swan / Dolphin / Swan Reserve included), or a typed-in hotel with "Gets Early Entry" ticked.
 */

const KD_KINDS = [
  { kind: 'dining', label: 'Dining', hour: 6, onsiteBefore: 60, stayDays: 11, offsite: 'perDay', offsiteBefore: 60, title: 'Disney dining reservations open' },
  { kind: 'll', label: 'Lightning Lane', hour: 7, onsiteBefore: 7, stayDays: 14, offsite: 'tripStart', offsiteBefore: 3, title: 'Lightning Lane booking opens' },
];

const KD_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const KD_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ── Dates (ISO YYYY-MM-DD strings, calendar days in UTC so DST never shifts them) ──
const kdUtc = iso => new Date(`${iso}T00:00:00Z`);
const kdIso = d => d.toISOString().slice(0, 10);

function kdAddDays(iso, n) {
  const d = kdUtc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return kdIso(d);
}

const kdDaysBetween = (a, b) => Math.round((kdUtc(b) - kdUtc(a)) / 86400000);

function kdDays(start, end) {
  const out = [];
  for (let d = start; d <= end; d = kdAddDays(d, 1)) out.push(d);
  return out;
}

const kdShort = iso => `${KD_MONTHS[kdUtc(iso).getUTCMonth()]} ${kdUtc(iso).getUTCDate()}`;
const kdWeekday = iso => KD_WEEKDAYS[kdUtc(iso).getUTCDay()];
const kdDayLabel = iso => `${kdWeekday(iso)}, ${kdShort(iso)}`;
const kdTime = hour => `${hour}:00 am`;

// "May 18–21", "May 30–Jun 2", "May 18" for one day.
function kdRange(a, b) {
  if (a === b) return kdShort(a);
  const sameMonth = kdUtc(a).getUTCMonth() === kdUtc(b).getUTCMonth();
  return `${kdShort(a)}–${sameMonth ? kdUtc(b).getUTCDate() : kdShort(b)}`;
}

// "Mar 23, 24", "Mar 31, Apr 1"; more than three days: "Mar 23–29, daily".
function kdDateList(dates) {
  if (dates.length > 3) return `${kdRange(dates[0], dates[dates.length - 1])}, daily`;
  return dates.map((d, i) => (i && kdUtc(d).getUTCMonth() === kdUtc(dates[i - 1]).getUTCMonth() ? String(kdUtc(d).getUTCDate()) : kdShort(d))).join(', ');
}

// "102 days", "1 day", "Today", "Open now".
function kdCountdown(days) {
  if (days < 0) return 'Open now';
  if (days === 0) return 'Today';
  return days === 1 ? '1 day' : `${days} days`;
}

// A stay's short name: "Polynesian Village Resort" -> "Polynesian Village".
const kdShortName = name => String(name || 'Hotel').replace(/ (Resort & Spa|Resort|Hotel)$/, '').replace(/^(Disney's) /, '');

// ── Windows ───────────────────────────────────────────────────────────────────
// The on-site stays with dates, by check-in.
function kdOnsiteStays(hotels) {
  return (hotels || []).filter(h => h.onsite && h.checkIn && h.checkOut && h.checkIn <= h.checkOut).sort((a, b) => (a.checkIn < b.checkIn ? -1 : 1));
}

// Each on-site stay's entry for one kind: the trip days it covers (check-in to check-out, capped) that no earlier stay took.
function kdStayEntries(rule, stays, tripDays, taken) {
  const out = [];
  for (const s of stays) {
    const last = kdAddDays(s.checkIn, rule.stayDays - 1);
    const days = tripDays.filter(d => d >= s.checkIn && d <= s.checkOut && d <= last && !taken.has(d));
    if (!days.length) continue;
    days.forEach(d => taken.add(d));
    const name = kdShortName(s.name);
    out.push({ kind: rule.kind, scope: 'stay', name, scopeText: `${name} stay`, date: kdAddDays(s.checkIn, -rule.onsiteBefore), days });
  }
  return out;
}

// The off-site days' entry: per day (dining: each day 60 days ahead) or one date from the trip's first day (Lightning Lane).
function kdOffsiteEntry(rule, days, start) {
  const base = { kind: rule.kind, scope: 'offsite', name: 'Off-site', scopeText: 'Off-site days', days };
  if (rule.offsite === 'tripStart') return { ...base, date: kdAddDays(start, -rule.offsiteBefore) };
  return { ...base, date: kdAddDays(days[0], -rule.offsiteBefore), perDay: days.map(day => ({ day, opens: kdAddDays(day, -rule.offsiteBefore) })) };
}

// Countdown state: a per-day entry counts down to its next day still ahead and is open once the last one has passed.
function kdWithStatus(entry, today) {
  const next = entry.perDay ? entry.perDay.find(p => p.opens >= today) : null;
  const date = next ? next.opens : entry.date;
  const days = kdDaysBetween(today, date);
  return { ...entry, date, daysAway: days, open: days < 0, coverText: kdRange(entry.days[0], entry.days[entry.days.length - 1]) };
}

function kdEntriesFor(rule, ctx) {
  const tripDays = kdDays(ctx.start, ctx.end);
  const taken = new Set();
  const entries = kdStayEntries(rule, kdOnsiteStays(ctx.hotels), tripDays, taken);
  const offsite = tripDays.filter(d => !taken.has(d));
  if (offsite.length) entries.push(kdOffsiteEntry(rule, offsite, ctx.start));
  return entries;
}

/**
 * Every key date for the trip, soonest first: [{ kind, label, scope ('stay' | 'offsite'), name, scopeText, date, hour, time, days,
 * perDay?, coverText, daysAway, open }]. ctx = { start, end, today, hotels: [{ name, checkIn, checkOut, onsite }] }.
 * No dates, a backwards range or a trip that has started: [] (nothing left to book ahead).
 */
function keyDates(ctx) {
  if (!ctx || !ctx.start || !ctx.end || !ctx.today || ctx.start > ctx.end || ctx.today >= ctx.start) return [];
  const order = Object.fromEntries(KD_KINDS.map((k, i) => [k.kind, i]));
  return KD_KINDS.flatMap(rule => kdEntriesFor(rule, ctx).map(e => ({ ...kdWithStatus(e, ctx.today), label: rule.label, hour: rule.hour, time: kdTime(rule.hour) })))
    .sort((a, b) => (a.date === b.date ? order[a.kind] - order[b.kind] : a.date < b.date ? -1 : 1));
}

// ── Text for the three places that show them ──────────────────────────────────
// "From your hotels: Polynesian Village May 18–21, off-site May 22–23." (from the dining entries, which cover every trip day).
function kdSourceText(entries) {
  const parts = entries.filter(e => e.kind === 'dining').map(e => `${e.scope === 'stay' ? e.name : 'off-site'} ${e.coverText}`);
  return parts.length ? `From your hotels: ${parts.join(', ')}.` : '';
}

/** Phone Plan banner: { title, sub } for the next date, or every date open; null when there are none. */
function kdBanner(entries) {
  if (!entries.length) return null;
  const ahead = entries.filter(e => !e.open);
  if (!ahead.length) return { title: 'Dining and Lightning Lane are open', sub: 'Booking open now · see dates' };
  const next = ahead[0];
  const when = next.daysAway === 0 ? `${next.time} today` : `${next.time} · in ${kdCountdown(next.daysAway).toLowerCase()}`;
  const more = ahead.length - 1;
  return { title: `${next.label} opens ${kdDayLabel(next.date)}`, sub: more ? `${when} · ${more} more date${more === 1 ? '' : 's'}` : when };
}

/** Desktop top-bar pill: "Dining opens Mar 19 · 102 days"; null when there are none. */
function kdPillText(entries) {
  if (!entries.length) return null;
  const next = entries.find(e => !e.open);
  if (!next) return 'Booking open now';
  return `${next.label} opens ${next.daysAway === 0 ? `today · ${next.time}` : `${kdShort(next.date)} · ${kdCountdown(next.daysAway)}`}`;
}

// A chip for a later window of the same kind: "May 22–23: Mar 23, 24" (per day) / "May 22–23: May 15" / "May 22–23: open".
function kdChipText(e) {
  if (e.open) return `${e.coverText}: open`;
  return `${e.coverText}: ${e.perDay ? kdDateList(e.perDay.filter(p => p.opens >= e.date).map(p => p.opens)) : kdShort(e.date)}`;
}

// The short form for a tile beside the Lightning Lane pass tiles (about 65px of text on a phone): "Opens" / "Dec 17".
function kdTileText(first) {
  if (first.open) return { label: 'Booking', value: 'Open' };
  return { label: 'Opens', value: first.daysAway === 0 ? 'Today' : kdShort(first.date) };
}

/** A budget editor's badge (kind 'dining' | 'll'): { main, tile: { label, value }, chips }, or null when there are no dates. */
function kdBadge(entries, kind) {
  const mine = entries.filter(e => e.kind === kind);
  if (!mine.length) return null;
  const [first, ...rest] = mine;
  const main = first.open ? 'Booking open now' : `Booking opens ${kdDayLabel(first.date)}, ${first.hour}am · ${kdCountdown(first.daysAway)}`;
  return { main, tile: kdTileText(first), chips: rest.map(kdChipText) };
}

// ── Add to calendar (.ics) ────────────────────────────────────────────────────
const KD_TZ = [
  'BEGIN:VTIMEZONE', 'TZID:America/New_York',
  'BEGIN:DAYLIGHT', 'DTSTART:20070311T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'TZNAME:EDT', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'DTSTART:20071104T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'TZNAME:EST', 'END:STANDARD',
  'END:VTIMEZONE',
];

const kdIcsText = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const kdIcsDate = (iso, hour, min = 0) => `${iso.replace(/-/g, '')}T${String(hour).padStart(2, '0')}${String(min).padStart(2, '0')}00`;

// Reminders on each event: the day before (to plan the picks) and 15 minutes before it opens.
const KD_ALARMS = [['-P1D', 'tomorrow'], ['-PT15M', 'in 15 minutes']];
const kdAlarms = rule => KD_ALARMS.flatMap(([trigger, when]) => [
  'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${kdIcsText(`${rule.title} ${when}`)}`, `TRIGGER:${trigger}`, 'END:VALARM',
]);

function kdEvent(rule, opens, what, uid, stamp) {
  return [
    'BEGIN:VEVENT', `UID:${uid}@disney-trip-planner`, `DTSTAMP:${stamp}`,
    `DTSTART;TZID=America/New_York:${kdIcsDate(opens, rule.hour)}`, `DTEND;TZID=America/New_York:${kdIcsDate(opens, rule.hour, 30)}`,
    `SUMMARY:${kdIcsText(rule.title)}`, `DESCRIPTION:${kdIcsText(`${what}. Book in My Disney Experience. Disney can change these windows.`)}`,
    ...kdAlarms(rule),
    'END:VEVENT',
  ];
}

/**
 * The .ics file for one entry: { filename, text }. A per-day entry gets one event per day still ahead. stamp = now in UTC,
 * "YYYYMMDDTHHMMSSZ" (passed in so the output is testable).
 */
function kdIcs(entry, stamp) {
  const rule = KD_KINDS.find(k => k.kind === entry.kind);
  const events = entry.perDay
    ? entry.perDay.filter(p => p.opens >= entry.date).flatMap(p => kdEvent(rule, p.opens, `${rule.label} for ${kdDayLabel(p.day)} (off-site)`, `${entry.kind}-${p.day}`, stamp))
    : kdEvent(rule, entry.date, `${rule.label} for ${entry.scopeText}, ${entry.coverText}`, `${entry.kind}-${entry.days[0]}-${entry.scope}`, stamp);
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Disney Trip Planner//Key dates//EN', 'CALSCALE:GREGORIAN', ...KD_TZ, ...events, 'END:VCALENDAR'].join('\r\n');
  return { filename: `${entry.kind === 'll' ? 'lightning-lane' : 'dining'}-opens-${entry.date}.ics`, text: `${text}\r\n` };
}

if (typeof module !== 'undefined') {
  module.exports = { KD_KINDS, keyDates, kdBanner, kdPillText, kdBadge, kdSourceText, kdIcs, kdRange, kdDateList, kdCountdown, kdDayLabel, kdShort, kdShortName, kdAddDays };
}
