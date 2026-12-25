/**
 * Desktop budget editor (viewport 1000px and wider): a right-hand dialog over the day view. Left rail = trip total + one button per budget
 * item; right = that item's editor. See docs/dev/redesign.md ("Desktop budget editor, step 7b").
 * The editors are the phone Budget screens (PB_SCREENS in phone-budget.js: same models, same markup, same data-field / data-act names)
 * with no Back in the header (`head.back === null`, set by pbHead while this is open; the one Close, `.db-x`, is the dialog's own static
 * button in index.html, pinned top right whichever item shows), and every edit goes through the same
 * handlers (PB_TYPED / PB_CHANGED / PB_CLICKS), so it writes the same `budget` through budget-setters.js. phone-budget.js hands its
 * render / refresh to dbRender / dbRefresh while this is open. What is specific to the desktop is here: the rail, the open / close and
 * focus rules, and the Dining editor (a heading row per day, reservations with their fields inline, the add-a-meal search under the day).
 * Static markup in index.html with no ids (the per-id dumps are unchanged); css/desk-budget.css shows it at 1000px and wider only.
 */

const dbState = { item: DB_ITEMS[0], opener: null, adding: false, open: null }; // open: the id of the open reservation card (dbNextOpen)

const dbEl = selector => document.querySelector(selector);
const dbRoot = () => dbEl('.desk-budget');
const dbBodyEl = () => dbEl('.desk-budget .db-main');
const dbIsOpen = () => Boolean(dbRoot()) && !dbRoot().hidden;
const dbParkDays = () => (pbTripDates().every(Boolean) ? getParkDays() : 0);

// ── Rail ──────────────────────────────────────────────────────────────────────
// Moves the editor off Cruise once the trip has none (Remove, or the settings switch); returns the item to show.
const dbItem = () => (dbState.item = dbShownItem(dbState.item, budget.cruise.enabled));

function dbRailView() {
  dbItem();
  const lines = deskBudgetLines(pbLastCosts, budget, dbParkDays());
  return { total: pbLastCosts.total, perPerson: pbLastCosts.perPerson, travelers: budget.travelers, rows: dbRailRows(lines), current: dbState.item };
}

// Updates the rail's figures and the selected button in place (a re-created button would lose the focus a click just gave it).
function dbRefreshRail() {
  const rail = dbEl('.desk-budget .db-rail');
  if (!rail || !pbLastCosts) return;
  const fresh = document.createElement('div');
  fresh.innerHTML = dbRailHtml(dbRailView());
  const items = root => [...root.querySelectorAll('.db-nav')].map(btn => btn.dataset.item).join();
  if (!rail.querySelector('.db-list') || items(rail) !== items(fresh)) { rail.innerHTML = fresh.innerHTML; return; } // Cruise came or went
  for (const node of rail.querySelectorAll('[data-rail]')) node.innerHTML = fresh.querySelector(`[data-rail="${node.dataset.rail}"]`).innerHTML;
  for (const btn of rail.querySelectorAll('.db-nav')) {
    const next = fresh.querySelector(`[data-item="${btn.dataset.item}"]`);
    if (next.hasAttribute('aria-current')) btn.setAttribute('aria-current', 'true');
    else btn.removeAttribute('aria-current');
  }
}

// ── Screens ───────────────────────────────────────────────────────────────────
const dbScreenKey = () => dbItem();

function dbAdding() {
  return { open: dbState.adding, date: pbState.addDay, html: dbState.adding ? dbAddHtml(pbAddView()) : '' };
}

function dbDiningScreen() {
  const groups = pbDiningDays(pbDatesBetween(...pbTripDates()), budget.dining, diningData, budget.travelers, budget.diningPlan, budget.annualPass);
  const { days, other } = dbDiningGroups(groups, budget.dining, value => toDateTimeInputValue(value, '18:00'), pbResPlanView);
  const restaurants = pbPickableRestaurants(diningData, budget.dining.map(r => r.restaurantId));
  const card = r => dbReservationHtml(r, restaurants, PB_MEALS, r.id === dbState.open);
  return dbDiningHtml({ head: pbHead('dining'), chrome: pbDiningChrome(true), plan: dpPlanView(budget.diningPlan), days: days.map(d => ({ ...d, items: d.items.map(card) })), other: other.map(card), adding: dbAdding() });
}

