/**
 * Manual Lightning Lane return times (the Itinerary's "Return time" sheet). Pure (no DOM, no fetch, no timers of its own), so it is
 * Node-testable: tests/ll-times-model.test.js. The sheet's markup is ll-times-render.js; the DOM side is ll-times.js.
 * See docs/dev/redesign.md "Itinerary".
 *
 * Saved state `llTimes`: [{ date: 'YYYY-MM-DD', park, ride, pass: 'multi' | 'single', time: 'HH:MM' }], one per date + park + ride. A time whose
 * pick was later removed stays in the list (picking the ride again brings it back) but the Itinerary does not show it.
 */

const LLT_STEP = 5;          // minutes per slider step
const LLT_WINDOW = 60;       // a return window is one hour from its start
const LLT_LAST_MIN = 23 * 60 + 55; // 'HH:MM' cannot say later than this
const LLT_DATE = /^\d{4}-\d{2}-\d{2}$/;
const LLT_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const lltKey = e => `${e.date}|${e.park}|${e.ride}`;

const lltText = v => (typeof v === 'string' ? v.trim() : '');
const lltValidParts = e => LLT_DATE.test(e.date) && LLT_TIME.test(e.time) && (e.pass === 'multi' || e.pass === 'single');

// One entry as saved, or null when any part is wrong (shape, date, time, pass, blank park or ride name).
function lltClean(e) {
  if (!e || typeof e !== 'object' || !lltValidParts(e)) return null;
  const park = lltText(e.park);
  const ride = lltText(e.ride);
  return park && ride ? { date: e.date, park, ride, pass: e.pass, time: e.time } : null;
}

// Loaded entries -> a clean list: invalid ones dropped, one entry per date + park + ride (the last wins).
function lltNormalize(list) {
  if (!Array.isArray(list)) return [];
  const byKey = new Map();
  for (const e of list) {
    const entry = lltClean(e);
    if (entry) byKey.set(lltKey(entry), entry);
  }
  return [...byKey.values()];
}

const lltFind = (list, date, park, ride) => (list || []).find(e => e.date === date && e.park === park && e.ride === ride) || null;

// A new list with this entry added or its time replaced (never mutates). An invalid entry leaves the list as it is.
function lltSet(list, entry) {
  const clean = lltClean(entry);
  if (!clean) return list;
  return [...list.filter(e => lltKey(e) !== lltKey(clean)), clean];
}

// A new list without that ride's time.
function lltClear(list, date, park, ride) {
  return list.filter(e => !(e.date === date && e.park === park && e.ride === ride));
}

