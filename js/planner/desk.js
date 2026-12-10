/**
 * Desktop Layout 2 (viewport 1000px and wider): the top bar, the week strip, the selected day's four park panels and the budget
 * column. See docs/dev/redesign.md. It renders from the same data as the phone agenda (renderPlanner calls renderDesktop right next to
 * renderPhoneAgenda, and agendaContext() / buildAgenda are the phone's), reads the same pick maps and writes picks through
 * setLlspRiders / setLlmpIncluded in budget-events.js, so a pick made here is what getAppState() saves and what the totals use.
 * recalcTotals() calls renderDeskBudget(costs), so the budget column's total is the cost bar's total. The markup is static in
 * index.html (no ids, so the per-id dumps are unchanged); css/desk.css shows it at 1000px and wider only.
 * The legacy #planner grid is still rendered (hidden by CSS on desktop) because the other layout and the harness read its controls.
 */

let deskSelected = '';   // the selected day ('YYYY-MM-DD'), kept across reloads while it is still a trip day
let deskOffset = 0;      // index of the first visible day card
let deskCosts = null;    // last computeCosts result, passed in by recalcTotals

const deskEl = selector => document.querySelector(selector);

// ── Top bar ───────────────────────────────────────────────────────────────────
// The countdown beside the trip name: a big number beside a stack of its label and the trip dates ("34 days to go", "Dec 22 – 26"; "Day 2 of 7"; "Trip complete" once it is over).
function renderDeskCount(el, start, end) {
  const c = countdownInfo(start, end, localDate(new Date()));
  el.replaceChildren();
  if (c.number === 'Done') { el.textContent = c.label; return; }
  const num = document.createElement('b');
  num.textContent = c.number;
  const label = document.createElement('span');
  label.textContent = c.label;
  const dates = document.createElement('span');
  dates.className = 'dk-bar-dates';
  dates.textContent = formatTripRange(start, end);
  const stack = document.createElement('span');
  stack.className = 'dk-bar-stack';
  stack.append(label, dates);
  el.append(num, stack);
}

function setDeskText(name, text) {
  const el = deskEl(`.desk-bar [data-bar="${name}"]`);
  if (el) el.textContent = text;
}

function renderDeskBar() {
  const loaded = lastPlannerData !== null;
  const start = document.getElementById('start-date').value;
  const end = document.getElementById('end-date').value;
  const texts = {
    name: document.getElementById('trip-name-text')?.textContent.trim() || 'Your trip',
    dates: loaded ? formatTripRange(start, end) : 'Pick dates',
    guests: `${budget.travelers} guest${budget.travelers === 1 ? '' : 's'}`,
  };
  for (const [name, text] of Object.entries(texts)) setDeskText(name, text);
  const count = deskEl('.desk-bar [data-bar="count"]');
  if (loaded) renderDeskCount(count, start, end);
  else count.replaceChildren();
  renderKeyDates(); // the Key dates pill beside the countdown (key-dates.js)
}

// ── Budget column ─────────────────────────────────────────────────────────────
// Called by recalcTotals with the fresh costs (and by renderDesktop with the last ones).
function renderDeskBudget(costs) {
  if (costs) deskCosts = costs;
  renderDeskBar();
  const el = deskEl('.dk-budget');
  if (!el || !deskCosts) return;
  const days = document.getElementById('start-date').value && document.getElementById('end-date').value ? getParkDays() : 0;
  el.innerHTML = budgetColumnHtml({
    total: deskCosts.total, perPerson: deskCosts.perPerson, travelers: budget.travelers, lines: deskBudgetLines(deskCosts, budget, days),
  });
}

// ── Week strip and day detail ─────────────────────────────────────────────────
// Each ride's price-by-day hint for the selected day ("Fri $15 cheapest"), by ride name.
function deskRideHints(park, date, cheap) {
  return Object.fromEntries(park.singles.map(s => [s.name, rideHint(cheap, park.name, s.name, date)]));
}

function deskDayView(days, idx, cheap) {
  const day = days[idx];
  return {
    header: deskDayHeader(day, days.length), flights: day.flights || [], events: deskDayEvents(day), travelers: payingGuests(budget),
    parks: day.parks.map(park => ({ park, hints: deskRideHints(park, day.date, cheap) })),
    canPrevDay: idx > 0, canNextDay: idx < days.length - 1,
  };
}

function paintDesktop(days, ctx, data) {
  const cheap = cheapestByRide(data);
  const cheapestDate = cheapestLlDay(cheap);
  const dates = days.map(d => d.date);
  deskSelected = keepSelectedDate(dates, deskSelected, ctx.today);
  const idx = dates.indexOf(deskSelected);
  deskOffset = weekOffsetFor(dates.length, idx, deskOffset);
  const cards = days.slice(deskOffset, deskOffset + DESK_WEEK_SIZE).map(d => deskDayCard(d, deskSelected, ctx.today, cheapestDate));
  const paging = dates.length > DESK_WEEK_SIZE ? { canPrev: deskOffset > 0, canNext: deskOffset + DESK_WEEK_SIZE < dates.length } : null;
  deskEl('.dk-week').innerHTML = weekStripHtml(cards, paging);
  deskEl('.dk-day').innerHTML = dayDetailHtml(deskDayView(days, idx, cheap));
}