function dbScreenHtml() {
  return dbItem() === 'dining' ? dbDiningScreen() : PB_SCREENS[dbState.item]();
}

// ── Rendering (called by phone-budget.js while the editor is open) ────────────
// Full render of the open editor. `focus`: a selector to focus afterwards, 'title' for the heading, or none to keep focus where it is.
function dbRender(focus) {
  const body = dbBodyEl();
  if (!body || !pbLastCosts) return;
  const keep = focus || pbFocusTarget(body);
  body.innerHTML = dbScreenHtml();
  dbRefreshRail();
  pbFocusAfter(body, keep);
}

// Called by recalcTotals (through renderPhoneBudget): the rail and the editor's live pieces. An editor whose shape changed (Cruise added
// or removed from trip settings while it is showing) is redrawn.
function dbRefresh() {
  const body = dbBodyEl();
  if (!body || !pbLastCosts) return;
  if (body.firstElementChild?.dataset.screen !== dbScreenKey()) { dbRender(); return; }
  dbRefreshRail();
  pbRefreshLive(body, dbScreenHtml());
}

// ── Open / close ──────────────────────────────────────────────────────────────
// Below the top bar, as in the design, so the page's header stays visible.
function dbPlace() {
  const bar = dbEl('.desk-bar');
  const top = bar ? Math.max(0, Math.round(bar.getBoundingClientRect().bottom)) : 0;
  dbRoot().style.top = `${top}px`;
  dbEl('.db-scrim').style.top = `${top}px`;
}

// What to focus when the editor closes: the line / button that opened it. The budget column is re-created on every recalculation, so the
// opener itself may be gone by then; it is found again by its data-line or id.
function dbOpenerSelector(opener) {
  if (opener?.dataset?.line) return `.dk-line[data-line="${opener.dataset.line}"]`;
  if (opener?.dataset?.act === 'extra-open') return `[data-act="extra-open"][data-date="${opener.dataset.date}"][data-name="${CSS.escape(opener.dataset.name)}"]`; // "Open" on an event in the day detail
  return opener?.id ? `#${opener.id}` : '';
}

/** Opens the editor on `item` (any DB_ITEMS key). `opener`: the control to give focus back to on close. */
function openDeskBudget(item = DB_ITEMS[0], opener = document.activeElement) {
  const root = dbRoot();
  if (!root || !pbLastCosts) return;
  if (root.hidden) {
    dbState.opener = dbOpenerSelector(opener) || opener;
    dbPlace();
    root.hidden = false;
    dbEl('.db-scrim').hidden = false;
  }
  dbState.item = item;
  dbState.adding = false;
  dbState.open = null;
  pbState.diningTab = 'res';
  dbRender('title');
}

function dbHide() {
  dbRoot().hidden = true;
  dbEl('.db-scrim').hidden = true;
  dbState.adding = false;
}

// Closes the editor and focuses `focus` (a selector), else the control that opened it.
function dbClose(focus) {
  if (!dbIsOpen()) return;
  dbHide();
  const opener = dbState.opener;
  const target = focus ? dbEl(focus) : (typeof opener === 'string' ? dbEl(opener) : opener);
  if (target?.isConnected) target.focus();
}

function dbSelect(item) {
  dbState.item = item;
  dbState.adding = false;
  dbState.open = null;
  if (item === 'dining') pbState.diningTab = 'res';
  dbRender();
  dbBodyEl().scrollTop = 0;
}

// ── Dining: the add-a-meal search, inline under its day ───────────────────────
function dbAddOpen(date) {
  const sameDay = dbState.adding && pbState.addDay === date;
  dbState.adding = !sameDay;
  pbState.addDay = date;
  pbState.filter.query = '';
  pbState.filtersOpen = false;
  dbRender(sameDay ? `[data-act="dining-add"][data-date="${date}"]` : '[data-field="add-query"]');
  dbBodyEl().querySelector('.db-add')?.scrollIntoView({ block: 'nearest' }); // the results are under the search: bring them into view too
}

