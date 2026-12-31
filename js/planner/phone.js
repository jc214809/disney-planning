/**
 * Phone layout (viewport under 1000px): the Plan agenda, the summary card, the bottom tab bar and the tab switching.
 * See docs/dev/redesign.md. The agenda renders from the same data as the desktop grid (renderPlanner calls renderPhoneAgenda
 * with it) and reads/writes the same pick maps (llspRiders / llmpIncluded) through setLlspRiders / setLlmpIncluded in
 * budget-events.js, so a pick made here is what getAppState() saves and what the budget totals use.
 * The markup is static in index.html (no ids, so the desktop page's per-id dumps do not change); css/phone.css shows it.
 */

const PHONE_QUERY = '(max-width: 999px)';
// The summary card scrolls up with the page; it becomes the one-line bar once it has scrolled this far, which is where its box sticks
// (--ph-summary-h less --ph-collapsed-h and --ph-bar-gap in css/phone.css, less a little for fractional scroll positions).
const COLLAPSE_AT = 66;

let phoneCosts = null;                // last computeCosts result, passed in by recalcTotals
let summaryCollapsed = false;
let phoneSelected = '';               // the day shown ('YYYY-MM-DD'), kept across reloads and picks while it is still a trip day
let phoneDates = [];                  // the loaded trip's days, for the strip's arrows
const phonePark = new Map();          // date -> the park shown on that day (kept, so a pick never switches parks)

const phoneEl = selector => document.querySelector(selector);

function agendaContext() {
  return {
    eventsFor: getEventsForDate, riders: llspRiders, included: llmpIncluded, premierIncluded: llppIncluded, travelers: payingGuests(budget), guests: budget.guests, extras: budget.extras,
    tierOnDate: hotelTierOnDate, showPremier: showPremierPass, parks: activeParkFilters, fmtTime: formatTime,
    arriveAt: budget.arriveAt, departAt: budget.departAt, today: localDate(new Date()), failed: phoneLoad.failed, lastSeen: phoneLoad.lastSeen,
  };
}

// Rebuilds the agenda from the loaded planner data (null: nothing loaded yet) and refreshes the summary card.
function renderPhoneAgenda(data = lastPlannerData) {
  const el = phoneEl('.phone-agenda');
  if (!el) return;
  if (phoneLoad.status === 'loading') el.setAttribute('aria-busy', 'true');
  else el.removeAttribute('aria-busy');
  if (phoneLoad.status === 'loading') el.innerHTML = loadingHtml();
  else if (phoneLoad.status === 'error') el.innerHTML = phoneNoticesHtml(false);
  else {
    const stripScroll = el.querySelector('.ph-strip-days')?.scrollLeft ?? 0;
    el.innerHTML = phoneNoticesHtml(Boolean(data)) + agendaBodyHtml(data);
    revealSelectedDay(el, stripScroll);
  }
  renderPhoneSummary();
  renderItinerary(); // itinerary.js: the Itinerary tab / desktop view follows every load and loading state
}

// The strip was re-created: put it back where it was, then scroll just enough to show the selected day.
function revealSelectedDay(root, scrollLeft) {
  const strip = root.querySelector('.ph-strip-days');
  const pill = strip?.querySelector('[aria-pressed="true"]');
  if (!pill) return;
  strip.scrollLeft = scrollLeft;
  const left = pill.offsetLeft;
  const right = left + pill.offsetWidth;
  if (left < strip.scrollLeft) strip.scrollLeft = left;
  else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth;
}

// The trip's days for both layouts, with the events on every trip day taken out of each day (tripWide.events: shown once instead).
function agendaDays(data) {
  const base = agendaContext();
  const tripWide = tripWideEvents(Object.keys(data).sort(), base.eventsFor);
  const ctx = { ...base, eventsFor: tripWide.eventsFor };
  return { days: buildAgenda(data, ctx), tripWide, ctx };
}

// The days (or the empty state) for the loaded data; null: nothing loaded yet.
function agendaBodyHtml(data) {
  if (!data) return emptyAgendaHtml();
  const { days, tripWide, ctx } = agendaDays(data);
  if (!days.length) return noDataHtml();
  phoneDates = days.map(d => d.date);
  phoneSelected = keepSelectedDate(phoneDates, phoneSelected, ctx.today); // desk-model.js (loads after this file; only reached once a trip has loaded)
  const day = days.find(d => d.date === phoneSelected);
  const park = keepParkName(day, phonePark.get(phoneSelected));
  phonePark.set(phoneSelected, park);
  return tripWideHtml(tripWide.events) + agendaHtml(days, { ...ctx, selected: phoneSelected, park, strip: phoneStrip(days, phoneSelected) });
}

