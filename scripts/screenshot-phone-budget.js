// Phone Budget states (step 7a) for scripts/screenshot.js (dev-only). Run with @phone, e.g. `pb:overview@phone`, `pb:hotels@phone#park-day`.
//   pb:overview            the Budget tab: summary card, breakdown bar, one tile per item; asserts each tile's amount is the cost bar's figure
//   pb:hotels, pb:tickets, pb:flights, pb:ll, pb:dining, pb:transport, pb:cruise
//                          each editor open (opened by tapping its tile); assert the heading has focus and the header amount is the cost bar's
//   pb:transport-other     the transport editor with Mears on and an other-transport amount typed (both count)
//   pb:dining-edit         one reservation's fields;   pb:dining-add   the add-a-meal sheet (searched, one result)
//   pb:nav                 Back / Escape / focus rules: tile -> editor (focus on the heading) -> Back (focus on the tile) -> Escape -> Plan
//   pb:edit-hotels         asserts hotel edits reach getAppState(), the editor amount, the summary card and the cost bar (resort, rate, mode, dates,
//                          add / overlap / remove a stay)
//   pb:edit-dining         asserts add-from-search, edit fields, re-price on meal change and remove
//   pb:edit-flights, pb:edit-tickets, pb:edit-transport, pb:edit-cruise
//                          the same for each remaining editor; edit-transport ends by checking the old desktop panel is mirrored on resize
//   pb:edit-guests         Who's going: steppers reach guests + travelers + the Mears ages, tickets / flights / Mears / riders cap follow (scripts/screenshot-guests.js)
//   pb:edit-ll             the Lightning Lane editor lists the picks made on Plan and its total tracks a pick change
// Assertion states fail the dump (exit 1) like the others. Phone states only: the dump runs them through DUMP_VARIANTS (with @phone).

const { PHONE_TRIP, report, chipRowReport } = require('./phone-common');
const { guestsEdit, guestsReport } = require('./screenshot-guests');

const PARK_FARE = 'dd39f200-6465-42e6-bff1-6a8b25512e6e'; // 1900 Park Fare in data/dining-data.json

const PB_TRIP = {
  ...PHONE_TRIP, flights: 420, ticketPerPersonPerDay: 150,
  guests: { ages10plus: 2, ages3to9: 0, under3: 0 }, mears: { enabled: true, under3: 0, ages3to9: 0, ages10plus: 2, ways: 2 }, otherTransport: 0,
  dining: [{ id: 1, restaurantId: PARK_FARE, _nameInput: '1900 Park Fare', date: '2026-12-24T18:00', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 69, childCostPerPerson: 44 }],
};
const CRUISE_TRIP = { ...PB_TRIP, cruise: { enabled: true, ship: 'Disney Wish', sailDate: '2026-12-27', nights: 3, cabinCost: 2400, portFees: 350, onboard: 200 } };

const COST_CELLS = { hotels: 'cs-hotel-val', tickets: 'cs-tickets-val', flights: 'cs-flights-val', dining: 'cs-dining-val', transport: 'cs-transport-val', cruise: 'cs-cruise-val' };

async function openBudgetTab(page, applyTripFixture, trip = PB_TRIP) {
  await page.evaluate(() => { document.getElementById('trip-name-text').textContent = 'Christmas Week'; });
  await applyTripFixture(page, trip);
  await page.waitForSelector('.phone-agenda .ph-day');
  await page.click('.phone-tab[data-tab="budget"]');
  await page.waitForSelector('.pb-tile');
}

async function openItem(page, key) {
  await page.click(`.pb-tile[data-item="${key}"]`);
  await page.waitForSelector(`.pb-editor[data-screen="${key}"]`);
}

// Everything the assertions compare, read after an edit: the saved state, the editor's own amount, the summary card and the cost bar.
const snap = page => page.evaluate((cells) => {
  const text = id => document.getElementById(id).textContent;
  return {
    app: JSON.parse(JSON.stringify(getAppState())), amount: document.querySelector('.pb-amount')?.textContent, math: document.querySelector('.pb-math')?.textContent,
    summary: document.querySelector('.phone-summary .ps-total').textContent, costBar: text('cs-total-val'), llCells: [text('cs-llsp-val'), text('cs-llmp-val'), text('cs-llpp-val')],
    cell: Object.fromEntries(Object.entries(cells).map(([k, id]) => [k, document.getElementById(id)?.textContent])),
    focus: document.activeElement?.className || document.activeElement?.tagName,
  };
}, COST_CELLS);