function dbAddClose() {
  dbState.adding = false;
  dbRender(`[data-act="dining-add"][data-date="${pbState.addDay}"]`);
}

function dbPick(btn) {
  const res = addDiningFor(pbState.addDay, btn.dataset.id, pbState.filter.meal);
  dbState.adding = false;
  dbState.open = dbNextOpen(dbState.open, res.id, true); // a new reservation opens expanded
  dbRender(`[data-field="restaurant"][data-id="${res.id}"]`);
}

// Opens or closes a reservation card (one open at a time); focus stays on its toggle.
function dbToggleCard(id) {
  dbState.open = dbNextOpen(dbState.open, id);
  dbRender(`[data-act="db-res-toggle"][data-id="${id}"]`);
}

// ── Events ────────────────────────────────────────────────────────────────────
// The desktop-only buttons; every other data-act is a phone editor's (PB_CLICKS).
const DB_CLICKS = {
  'db-item': btn => dbSelect(btn.dataset.item),
  close: () => dbClose(),
  'add-close': dbAddClose,
  'add-meal': btn => { pbState.filter.meal = btn.dataset.value; dbRender(`[data-act="add-meal"][data-value="${btn.dataset.value}"]`); },
  'add-chars': () => { pbState.filter.characters = !pbState.filter.characters; dbRender('[data-act="add-chars"]'); },
  'dining-pick': dbPick,
  ...Object.fromEntries(Object.entries(PB_FILTER_ACTS).map(([act, fn]) => [act, btn => dbRender(fn(btn))])),
  'db-res-toggle': btn => dbToggleCard(Number(btn.dataset.id)),
};

function onDbClick(e) {
  const top = e.target.closest('.db-res-top'); // a click on the card's header (not on its faces, Annual Pass note, links or toggle) toggles it too
  if (top && !e.target.closest('details, a, [data-act]')) { dbToggleCard(Number(top.querySelector('[data-act="db-res-toggle"]').dataset.id)); return; }
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.disabled) return;
  (DB_CLICKS[btn.dataset.act] || PB_CLICKS[btn.dataset.act])?.(btn);
}

function onDbInput(e) {
  if (e.target.dataset.field !== 'add-query') { onBudgetInput(e); return; }
  pbState.filter.query = e.target.value;
  pbRefreshResults(dbBodyEl().querySelector('.db-add'));
}

function onDbChange(e) {
  if (pbFilterField(e.target)) dbRender(pbFieldSelector(e.target));
  else onBudgetChange(e);
}

// Escape closes the add panel first, then the editor. The settings panel (opened from Flights' Seats row) sits above it and has its own Escape.
function onDbKeydown(e) {
  if (!dbIsOpen()) return;
  if (e.key === 'Tab') { trapDialogTab(e, dbRoot(), dbEl('.desk-budget .pb-title')); return; }
  if (e.key !== 'Escape' || dbEl('.desk-settings')?.hidden === false) return;
  if (dbState.adding && pbState.filtersOpen) dbRender(PB_FILTER_ACTS['filters-close']());
  else if (dbState.adding) dbAddClose();
  else dbClose();
}

function wireDeskBudget() {
  const root = dbRoot();
  if (!root) return;
  root.addEventListener('click', onDbClick);
  root.addEventListener('input', onDbInput);
  root.addEventListener('change', onDbChange);
  root.addEventListener('focusout', onDateFocusOut); // a date picker's full render waits until it closes (phone-budget.js)
  root.addEventListener('keydown', onDiningTabKey);
  document.addEventListener('keydown', onDbKeydown);
  dbEl('.db-scrim').addEventListener('click', () => dbClose());
  // Shrinking to the phone layout hides the editor with CSS: close it properly (no focus move), as the settings panel does.
  window.matchMedia(PHONE_QUERY).addEventListener('change', () => { if (phoneMode() && dbIsOpen()) dbHide(); });
}

wireDeskBudget();