// ── Summary card ──────────────────────────────────────────────────────────────
function summaryText(root, name, text) {
  const el = root.querySelector(`.ps-${name}`);
  if (el) el.textContent = text;
}

// Countdown and "dates · guests" line; before a trip is loaded the card says so instead of counting down the default dates.
function summaryWhen() {
  if (lastPlannerData === null && phoneLoad.status !== 'loading') return { count: { number: '', label: 'No trip loaded', short: '' }, meta: 'Sign in to load a trip' };
  const start = document.getElementById('start-date').value;
  const end = document.getElementById('end-date').value;
  const guests = `${budget.travelers} guest${budget.travelers === 1 ? '' : 's'}`;
  return { count: countdownInfo(start, end, localDate(new Date())), meta: `${formatTripRange(start, end)} · ${guests}` };
}

// The text for each `.ps-*` element. While the schedule loads the saved trip's name, dates and totals are already here; the slot says so.
function summaryTexts() {
  const { count, meta } = summaryWhen();
  const total = fmtMoney(phoneCosts?.total ?? 0);
  return {
    slot: phoneLoad.status === 'loading' ? 'Loading…' : '',
    name: document.getElementById('trip-name-text')?.textContent.trim() || 'Your trip',
    number: count.number, label: count.label, short: count.short, meta,
    total, 'total-short': total, 'per-person': `${fmtMoney(phoneCosts?.perPerson ?? 0)} / person`,
  };
}

function renderPhoneSummary(costs) {
  if (costs) phoneCosts = costs;
  const root = phoneEl('.phone-summary');
  if (!root) return;
  for (const [name, text] of Object.entries(summaryTexts())) summaryText(root, name, text);
  phoneEl('.ps-number')?.classList.toggle('is-word', /[a-z]/i.test(summaryWhen().count.number)); // "Day 1", "Done": smaller than "19", so it stays on one line
  renderKeyDates(); // the Key dates banner under the card (key-dates.js)
}

function updateSummaryCollapse() {
  const next = window.scrollY >= COLLAPSE_AT;
  if (next === summaryCollapsed) return;
  summaryCollapsed = next;
  phoneEl('.phone-summary')?.classList.toggle('is-collapsed', next);
}

// ── Tabs ──────────────────────────────────────────────────────────────────────
const phoneMode = () => window.matchMedia(PHONE_QUERY).matches;