// Every condition holds (a call, so a long check does not count towards the lint's complexity limit).
const all = (...conditions) => conditions.every(Boolean);
const num = text => Number(String(text).replace(/[^0-9.]/g, ''));
// The editor's amount, the summary card and the cost bar all say the same thing.
const agrees = (s, key) => s.summary === s.costBar && s.amount === s.cell[key];

async function overviewCheck(page) {
  const r = await page.evaluate(() => ({
    tiles: [...document.querySelectorAll('.pb-tile')].map(t => [t.dataset.item, t.querySelector('b').textContent]),
    bar: document.querySelector('.pb-bar').getAttribute('aria-label'), segs: document.querySelectorAll('.pb-seg').length,
    summaryShown: getComputedStyle(document.querySelector('.phone-summary')).display, summary: document.querySelector('.phone-summary .ps-total').textContent,
    costBar: document.getElementById('cs-total-val').textContent, per: document.querySelector('.ps-per-person').textContent,
    cells: ['cs-hotel-val', 'cs-tickets-val', 'cs-flights-val', 'cs-dining-val', 'cs-transport-val'].map(id => document.getElementById(id).textContent),
    llCells: ['cs-llsp-val', 'cs-llmp-val', 'cs-llpp-val'].map(id => document.getElementById(id).textContent),
    pb: document.body.dataset.pb,
  }));
  const t = Object.fromEntries(r.tiles);
  report('budget overview tiles show the cost bar figures', [
    ['seven tiles (the Dining plan is part of Dining, Events & extras last), no cruise', r.tiles.map(x => x[0]).join() === 'hotels,tickets,flights,ll,dining,transport,extras'],
    ['hotels, tickets, flights, dining, transport match the cost bar', [t.hotels, t.tickets, t.flights, t.dining, t.transport].join() === r.cells.join()],
    ['Lightning Lane tile = single + multi + premier', num(t.ll) === num(r.llCells[0]) + num(r.llCells[1]) + num(r.llCells[2])],
    ['summary card shown with the cost bar total', all(r.summaryShown === 'block', r.summary === r.costBar, r.per.includes('/ person'))],
    ['bar has a segment per item with an amount and says the shares', all(r.segs === 6, /^Hotels \d+%/.test(r.bar))], ['overview mode', r.pb === 'overview'],
  ]);
}

async function editorCheck(page, key) {
  const s = await snap(page);
  const focus = await page.evaluate(() => document.activeElement.className);
  const ll = num(s.llCells[0]) + num(s.llCells[1]) + num(s.llCells[2]);
  report(`${key} editor opens focused with the cost bar amount`, [
    ['heading has focus', focus === 'pb-title'], ['summary card agrees with the cost bar', s.summary === s.costBar],
    ['amount is the cost bar figure', key === 'll' ? num(s.amount) === ll : s.amount === s.cell[key]],
  ]);
}

async function navCheck(page) {
  const out = {};
  await openItem(page, 'hotels');
  out.openFocus = await page.evaluate(() => document.activeElement.className);
  await page.click('.pb-back');
  out.backFocus = await page.evaluate(() => document.activeElement.dataset.item);
  await openItem(page, 'dining');
  await page.click('[data-act="dining-add"][data-date="2026-12-25"]');
  out.sheetFocus = await page.evaluate(() => document.activeElement.dataset.field || document.activeElement.className);
  out.sheetOpen = await page.evaluate(() => !document.querySelector('.pb-sheet').hidden && document.body.classList.contains('phone-sheet-open'));
  await page.keyboard.press('Escape');
  out.sheetClosed = await page.evaluate(() => document.querySelector('.pb-sheet').hidden && !document.body.classList.contains('phone-sheet-open'));
  out.afterSheet = await page.evaluate(() => [document.activeElement.dataset.act, document.activeElement.dataset.date, document.querySelector('.pb-editor').dataset.screen]);
  await page.click('[data-act="dining-edit"]');
  out.editScreen = await page.evaluate(() => [document.querySelector('.pb-editor').dataset.screen, document.activeElement.className, document.querySelector('.pb-back').textContent]);
  await page.keyboard.press('Escape');
  out.escEdit = await page.evaluate(() => [document.querySelector('.pb-editor').dataset.screen, document.activeElement.dataset.act, document.activeElement.dataset.id]);
  await page.keyboard.press('Escape');
  out.escItem = await page.evaluate(() => [document.querySelector('.pb-overview') !== null, document.activeElement.dataset.item]);
  await page.keyboard.press('Escape');
  out.escOverview = await page.evaluate(() => document.body.dataset.phoneTab);
  return out;
}

