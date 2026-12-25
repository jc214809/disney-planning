/**
 * Phone Budget tab (viewport under 1000px): the overview (breakdown bar + one tile per budget item) and one editor per item, pushed
 * over it with a Back control. See docs/dev/redesign.md ("Phone Budget screens, step 7a").
 * This file is the DOM side. The rows, headers and per-item summaries are the pure model (phone-budget-model.js), the markup is
 * phone-budget-render.js, and every edit goes through the shared setters in budget-setters.js (the same ones the old budget panel
 * uses), so the state is the same `budget` / `getAppState()`. Static markup in index.html with no ids (the desktop per-id dumps do
 * not change); css/phone-budget*.css shows it.
 * Re-rendering: a discrete action (toggle, select, remove, add) re-renders the screen and puts focus back on the control used; typing
 * only refreshes the `[data-live]` pieces (amount, math, derived blocks) so the field being typed in is never replaced. A date or
 * date-time field (PB_LIVE_CHANGES) refreshes live while its picker is open and re-renders once focus leaves it (onDateFocusOut).
 */

const pbState = {
  screen: 'overview', sub: '', editId: null, addDay: '', diningTab: 'res', // diningTab: 'res' | 'plan', the Dining editor's view (back to Reservations each time Dining opens)
  transportOpen: null, // the id of the open Getting around card (one at a time), or null
  filter: { query: '', meal: 'Dinner', characters: false, ...dfBlank() }, // the add sheet's search and filters (dining-filter-model.js); kept until reload
  filtersOpen: false, // the add sheet (or desktop add panel) shows the Filters view
};
let pbLastCosts = null;   // last computeCosts result, passed in by recalcTotals
let pbFocusNext = null;   // a selector a PB_CHANGED handler wants focused after the re-render (else focus stays put)

const pbEl = selector => document.querySelector(selector);
const pbScreenEl = () => pbEl('.phone-budget .pb-screen');
const pbSheetEl = () => pbEl('.pb-sheet');
const pbActive = () => phoneMode() && document.body.dataset.phoneTab === 'budget';
const pbTripDates = () => [document.getElementById('start-date').value, document.getElementById('end-date').value];
// `back: null` marks the desktop editor (desk-budget.js), which shares these screens: its header has no Back (the dialog has its own Close).
// Dining and Lightning Lane also carry the key booking date badge (`booking`, key-dates.js).
const pbHead = key => ({
  ...pbHeader(key, budget, pbLastCosts, getParkDays(), dbIsOpen()), ...(dbIsOpen() ? { back: null } : {}),
  ...(key === 'dining' || key === 'll' ? { booking: keyDatesBadge(key) } : {}),
});

// The Premier picks count (and list) only while the trip's Premier switch is on; they stay saved either way.
const pbPremierPicks = () => (showPremierPass ? llppIncluded : new Map());

// ── Screen views (model + budget state -> markup) ─────────────────────────────
function pbOverviewScreen() {
  const rows = pbOverviewRows(deskBudgetLines(pbLastCosts, budget, getParkDays()), pbPickCount(llspRiders, llmpIncluded, pbPremierPicks()));
  return pbOverviewHtml({ rows, bar: pbBarSegments(rows), barLabel: pbBarLabel(rows), guests: pbGuestsText(budget.guests) });
}

function pbHotelsScreen() {
  const [start, end] = pbTripDates();
  const overlaps = overlappingHotelIds(budget.hotels);
  const hotels = budget.hotels.map(h => ({
    id: h.id, checkIn: h.checkIn, checkOut: h.checkOut, min: start, max: end, rateMode: h.rateMode || 'night', rateValue: h.rateValue,
    overlap: overlaps.has(h.id), tier: hotelTier(h, resortTier), custom: Boolean(h.custom), name: h.custom ? h.resort || '' : '',
    earlyEntry: Boolean(h.earlyEntry), resortOptionsHtml: resortSelectHtml(h.resort || '', Boolean(h.custom)),
  }));
  return pbHotelsHtml({ head: pbHead('hotels'), coverage: pbNightCoverage(start, end, budget.hotels), hotels });
}

