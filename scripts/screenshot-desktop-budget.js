// Desktop budget editor states (step 7b) for scripts/screenshot.js (dev-only). Desktop size (the default), so they run in the default dump; `db:hotels` and
// `db:dining` are also dumped in the Park Day theme. Each opens the editor from the budget column's line, like a user.
//   db:hotels, db:tickets, db:flights, db:ll, db:dining, db:transport
//                    the editor open on that item: dialog semantics, heading focused, aria-current on the rail button, and the header amount, the rail's
//                    amount and total, the budget column, the phone summary and the cost bar all agree
//   db:cruise        the same with a cruise on the trip;   db:cruise-off   Cruise listed as "off", its panel offers "Add a cruise"
//   db:transport-other  Getting around with Mears on and an other-transport amount typed (both count)
//   db:dining-add    the add-a-meal search open under a day (searched, Characters on)
//   db:nav           open / close / focus rules: line -> editor -> Escape (focus back on the line), header Budget button and the Close button, the cost bar
//                    routes, the rail moves between items without losing focus, a scrim click closes, Tab stays inside, Escape closes the add panel first
//   db:edit-guests   Who's going from the rail (scripts/screenshot-guests.js, same flow as pb:edit-guests)
//   db:edit-hotels, db:edit-dining, db:edit-flights, db:edit-tickets, db:edit-transport, db:edit-cruise, db:edit-ll
//                    each edit reaches getAppState(), the editor's amount, the rail total, the budget column, the phone summary and the cost bar
// Assertion states fail the dump (exit 1) like the others.

const { report, chipRowReport } = require('./phone-common');
const { guestsEdit, guestsReport } = require('./screenshot-guests');
const { PB_TRIP, CRUISE_TRIP } = require('./screenshot-phone-budget');

const COST_CELLS = { hotels: 'cs-hotel-val', tickets: 'cs-tickets-val', flights: 'cs-flights-val', dining: 'cs-dining-val', transport: 'cs-transport-val', cruise: 'cs-cruise-val' };
const PREMIER_TRIP = { ...PB_TRIP, showPremierPass: true };
const ITEMS = ['hotels', 'tickets', 'flights', 'll', 'dining', 'transport'];
const EDITOR = '.desk-budget:not([hidden])';

async function loadTrip(page, applyTripFixture, trip = PB_TRIP) {
  await page.evaluate(() => { document.getElementById('trip-name-text').textContent = 'Christmas Week'; });
  await applyTripFixture(page, trip);
  await page.waitForSelector('.dk-card');
}

async function openLine(page, key) {
  await page.click(`.dk-line[data-line="${key}"]`);
  await page.waitForSelector(`${EDITOR} [data-screen="${key}"]`);
}

// Everything the assertions compare, read after an edit.
const snap = page => page.evaluate((cells) => {
  const text = sel => document.querySelector(sel)?.textContent;
  const cost = id => document.getElementById(id).textContent;
  return {
    app: JSON.parse(JSON.stringify(getAppState())), amount: text('.desk-budget .pb-amount'), math: text('.desk-budget .pb-math'), rail: text('[data-rail="total"]'),
    column: text('.dk-total'), summary: text('.phone-summary .ps-total'), costBar: cost('cs-total-val'), llCells: [cost('cs-llsp-val'), cost('cs-llmp-val'), cost('cs-llpp-val')],
    cell: Object.fromEntries(Object.entries(cells).map(([k, id]) => [k, cost(id)])),
    railAmt: Object.fromEntries([...document.querySelectorAll('[data-rail^="amt-"]')].map(n => [n.dataset.rail.slice(4), n.textContent])),
  };
}, COST_CELLS);