// ── Hotels ────────────────────────────────────────────────────────────────────
async function hotelsEdit(page) {
  const steps = {};
  await openItem(page, 'hotels');
  await page.click('[data-act="hotel-edit"][data-id="1"]'); // a saved stay is a card until Edit
  const stay = '[data-field="rate"][data-id="1"]';
  await page.fill(stay, '500');
  steps.rate = await snap(page);
  await page.selectOption('[data-field="resort"][data-id="1"]', { label: 'Caribbean Beach Resort' });
  steps.resort = await snap(page);
  await page.click('[data-act="hotel-mode"][data-id="1"][data-value="total"]');
  await page.fill(stay, '1600');
  steps.total = await snap(page);
  await page.fill('[data-field="checkout"][data-id="1"]', '2026-12-25');
  steps.checkout = await snap(page);
  await page.click('[data-act="hotel-add"]');
  await page.waitForSelector('[data-field="rate"][data-id="2"]');
  steps.added = await snap(page);
  await page.fill('[data-field="checkin"][data-id="2"]', '2026-12-25');
  await page.fill('[data-field="checkout"][data-id="2"]', '2026-12-26');
  await page.fill('[data-field="rate"][data-id="2"]', '100');
  steps.second = await snap(page);
  await page.fill('[data-field="checkin"][data-id="2"]', '2026-12-24'); // overlaps the first stay: neither counts
  steps.overlap = await snap(page);
  steps.overlapUi = await page.evaluate(() => ({ warn: document.querySelectorAll('.pb-note.is-warn').length, status: document.querySelector('.pb-status').dataset.tone }));
  await page.click('[data-act="hotel-remove"][data-id="2"]');
  steps.removed = await snap(page);
  return steps;
}

function hotelsReport(s) {
  report('hotel edits reach state, the amount, the summary and the cost bar', [
    ['rate 500 -> 4 nights = $2,000', all(s.rate.app.hotels[0].rateValue === 500, s.rate.app.hotels[0].ratePerNight === 500, s.rate.amount === '$2,000', agrees(s.rate, 'hotels'))],
    ['resort changed in state and the math still says nights', all(s.resort.app.hotels[0].resort === 'Caribbean Beach Resort', agrees(s.resort, 'hotels'))],
    ['Whole stay $1,600', all(s.total.app.hotels[0].rateMode === 'total', s.total.app.hotels[0].rateValue === 1600, s.total.amount === '$1,600', agrees(s.total, 'hotels'))],
    ['check-out Dec 25 (3 nights): a Whole stay price is unchanged', all(s.checkout.app.hotels[0].checkOut === '2026-12-25', s.checkout.amount === '$1,600', agrees(s.checkout, 'hotels'))],
    ['added stay is in state, still $1,600', all(s.added.app.hotels.length === 2, s.added.amount === '$1,600')],
    ['second stay Dec 25-26 at $100 = $1,700', all(s.second.app.hotels[1].checkIn === '2026-12-25', s.second.amount === '$1,700', agrees(s.second, 'hotels'))],
    ['overlap: both excluded from the total, warning and red night status shown', all(s.overlap.amount === '$0', agrees(s.overlap, 'hotels'), s.overlapUi.warn === 2, s.overlapUi.status === 'overlap')],
    ['removed stay is gone', all(s.removed.app.hotels.length === 1, s.removed.amount === '$1,600')],
  ]);
}