// 'HH:MM' <-> minutes after midnight; the clock text "2:35 PM".
const lltToMin = time => (LLT_TIME.test(time) ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : null);
const lltToTime = min => {
  const m = Math.max(0, Math.min(LLT_LAST_MIN, Math.round(min)));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
function lltClock(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
// "2:35 – 3:35 PM" when both ends share AM / PM, else "11:30 AM – 12:30 PM".
function lltWindow(min) {
  const a = lltClock(min);
  const b = lltClock(min + LLT_WINDOW);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} – ${b}` : `${a} – ${b}`;
}

// The park's clock times in an ISO string ('…T09:00:00-05:00', the park's own time) -> minutes, or null.
function lltIsoMin(iso) {
  const m = /T(\d{2}):(\d{2})/.exec(iso || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * The slider's range for a day at a park: open (Early Entry's opening when the day shows Early Entry) to close, in whole 5 minutes; close past
 * midnight stops at 11:55 PM. Falls back to 9 AM - 10 PM when the schedule has no times. rec: the planner data record for the park and date.
 */
function lltBounds(rec, earlyEntry) {
  const open = lltOpenMin(rec, earlyEntry);
  const close = lltIsoMin(rec?.closeTime) ?? 22 * 60;
  const min = Math.ceil(open / LLT_STEP) * LLT_STEP;
  const last = close > open ? close : LLT_LAST_MIN;
  return { min, max: Math.min(Math.max(Math.floor(last / LLT_STEP) * LLT_STEP, min), LLT_LAST_MIN) };
}

// When the day opens for guests: Early Entry's start when the day shows it, else the park's opening; 9 AM with neither.
function lltOpenMin(rec, earlyEntry) {
  const early = earlyEntry ? (rec?.specialEvents || []).find(e => e.description === 'Early Entry') : null;
  return lltIsoMin(early?.openTime) ?? lltIsoMin(rec?.openTime) ?? 9 * 60;
}

// Where the slider starts for a ride with no time: an hour after the park opens, in whole 5 minutes, inside the range.
function lltDefaultMin(bounds) {
  return Math.min(bounds.max, Math.max(bounds.min, Math.round((bounds.min + 60) / LLT_STEP) * LLT_STEP));
}

const lltClamp = (min, bounds) => Math.min(bounds.max, Math.max(bounds.min, Math.round(min / LLT_STEP) * LLT_STEP));

// Labels under the slider: whole hours inside the range, thinned to at most `most`. [{ min, text: '9 AM', pct }]
function lltTicks(bounds, most = 5) {
  const hours = [];
  for (let h = Math.ceil(bounds.min / 60); h * 60 <= bounds.max; h++) hours.push(h);
  const keep = hours.length > most ? hours.filter((h, i) => i % Math.ceil(hours.length / most) === 0) : hours;
  const span = bounds.max - bounds.min || 1;
  return keep.map(h => ({ min: h * 60, text: `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`, pct: Math.round(((h * 60 - bounds.min) / span) * 100) }));
}

/**
 * The live-queue response of themeparks.wiki (GET /entity/<park>/live) -> the names of the attractions that have a Lightning Lane return time
 * (a RETURN_TIME queue), sorted and unique. null when the response is not the expected shape (the caller then asks for a typed name).
 */
function lltParseReturnRides(json) {
  if (!json || typeof json !== 'object' || !Array.isArray(json.liveData)) return null;
  const names = json.liveData
    .filter(e => e && typeof e === 'object' && typeof e.name === 'string' && e.name.trim() && (!e.entityType || e.entityType === 'ATTRACTION')
      && e.queue && typeof e.queue === 'object' && e.queue.RETURN_TIME && typeof e.queue.RETURN_TIME === 'object')
    .map(e => e.name.trim());
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

/**
 * The rides the sheet's select offers for one day at one park: the Single Pass picks (riders > 0), then, with the park's Multi Pass picked,
 * the live return-time rides not already listed; then the Multi Pass rides a saved time is on that the list lacks (a typed name, or a ride that dropped
 * off the live list). `saved`: the day's and park's entries from llTimes. live: an array of names, null
 * (the fetch failed or found none: a typed name replaces the Multi Pass list) or undefined (still loading).
 * Returns { options: [{ name, pass }], typed (ask for a ride name), loading }.
 */
function lltRideOptions(agendaPark, live, saved = []) {
  const options = lltSingleOptions(agendaPark);
  const multi = Boolean(agendaPark?.multi?.included);
  for (const name of multi ? lltMultiNames(live, saved) : []) {
    if (!options.some(o => o.name === name)) options.push({ name, pass: 'multi' });
  }
  return { options, typed: multi && lltListFailed(live), loading: multi && live === undefined };
}

const lltSingleOptions = park => (park?.singles || []).filter(s => s.riders > 0).map(s => ({ name: s.name, pass: 'single' }));
// The ride list came back unusable (failed, wrong shape or empty); still-loading (undefined) is not a failure.
const lltListFailed = live => live !== undefined && !(Array.isArray(live) && live.length);

// The live list, then the Multi Pass rides a saved time is on.
const lltMultiNames = (live, saved) => [...(Array.isArray(live) ? live : []), ...saved.filter(t => t.pass === 'multi').map(t => t.ride)];

/**
 * Save scheduling for the sheet's autosave, with the timer and the save injected so it is testable. touch() on every change: one save runs
 * `delay` ms after the last one. flush() when the sheet closes: a pending save runs now. A save that finds one already in flight (isBusy) is
 * tried again after `retry` ms, never dropped. canSave() false (not signed in): the change stays an unsaved edit and nothing is scheduled.
 * save() resolves true / false; onStatus gets 'saving', 'saved', 'failed' or 'offline'.
 */
function lltCreateAutosave({ save, canSave, isBusy, onStatus = () => {}, delay = 2000, retry = 1000, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let pending = false;
  let timer = null;
  const arm = ms => { clearTimer(timer); timer = setTimer(run, ms); };
  async function run() {
    timer = null;
    if (!pending) return;
    if (!canSave()) { pending = false; onStatus('offline'); return; }
    if (isBusy()) { arm(retry); return; }
    pending = false;
    onStatus('saving');
    const ok = await save();
    onStatus(ok ? 'saved' : 'failed');
  }
  return {
    touch() { pending = true; if (canSave()) arm(delay); else onStatus('offline'); },
    flush() { if (!pending) return Promise.resolve(); clearTimer(timer); timer = null; return run(); },
    isPending: () => pending,
  };
}

if (typeof module !== 'undefined') {
  module.exports = {
    lltKey, lltNormalize, lltFind, lltSet, lltClear, lltToMin, lltToTime, lltClock, lltWindow, lltBounds, lltDefaultMin, lltClamp, lltTicks,
    lltParseReturnRides, lltRideOptions, lltCreateAutosave, LLT_STEP, LLT_WINDOW,
  };
}