const all = (...conditions) => conditions.every(Boolean);
const num = value => Number(String(value).replace(/[^0-9.]/g, ''));
const money = n => `$${Math.round(n).toLocaleString('en-US')}`;
const figure = (s, key) => (key === 'll' ? money(s.llCells.reduce((sum, c) => sum + num(c), 0)) : s.cell[key]);
// The rail total, the budget column, the phone summary and the cost bar say one total; the item's own figures are its cost bar cell.
const totalsAgree = s => all(s.rail === s.column, s.column === s.summary, s.summary === s.costBar);
const agrees = (s, key) => all(totalsAgree(s), s.amount === figure(s, key), s.railAmt[key] === figure(s, key));

async function dialogState(page) {
  return page.evaluate(() => {
    const root = document.querySelector('.desk-budget');
    const active = document.activeElement;
    return {
      shown: !root.hidden, role: root.getAttribute('role'), modal: root.getAttribute('aria-modal'), label: root.getAttribute('aria-label'),
      headingFocus: active.classList.contains('pb-title') && active.tagName === 'H2', scrim: !document.querySelector('.db-scrim').hidden,
      current: [...document.querySelectorAll('.db-nav[aria-current]')].map(b => b.dataset.item), items: [...document.querySelectorAll('.db-nav')].map(b => b.dataset.item),
      oldPanelOpen: document.getElementById('budget-panel').classList.contains('open') || !document.getElementById('budget-panel').hidden,
    };
  });
}

async function openedCheck(page, key) {
  const d = await dialogState(page);
  const s = await snap(page);
  report(`the ${key} editor opens as a dialog, focused, agreeing with the cost bar`, [
    ['dialog, aria-modal, labelled', all(d.shown, d.role === 'dialog', d.modal === 'true', d.label === 'Budget editor')], ['heading has focus, scrim shown', d.headingFocus && d.scrim],
    ['the rail lists every item with this one current', all(d.items.join() === 'guests,hotels,tickets,flights,ll,dining,diningPlan,transport,extras,cruise', d.current.join() === key)],
    ['amount, rail and budget column are the cost bar figures', agrees(s, key)], ['the old dark panel stayed closed', !d.oldPanelOpen],
  ]);
}

// ── Navigation ────────────────────────────────────────────────────────────────
const focusInfo = page => page.evaluate(() => ({
  inside: Boolean(document.activeElement.closest('.desk-budget')), act: document.activeElement.dataset.act, line: document.activeElement.dataset.line,
  id: document.activeElement.id, item: document.activeElement.dataset.item, cls: document.activeElement.className, field: document.activeElement.dataset.field,
}));
const isOpen = page => page.evaluate(() => !document.querySelector('.desk-budget').hidden);

async function openCloseCheck(page) {
  const out = {};
  await openLine(page, 'flights');
  out.opened = await dialogState(page);
  await page.keyboard.press('Escape');
  out.escClosed = !(await isOpen(page));
  out.escFocus = await focusInfo(page);
  await page.click('.dk-line[data-line="hotels"]'); // the header Budget button is gone (step 14): the budget column's first line opens the first item
  await page.waitForSelector(`${EDITOR} [data-screen="hotels"]`);
  out.headerOpened = await dialogState(page);
  await page.click('.desk-budget .pb-x');
  out.xClosed = !(await isOpen(page));
  out.xFocus = await focusInfo(page);
  await page.evaluate(() => document.getElementById('cs-dining').click());
  await page.waitForSelector(`${EDITOR} [data-screen="dining"]`);
  out.costBarDining = true;
  await page.evaluate(() => document.getElementById('cs-open-budget').click()); // the total: already open, goes to the first item
  await page.waitForSelector(`${EDITOR} [data-screen="hotels"]`);
  await page.mouse.click(60, 500);
  out.scrimClosed = !(await isOpen(page));
  return out;
}