// ── Dining ────────────────────────────────────────────────────────────────────
async function diningEdit(page) {
  const steps = {};
  await openItem(page, 'dining');
  await page.click('[data-act="dining-add"][data-date="2026-12-23"]');
  await page.fill('[data-field="add-query"]', 'chef');
  steps.results = await page.evaluate(() => [...document.querySelectorAll('.pb-pick b:first-child')].map(b => b.textContent));
  await page.click('.pb-pick');
  await page.waitForSelector('.pb-sheet[hidden]', { state: 'attached' });
  steps.added = await snap(page);
  steps.addedFocus = await page.evaluate(() => [document.activeElement.dataset.act, document.querySelectorAll('.pb-res').length]);
  await page.click('[data-act="dining-edit"][data-id="2"]');
  await page.waitForSelector('[data-screen="dining-edit"] [data-field="adults"]');
  await page.fill('[data-field="adults"][data-id="2"]', '3');
  steps.adults = await snap(page);
  await page.fill('[data-field="children"][data-id="2"]', '1');
  await page.fill('[data-field="child-cost"][data-id="2"]', '20');
  steps.child = await snap(page);
  const party = () => page.evaluate(() => document.querySelector('[data-live="party"]').textContent);
  steps.partyChild = await party();
  await page.fill('[data-field="children"][data-id="2"]', '2');
  steps.partyTwo = [await party(), await page.evaluate(() => document.querySelector('[data-live="subtotal"]').textContent)];
  await page.fill('[data-field="child-cost"][data-id="2"]', '25');
  steps.partyPrice = await party();
  await page.fill('[data-field="children"][data-id="2"]', '0');
  steps.partyNone = await party();
  await page.fill('[data-field="children"][data-id="2"]', '1');
  await page.fill('[data-field="child-cost"][data-id="2"]', '20');
  await page.selectOption('[data-field="meal"][data-id="2"]', 'Breakfast');
  steps.meal = await snap(page);
  steps.subtotal = await page.evaluate(() => document.querySelector('[data-live="subtotal"]').textContent);
  await page.click('[data-act="dining-remove"][data-id="2"]');
  steps.removed = await snap(page);
  steps.removedUi = await page.evaluate(() => [document.querySelector('.pb-editor').dataset.screen, document.querySelectorAll('.pb-res').length]);
  return steps;
}

// On a reservation's screen the editor amount is that reservation's total; the cost bar's Dining cell is all of them.
const diningSub = r => (r.adults ?? 0) * (r.costPerPerson || 0) + (r.children || 0) * (r.childCostPerPerson || 0);
const diningTotal = dining => dining.reduce((sum, r) => sum + diningSub(r), 0);
const money = n => `$${Math.round(n).toLocaleString('en-US')}`;
function onResAgrees(s) {
  return s.summary === s.costBar && s.cell.dining === money(diningTotal(s.app.dining)) && s.amount === money(diningSub(s.app.dining[1]));
}

function diningReport(s) {
  const added = s.added.app.dining[1];
  report('dining edits reach state, the amount, the summary and the cost bar', [
    ['search "chef" lists matching restaurants', all(s.results.length > 0, s.results.some(n => /Chef Mickey/.test(n)))],
    ['a pick adds a reservation on the chosen day for the whole party, priced', all(added.date === '2026-12-23T18:00', added.adults === 2, added.costPerPerson > 0, Boolean(added.restaurantId))],
    ['added: amount = cost bar, two cards, focus on its Edit', all(agrees(s.added, 'dining'), s.addedFocus[0] === 'dining-edit', s.addedFocus[1] === 2)],
    ['adults 3 re-totals', all(s.adults.app.dining[1].adults === 3, onResAgrees(s.adults))],
    ['child count and price add to it', all(s.child.app.dining[1].children === 1, s.child.app.dining[1].childCostPerPerson === 20, onResAgrees(s.child))],
    ['the math line follows Children and Child price, and its amount matches', (() => {
      const c = s.child.app.dining[1], a = `${c.adults} adults × ${money(c.costPerPerson)}`;
      return all(s.partyChild === `${a} + 1 child × $20`, s.partyTwo[0] === `${a} + 2 children × $20`, s.partyTwo[1] === money(c.adults * c.costPerPerson + 40),
        s.partyPrice === `${a} + 2 children × $25`, s.partyNone === a);
    })()],
    ['meal Breakfast re-prices from the restaurant and the live subtotal follows', all(s.meal.app.dining[1].meal === 'Breakfast', onResAgrees(s.meal), s.subtotal === s.meal.amount)],
    ['remove goes back to the list with the first reservation', all(s.removed.app.dining.length === 1, s.removedUi[0] === 'dining', s.removedUi[1] === 1, agrees(s.removed, 'dining'))],
  ]);
}