const pbTicketsScreen = () => pbTicketsHtml({
  head: pbHead('tickets'), annualPass: budget.annualPass, parkHopper: budget.parkHopper, price: budget.ticketPerPersonPerDay, childPrice: budget.ticketChildPerDay,
  hasChildren: budget.guests.ages3to9 > 0, parkDays: pbParkDays(...pbTripDates(), budget.skippedParkDays),
});

const pbFlightsScreen = () => pbFlightsHtml({
  head: pbHead('flights'), mode: budget.flightsMode, fare: budget.flights, travelers: budget.travelers, arriveAt: budget.arriveAt, departAt: budget.departAt,
});

const pbLlScreen = () => pbLlHtml({
  head: pbHead('ll'), groups: pbLlGroups(lastPlannerData, { riders: llspRiders, included: llmpIncluded, premier: pbPremierPicks(), travelers: payingGuests(budget) }),
});

// The Dining editor's tabs and credit chips (dining-plan-model.js), shared with the desktop Dining editor (`withCount`: "Reservations · 3").
const pbDiningChrome = withCount => ({ tabs: dpTabs(budget.dining.length, withCount), tab: pbState.diningTab, chips: dpCreditChips(budget.diningPlan, budget.dining, diningData) });

const pbDiningScreen = () => pbDiningHtml({
  head: pbHead('dining'), chrome: pbDiningChrome(false), plan: dpPlanView(budget.diningPlan),
  groups: pbDiningDays(pbDatesBetween(...pbTripDates()), budget.dining, diningData, budget.travelers, budget.diningPlan, budget.annualPass),
});

// A reservation's "Pay with" control (null while the trip has no plan); shared with the desktop Dining editor.
const pbResPlanView = res => dpReservationView(res, budget.diningPlan, budget.dining, diningData);

function pbDiningEditScreen() {
  const res = budget.dining.find(r => r.id === pbState.editId);
  if (!res) return pbDiningScreen();
  const restaurant = diningData.find(d => d.id === res.restaurantId);
  const [start, end] = pbTripDates();
  const subtotal = diningCashCost(res, budget.diningPlan, restaurant); // 0 while the dining plan pays for it
  const when = pbReservationWhen(res, restaurant);
  return pbDiningEditHtml({
    head: { title: restaurant?.name || 'Reservation', amount: subtotal, math: when, times: { id: res.id, url: pbCheckTimesUrl(res, restaurant, budget.travelers), menu: pbMenuUrl(restaurant) } }, res: { ...res, date: toDateTimeInputValue(res.date || '', '18:00') },
    restaurants: pbPickableRestaurants(diningData, [res.restaurantId]), meals: PB_MEALS, subtotal, party: pbReservationParty(res, budget.travelers, budget.diningPlan, restaurant), note: restaurant?.notes || '', plan: pbResPlanView(res),
    min: toDateTimeInputValue(start, '00:00'), max: toDateTimeInputValue(end, '23:59'),
  });
}

// Getting around (transport-model.js / transport-render.js): the items as cards, and the parking a car in the list brings.
function pbTransportSuggestions() {
  const [start, end] = pbTripDates();
  const parkDates = isoDatesBetween(start, end).filter(d => !budget.skippedParkDays.includes(d));
  return tmParkingSuggestions({ items: budget.transportItems, hotels: budget.hotels, parkDates, tierOf: resortTier, annualPass: budget.annualPass });
}

const pbTransportScreen = () => txTransportHtml({
  head: pbHead('transport'), cards: tmCards(budget.transportItems, budget.guests, pbState.transportOpen), mearsRows: pbMearsRows(budget.guests), suggestions: pbTransportSuggestions(),
});

// The ship options are the old panel's own list, with the saved ship marked.
function pbShipOptions(ship) {
  const select = document.createElement('select');
  select.innerHTML = document.getElementById('b-cruise-ship').innerHTML;
  for (const option of select.querySelectorAll('option')) if (option.value === ship) option.setAttribute('selected', '');
  return select.innerHTML;
}

const pbCruiseScreen = () => pbCruiseHtml({ head: pbHead('cruise'), c: budget.cruise, shipOptionsHtml: pbShipOptions(budget.cruise.ship) });

const pbGuestsScreen = () => pbGuestsHtml({ head: pbHead('guests'), rows: pbGuestRows(budget.guests), uses: pbGuestUses(budget) });