async function railCheck(page) {
  await openLine(page, 'hotels');
  await page.click('.db-nav[data-item="dining"]');
  await page.waitForSelector(`${EDITOR} [data-screen="dining"]`);
  const after = await page.evaluate(() => ({
    current: [...document.querySelectorAll('.db-nav[aria-current]')].map(b => b.dataset.item), focus: document.activeElement.dataset.item, title: document.querySelector('.desk-budget .pb-title').textContent,
  }));
  const tabs = {};
  await page.focus('.desk-budget .pb-title');
  await page.keyboard.press('Shift+Tab');
  tabs.shiftWraps = (await focusInfo(page)).inside;
  await page.evaluate(() => { const items = [...document.querySelectorAll('.desk-budget button, .desk-budget input')].filter(el => !el.disabled && el.offsetParent !== null); items[items.length - 1].focus(); });
  await page.keyboard.press('Tab');
  tabs.tabWraps = (await focusInfo(page)).inside;
  await page.evaluate(() => { const sel = document.createElement('select'); sel.id = 'tab-probe'; sel.innerHTML = '<option>x</option>'; document.querySelector('.db-main').append(sel); sel.focus(); });
  await page.keyboard.press('Tab'); // a select in the last position must be a tab stop: Tab wraps to the dialog's first control
  tabs.selectWraps = (await focusInfo(page)).inside;
  await page.evaluate(() => document.getElementById('tab-probe').remove());
  await page.keyboard.press('Escape');
  return { after, tabs };
}

async function addPanelCheck(page) {
  await openLine(page, 'dining');
  await page.click('[data-act="dining-add"][data-date="2026-12-25"]');
  const opened = await page.evaluate(() => ({
    focus: document.activeElement.dataset.field, expanded: document.querySelector('[data-act="dining-add"][data-date="2026-12-25"]').getAttribute('aria-expanded'),
    underDay: Boolean(document.querySelector('.db-day .db-add [data-field="add-query"]')) && document.querySelector('.db-add').closest('.db-day').querySelector('[data-act="dining-add"]').dataset.date === '2026-12-25',
    label: document.querySelector('.db-add').getAttribute('aria-label'), sheetHidden: document.querySelector('.pb-sheet').hidden,
  }));
  await page.keyboard.press('Escape');
  const afterEsc = await page.evaluate(() => ({ panel: document.querySelector('.db-add') === null, still: !document.querySelector('.desk-budget').hidden, focus: [document.activeElement.dataset.act, document.activeElement.dataset.date] }));
  await page.keyboard.press('Escape');
  return { opened, afterEsc, closed: !(await isOpen(page)) };
}

async function seatsCheck(page) {
  await openLine(page, 'flights');
  await page.click('.desk-budget [data-item="guests"][data-act="open"]');
  await page.waitForSelector(`${EDITOR} [data-screen="guests"]`);
  return page.evaluate(() => ({ screen: document.querySelector('.db-main [data-screen]').dataset.screen, current: document.querySelector('.db-nav[aria-current]').dataset.item, editor: !document.querySelector('.desk-budget').hidden }));
}

function navReport(o, rail, add, seats) {
  report('the desktop budget editor opens, closes and manages focus like a dialog', [
    ['a budget line opens it on that item; Escape closes it and focus returns to the line', all(o.opened.current[0] === 'flights', o.escClosed, o.escFocus.act === 'budget-line', o.escFocus.line === 'flights')],
    ['the Hotels line opens the first item; the Close button closes it and focus returns to the line', all(o.headerOpened.current[0] === 'hotels', o.headerOpened.headingFocus, o.xClosed, o.xFocus.act === 'budget-line', o.xFocus.line === 'hotels')],
    ['the cost bar routes to its item (dining) and the total to the first', o.costBarDining],
    ['a click on the scrim closes it', o.scrimClosed],
    ['a rail click switches item, moves aria-current and keeps focus on that button', all(rail.after.current.join() === 'dining', rail.after.focus === 'dining', rail.after.title === 'Dining')],
    ['Tab and Shift+Tab stay inside the dialog, also from a select in the last position', rail.tabs.shiftWraps && rail.tabs.tabWraps && rail.tabs.selectWraps],
    ['+ Add opens the search under its day (labelled, search focused, aria-expanded), not the phone sheet', all(add.opened.focus === 'add-query', add.opened.expanded === 'true', add.opened.underDay, add.opened.label.includes('FRI'), add.opened.sheetHidden)],
    ['Escape closes the add panel first, focus back on its + Add; a second Escape closes the editor', all(add.afterEsc.panel, add.afterEsc.still, add.afterEsc.focus.join() === 'dining-add,2026-12-25', add.closed)],
    ["Seats opens Who's going in the same editor and the rail marks it", all(seats.screen === 'guests', seats.current === 'guests', seats.editor)],
  ]);
}