// ── Flights, tickets, transport, cruise, Lightning Lane ───────────────────────
async function flightsEdit(page) {
  const steps = {};
  await openItem(page, 'flights');
  await page.fill('[data-field="fare"]', '500');
  steps.fare = await snap(page);
  await page.click('[data-act="flights-mode"][data-value="total"]');
  steps.total = await snap(page);
  await page.fill('[data-field="arrive"]', '2026-12-22T10:30');
  await page.fill('[data-field="depart"]', '2026-12-26T18:00');
  steps.times = await snap(page);
  steps.planLines = await page.evaluate(() => [...document.querySelectorAll('.phone-agenda .ph-flight')].map(el => el.textContent));
  await page.click('.pb-screen [data-item="guests"]');
  await page.waitForSelector('.pb-editor[data-screen="guests"]');
  steps.seats = await page.evaluate(() => [document.activeElement.className, document.querySelector('.pb-title').textContent]);
  await page.keyboard.press('Escape');
  steps.after = await page.evaluate(() => [document.body.dataset.pb, document.activeElement.dataset.item]);
  return steps;
}

function flightsReport(s) {
  report('flight edits reach state, the amount, the summary and the cost bar', [
    ['$500 per person x 2 seats = $1,000', all(s.fare.app.flights === 500, s.fare.amount === '$1,000', agrees(s.fare, 'flights'))],
    ['Whole party: $500', all(s.total.app.flightsMode === 'total', s.total.amount === '$500', agrees(s.total, 'flights'))],
    ['arrival and departure saved', all(s.times.app.arriveAt === '2026-12-22T10:30', s.times.app.departAt === '2026-12-26T18:00')],
    ['the times show on the first and last day of Plan (the editor re-renders it)', all(s.planLines.length === 2, /Lands 10:30 AM/.test(s.planLines[0]), /6:00 PM/.test(s.planLines[1]))],
    ["Seats opens Who's going (heading focused) and Escape goes back to the Budget overview", all(s.seats[0] === 'pb-title', s.seats[1] === "Who's going", s.after[0] === 'overview', s.after[1] === 'guests')],
  ]);
}

async function ticketsEdit(page) {
  const steps = {};
  await openItem(page, 'tickets');
  await page.fill('[data-field="ticket-price"]', '200');
  steps.price = await snap(page);
  await page.click('[data-field="annual-pass"]');
  steps.pass = await snap(page);
  steps.disabled = await page.evaluate(() => document.querySelector('[data-field="ticket-price"]').disabled);
  await page.click('[data-field="annual-pass"]');
  steps.off = await snap(page);
  return steps;
}

function ticketsReport(s) {
  report('ticket edits reach state, the amount, the summary and the cost bar', [
    ['$200 x 2 guests x 5 days = $2,000', all(s.price.app.ticketPerPersonPerDay === 200, s.price.amount === '$2,000', s.price.math === '$200 × 2 guests × 5 park days')],
    ['Annual Pass: the logo (no dollar text), price field disabled', all(s.pass.app.annualPass === true, s.pass.amount === '', s.disabled === true, s.pass.summary === s.pass.costBar)],
    ['turning it off clears the price, as the old panel does', all(s.off.app.annualPass === false, s.off.app.ticketPerPersonPerDay === 0, s.off.amount === '$0')],
  ]);
}

async function transportEdit(page) {
  const steps = {};
  await openItem(page, 'transport');
  await page.click('[data-item="guests"]'); // "Change who's going" (the ages are not edited here)
  await page.click('[data-screen="guests"] [data-act="guest-step"][data-field="ages3to9"][data-dir="1"]');
  await page.click('.pb-back');
  await openItem(page, 'transport');
  steps.step = await snap(page);
  await page.click('[data-act="mears-ways"][data-value="1"]');
  steps.oneWay = await snap(page);
  await page.fill('[data-field="transport-amount"]', '75');
  steps.amount = await snap(page);
  await page.click('[data-field="mears-on"]');
  steps.mearsOff = await snap(page);
  await page.fill('[data-field="transport-amount"]', '30');
  steps.otherEdit = await snap(page);
  await page.click('[data-field="mears-on"]');
  steps.back = await snap(page);
  await page.fill('[data-field="transport-amount"]', '75');
  steps.final = await snap(page);
  return steps;
}