// Plan: the agenda. Itinerary: the trip's timeline (itinerary.js). Budget: the phone Budget screens (phone-budget.js). Trips: the Trips tab.
function setPhoneTab(tab) {
  document.body.dataset.phoneTab = tab;
  for (const btn of document.querySelectorAll('.phone-tab')) {
    if (btn.dataset.tab === tab) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
  if (tab === 'budget') showPhoneBudget(); // js/budget/phone-budget.js
  else closeBudgetPanel();
  renderItinerary(); // itinerary.js: paints only when the Itinerary tab is the one shown
  window.scrollTo(0, 0);
  if (tab === 'itinerary') revealItineraryToday(); // itinerary.js: during the trip, today's card
  updateSummaryCollapse();
}

// ── Picks ─────────────────────────────────────────────────────────────────────
// After a pick: rebuild the desktop grid and the agenda from the maps (renderPlanner renders both and recalculates totals); after a day or
// park change only the agenda. Then put focus back on the control the user was on: it was re-created, and a stepper end or a strip arrow may
// now be disabled (a stepper falls back to its other button, an arrow to the selected day).
function rerenderKeepingFocus(agenda, pick = true) {
  const a = document.activeElement;
  const was = agenda.contains(a) && a.dataset.act ? { ...a.dataset } : null;
  if (pick) renderPlanner(lastPlannerData);
  else renderPhoneAgenda();
  if (!was) return;
  const same = [...agenda.querySelectorAll(`[data-act="${was.act}"]`)]
    .filter(el => !el.disabled && el.dataset.key === was.key && el.dataset.date === was.date && el.dataset.name === was.name);
  const target = same.find(el => el.dataset.delta === was.delta && el.dataset.dir === was.dir) || (was.delta ? same[0] : null);
  (target || agenda.querySelector('.ph-sday[aria-pressed="true"]'))?.focus();
}

// The strip (a day, or an arrow one day either way) and the park tabs only change what is shown, never a pick.
function showPhoneDay(date, agenda) {
  phoneSelected = date;
  rerenderKeepingFocus(agenda, false);
}

function showPhonePark(btn, agenda) {
  phonePark.set(btn.dataset.date, btn.dataset.name);
  rerenderKeepingFocus(agenda, false);
}

function onRidersClick(btn) {
  const max = payingGuests(budget);
  const next = (llspRiders.get(btn.dataset.key) ?? 0) + Number(btn.dataset.delta);
  setLlspRiders(btn.dataset.key, Math.min(max, Math.max(0, next)));
}

function ridersClick(btn, agenda) {
  onRidersClick(btn);
  rerenderKeepingFocus(agenda);
}

// "Add to budget" / "Remove" on a ticketed event (step 10): the click writes through the extras setters (budget-setters.js), which re-render Plan, so
// focus moves to the control that took the used one's place (`nextAct`, found by the event's date and name).
function focusEventControl(root, nextAct, date, name) {
  [...root.querySelectorAll(`[data-act="${nextAct}"]`)].find(el => el.dataset.date === date && el.dataset.name === name)?.focus();
}

const eventClick = (write, nextAct) => (btn, root) => {
  write(btn);
  focusEventControl(root, nextAct, btn.dataset.date, btn.dataset.name);
};

// What each data-act button in the agenda does. retry-load / retry-events: the error banner and the events note (phone-load.js).
const AGENDA_CLICKS = {
  'goto-trips': () => setPhoneTab('trips'),
  'retry-load': () => load(),
  'retry-events': () => retryEvents(),
  day: (btn, root) => showPhoneDay(btn.dataset.date, root),
  'step-day': (btn, root) => showPhoneDay(adjacentDate(phoneDates, phoneSelected, Number(btn.dataset.dir)), root), // desk-model.js
  park: showPhonePark,
  riders: ridersClick,
  compare: btn => openPriceCompare(btn), // price-compare.js: the price-by-day sheet
  'extra-add': eventClick(btn => addEventExtra(btn.dataset.date, btn.dataset.name), 'extra-open'), // the row's pill becomes "In budget"
  'extra-remove': eventClick(btn => removeExtra(Number(btn.dataset.id)), 'extra-add'),
  'extra-open': btn => openExtrasEditor(btn), // phone-budget.js: the Events & extras editor
};

function onAgendaClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.disabled) return;
  AGENDA_CLICKS[btn.dataset.act]?.(btn, e.currentTarget);
}

function onAgendaChange(e) {
  const box = e.target.closest('[data-act="multi"], [data-act="premier"]');
  if (!box) return;
  (box.dataset.act === 'premier' ? setLlppIncluded : setLlmpIncluded)(box.dataset.key, box.dataset.date, box.checked);
  rerenderKeepingFocus(e.currentTarget);
}

// ── Wiring ────────────────────────────────────────────────────────────────────
function wirePhone() {
  const agenda = phoneEl('.phone-agenda');
  if (!agenda) return;
  agenda.addEventListener('click', onAgendaClick);
  agenda.addEventListener('change', onAgendaChange);
  for (const btn of document.querySelectorAll('.phone-tab')) btn.addEventListener('click', () => setPhoneTab(btn.dataset.tab));
  phoneEl('.ps-trip')?.addEventListener('click', () => openTripSettings()); // js/planner/phone-settings.js
  window.addEventListener('scroll', updateSummaryCollapse, { passive: true });
  // The old budget panel's close button still returns to Plan; Escape on the Budget tab is handled by phone-budget.js.
  document.getElementById('budget-toggle-btn').addEventListener('click', () => { if (phoneMode()) setPhoneTab('plan'); });
  // Crossing the breakpoint: rebuild both layouts from the pick maps, so neither shows picks made in the other.
  window.matchMedia(PHONE_QUERY).addEventListener('change', () => { if (lastPlannerData) renderPlanner(lastPlannerData); });
  renderPhoneAgenda();
}

wirePhone();
