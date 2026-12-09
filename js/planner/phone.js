/**
 * Phone layout (viewport under 1000px): the Plan agenda, the summary card, the bottom tab bar and the tab switching.
 * See docs/dev/redesign.md. The agenda renders from the same data as the desktop grid (renderPlanner calls renderPhoneAgenda
 * with it) and reads/writes the same pick maps (llspRiders / llmpIncluded) through setLlspRiders / setLlmpIncluded in
 * budget-events.js, so a pick made here is what getAppState() saves and what the budget totals use.
 * The markup is static in index.html (no ids, so the desktop page's per-id dumps do not change); css/phone.css shows it.
 */

const PHONE_QUERY = '(max-width: 999px)';
const COLLAPSE_ON = 24;   // scrolled further than this: the summary card collapses to one line
const COLLAPSE_OFF = 4;   // ...and expands again only back near the top, so it does not flicker at the threshold

let phoneCosts = null;                // last computeCosts result, passed in by recalcTotals
let summaryCollapsed = false;
const parkOpen = new Map();           // "date|park" -> user's expand/collapse choice (absent: expanded when it has picks)
let defaultOpenKey = '';              // the first park with Lightning Lane data in the trip, expanded until the user chooses

const phoneEl = selector => document.querySelector(selector);

function agendaContext() {
  return {
    eventsFor: getEventsForDate, riders: llspRiders, included: llmpIncluded, premierIncluded: llppIncluded, travelers: payingGuests(budget), guests: budget.guests, extras: budget.extras,
    tierOnDate: hotelTierOnDate, showPremier: showPremierPass, parks: activeParkFilters, fmtTime: formatTime,
    arriveAt: budget.arriveAt, departAt: budget.departAt, today: localDate(new Date()), failed: phoneLoad.failed, lastSeen: phoneLoad.lastSeen,
    isOpen: (day, park) => parkOpen.get(`${day.date}|${park.name}`) ?? (park.picks || `${day.date}|${park.name}` === defaultOpenKey),
  };
}

function firstLlPark(days) {
  for (const day of days) {
    const park = day.parks.find(p => p.hasLl);
    if (park) return `${day.date}|${park.name}`;
  }
  return '';
}

// Rebuilds the agenda from the loaded planner data (null: nothing loaded yet) and refreshes the summary card.
function renderPhoneAgenda(data = lastPlannerData) {
  const el = phoneEl('.phone-agenda');
  if (!el) return;
  if (phoneLoad.status === 'loading') el.setAttribute('aria-busy', 'true');
  else el.removeAttribute('aria-busy');
  if (phoneLoad.status === 'loading') el.innerHTML = loadingHtml();
  else if (phoneLoad.status === 'error') el.innerHTML = phoneNoticesHtml(false);
  else el.innerHTML = phoneNoticesHtml(Boolean(data)) + agendaBodyHtml(data);
  renderPhoneSummary();
}

// The days (or the empty state) for the loaded data; null: nothing loaded yet.
function agendaBodyHtml(data) {
  if (!data) return emptyAgendaHtml();
  const base = agendaContext();
  const tripWide = tripWideEvents(Object.keys(data).sort(), base.eventsFor);
  const ctx = { ...base, eventsFor: tripWide.eventsFor };
  const days = buildAgenda(data, ctx);
  defaultOpenKey = firstLlPark(days);
  return days.length ? tripWideHtml(tripWide.events) + agendaHtml(days, ctx) : noDataHtml();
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
  renderKeyDates(); // the Key dates banner under the card (key-dates.js)
}

function updateSummaryCollapse() {
  const y = window.scrollY;
  const next = summaryCollapsed ? y > COLLAPSE_OFF : y > COLLAPSE_ON;
  if (next === summaryCollapsed) return;
  summaryCollapsed = next;
  phoneEl('.phone-summary')?.classList.toggle('is-collapsed', next);
}

// ── Tabs ──────────────────────────────────────────────────────────────────────
const phoneMode = () => window.matchMedia(PHONE_QUERY).matches;

// Plan: the agenda. Budget: the phone Budget screens (phone-budget.js). Trips: the existing header/Sheets controls.
function setPhoneTab(tab) {
  document.body.dataset.phoneTab = tab;
  for (const btn of document.querySelectorAll('.phone-tab')) {
    if (btn.dataset.tab === tab) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
  if (tab === 'budget') showPhoneBudget(); // js/budget/phone-budget.js
  else closeBudgetPanel();
  window.scrollTo(0, 0);
  updateSummaryCollapse();
}

// ── Picks ─────────────────────────────────────────────────────────────────────
// After a pick: rebuild the desktop grid and the agenda from the maps (renderPlanner renders both and recalculates totals),
// then put focus back on the control the user was on (its row was re-created, and a stepper end may now be disabled).
function rerenderKeepingFocus(agenda) {
  const a = document.activeElement;
  const was = agenda.contains(a) && a.dataset.act ? { act: a.dataset.act, key: a.dataset.key, delta: a.dataset.delta } : null;
  renderPlanner(lastPlannerData);
  if (!was) return;
  const same = [...agenda.querySelectorAll(`[data-act="${was.act}"]`)].filter(el => el.dataset.key === was.key && !el.disabled);
  (same.find(el => el.dataset.delta === was.delta) || same[0])?.focus();
}

function onRidersClick(btn) {
  const max = payingGuests(budget);
  const next = (llspRiders.get(btn.dataset.key) ?? 0) + Number(btn.dataset.delta);
  setLlspRiders(btn.dataset.key, Math.min(max, Math.max(0, next)));
}

function toggleParkRow(btn) {
  const open = btn.getAttribute('aria-expanded') !== 'true';
  parkOpen.set(btn.dataset.pkey, open);
  btn.setAttribute('aria-expanded', String(open));
  btn.nextElementSibling.hidden = !open;
}

function ridersClick(btn, agenda) {
  rememberParkOpen(btn);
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
  'toggle-park': toggleParkRow,
  riders: ridersClick,
  compare: btn => openPriceCompare(btn), // price-compare.js: the price-by-day sheet
  'extra-add': eventClick(btn => addEventExtra(btn.dataset.date, btn.dataset.name), 'extra-remove'),
  'extra-remove': eventClick(btn => removeExtra(Number(btn.dataset.id)), 'extra-add'),
  'extra-open': btn => openExtrasEditor(btn), // phone-budget.js: the Events & extras editor
};

function onAgendaClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.disabled) return;
  AGENDA_CLICKS[btn.dataset.act]?.(btn, e.currentTarget);
}

// A pick keeps its park expanded even if it brings the park's picks back to none.
function rememberParkOpen(control) {
  const key = control.closest('.ph-park')?.querySelector('[data-pkey]')?.dataset.pkey;
  if (key) parkOpen.set(key, true);
}

function onAgendaChange(e) {
  const box = e.target.closest('[data-act="multi"], [data-act="premier"]');
  if (!box) return;
  rememberParkOpen(box);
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