// Mears is computed (never stored in otherTransport) and the saved `transport` is Mears + other, so an older app version reads one total.
function transportReport(s) {
  report('transport edits reach state, the amount, the summary and the cost bar; Mears and other transport both count', [
    ['one more child: (2x16 + 13) x 2 ways = $90, other 0', all(s.step.app.mears.ages3to9 === 1, s.step.app.transport === 90, s.step.app.otherTransport === 0, s.step.amount === '$90', agrees(s.step, 'transport'))],
    ['one way halves it: $45', all(s.oneWay.app.mears.ways === 1, s.oneWay.app.transport === 45, agrees(s.oneWay, 'transport'))],
    ['an other amount of $75 keeps Mears on: $45 + $75 = $120', all(s.amount.app.mears.enabled === true, s.amount.app.otherTransport === 75, s.amount.app.transport === 120, s.amount.amount === '$120', agrees(s.amount, 'transport'))],
    ['Mears off keeps the other amount: $75, ages unchanged', all(s.mearsOff.app.mears.enabled === false, s.mearsOff.app.otherTransport === 75, s.mearsOff.app.transport === 75, s.mearsOff.app.mears.ages10plus === 2, s.mearsOff.amount === '$75', agrees(s.mearsOff, 'transport'))],
    ['editing other with Mears off: $30, Mears still off', all(s.otherEdit.app.mears.enabled === false, s.otherEdit.app.otherTransport === 30, s.otherEdit.amount === '$30', agrees(s.otherEdit, 'transport'))],
    ['Mears back on (one way, from Who\'s going): $45 + $30 = $75', all(s.back.app.mears.enabled === true, s.back.app.otherTransport === 30, s.back.app.transport === 75, agrees(s.back, 'transport'))],
    ['other $75 again: $120', all(s.final.app.otherTransport === 75, s.final.amount === '$120', agrees(s.final, 'transport'))],
  ]);
}

async function cruiseEdit(page) {
  const steps = {};
  await openItem(page, 'cruise');
  await page.fill('[data-field="cruise-cabin"]', '3000');
  await page.fill('[data-field="cruise-fees"]', '400');
  await page.fill('[data-field="cruise-onboard"]', '100');
  steps.money = await snap(page);
  steps.total = await page.evaluate(() => document.querySelector('[data-live="cruise-total"]').textContent);
  await page.fill('[data-field="cruise-nights"]', '4');
  await page.selectOption('[data-field="cruise-ship"]', 'Disney Dream');
  await page.fill('[data-field="cruise-sail"]', '2026-12-28');
  steps.fields = await snap(page);
  await page.click('[data-act="cruise-remove"]');
  steps.removed = await snap(page);
  steps.removedUi = await page.evaluate(() => [document.querySelectorAll('.pb-tile').length, document.getElementById('toggle-cruise').checked, document.activeElement.className]);
  return steps;
}

function cruiseReport(s) {
  report('cruise edits reach state, the amount, the summary and the cost bar', [
    ['cabin, fees and onboard total $3,500 (header, live total, cost bar)', all(s.money.app.cruise.cabinCost === 3000, s.money.amount === '$3,500', s.total === '$3,500', agrees(s.money, 'cruise'))],
    ['nights, ship and sail date saved', all(s.fields.app.cruise.nights === 4, s.fields.app.cruise.ship === 'Disney Dream', s.fields.app.cruise.sailDate === '2026-12-28')],
    ['Remove turns the cruise off everywhere: back to seven tiles, switch unchecked', all(s.removed.app.cruise.enabled === false, s.removedUi[0] === 7, s.removedUi[1] === false, s.removed.summary === s.removed.costBar)],
  ]);
}