// ── Edits ─────────────────────────────────────────────────────────────────────
async function hotelsEdit(page) {
  const s = {};
  await openLine(page, 'hotels');
  const rate = '[data-field="rate"][data-id="1"]';
  await page.fill(rate, '500');
  s.rate = await snap(page);
  await page.selectOption('[data-field="resort"][data-id="1"]', { label: 'Caribbean Beach Resort' });
  s.resort = await snap(page);
  await page.click('[data-act="hotel-mode"][data-id="1"][data-value="total"]');
  await page.fill(rate, '1600');
  s.total = await snap(page);
  await page.fill('[data-field="checkout"][data-id="1"]', '2026-12-25');
  await page.click('[data-act="hotel-add"]');
  await page.waitForSelector('[data-field="rate"][data-id="2"]');
  await page.fill('[data-field="checkin"][data-id="2"]', '2026-12-25');
  await page.fill('[data-field="checkout"][data-id="2"]', '2026-12-26');
  await page.fill('[data-field="rate"][data-id="2"]', '100');
  s.second = await snap(page);
  await page.fill('[data-field="checkin"][data-id="2"]', '2026-12-24'); // overlaps the first stay: neither counts
  s.overlap = await snap(page);
  s.overlapUi = await page.evaluate(() => ({ warn: document.querySelectorAll('.pb-note.is-warn').length, tone: document.querySelector('.pb-status').dataset.tone }));
  await page.click('[data-act="hotel-remove"][data-id="2"]');
  s.removed = await snap(page);
  return s;
}

function hotelsReport(s) {
  report('desktop hotel edits reach state, the amount, the rail, the column and the cost bar', [
    ['rate 500 x 4 nights = $2,000', all(s.rate.app.hotels[0].rateValue === 500, s.rate.amount === '$2,000', agrees(s.rate, 'hotels'))],
    ['resort changed in state', all(s.resort.app.hotels[0].resort === 'Caribbean Beach Resort', agrees(s.resort, 'hotels'))],
    ['Whole stay $1,600', all(s.total.app.hotels[0].rateMode === 'total', s.total.amount === '$1,600', agrees(s.total, 'hotels'))],
    ['a second stay Dec 25-26 at $100 = $1,700', all(s.second.app.hotels.length === 2, s.second.amount === '$1,700', agrees(s.second, 'hotels'))],
    ['overlap: both excluded, warnings and red night status', all(s.overlap.amount === '$0', agrees(s.overlap, 'hotels'), s.overlapUi.warn === 2, s.overlapUi.tone === 'overlap')],
    ['removing the stay restores $1,600', all(s.removed.app.hotels.length === 1, s.removed.amount === '$1,600', agrees(s.removed, 'hotels'))],
  ]);
}

