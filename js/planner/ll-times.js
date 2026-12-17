/**
 * The Itinerary's "Return time" sheet (DOM side): tap a Lightning Lane row, pick the ride, drag the time. One dialog element for both layouts
 * (static in index.html, no ids): css/itinerary.css makes it a bottom sheet under 1000px and a centred dialog at 1000px and wider.
 * Rules and the autosave scheduler: ll-times-model.js; markup: ll-times-render.js. See docs/dev/redesign.md "Itinerary".
 * Every change updates `llTimes` (saved in the trip), marks it unsaved, redraws the Itinerary and schedules the whole-trip save (lltSaver).
 * Focus: into the title on open, Tab trapped (dialog-focus.js), Escape / the close button / the backdrop close, focus returns to the row.
 * Loaded before phone.js (whose first render calls renderItinerary, which reads `llTimes`); it reads other files' names only when called.
 */

let llTimes = []; // the saved return times (lltNormalize'd); getAppState writes them, applyAppState reads them
let lltView = null; // while the sheet is open: { date, park, ride, pass, typedMode, typedName, min (null: not moved yet), live, status, opener }

const LLT_FETCH_MS = 8000;
const lltLive = new Map(); // park name -> the Multi Pass rides from the live API (successful loads only, kept for the session)
const lltPending = new Map(); // park name -> the fetch in flight

const lltEl = () => document.querySelector('.lt');
const lltBackdrop = () => document.querySelector('.lt-backdrop');

const lltSaver = lltCreateAutosave({
  save: () => saveToSheet(), // sheets-data.js: the whole trip
  canSave: () => signedIn && Boolean(currentSpreadsheetId) && Boolean(currentSheetName),
  isBusy: () => saveInFlight,
  onStatus: kind => { if (lltView) { lltView.status = kind; lltSyncStatus(); } },
});

// ── Data for the open sheet ──
function lltDayPark(date, park) {
  const day = lastPlannerData ? agendaDays(lastPlannerData).days.find(d => d.date === date) : null;
  return { agendaPark: day?.parks.find(p => p.name === park) || null, rec: lastPlannerData?.[date]?.[park] || null };
}

function lltSavedHere() {
  return llTimes.filter(t => t.date === lltView.date && t.park === lltView.park);
}

// The ride the sheet is on: the one it was opened for, else the first one offered, else a typed name.
function lltPickRide(options, typed) {
  const v = lltView;
  if (v.typedMode || options.some(o => o.name === v.ride)) return;
  if (options.length) { v.ride = options[0].name; v.pass = options[0].pass; } else if (typed) { v.typedMode = true; v.ride = ''; v.pass = 'multi'; }
}

// Everything the markup and the controls need, from lltView and the saved times.
function lltCompute() {
  const v = lltView;
  const { agendaPark, rec } = lltDayPark(v.date, v.park);
  const { options, typed, loading } = lltRideOptions(agendaPark, v.live, lltSavedHere());
  lltPickRide(options, typed);
  const entry = lltFind(llTimes, v.date, v.park, v.ride);
  const entryMin = entry ? lltToMin(entry.time) : null;
  const base = lltBounds(rec, Boolean(agendaPark?.earlyEntry));
  const bounds = entryMin == null ? base : { min: Math.min(base.min, Math.floor(entryMin / 5) * 5), max: Math.max(base.max, Math.ceil(entryMin / 5) * 5) };
  const min = entryMin ?? v.min ?? lltDefaultMin(bounds);
  const selected = v.typedMode ? -1 : options.findIndex(o => o.name === v.ride);
  return {
    sub: `${itinDayHeading(v.date)} · ${v.park}`, options, selected, typed, typedName: v.ride, loading, canSet: Boolean(v.ride), hasTime: Boolean(entry),
    bounds: { ...bounds, value: min }, ticks: lltTicks(bounds), readout: lltClock(min), until: lltClock(min + LLT_WINDOW), status: v.status, min,
  };
}

// ── Painting ──
function lltPaint() {
  const el = lltEl();
  const focused = document.activeElement?.dataset?.field;
  const view = lltCompute();
  el.innerHTML = lltSheetHtml(view);
  el.setAttribute('aria-label', `Return time, ${view.sub}`);
  if (focused) el.querySelector(`[data-field="${focused}"]`)?.focus();
}

// The parts that change while the slider moves, in place (a repaint would drop the thumb being dragged).
function lltSyncReadout(min) {
  const el = lltEl();
  el.querySelector('[data-field="readout"]').textContent = lltClock(min);
  el.querySelector('[data-field="until"]').textContent = `Return until ${lltClock(min + LLT_WINDOW)}`;
  el.querySelector('[data-field="time"]').setAttribute('aria-valuetext', lltClock(min));
}

function lltSyncStatus() {
  const el = lltEl();
  if (!lltView || !el || el.hidden) return;
  const hasTime = Boolean(lltFind(llTimes, lltView.date, lltView.park, lltView.ride));
  el.querySelector('[data-field="status"]').textContent = lltStatusText(lltView.status, hasTime);
  el.querySelector('[data-act="clear"]').disabled = !hasTime;
}

function lltSync() {
  const view = lltCompute();
  const range = lltEl().querySelector('[data-field="time"]');
  range.value = String(view.min);
  for (const ctl of lltEl().querySelectorAll('[data-field="time"], [data-act="earlier"], [data-act="later"]')) ctl.disabled = !view.canSet;
  lltSyncReadout(view.min);
  lltSyncStatus();
}