// The trip dates' ticketed events not in the budget yet, then the saved events and custom extras.
function pbExtrasScreen() {
  const dates = pbDatesBetween(...pbTripDates());
  return pbExtrasHtml({
    head: pbHead('extras'), party: pbEventParty(budget.guests), groups: pbExtraGroups(budget.extras),
    suggestions: pbExtraSuggestions(dates, getEventsForDate, budget.extras, budget.guests),
    receipt: rcView(), // receipt-scan.js
  });
}

const PB_SCREENS = {
  hotels: pbHotelsScreen, tickets: pbTicketsScreen, flights: pbFlightsScreen, ll: pbLlScreen, dining: pbDiningScreen,
  transport: pbTransportScreen, extras: pbExtrasScreen, cruise: pbCruiseScreen, guests: pbGuestsScreen,
};

function pbScreenHtml() {
  if (pbState.screen === 'overview') return pbOverviewScreen();
  if (pbState.sub === 'dining-edit') return pbDiningEditScreen();
  return PB_SCREENS[pbState.screen]();
}

// ── Rendering ─────────────────────────────────────────────────────────────────
// Copies the `[data-live]` pieces of a fresh render (`html`: the open screen's markup) into the open screen, leaving every input (and the
// focus) where it is. Shared with the desktop editor.
function pbRefreshLive(el, html = pbScreenHtml()) {
  const next = document.createElement('div');
  next.innerHTML = html;
  for (const node of el.querySelectorAll('[data-live]')) {
    const fresh = next.querySelector(`[data-live="${node.dataset.live}"]`);
    if (fresh && fresh.innerHTML !== node.innerHTML) node.innerHTML = fresh.innerHTML;
  }
}

// What focus was on, so a re-render can give it back: [data-field][data-id] or [data-act][data-value|data-item|data-id].
function pbFocusTarget(root = pbScreenEl()) {
  const a = document.activeElement;
  if (!a || !root?.contains(a)) return null;
  const pick = ['field', 'act', 'id', 'value', 'item', 'date', 'dir'].filter(k => a.dataset[k] !== undefined);
  return pick.length ? pick.map(k => `[data-${k}="${CSS.escape(a.dataset[k])}"]`).join('') : null;
}

// Moves focus after a render: `keep` is a selector, or 'title' for the screen's heading. Shared with the desktop editor.
function pbFocusAfter(el, keep) {
  if (keep === 'title') el.querySelector('.pb-title')?.focus();
  else if (keep) (el.querySelector(keep) || el.querySelector('.pb-title, .pb-tile'))?.focus();
}

// Full render of the open screen. `focus`: a selector to focus afterwards, or 'title' for the screen's heading; default: keep focus.
function pbRender(focus) {
  if (dbIsOpen()) { dbRender(focus); return; } // the desktop editor shares this file's handlers and screens
  const el = pbScreenEl();
  if (!el || !pbLastCosts) return;
  const keep = focus || pbFocusTarget();
  el.innerHTML = pbScreenHtml();
  document.body.dataset.pb = pbState.screen === 'overview' ? 'overview' : 'item';
  pbFocusAfter(el, keep);
}

// Called by recalcTotals with the fresh costs. The overview has no inputs, so it re-renders; an editor refreshes its live pieces.
function renderPhoneBudget(costs) {
  if (costs) pbLastCosts = costs;
  if (dbIsOpen()) { dbRefresh(); return; }
  if (!pbLastCosts || !pbActive() || !pbScreenEl()) return;
  if (pbState.screen === 'overview') pbRender();
  else pbRefreshLive(pbScreenEl());
}

function showPhoneBudget() {
  closeDiningSheet(false);
  pbState.screen = 'overview';
  pbState.sub = '';
  pbRender();
}

// ── Navigation ────────────────────────────────────────────────────────────────
function pbPush(screen, sub = '') {
  pbState.screen = screen;
  pbState.sub = sub;
  if (!sub) pbState.diningTab = 'res'; // opening an editor (not a reservation's edit screen): Dining starts on Reservations
  window.scrollTo(0, 0);
  pbRender('title');
}

function pbBack() {
  if (pbState.sub) {
    const id = pbState.editId;
    pbState.sub = '';
    pbRender(`[data-act="dining-edit"][data-id="${id}"]`);
    return;
  }
  const from = pbState.screen;
  pbState.screen = 'overview';
  window.scrollTo(0, 0);
  pbRender(`[data-item="${from}"]`);
}