async function diningEdit(page) {
  const s = {};
  await openLine(page, 'dining');
  await page.click('[data-act="dining-add"][data-date="2026-12-23"]');
  await page.fill('[data-field="add-query"]', 'chef');
  s.results = await page.evaluate(() => [...document.querySelectorAll('.pb-pick b:first-child')].map(b => b.textContent));
  await page.click('.pb-pick');
  await page.waitForSelector('[data-field="adults"][data-id="2"]');
  s.added = await snap(page);
  s.addedUi = await page.evaluate(() => ({
    panelGone: document.querySelector('.db-add') === null, focus: [document.activeElement.dataset.field, document.activeElement.dataset.id],
    inDay: document.querySelector('.db-res [data-field="adults"][data-id="2"]').closest('.db-day').querySelector('[data-act="dining-add"]').dataset.date, cards: document.querySelectorAll('.db-res').length,
  }));
  await page.fill('[data-field="adults"][data-id="2"]', '3');
  s.adults = await snap(page);
  await page.fill('[data-field="children"][data-id="2"]', '1');
  await page.fill('[data-field="child-cost"][data-id="2"]', '20');
  s.child = await snap(page);
  const party = () => page.evaluate(() => document.querySelector('[data-live="party-2"]').textContent);
  s.partyChild = await party();
  await page.fill('[data-field="children"][data-id="2"]', '2');
  s.partyTwo = [await party(), await page.evaluate(() => document.querySelector('[data-live="res-2"]').textContent)];
  await page.fill('[data-field="child-cost"][data-id="2"]', '25');
  s.partyPrice = await party();
  await page.fill('[data-field="children"][data-id="2"]', '0');
  s.partyNone = await party();
  await page.fill('[data-field="children"][data-id="2"]', '1');
  await page.fill('[data-field="child-cost"][data-id="2"]', '20');
  await page.selectOption('[data-field="meal"][data-id="2"]', 'Breakfast');
  s.meal = await snap(page);
  s.live = await page.evaluate(() => document.querySelector('[data-live="res-2"]').textContent);
  await page.click('[data-act="dining-remove"][data-id="2"]');
  s.removed = await snap(page);
  return s;
}

const diningSub = r => (r.adults ?? 0) * (r.costPerPerson || 0) + (r.children || 0) * (r.childCostPerPerson || 0);

function diningReport(s) {
  const added = s.added.app.dining[1];
  report('desktop dining edits reach state, the amount, the rail, the column and the cost bar', [
    ['search "chef" lists matching restaurants', all(s.results.length > 0, s.results.some(n => /Chef Mickey/.test(n)))],
    ['a pick on the Dec 23 row adds a priced reservation for the whole party, under that day', all(added.date === '2026-12-23T18:00', added.adults === 2, added.costPerPerson > 0, s.addedUi.inDay === '2026-12-23')],
    ['the add panel closed, two cards, focus in the new card, totals agree', all(s.addedUi.panelGone, s.addedUi.cards === 2, s.addedUi.focus.join() === 'restaurant,2', agrees(s.added, 'dining'))],
    ['adults 3 re-totals the header, the rail and the card', all(s.adults.app.dining[1].adults === 3, agrees(s.adults, 'dining'))],
    ['a child and its price add to it', all(s.child.app.dining[1].children === 1, s.child.app.dining[1].childCostPerPerson === 20, agrees(s.child, 'dining'))],
    ['the math line follows Children and Child price, and its amount matches', (() => {
      const c = s.child.app.dining[1], a = `${c.adults} adults × ${money(c.costPerPerson)}`;
      return all(s.partyChild === `${a} + 1 child × $20`, s.partyTwo[0] === `${a} + 2 children × $20`, s.partyTwo[1] === money(c.adults * c.costPerPerson + 40),
        s.partyPrice === `${a} + 2 children × $25`, s.partyNone === a);
    })()],
    ['Breakfast re-prices from the restaurant and the card amount follows', all(s.meal.app.dining[1].meal === 'Breakfast', agrees(s.meal, 'dining'), s.live === money(diningSub(s.meal.app.dining[1])))],
    ['remove leaves the first reservation', all(s.removed.app.dining.length === 1, agrees(s.removed, 'dining'))],
  ]);
}