// ── Changing a time ──
// Every change: save it in the trip, mark the trip unsaved, redraw the Itinerary behind the sheet, and (re)start the autosave timer.
function lltChanged() {
  lltView.status = '';
  markDirty();
  renderItinerary();
  lltSaver.touch();
  lltSync();
}

function lltCommit(min) {
  const v = lltView;
  if (!v.ride) return;
  v.min = min;
  llTimes = lltSet(llTimes, { date: v.date, park: v.park, ride: v.ride, pass: v.pass, time: lltToTime(min) });
  lltChanged();
}

function lltNudge(delta) {
  const view = lltCompute();
  lltCommit(lltClamp(view.min + delta, view.bounds));
}

function lltClearTime() {
  const v = lltView;
  if (!lltFind(llTimes, v.date, v.park, v.ride)) return;
  llTimes = lltClear(llTimes, v.date, v.park, v.ride);
  v.min = null;
  lltChanged();
}

function lltRideChanged(select) {
  const v = lltView;
  const { options } = lltCompute();
  v.min = null;
  v.status = '';
  if (select.value === LLT_TYPED) { v.typedMode = true; v.ride = ''; v.pass = 'multi'; } else {
    const o = options[Number(select.value)];
    if (!o) return;
    v.typedMode = false; v.ride = o.name; v.pass = o.pass;
  }
  lltPaint();
  if (v.typedMode) lltEl().querySelector('[data-field="typed"]')?.focus();
}

function lltTypedChanged(input) {
  lltView.ride = input.value.trim();
  lltView.pass = 'multi';
  lltView.min = null;
  lltSync();
}

// ── The Multi Pass ride list (live queue data, lazily, once per park per session) ──
async function lltFetchRides(parkName) {
  const park = PARKS.find(p => p.name === parkName);
  if (!park) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LLT_FETCH_MS);
  try {
    const res = await fetch(`${BASE}/entity/${park.id}/live`, { signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const names = lltParseReturnRides(await res.json());
    if (!names) console.warn('return times: unexpected live-data response for', parkName);
    return names;
  } catch (err) {
    console.warn('return times: could not load the Multi Pass rides for', parkName, err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function lltLoadRides(parkName) {
  if (lltLive.has(parkName)) return;
  if (!lltPending.has(parkName)) {
    lltPending.set(parkName, lltFetchRides(parkName).then(names => {
      lltPending.delete(parkName);
      if (names && names.length) lltLive.set(parkName, names);
      return names;
    }));
  }
  lltPending.get(parkName).then(names => {
    if (!lltView || lltView.park !== parkName || lltEl().hidden) return;
    lltView.live = names;
    lltPaint();
  });
}

// ── Open / close ──
function lltOpenerButton(o) {
  const all = [...document.querySelectorAll('.phone-itin [data-act="ll-time"], .dk-itin [data-act="ll-time"]')].filter(b => b.offsetParent !== null);
  const here = all.filter(b => b.dataset.date === o.date && b.dataset.park === o.park);
  return here.find(b => b.dataset.ride === o.ride) || here[0] || null;
}

function openLlTime(btn) {
  const el = lltEl();
  if (!el || !lastPlannerData) return;
  const d = btn.dataset;
  const opener = { date: d.date, park: d.park, ride: d.ride };
  lltView = { ...opener, pass: d.pass || '', typedMode: false, min: null, live: lltLive.get(d.park), status: '', opener };
  el.hidden = false;
  lltBackdrop().hidden = false;
  document.body.classList.add('lt-open');
  lltPaint();
  el.querySelector('.lt-title').focus();
  if (lltDayPark(d.date, d.park).agendaPark?.multi?.included && lltView.live === undefined) lltLoadRides(d.park);
}

function closeLlTime() {
  const el = lltEl();
  if (!el || el.hidden || !lltView) return;
  const opener = lltView.opener;
  el.hidden = true;
  lltBackdrop().hidden = true;
  document.body.classList.remove('lt-open');
  lltView = null;
  lltSaver.flush(); // a save still waiting for its timer goes now
  lltOpenerButton(opener)?.focus();
}

// ── Events ──
const LLT_CLICKS = { close: closeLlTime, earlier: () => lltNudge(-LLT_STEP), later: () => lltNudge(LLT_STEP), clear: lltClearTime };

function onLltClick(e) {
  const btn = e.target.closest('[data-act]');
  if (btn && !btn.disabled) LLT_CLICKS[btn.dataset.act]?.();
}

function onLltInput(e) {
  const field = e.target.dataset?.field;
  if (field === 'time') { lltView.min = Number(e.target.value); lltSyncReadout(lltView.min); } else if (field === 'typed') lltTypedChanged(e.target);
}

function onLltChange(e) {
  const field = e.target.dataset?.field;
  if (field === 'time') lltCommit(Number(e.target.value));
  else if (field === 'ride') lltRideChanged(e.target);
}

function onLltKeydown(e) {
  if (e.key === 'Escape') { closeLlTime(); e.stopPropagation(); } else if (e.key === 'Tab') trapDialogTab(e, lltEl(), lltEl().querySelector('.lt-title'));
}

function wireLlTimes() {
  const el = lltEl();
  if (!el) return;
  el.addEventListener('click', onLltClick);
  el.addEventListener('input', onLltInput);
  el.addEventListener('change', onLltChange);
  el.addEventListener('keydown', onLltKeydown);
  lltBackdrop().addEventListener('click', closeLlTime);
  // Crossing the breakpoint swaps sheet and dialog: close it properly so scroll lock and focus are released.
  window.matchMedia(PHONE_QUERY).addEventListener('change', closeLlTime);
}

document.addEventListener('DOMContentLoaded', wireLlTimes); // PHONE_QUERY is defined in phone.js, which loads after this file