// ── Dining add sheet ──────────────────────────────────────────────────────────
// What a search result's badges read from the trip (pbDiningSearch): the plan's credits and the Annual Pass discount. Shared with the desktop editor.
const pbSearchTrip = () => ({ plan: budget.diningPlan, annualPass: budget.annualPass });

function pbAddView() {
  const f = pbState.filter;
  const trip = pbSearchTrip();
  const shown = pbDiningMatches(diningData, f, trip).length;
  return {
    heading: `${pbDayLabel(pbState.addDay)}`.toUpperCase(), filter: f, meals: PB_MEALS, party: pbEventParty(budget.guests),
    results: pbDiningSearch(diningData, f, budget.guests, trip), loaded: diningData.length > 0, count: pbPickableRestaurants(diningData).length, shown,
    pills: dfPills(f, trip), filtersOpen: pbState.filtersOpen,
    filters: { filter: f, kindCounts: dfKindCounts(diningData), resorts: dfResorts(diningData), trip, shown },
  };
}

// Refreshes the add sheet's results and their count in place as the search is typed (focus stays in the box). Shared with the desktop editor.
function pbRefreshResults(root) {
  const trip = pbSearchTrip();
  root.querySelector('[data-live="results"]').innerHTML = pbDiningResultsHtml(pbDiningSearch(diningData, pbState.filter, budget.guests, trip), diningData.length > 0);
  root.querySelector('.pb-priced').innerHTML = prPricedHtml(pbDiningMatches(diningData, pbState.filter, trip).length, pbEventParty(budget.guests));
}

// The Filters view's buttons (phone sheet and desktop panel): each changes pbState and returns where focus goes after the redraw.
const PB_FILTER_ACTS = {
  'filters-open': () => { pbState.filtersOpen = true; return '.df-title'; },
  'filters-close': () => { pbState.filtersOpen = false; return '[data-act="filters-open"]'; },
  'filter-kind': btn => { Object.assign(pbState.filter, dfToggleKind(pbState.filter, btn.dataset.value)); return `[data-act="filter-kind"][data-value="${btn.dataset.value}"]`; },
  'filter-area': btn => { Object.assign(pbState.filter, dfSetArea(pbState.filter, btn.dataset.value)); return `[data-act="filter-area"][data-value="${btn.dataset.value}"]`; },
  'filter-price': btn => { Object.assign(pbState.filter, dfTogglePrice(pbState.filter, btn.dataset.value)); return `[data-act="filter-price"][data-value="${btn.dataset.value}"]`; },
  'filter-clear': btn => {
    Object.assign(pbState.filter, dfClear(pbState.filter, btn.dataset.value), btn.dataset.value === 'all' ? { characters: false } : {});
    return pbState.filtersOpen ? '.df-title' : '[data-act="filters-open"]';
  },
};

// The Filters view's fields (the Resort picker and the switches): writes pbState.filter; true when the field was one of them.
function pbFilterField(el) {
  if (el.dataset.field === 'filter-resort') pbState.filter.resort = el.value;
  else if (el.dataset.field === 'filter-toggle') pbState.filter[el.dataset.value] = el.checked;
  else return false;
  return true;
}

// The selector that finds a filter field again after a redraw.
const pbFieldSelector = el => `[data-field="${el.dataset.field}"]${el.dataset.value ? `[data-value="${el.dataset.value}"]` : ''}`;

function renderDiningSheet(focus) {
  const sheet = pbSheetEl();
  sheet.innerHTML = pbDiningAddHtml(pbAddView());
  if (focus) sheet.querySelector(focus)?.focus();
}

function openDiningSheet(date) {
  pbState.addDay = date;
  pbState.filter.query = '';
  pbState.filtersOpen = false;
  renderDiningSheet();
  pbSheetEl().hidden = false;
  pbEl('.pb-backdrop').hidden = false;
  document.body.classList.add('phone-sheet-open');
  // Focus goes to the heading, not the search box: a focused box pops the phone keyboard over the results. A tap on the box brings it up.
  pbSheetEl().querySelector('.pb-sheet-title')?.focus();
}