// Premier on (the Plan toggle's change event), a Premier Pass picked at Magic Kingdom on Dec 23, then the Budget tab's Lightning Lane editor again.
async function premierOnBudget(page) {
  await page.evaluate(() => {
    const box = document.getElementById('toggle-premier');
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => !document.getElementById('status').textContent);
  await page.click('.phone-tab[data-tab="plan"]');
  await page.click('.ph-day[data-date="2026-12-23"] .ph-park[data-park="mk"] [data-act="premier"]');
  await page.click('.phone-tab[data-tab="budget"]');
  await page.click('.pb-tile[data-item="ll"]');
  const on = await snap(page);
  const items = await page.evaluate(() => [...document.querySelectorAll('.pb-li')].map(li => li.textContent));
  await page.click('.pb-back');
  const tile = await page.evaluate(() => document.querySelector('.pb-tile[data-item="ll"] b').textContent);
  return { on, items, tile };
}

async function llEdit(page) {
  await openItem(page, 'll');
  const before = await page.evaluate(() => [...document.querySelectorAll('.pb-li')].map(li => li.textContent));
  const b = await snap(page);
  await page.click('[data-act="go-plan"]');
  await page.click('.ph-day[data-date="2026-12-23"] [data-act="toggle-park"]');
  await page.click('.ph-day[data-date="2026-12-23"] [data-act="multi"]');
  await page.click('.phone-tab[data-tab="budget"]');
  await page.click('.pb-tile[data-item="ll"]');
  const after = await snap(page);
  const days = await page.evaluate(() => [...document.querySelectorAll('.pb-dh')].map(h => h.textContent));
  const premier = await premierOnBudget(page);
  return { before, b, after, days, premier };
}

function llReport(s) {
  report('the Lightning Lane editor lists the picks made on Plan and follows a change', [
    ['lists the Dec 22 picks', all(s.before.length === 2, /Multi Pass/.test(s.before.join()), /Seven Dwarfs/.test(s.before.join()))],
    ['amount = single + multi in the cost bar (Premier off adds nothing)', num(s.b.amount) === num(s.b.llCells[0]) + num(s.b.llCells[1]) + num(s.b.llCells[2]) && num(s.b.llCells[2]) === 0],
    ['a Dec 23 Multi Pass added on Plan shows up and raises the total', all(s.days.some(d => d.startsWith('Wed, Dec 23')), num(s.after.amount) > num(s.b.amount), num(s.after.amount) === num(s.after.llCells[0]) + num(s.after.llCells[1]))],
    ['Premier on and picked: listed as its own entry, the header and the overview tile = single + multi + premier (the cost bar figures)',
      all(s.premier.items.some(t => /^Premier Pass · Magic Kingdom/.test(t)), num(s.premier.on.llCells[2]) > 0,
        num(s.premier.on.amount) === num(s.premier.on.llCells[0]) + num(s.premier.on.llCells[1]) + num(s.premier.on.llCells[2]), num(s.premier.tile) === num(s.premier.on.amount),
        /Premier Pass \$/.test(s.premier.on.math || ''))],
  ]);
}

// After the transport edits: growing to desktop width re-mirrors the old panel's controls from the state the phone wrote.
async function syncCheck(page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(300);
  return page.evaluate(() => ({
    flights: document.getElementById('b-flights').value, tickets: document.getElementById('b-tickets').value, annual: document.getElementById('b-annual-pass').checked,
    mears: document.getElementById('b-mears-toggle').checked, transport: document.getElementById('b-transport').value,
    state: { flights: getAppState().flights, tickets: getAppState().ticketPerPersonPerDay, mears: getAppState().mears.enabled },
    deskTotal: document.getElementById('cs-total-val').textContent, deskBudget: document.querySelector('.dk-budget')?.textContent.includes(document.getElementById('cs-total-val').textContent),
  }));
}

function phoneBudgetStates({ applyTripFixture }) {
  const view = (key, trip) => async (page) => { await openBudgetTab(page, applyTripFixture, trip); await openItem(page, key); };
  const checked = (key, trip) => async (page) => { await view(key, trip)(page); await editorCheck(page, key); };
  const edit = (run, check, trip) => async (page) => { await openBudgetTab(page, applyTripFixture, trip); check(await run(page)); };
  return {
    async 'pb:overview'(page) { await openBudgetTab(page, applyTripFixture); await overviewCheck(page); },
    'pb:hotels': checked('hotels'), 'pb:tickets': checked('tickets'), 'pb:flights': checked('flights'), 'pb:ll': checked('ll'), 'pb:dining': checked('dining'),
    'pb:transport': checked('transport'), 'pb:cruise': checked('cruise', CRUISE_TRIP),
    async 'pb:transport-other'(page) { await view('transport')(page); await page.fill('[data-field="transport-amount"]', '25'); },
    async 'pb:dining-edit'(page) { await view('dining')(page); await page.click('[data-act="dining-edit"]'); await page.waitForSelector('[data-screen="dining-edit"] [data-field="adults"]'); },
    async 'pb:dining-add'(page) {
      await view('dining')(page);
      await page.click('[data-act="dining-add"][data-date="2026-12-25"]');
      await page.fill('[data-field="add-query"]', 'mickey');
      await page.click('[data-act="add-chars"]');
      await chipRowReport(page, 'phone');
    },
    async 'pb:nav'(page) {
      await openBudgetTab(page, applyTripFixture);
      const n = await navCheck(page);
      report('Budget navigation: Back, Escape and focus', [
        ['opening an editor focuses its heading', n.openFocus === 'pb-title'], ['Back focuses the tile it came from', n.backFocus === 'hotels'],
        ['+ Add opens the sheet with its heading focused (no keyboard), page scroll locked', n.sheetOpen && n.sheetFocus === 'pb-sheet-title'],
        ['Escape closes the sheet and focuses the + Add that opened it', n.sheetClosed && n.afterSheet[0] === 'dining-add' && n.afterSheet[1] === '2026-12-25' && n.afterSheet[2] === 'dining'],
        ['Edit pushes a reservation screen (heading focused, Back says Dining)', n.editScreen[0] === 'dining-edit' && n.editScreen[1] === 'pb-title' && /Dining$/.test(n.editScreen[2])],
        ['Escape on it goes back to the list, focus on its Edit button', n.escEdit[0] === 'dining' && n.escEdit[1] === 'dining-edit'],
        ['Escape on an editor goes back to the overview, focus on its tile', n.escItem[0] === true && n.escItem[1] === 'dining'],
        ['Escape on the overview goes to Plan', n.escOverview === 'plan'],
      ]);
    },
    'pb:edit-hotels': edit(hotelsEdit, hotelsReport), 'pb:edit-dining': edit(diningEdit, diningReport), 'pb:edit-flights': edit(flightsEdit, flightsReport),
    async 'pb:edit-guests'(page) {
      await openBudgetTab(page, applyTripFixture);
      await page.click('.pb-who');
      await page.waitForSelector('.pb-editor[data-screen="guests"]');
      guestsReport('phone', await guestsEdit(page));
    },
    'pb:edit-tickets': edit(ticketsEdit, ticketsReport), 'pb:edit-cruise': edit(cruiseEdit, cruiseReport, CRUISE_TRIP), 'pb:edit-ll': edit(llEdit, llReport),
    async 'pb:edit-transport'(page) {
      await openBudgetTab(page, applyTripFixture);
      transportReport(await transportEdit(page));
      await page.click('.pb-back');
      await openItem(page, 'flights');
      await page.fill('[data-field="fare"]', '500');
      await page.click('.pb-back');
      await openItem(page, 'tickets');
      await page.fill('[data-field="ticket-price"]', '175');
      const r = await syncCheck(page);
      report('the old desktop panel is mirrored from the state the phone editors wrote', [
        ['fare, ticket price and Mears switch', r.flights === '500' && r.tickets === '175' && r.mears === true && r.state.flights === 500 && r.state.tickets === 175],
        ['other transport amount', r.transport === '75'],
        ['desktop budget column shows the cost bar total', r.deskBudget === true],
      ]);
    },
  };
}

const PHONE_BUDGET_STATES = [
  'pb:overview', 'pb:hotels', 'pb:tickets', 'pb:flights', 'pb:ll', 'pb:dining', 'pb:transport', 'pb:transport-other', 'pb:cruise', 'pb:dining-edit', 'pb:dining-add', 'pb:nav',
  'pb:edit-hotels', 'pb:edit-dining', 'pb:edit-flights', 'pb:edit-tickets', 'pb:edit-transport', 'pb:edit-cruise', 'pb:edit-ll', 'pb:edit-guests',
];

module.exports = { phoneBudgetStates, PHONE_BUDGET_STATES, PB_TRIP, CRUISE_TRIP };