async function flightsEdit(page) {
  const s = {};
  await openLine(page, 'flights');
  await page.fill('[data-field="fare"]', '500');
  s.fare = await snap(page);
  await page.click('[data-act="flights-mode"][data-value="total"]');
  s.total = await snap(page);
  await page.fill('[data-field="arrive"]', '2026-12-22T10:30');
  await page.fill('[data-field="depart"]', '2026-12-26T18:00');
  s.times = await snap(page);
  s.planLines = await page.evaluate(() => [...document.querySelectorAll('.phone-agenda .ph-flight')].map(el => el.textContent));
  await page.click('.desk-budget [data-item="guests"][data-act="open"]');
  await page.click('[data-screen="guests"] [data-act="guest-step"][data-field="ages10plus"][data-dir="1"]');
  await page.click('.db-nav[data-item="flights"]');
  s.seats = await snap(page);
  return s;
}

function flightsReport(s) {
  report('desktop flight edits reach state, the amount, the rail, the column and the cost bar', [
    ['$500 per person x 2 seats = $1,000', all(s.fare.app.flights === 500, s.fare.amount === '$1,000', agrees(s.fare, 'flights'))],
    ['Whole party: $500', all(s.total.app.flightsMode === 'total', s.total.amount === '$500', agrees(s.total, 'flights'))],
    ['arrival and departure saved and shown on Plan', all(s.times.app.arriveAt === '2026-12-22T10:30', s.times.app.departAt === '2026-12-26T18:00', s.planLines.length === 2)],
    ['a guest added in Who\'s going shows in the Flights editor and the rail', all(s.seats.app.travelers === 3, s.seats.math === 'Price for the whole party', agrees(s.seats, 'flights'))],
  ]);
}

async function ticketsEdit(page) {
  const s = {};
  await openLine(page, 'tickets');
  await page.fill('[data-field="ticket-price"]', '200');
  s.price = await snap(page);
  await page.click('[data-field="annual-pass"]');
  s.pass = await snap(page);
  s.disabled = await page.evaluate(() => document.querySelector('[data-field="ticket-price"]').disabled);
  await page.click('[data-field="annual-pass"]');
  s.off = await snap(page);
  return s;
}

function ticketsReport(s) {
  report('desktop ticket edits reach state, the amount, the rail, the column and the cost bar', [
    ['$200 x 2 guests x 5 days = $2,000', all(s.price.app.ticketPerPersonPerDay === 200, s.price.amount === '$2,000', agrees(s.price, 'tickets'))],
    ['Annual Pass: the logo (no dollar text) in the header and the rail (the cost bar cell is blank), price disabled', all(s.pass.app.annualPass === true, s.pass.amount === '', s.pass.railAmt.tickets === '', s.disabled, totalsAgree(s.pass))],
    ['off again clears the price, as the old panel does', all(s.off.app.annualPass === false, s.off.app.ticketPerPersonPerDay === 0, agrees(s.off, 'tickets'))],
  ]);
}

async function transportEdit(page) {
  const s = {};
  await openLine(page, 'transport');
  await page.click('.desk-budget [data-item="guests"][data-act="open"]');
  await page.click('[data-screen="guests"] [data-act="guest-step"][data-field="ages3to9"][data-dir="1"]');
  await page.click('.db-nav[data-item="transport"]');
  s.step = await snap(page);
  await page.click('[data-act="mears-ways"][data-value="1"]');
  s.oneWay = await snap(page);
  await page.fill('[data-field="transport-amount"]', '75');
  s.amount = await snap(page);
  await page.click('[data-field="mears-on"]');
  s.mearsOff = await snap(page);
  await page.click('[data-field="mears-on"]');
  s.back = await snap(page);
  return s;
}