function closeDiningSheet(restoreFocus = true) {
  const sheet = pbSheetEl();
  if (!sheet || sheet.hidden) return;
  sheet.hidden = true;
  pbEl('.pb-backdrop').hidden = true;
  document.body.classList.remove('phone-sheet-open');
  if (restoreFocus) pbScreenEl().querySelector(`[data-act="dining-add"][data-date="${pbState.addDay}"]`)?.focus();
}

function pbPickRestaurant(btn) {
  const res = addDiningFor(pbState.addDay, btn.dataset.id, pbState.filter.meal);
  closeDiningSheet(false);
  pbRender(`[data-act="dining-edit"][data-id="${res.id}"]`);
}

function onSheetKeydown(e) {
  if (e.key === 'Tab') trapDialogTab(e, pbSheetEl(), pbSheetEl().querySelector('.pb-sheet-title')); // dialog-focus.js
}

// ── Clicks ────────────────────────────────────────────────────────────────────
const pbHotel = btn => budget.hotels.find(h => h.id === Number(btn.dataset.id));

function pbHotelAdd() {
  addHotel();
  pbRender(`[data-field="resort"][data-id="${budget.hotels[budget.hotels.length - 1].id}"]`);
}

function pbDiningRemove(btn) {
  removeDining(Number(btn.dataset.id));
  pbState.sub = '';
  pbRender('[data-act="dining-add"]');
}

// Dining tabs: the click, and Left / Right arrows on a tab (wired for the phone screen and the desktop editor).
function pbDiningTab(id, focus = true) {
  pbState.diningTab = id;
  pbRender(focus ? `[data-act="dining-tab"][data-value="${id}"]` : undefined);
}