// Rebuilds the every-day events, week strip, day detail and budget column from the loaded planner data (null: nothing loaded yet).
function renderDesktop(data = lastPlannerData) {
  const week = deskEl('.dk-week');
  if (!week) return;
  const { days, tripWide, ctx } = data ? agendaDays(data) : { days: [], tripWide: { events: [] }, ctx: null }; // phone.js
  deskEl('.dk-trip-wide').innerHTML = days.length ? deskTripWideHtml(tripWide.events) : '';
  if (days.length) {
    paintDesktop(days, ctx, data);
  } else {
    week.innerHTML = '';
    deskEl('.dk-day').innerHTML = data ? deskNoDataHtml() : deskEmptyHtml();
  }
  renderDeskBudget();
}

// ── Interaction ───────────────────────────────────────────────────────────────
// Everything the desktop view re-creates on a click: put focus back on the control that was used (same data-act and key/date/dir).
const focusSignature = el => ({ act: el.dataset.act, key: el.dataset.key, date: el.dataset.date, dir: el.dataset.dir, delta: el.dataset.delta });

function restoreDeskFocus(was) {
  if (!was || !was.act) return;
  const same = [...document.querySelectorAll('.desk [data-act]')].filter(el => !el.disabled
    && el.dataset.act === was.act && el.dataset.key === was.key && el.dataset.date === was.date && el.dataset.dir === was.dir);
  (same.find(el => el.dataset.delta === was.delta) || same[0])?.focus();
}

// A pick rebuilds everything from the maps (renderPlanner: this view, the phone agenda and the hidden grid, then the totals), so no
// layout shows stale picks; moving between days only needs this view.
function rerenderDeskKeepingFocus(was, pick = false) {
  if (pick) renderPlanner(lastPlannerData);
  else renderDesktop();
  restoreDeskFocus(was);
}

function onDeskRiders(btn) {
  const next = (llspRiders.get(btn.dataset.key) ?? 0) + Number(btn.dataset.delta);
  setLlspRiders(btn.dataset.key, Math.min(payingGuests(budget), Math.max(0, next)));
}

function deskDates() {
  return lastPlannerData ? Object.keys(lastPlannerData).sort() : [];
}

function onDeskPage(dir) {
  const dates = deskDates();
  deskOffset = pagedOffset(dates.length, deskOffset, dir);
  deskSelected = dates[deskOffset]; // paging selects the first day on the new page, so the detail follows the strip
}

// "Go to Fri 25" in the price-by-day popover: select that day on the strip and move focus to its heading.
function deskGoToDay(date) {
  deskSelected = date;
  renderDesktop();
  deskEl('.dk-h1')?.focus();
}

const DESK_ACTIONS = {
  'select-day': btn => { deskSelected = btn.dataset.date; },
  day: btn => { deskSelected = adjacentDate(deskDates(), deskSelected, Number(btn.dataset.dir)); },
  page: btn => onDeskPage(Number(btn.dataset.dir)),
  riders: onDeskRiders,
};

// Buttons that open or write something outside the day view: the settings panel, price by day, the budget editor, and a paid event's pill
// ("+ Add" writes it and re-renders Plan, then focus moves to the "In budget" pill that replaced it, which opens Events & extras).
const eventAction = (write, nextAct) => btn => {
  write(btn);
  focusEventControl(deskEl('.desk'), nextAct, btn.dataset.date, btn.dataset.name); // phone.js
};
const DESK_OPENERS = {
  'open-settings': btn => openDeskSettings(btn),
  compare: btn => openPriceCompare(btn), // price-compare.js
  'budget-line': btn => openDeskBudget(btn.dataset.line, btn), // desk-budget.js
  'extra-add': eventAction(btn => addEventExtra(btn.dataset.date, btn.dataset.name), 'extra-open'),
  'extra-open': btn => openExtrasEditor(btn), // phone-budget.js
};

function onDeskClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.disabled) return;
  const act = btn.dataset.act;
  if (DESK_OPENERS[act]) { DESK_OPENERS[act](btn); return; }
  if (!DESK_ACTIONS[act]) return;
  const was = focusSignature(btn);
  DESK_ACTIONS[act](btn);
  rerenderDeskKeepingFocus(was, act === 'riders');
}

function onDeskChange(e) {
  const box = e.target.closest('[data-act="multi"], [data-act="premier"]');
  if (!box) return;
  const was = focusSignature(box);
  (box.dataset.act === 'premier' ? setLlppIncluded : setLlmpIncluded)(box.dataset.key, box.dataset.date, box.checked);
  rerenderDeskKeepingFocus(was, true);
}

function wireDesktop() {
  const desk = deskEl('.desk');
  if (!desk) return;
  desk.addEventListener('click', onDeskClick);
  desk.addEventListener('change', onDeskChange);
  deskEl('.desk-bar').addEventListener('click', onDeskClick);
  renderDesktop();
}

wireDesktop();