function transportReport(s) {
  report('desktop transport edits reach state, the amount, the rail, the column and the cost bar; Mears and other transport both count', [
    ['one more child: (2x16 + 13) x 2 ways = $90', all(s.step.app.mears.ages3to9 === 1, s.step.app.transport === 90, s.step.app.otherTransport === 0, agrees(s.step, 'transport'))],
    ['one way: $45', all(s.oneWay.app.mears.ways === 1, s.oneWay.app.transport === 45, agrees(s.oneWay, 'transport'))],
    ['an other amount of $75 keeps Mears on: $120', all(s.amount.app.mears.enabled === true, s.amount.app.otherTransport === 75, s.amount.app.transport === 120, s.amount.amount === '$120', agrees(s.amount, 'transport'))],
    ['Mears off keeps the other amount: $75', all(s.mearsOff.app.mears.enabled === false, s.mearsOff.app.otherTransport === 75, s.mearsOff.app.transport === 75, s.mearsOff.amount === '$75', agrees(s.mearsOff, 'transport'))],
    ['Mears on again: $45 + $75 = $120', all(s.back.app.mears.enabled === true, s.back.app.otherTransport === 75, s.back.app.transport === 120, agrees(s.back, 'transport'))],
  ]);
}

async function cruiseEdit(page) {
  const s = {};
  await openLine(page, 'cruise');
  await page.fill('[data-field="cruise-cabin"]', '3000');
  await page.fill('[data-field="cruise-fees"]', '400');
  await page.fill('[data-field="cruise-onboard"]', '100');
  s.money = await snap(page);
  await page.fill('[data-field="cruise-nights"]', '4');
  await page.selectOption('[data-field="cruise-ship"]', 'Disney Dream');
  s.fields = await snap(page);
  await page.click('[data-act="cruise-remove"]');
  s.removed = await snap(page);
  s.removedUi = await page.evaluate(() => ({
    screen: document.querySelector('.desk-budget .pb-editor').dataset.screen, add: Boolean(document.querySelector('[data-act="cruise-add"]')), off: document.querySelector('.db-nav[data-item="cruise"]').classList.contains('is-off'),
    switchOn: document.getElementById('toggle-cruise').checked, focus: document.activeElement.className,
  }));
  await page.click('[data-act="cruise-add"]');
  s.added = await snap(page);
  s.addedUi = await page.evaluate(() => [document.getElementById('toggle-cruise').checked, Boolean(document.querySelector('[data-field="cruise-cabin"]'))]);
  return s;
}

function cruiseReport(s) {
  report('desktop cruise edits reach state, the amount, the rail, the column and the cost bar', [
    ['cabin, fees and onboard total $3,500', all(s.money.app.cruise.cabinCost === 3000, s.money.amount === '$3,500', agrees(s.money, 'cruise'))],
    ['nights and ship saved', all(s.fields.app.cruise.nights === 4, s.fields.app.cruise.ship === 'Disney Dream')],
    ['Remove turns the cruise off everywhere: the rail says off, the panel offers to add it, the switch is unchecked', all(s.removed.app.cruise.enabled === false, s.removedUi.off, s.removedUi.add, !s.removedUi.switchOn, s.removedUi.focus === 'pb-title', totalsAgree(s.removed))],
    ['"Add a cruise" turns it back on (switch checked, fields shown)', all(s.added.app.cruise.enabled === true, s.addedUi[0], s.addedUi[1], totalsAgree(s.added))],
  ]);
}

async function llEdit(page) {
  await openLine(page, 'll');
  const before = await page.evaluate(() => [...document.querySelectorAll('.pb-li')].map(li => li.textContent));
  const b = await snap(page);
  await page.click('[data-act="go-plan"]');
  const closed = await page.evaluate(() => ({ hidden: document.querySelector('.desk-budget').hidden, focus: document.activeElement.className }));
  await page.click('.dk-card[data-date="2026-12-23"]');
  await page.click('.dk-park[data-park="mk"] [data-act="multi"]');
  await page.click('.dk-card[data-date="2026-12-24"]');
  await page.click('.dk-park[data-park="mk"] [data-act="premier"]'); // a Premier Pass pick (Premier is on for this trip)
  await openLine(page, 'll');
  const after = await snap(page);
  const days = await page.evaluate(() => [...document.querySelectorAll('.pb-dh')].map(h => h.textContent));
  return { before, b, closed, after, days };
}