function onDiningTabKey(e) {
  const tab = e.target.closest?.('[role="tab"][data-act="dining-tab"]');
  if (!tab || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  pbDiningTab(tab.dataset.value === 'res' ? 'plan' : 'res');
}

// The Dining plan: add it (focus its first price), remove it (its reservations go back to cash).
function pbPlanAdd() {
  addDiningPlan();
  pbRender('[data-field="plan-adult-price"]');
}

function pbCruiseRemove() {
  setCruiseEnabled(false);
  setChecked('toggle-cruise', false);
  if (dbIsOpen()) { dbRender('title'); return; } // the desktop editor moves to its first item (dbShownItem); Cruise leaves the rail
  pbState.screen = 'overview';
  window.scrollTo(0, 0);
  pbRender('.pb-tile');
}

function pbSetMode(btn, apply) {
  apply(btn.dataset.value);
  pbRender();
}

// A park-day button: the pressed state flips, then the screen re-renders (the amount, the math and the count follow) with focus kept.
function pbParkDayClick(btn) {
  setParkDay(btn.dataset.date, btn.getAttribute('aria-pressed') !== 'true');
  pbRender(`[data-act="park-day"][data-date="${btn.dataset.date}"]`);
}

// Events & extras: add an event from the list of ticketed events on the trip dates (a snapshot of today's price), add a custom extra, remove one.
function pbExtraSuggest(btn) {
  const extra = addEventExtra(btn.dataset.date, btn.dataset.name);
  pbRender(extra ? `[data-field="extra-amount"][data-id="${extra.id}"]` : undefined);
}

function pbExtraAddCustom() {
  const extra = addExtra({ kind: 'custom' });
  pbRender(`[data-field="extra-name"][data-id="${extra.id}"]`);
}

// Getting around: add an item of a kind (it opens, focus on its first field), add a suggested parking item, open / close a card, remove one.
const PB_TX_FIRST = '.tx-card.is-open :is([data-field], [data-act="tx-ways"])';

function pbTransportAdd(btn) {
  const item = addTransportItem(tmNewItem(btn.dataset.value, isoDatesBetween(...pbTripDates()).length));
  pbState.transportOpen = item.id;
  pbRender(PB_TX_FIRST);
}

// A suggestion with a known price is added closed; one whose rate is still unknown opens on its rate.
function pbTransportSuggest(btn) {
  const x = pbTransportSuggestions().find(s => s.name === btn.dataset.name);
  if (!x) return;
  const item = addTransportItem({ kind: 'parking', name: x.name, rate: x.rate, count: x.count, unit: x.unit });
  if (x.amount != null) { pbRender(`.pb-chev[data-act="tx-toggle"][data-id="${item.id}"]`); return; }
  pbState.transportOpen = item.id;
  pbRender(`[data-field="tx-rate"][data-id="${item.id}"]`);
}

function pbTransportToggle(btn) {
  const id = Number(btn.dataset.id);
  pbState.transportOpen = dbNextOpen(pbState.transportOpen, id); // desk-budget-model.js
  pbRender(`.pb-chev[data-act="tx-toggle"][data-id="${id}"]`);
}

function pbTransportRemove(btn) {
  removeTransportItem(Number(btn.dataset.id));
  pbState.transportOpen = null;
  pbRender('[data-act="tx-add"]');
}

const pbTransportSet = field => el => updateTransportItem(Number(el.dataset.id), field, el.dataset.value ?? el.value);

// Opens the Events & extras editor from Plan ("Open" on an event that is in the budget): the phone's Budget tab, or the desktop editor.
function openExtrasEditor(opener) {
  if (!phoneMode()) { openDeskBudget('extras', opener); return; } // desk-budget.js
  setPhoneTab('budget');
  pbPush('extras');
}

const PB_CLICKS = {
  open: btn => (dbIsOpen() ? dbSelect(btn.dataset.item) : pbPush(btn.dataset.item)),
  back: pbBack,
  'go-plan': () => (dbIsOpen() ? dbClose('.dk-h1') : setPhoneTab('plan')),
  'hotel-add': pbHotelAdd,
  'hotel-remove': btn => { removeHotel(Number(btn.dataset.id)); pbRender('[data-act="hotel-add"]'); },
  'hotel-mode': btn => { const hotel = pbHotel(btn); if (hotel) { setHotelRateMode(hotel, btn.dataset.value); pbRender(); } },
  'flights-mode': btn => pbSetMode(btn, setFlightsMode),
  'park-day': pbParkDayClick,
  'dining-add': btn => (dbIsOpen() ? dbAddOpen(btn.dataset.date) : openDiningSheet(btn.dataset.date)),
  'dining-edit': btn => { pbState.editId = Number(btn.dataset.id); pbPush('dining', 'dining-edit'); },
  'dining-remove': pbDiningRemove,
  'plan-add': pbPlanAdd,
  'dining-tab': btn => pbDiningTab(btn.dataset.value),
  'plan-remove': () => { removeDiningPlan(); pbRender('[data-act="plan-add"]'); },
  'plan-step': btn => { stepDiningPlan(btn.dataset.field, Number(btn.dataset.dir)); pbRender(); },
  'plan-type': btn => { updateDiningPlan('type', btn.dataset.value); pbRender(); },
  'guest-step': btn => { stepGuests(btn.dataset.field, Number(btn.dataset.dir)); pbRender(); },
  'tx-add': pbTransportAdd,
  'tx-suggest': pbTransportSuggest,
  'tx-toggle': pbTransportToggle,
  'tx-remove': pbTransportRemove,
  'tx-ways': btn => { pbTransportSet('ways')(btn); pbRender(); },
  'tx-unit': btn => { pbTransportSet('unit')(btn); pbRender(); },
  'cruise-remove': pbCruiseRemove,
  'extra-suggest': pbExtraSuggest,
  'extra-add-custom': pbExtraAddCustom,
  'receipt-scan': () => scanReceipt(), // receipt-scan.js
  'extra-remove': btn => { removeExtra(Number(btn.dataset.id)); pbRender('[data-act="extra-add-custom"]'); },
};

// The add sheet's own buttons (it lives outside the screen).
const PB_SHEET_CLICKS = {
  'add-close': () => closeDiningSheet(),
  'add-meal': btn => { pbState.filter.meal = btn.dataset.value; renderDiningSheet(`[data-act="add-meal"][data-value="${btn.dataset.value}"]`); },
  'add-chars': () => { pbState.filter.characters = !pbState.filter.characters; renderDiningSheet('[data-act="add-chars"]'); },
  'dining-pick': pbPickRestaurant,
  ...Object.fromEntries(Object.entries(PB_FILTER_ACTS).map(([act, fn]) => [act, btn => renderDiningSheet(fn(btn))])),
};

function onBudgetClick(e) {
  if (e.target.closest('.pb-res details')) return; // the character faces and the Annual Pass note open in place; they don't open the card
  const btn = e.target.closest('[data-act]');
  if (btn && !btn.disabled) PB_CLICKS[btn.dataset.act]?.(btn);
}

function onSheetClick(e) {
  const btn = e.target.closest('[data-act]');
  if (btn && !btn.disabled) PB_SHEET_CLICKS[btn.dataset.act]?.(btn);
}

// ── Typing (live) and discrete changes ────────────────────────────────────────
const pbDining = el => budget.dining.find(r => r.id === Number(el.dataset.id));

// Typed fields: field name -> what it writes (the shared setters, budget-setters.js).
const PB_TYPED = {
  rate: el => { const hotel = pbHotel(el); if (hotel) setHotelRate(hotel, el.value); },
  'ticket-price': el => setTicketPrice(el.value),
  'ticket-child-price': el => setChildTicketPrice(el.value),
  fare: el => setFlights(el.value),
  'tx-name': pbTransportSet('name'),
  'tx-rate': pbTransportSet('rate'),
  'tx-count': pbTransportSet('count'),
  'tx-amount': pbTransportSet('amount'),
  adults: el => setDiningField(pbDining(el), 'adults', el.value),
  children: el => setDiningField(pbDining(el), 'children', el.value),
  cost: el => setDiningField(pbDining(el), 'cost', el.value),
  'child-cost': el => setDiningField(pbDining(el), 'childCost', el.value),
  'plan-adult-price': el => updateDiningPlan('adultPerNight', el.value),
  'plan-child-price': el => updateDiningPlan('childPerNight', el.value),
  'hotel-name': el => { const hotel = pbHotel(el); if (hotel) setHotelName(hotel, el.value); },
  'extra-name': el => updateExtra(Number(el.dataset.id), 'name', el.value),
  'extra-amount': el => updateExtra(Number(el.dataset.id), 'amount', el.value),
  'cruise-nights': el => setCruiseField('nights', el.value),
  'cruise-cabin': el => setCruiseField('cabinCost', el.value),
  'cruise-fees': el => setCruiseField('portFees', el.value),
  'cruise-onboard': el => setCruiseField('onboard', el.value),
};

// Discrete fields: written on `change`, then the screen re-renders (the field may change what else shows).
const PB_CHANGED = {
  resort: el => {
    const hotel = pbHotel(el);
    if (!hotel) return;
    if (el.value !== 'other') { setHotelResort(hotel, el.options[el.selectedIndex].text); return; }
    setHotelCustom(hotel);
    pbFocusNext = `[data-field="hotel-name"][data-id="${hotel.id}"]`; // the name box that just appeared
  },
  'hotel-early': el => { const hotel = pbHotel(el); if (hotel) setHotelEarlyEntry(hotel, el.checked); },
  checkin: el => { const hotel = pbHotel(el); if (hotel) setHotelDate(hotel, 'checkIn', el.value); },
  checkout: el => { const hotel = pbHotel(el); if (hotel) setHotelDate(hotel, 'checkOut', el.value); },
  'annual-pass': el => setAnnualPass(el.checked),
  'park-hopper': el => setParkHopper(el.checked),
  arrive: el => setFlightTime('arriveAt', el.value),
  depart: el => setFlightTime('departAt', el.value),
  restaurant: el => { selectDiningRestaurant(pbDining(el), el.value); refreshDining(); },
  meal: el => { if (changeDiningMeal(pbDining(el), el.value)) refreshDining(); else budgetChanged(); },
  date: el => setDiningField(pbDining(el), 'date', el.value),
  'res-pay': el => { const res = pbDining(el); setReservationPlan(res, { credit: el.value, twoCredits: res.twoCredits }); },
  'res-two': el => { const res = pbDining(el); setReservationPlan(res, { credit: res.credit, twoCredits: el.checked }); },
  'extra-date': el => updateExtra(Number(el.dataset.id), 'date', el.value),
  'cruise-ship': el => setCruiseField('ship', el.value),
  'cruise-sail': el => setCruiseField('sailDate', el.value),
};

// Date and date-time pickers fire `change` as each part is picked (day, hour, minutes, AM/PM), and a re-render replaces the input and
// closes the picker. While the field has focus a change refreshes only the live pieces; the full render (a desktop reservation moving
// day, events re-sorting) runs once focus leaves it. A tap elsewhere ends the picker: that render waits for the tap's click, or the
// click would land on a replaced node and be lost.
const PB_LIVE_CHANGES = new Set(['checkin', 'checkout', 'arrive', 'depart', 'date', 'extra-date', 'cruise-sail']);
const pbPicker = { dirty: false, pointerDown: false };

function pbRenderAfterPicker() {
  if (!pbPicker.dirty) return;
  pbPicker.dirty = false;
  pbRender(); // focus stays on whatever took it
}

// The next click (after its own handlers have run), or `ms` after the pointer lifts with no click (a scroll).
function pbAfterClick(fn, ms = 400) {
  let done = false;
  const run = () => { if (!done) { done = true; document.removeEventListener('click', run, true); setTimeout(fn, 0); } };
  document.addEventListener('click', run, true);
  document.addEventListener('pointerup', () => setTimeout(run, ms), { capture: true, once: true });
  document.addEventListener('pointercancel', () => setTimeout(run, ms), { capture: true, once: true });
}

function onDateFocusOut(e) {
  if (!pbPicker.dirty || !PB_LIVE_CHANGES.has(e.target.dataset?.field)) return;
  if (pbPicker.pointerDown) pbAfterClick(pbRenderAfterPicker);
  else setTimeout(pbRenderAfterPicker, 0); // after focus has moved, so the render can give it back
}

function onBudgetInput(e) {
  const write = PB_TYPED[e.target.dataset.field];
  if (!write) return;
  write(e.target); // the setter's recalcTotals refreshes the live pieces (renderPhoneBudget)
}

function onBudgetChange(e) {
  const write = PB_CHANGED[e.target.dataset.field];
  if (!write) return;
  write(e.target);
  if (PB_LIVE_CHANGES.has(e.target.dataset.field) && document.activeElement === e.target) { // picker still open: keep the input
    pbPicker.dirty = true;
    renderPhoneBudget();
    return;
  }
  pbPicker.dirty = false;
  const next = pbFocusNext;
  pbFocusNext = null;
  pbRender(next); // default (null): focus stays on the control used
}

function onSheetInput(e) {
  if (e.target.dataset.field !== 'add-query') return;
  pbState.filter.query = e.target.value;
  pbRefreshResults(pbSheetEl());
}

function onSheetChange(e) {
  if (pbFilterField(e.target)) renderDiningSheet(pbFieldSelector(e.target));
}

// ── Wiring ────────────────────────────────────────────────────────────────────
// Escape: the add sheet, then back one screen, then (from the overview) back to Plan, as the old panel's Escape did.
function onBudgetEscape(e) {
  if (e.key !== 'Escape' || !pbActive()) return;
  if (!pbSheetEl().hidden && pbState.filtersOpen) renderDiningSheet(PB_FILTER_ACTS['filters-close']());
  else if (!pbSheetEl().hidden) closeDiningSheet();
  else if (pbState.screen !== 'overview') pbBack();
  else setPhoneTab('plan');
}

function wirePhoneBudget() {
  const screen = pbScreenEl();
  if (!screen) return;
  screen.addEventListener('click', onBudgetClick);
  screen.addEventListener('input', onBudgetInput);
  screen.addEventListener('change', onBudgetChange);
  screen.addEventListener('focusout', onDateFocusOut);
  document.addEventListener('pointerdown', () => { pbPicker.pointerDown = true; }, true);
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => { pbPicker.pointerDown = false; }, true);
  screen.addEventListener('keydown', onDiningTabKey);
  const sheet = pbSheetEl();
  sheet.addEventListener('click', onSheetClick);
  sheet.addEventListener('input', onSheetInput);
  sheet.addEventListener('change', onSheetChange);
  sheet.addEventListener('keydown', onSheetKeydown);
  pbEl('.pb-backdrop').addEventListener('click', () => closeDiningSheet());
  document.addEventListener('keydown', onBudgetEscape);
  // Crossing the breakpoint: to desktop, the old panel's controls are re-mirrored from the state the phone editors wrote; to phone, redraw.
  window.matchMedia(PHONE_QUERY).addEventListener('change', () => {
    if (!phoneMode()) { closeDiningSheet(false); syncBudgetPanelFromState(); } else if (pbActive()) pbRender();
  });
}

wirePhoneBudget();