function llReport(s) {
  report('the desktop Lightning Lane editor lists the picks made on the day view and is read only', [
    ['lists the Dec 22 picks', all(s.before.length === 2, /Multi Pass/.test(s.before.join()), /Seven Dwarfs/.test(s.before.join()))],
    ['amount and rail = single + multi in the cost bar', all(s.b.amount === figure(s.b, 'll'), s.b.railAmt.ll === figure(s.b, 'll'), totalsAgree(s.b))],
    ['"Pick more on Plan" closes the editor and focuses the day heading', all(s.closed.hidden, s.closed.focus.includes('dk-h1'))],
    ['a Dec 23 Multi Pass and a Dec 24 Premier Pick on the day view show up and raise the total (rail, header, column and cost bar agree, Premier included)', all(s.days.some(d => d.startsWith('Wed, Dec 23')), s.days.some(d => d.startsWith('Thu, Dec 24')), num(s.after.llCells[2]) > 0, s.after.railAmt.ll === figure(s.after, 'll'), totalsAgree(s.after), num(s.after.amount) > num(s.b.amount), s.after.amount === figure(s.after, 'll'))],
  ]);
}

function deskBudgetStates({ applyTripFixture }) {
  const trip = t => page => loadTrip(page, applyTripFixture, t);
  const open = (key, t) => async (page) => { await trip(t)(page); await openLine(page, key); };
  const checked = (key, t) => async (page) => { await open(key, t)(page); await openedCheck(page, key); };
  const edit = (run, check, t) => async (page) => { await trip(t)(page); check(await run(page)); };
  return {
    ...Object.fromEntries(ITEMS.map(key => [`db:${key}`, checked(key)])),
    'db:cruise': checked('cruise', CRUISE_TRIP),
    async 'db:cruise-off'(page) {
      await loadTrip(page, applyTripFixture);
      await page.click('.dk-line[data-line="hotels"]');
      await page.click('.db-nav[data-item="cruise"]');
      await page.waitForSelector(`${EDITOR} [data-act="cruise-add"]`);
    },
    async 'db:transport-other'(page) { await open('transport')(page); await page.fill('[data-field="transport-amount"]', '25'); },
    async 'db:dining-add'(page) {
      await open('dining')(page);
      await page.click('[data-act="dining-add"][data-date="2026-12-25"]');
      await page.fill('[data-field="add-query"]', 'mickey');
      await page.click('[data-act="add-chars"]');
      await chipRowReport(page, 'desktop');
    },
    async 'db:nav'(page) {
      await loadTrip(page, applyTripFixture);
      const o = await openCloseCheck(page);
      const rail = await railCheck(page);
      const add = await addPanelCheck(page);
      navReport(o, rail, add, await seatsCheck(page));
    },
    'db:edit-hotels': edit(hotelsEdit, hotelsReport), 'db:edit-dining': edit(diningEdit, diningReport), 'db:edit-flights': edit(flightsEdit, flightsReport),
    'db:edit-tickets': edit(ticketsEdit, ticketsReport), 'db:edit-transport': edit(transportEdit, transportReport), 'db:edit-cruise': edit(cruiseEdit, cruiseReport, CRUISE_TRIP),
    'db:edit-ll': edit(llEdit, llReport, PREMIER_TRIP),
    async 'db:edit-guests'(page) {
      await loadTrip(page, applyTripFixture);
      await openLine(page, 'hotels');
      await page.click('.db-nav[data-item="guests"]');
      await page.waitForSelector(`${EDITOR} [data-screen="guests"]`);
      guestsReport('desktop', await guestsEdit(page));
    },
  };
}

const DESK_BUDGET_STATES = [
  ...ITEMS.map(key => `db:${key}`), 'db:cruise', 'db:cruise-off', 'db:transport-other', 'db:dining-add', 'db:nav',
  'db:edit-hotels', 'db:edit-dining', 'db:edit-flights', 'db:edit-tickets', 'db:edit-transport', 'db:edit-cruise', 'db:edit-ll', 'db:edit-guests',
];

module.exports = { deskBudgetStates, DESK_BUDGET_STATES };
