// Dining plan states for scripts/screenshot.js (dev-only). Run at either layout: `dining-plan` (desktop) and `dining-plan@phone`, over PB_TRIP (Dec 22-26,
// 2 adults, a Yacht Club stay of 4 nights, one $138 dinner at 1900 Park Fare). The plan is one plan for the party, inside Dining (Reservations | Dining plan tabs).
//   dining-plan              the whole flow, as assertions (a failure fails the dump):
//                            - Dining opens on Reservations (desktop: "Reservations · 1"), no chips, no plan: the Dining plan tab shows the hint and "+ Add a dining plan";
//                            - Add: 2 adults (Who's going), the trip's 4 nights, Quick-Service, no price, the "Enter this year's price per night" hint, $0 plan, chips 16 quick / 8 snack;
//                            - Standard at $60: cost $480, chips 8 / 8 / 8; the header is $618 with "$138 meals + $480 dining plan" ("plan" on desktop) and the overview tile /
//                              rail / budget column / cost bar / total all agree;
//                            - a child (stepper) asks for the child price; $20: cost $560; the nights stepper (Fewer nights) takes it to $420 and back;
//                            - switching tabs keeps the plan (state unchanged) and the chips show on both tabs; Left / Right arrows move between the tabs;
//                            - Dining reopens on Reservations every time;
//                            - paying the dinner with a table credit: its cash leaves Dining ($0 meals + $560), the total falls by $138, "Uses 2 table-service credits · 10 left";
//                            - the 2-credit toggle: 4 used, 8 left; two more reservations make one kind low (quick 3 left of 12, exactly 25%) and one overdrawn (snack -1 left),
//                              the chip classes are is-ok / is-low / is-out, with the state in the text too;
//                            - removing the plan sends every reservation back to cash (no credit, Dining = the meals' cash), no chips, no plan in the saved state.
//   dining-plan:reservations the Dining editor on Reservations: chips (ok / low / out) over the day list
//   dining-plan:editor       the Dining plan tab with the plan, the chips and the plan-paid reservations
//   dining-plan:reservation  the "Pay with" control on a plan-paid reservation (phone: its edit screen; desktop: the Dining editor)
// Assertion state: a failure fails the dump (exit 1).

const { report } = require('./phone-common');
const { PB_TRIP } = require('./screenshot-phone-budget');

const PLAN = { type: 'standard', adults: 2, children: 1, nights: 4, adultPerNight: 60, childPerNight: 20 };
const FIRST = PB_TRIP.dining[0];
const MORE_MEALS = [
  { ...FIRST, id: 2, date: '2026-12-23T12:00', meal: 'Lunch', adults: 9, credit: 'quick' }, // 9 of 12 quick credits: 3 left = 25%: low
  { ...FIRST, id: 3, date: '2026-12-25T12:00', meal: 'Lunch', adults: 13, credit: 'snack' }, // 13 of 12 snack credits: 1 over: out
];
const PAID_TRIP = { ...PB_TRIP, diningPlan: PLAN, dining: [{ ...FIRST, credit: 'table', twoCredits: true }, ...MORE_MEALS] };

const num = text => Number(String(text).replace(/[^0-9.]/g, ''));
const all = (...conditions) => conditions.every(Boolean);
const isPhone = page => page.evaluate(() => window.innerWidth < 1000);

async function loadTrip(page, applyTripFixture, trip) {
  await page.evaluate(() => { document.getElementById('trip-name-text').textContent = 'Christmas Week'; });
  await applyTripFixture(page, trip);
  await page.waitForSelector('.dk-card, .ph-day', { state: 'attached' });
  if (await isPhone(page)) {
    await page.click('.phone-tab[data-tab="budget"]');
    await page.waitForSelector('.pb-tile');
  }
}

// Opens the item's editor from wherever the layout is: the phone overview tile (Back first), or the desktop rail / budget column line.
async function goTo(page, item) {
  if (await isPhone(page)) {
    for (let i = 0; i < 3 && !(await page.$('.pb-overview')); i++) await page.click('.pb-back');
    await page.click(`.pb-tile[data-item="${item}"]`);
    await page.waitForSelector(`.pb-editor[data-screen="${item}"]`);
    return;
  }
  if (await page.$('.desk-budget:not([hidden])')) await page.click(`.db-nav[data-item="${item}"]`);
  else await page.click(`.dk-line[data-line="${item}"]`);
  await page.waitForSelector(`.desk-budget:not([hidden]) .pb-editor[data-screen="${item}"]`);
}

const openTab = async (page, id) => { await page.click(`.pb-editor [role="tab"][data-value="${id}"]`); await page.waitForSelector(`.pb-editor [role="tab"][data-value="${id}"][aria-selected="true"]`); };

// The phone's reservation is edited on its own screen; the desktop Dining editor has its fields inline.
async function openReservation(page, id = 1) {
  await goTo(page, 'dining');
  if (await isPhone(page)) {
    await page.click(`[data-act="dining-edit"][data-id="${id}"]`);
    await page.waitForSelector('.pb-editor[data-screen="dining-edit"]');
  }
}

// The phone overview's Dining tile (Back out of the editor first); null on desktop, where the budget column and the rail are always on screen.
async function diningTile(page) {
  if (!(await isPhone(page))) return null;
  for (let i = 0; i < 3 && !(await page.$('.pb-overview')); i++) await page.click('.pb-back');
  return page.textContent('.pb-tile[data-item="dining"] b');
}

// Everything the assertions compare after a step: saved state, the cost bar cells, the layout's own total, the budget column / rail, the open editor's header,
// the tabs, the chips and the reservation's plan text.
const read = async page => ({ ...(await readState(page)), ...(await readEditor(page)) });

// The saved state and the totals outside the editor: the cost bar cells, the layout's own total, the budget column and rail.
const readState = page => page.evaluate(() => {
  const cell = id => document.getElementById(id).textContent;
  const phone = window.innerWidth < 1000;
  const text = sel => document.querySelector(sel)?.textContent ?? null;
  const app = JSON.parse(JSON.stringify(getAppState()));
  return {
    phone, plan: app.diningPlan, dining: app.dining, res: app.dining[0], total: cell('cs-total-val'), diningCell: cell('cs-dining-val'),
    own: phone ? text('.phone-summary .ps-total') : text('.dk-total'), column: phone ? null : text('.dk-line[data-line="dining"] b'),
    rail: phone ? null : text('[data-rail="amt-dining"]'), railTotal: phone ? null : text('[data-rail="total"]'),
    cashAll: budget.dining.reduce((n, r) => n + diningSubtotal(r), 0),
    balance: budget.diningPlan ? diningPlanBalance(budget.diningPlan, budget.dining).map(r => [r.kind, r.total, r.used, r.left].join('/')) : null,
  };
});

// The open editor: its header, the tabs, the chips and the plan card / reservation text.
const readEditor = page => page.evaluate(() => {
  // The open editor's root: the phone Budget tab, or the desktop dialog (an empty element while it is closed).
  const editor = window.innerWidth < 1000 ? document.querySelector('.phone-budget') : (document.querySelector('.desk-budget:not([hidden])') || document.createElement('div'));
  const text = sel => editor.querySelector(sel)?.textContent ?? null;
  return {
    header: text('.pb-amount'), math: text('.pb-math'), screen: editor.querySelector('.pb-editor')?.dataset.screen,
    tab: editor.querySelector('[role="tab"][aria-selected="true"]')?.dataset.value ?? null, tabLabels: [...editor.querySelectorAll('[role="tab"]')].map(t => t.textContent),
    tablist: editor.querySelector('[role="tablist"]')?.getAttribute('aria-label') ?? null, chipsLabel: editor.querySelector('.dp-chips')?.getAttribute('aria-label') ?? null,
    chips: [...editor.querySelectorAll('.dp-chip')].map(c => ({
      label: c.querySelector('.dp-chip-lab').textContent, left: c.querySelector('b').textContent, used: c.querySelector('small').textContent, state: [...c.classList].find(x => x.startsWith('is-')),
    })),
    credit: text('[data-live="rescr-1"]'), over: Boolean(editor.querySelector('[data-live="rescr-1"] .pb-over')), hint: text('[data-live="plan-hint"]'),
    cost: text('[data-live="plan-cost"]'), addButton: Boolean(editor.querySelector('[data-act="plan-add"]')), intro: text('.pb-card .pb-hint'),
    childPrice: Boolean(editor.querySelector('[data-field="plan-child-price"]')),
  };
});

// The total views say one number: cost bar, the layout's own total, and on desktop the rail total; and the Dining amount in the column and rail is the cost bar's.
const agrees = s => all(s.own === s.total, !s.rail || s.railTotal === s.total, !s.column || (s.column === s.rail && s.column === s.diningCell));

const field = name => `.pb-editor [data-field="${name}"]`;
const step = (name, dir) => `.pb-editor [data-act="plan-step"][data-field="${name}"][data-dir="${dir}"]`;
const chipOf = (s, label) => s.chips.find(c => c.label === label);
const chipText = (s, label) => { const c = chipOf(s, label); return c ? `${c.left}|${c.used}|${c.state}` : null; };

async function startState(page, s) {
  await goTo(page, 'dining');
  s.start = await read(page);
  s.startTile = await diningTile(page);
  await goTo(page, 'dining');
  await openTab(page, 'plan');
  s.hint = await read(page);
}

async function addPlan(page, s) {
  await page.click('[data-act="plan-add"]');
  s.added = await read(page);
  await page.click('.pb-editor [data-act="plan-type"][data-value="standard"]');
  await page.fill(field('plan-adult-price'), '60');
  s.standard = await read(page);
  s.standardTile = await diningTile(page);
  await goTo(page, 'dining');
  await openTab(page, 'plan');
  await page.click(step('children', 1));
  s.childStep = await read(page);
  await page.fill(field('plan-child-price'), '20');
  s.child = await read(page);
  await page.click(step('nights', -1));
  s.fewer = await read(page);
  await page.click(step('nights', 1));
  s.more = await read(page);
}

async function switchTabs(page, s) {
  await openTab(page, 'res');
  s.resTab = await read(page);
  await page.focus('.pb-editor [role="tab"][aria-selected="true"]');
  await page.keyboard.press('ArrowRight');
  s.keyRight = await read(page);
  await page.keyboard.press('ArrowLeft');
  s.keyLeft = await read(page);
  await openTab(page, 'plan');
  await goTo(page, 'hotels');
  await goTo(page, 'dining');
  s.reopened = await read(page);
}

async function payWithPlan(page, s) {
  await openReservation(page);
  await page.selectOption(field('res-pay'), 'table');
  s.paidRes = await read(page);
  await goTo(page, 'dining');
  s.paid = await read(page);
  await openReservation(page);
  await page.check(field('res-two'));
  s.twoRes = await read(page);
  await goTo(page, 'dining');
  s.two = await read(page);
}

// Two more reservations paid with quick / snack credits, added the way the Dining add flow does (the setters), so one kind is low and one overdrawn.
async function lowAndOut(page, s) {
  await page.evaluate(([a, b]) => {
    for (const [date, spec] of [['2026-12-23', a], ['2026-12-25', b]]) {
      const res = addDiningFor(date, spec.restaurantId, spec.meal);
      setDiningField(res, 'adults', spec.adults);
      setReservationPlan(res, { credit: spec.credit, twoCredits: false });
    }
  }, MORE_MEALS);
  await goTo(page, 'dining');
  s.chips = await read(page);
  await openTab(page, 'plan');
  s.chipsOnPlan = await read(page);
}

async function removePlan(page, s) {
  await page.click('[data-act="plan-remove"]');
  s.removed = await read(page);
  s.removedTile = await diningTile(page);
  await goTo(page, 'dining');
  s.removedRes = await read(page);
}

async function runScenario(page) {
  const s = {};
  await startState(page, s);
  await addPlan(page, s);
  await switchTabs(page, s);
  await payWithPlan(page, s);
  await lowAndOut(page, s);
  await removePlan(page, s);
  return s;
}

function tabChecks({ start, hint, reopened, keyRight, keyLeft, resTab, child }) {
  const labels = start.phone ? 'Reservations,Dining plan' : 'Reservations · 1,Dining plan';
  return [
    ['Dining opens on Reservations: a tablist "Dining views" with Reservations and Dining plan (desktop: "Reservations · 1"), no chips, $138', all(start.tab === 'res', start.tablist === 'Dining views', start.tabLabels.join() === labels, start.chips.length === 0, num(start.header) === 138, start.math === '1 reservation · grouped by day')],
    ['the Dining plan tab with no plan: the hint, "+ Add a dining plan", no plan saved', all(hint.tab === 'plan', /Track the Disney Dining Plan/.test(hint.intro), hint.addButton, hint.plan === null, hint.chips.length === 0)],
    ['switching to Reservations keeps the plan, shows the chips and the header; the plan card is gone', all(resTab.tab === 'res', JSON.stringify(resTab.plan) === JSON.stringify(child.plan), resTab.chips.length === 3, resTab.cost === null)],
    ['Right moves to the Dining plan tab, Left back to Reservations', all(keyRight.tab === 'plan', keyLeft.tab === 'res')],
    ['Dining reopens on Reservations every time (it was on the Dining plan tab when it was left)', reopened.tab === 'res'],
  ];
}

function planChecks({ start, added, standard, standardTile, childStep, child, fewer, more }) {
  const mathPlan = start.phone ? 'dining plan' : 'plan';
  return [
    ['Add: the 2 adults (Who\'s going), the trip\'s 4 nights, Quick-Service, no price; the hint asks for this year\'s price; plan $0; chips 16 quick / 8 snack', all(added.plan.adults === 2, added.plan.children === 0, added.plan.nights === 4, added.plan.type === 'quick', added.plan.adultPerNight === 0, /Enter this year/.test(added.hint), num(added.cost) === 0, added.total === start.total, chipText(added, 'Quick service') === '16 left|0 of 16 used|is-ok', chipText(added, 'Snack') === '8 left|0 of 8 used|is-ok', !chipOf(added, 'Table service'))],
    ['Standard at $60: cost $480 = 4 x 2 x $60, chips 8 / 8 / 8, the hint is gone', all(standard.plan.type === 'standard', num(standard.cost) === 480, standard.balance.join() === 'table/8/0/8,quick/8/0/8,snack/8/0/8', standard.hint === '', standard.chips.length === 3)],
    [`Dining is the meals + the plan: header $618, "$138 meals + $480 ${mathPlan}"`, all(num(standard.header) === 618, standard.math === `$138 meals + $480 ${mathPlan}`, num(standard.total) - num(start.total) === 480)],
    ['the overview tile (phone) / budget column and rail (desktop), cost bar and totals all say $618', all(agrees(standard), num(standard.diningCell) === 618, !standardTile || num(standardTile) === 618, !standard.column || num(standard.column) === 618)],
    ['a child by stepper: the child price field appears and the hint asks for it', all(childStep.plan.children === 1, childStep.childPrice, /Enter this year/.test(childStep.hint))],
    ['child price $20: cost $560 = 4 x (2 x $60 + $20), chips 12 each', all(child.plan.childPerNight === 20, num(child.cost) === 560, child.hint === '', child.chips.every(c => c.left === '12 left'), agrees(child))],
    ['Fewer nights: 3 nights, $420 and chips 9; More nights: back to 4 and $560', all(fewer.plan.nights === 3, num(fewer.cost) === 420, chipOf(fewer, 'Table service').left === '9 left', more.plan.nights === 4, num(more.cost) === 560)],
  ];
}

function creditChecks({ child, paidRes, paid, twoRes, two, chips, chipsOnPlan, removed, removedTile, removedRes }) {
  const cash = removed.cashAll;
  return [
    ['the dinner paid with a table credit: no planId saved, "Uses 2 table-service credits · 10 left"', all(paidRes.res.credit === 'table', !('planId' in paidRes.res), paidRes.res.twoCredits === undefined, /^Uses 2 table-service credits · 10 left$/.test(paidRes.credit), !paidRes.over)],
    ['its cash leaves Dining: $0 meals + the $560 plan, the total falls by $138, every view agrees, the chip says 10 left (2 of 12 used)', all(num(paid.header) === 560, /^\$0 meals \+ \$560/.test(paid.math), num(child.total) - num(paid.total) === 138, agrees(paid), chipText(paid, 'Table service') === '10 left|2 of 12 used|is-ok')],
    ['2 credits each (signature meal): saved as twoCredits, "Uses 4 table-service credits · 8 left"', all(twoRes.res.twoCredits === true, /^Uses 4 table-service credits · 8 left$/.test(twoRes.credit), two.balance[0] === 'table/12/4/8', chipText(two, 'Table service') === '8 left|4 of 12 used|is-ok')],
    ['credit chips: table ok (8 left), quick low (3 left of 12 = 25%), snack out (a real minus: −1 left, 13 of 12 used); the label is "Dining plan credits left"', all(chipText(chips, 'Table service') === '8 left|4 of 12 used|is-ok', chipText(chips, 'Quick service') === '3 left|9 of 12 used|is-low', chipText(chips, 'Snack') === '−1 left|13 of 12 used|is-out', chips.chipsLabel === 'Dining plan credits left')],
    ['the chips show on the Dining plan tab too, the same', all(chipsOnPlan.tab === 'plan', JSON.stringify(chipsOnPlan.chips) === JSON.stringify(chips.chips))],
    ['removing the plan: no plan saved, no chips, the hint and "+ Add a dining plan" are back', all(removed.plan === null, removed.chips.length === 0, removed.addButton, removed.tab === 'plan')],
    ['every reservation is back to cash (no credit, no 2-credit flag, none left over)', removed.dining.length === 3 && removed.dining.every(r => r.credit === undefined && r.twoCredits === undefined && !('planId' in r))],
    ['Dining is the meals\' cash again and the views agree', all(num(removed.header) === cash, num(removed.diningCell) === cash, !removedTile || num(removedTile) === cash, agrees(removed), removedRes.tab === 'res', removedRes.chips.length === 0)],
  ];
}

function diningPlanStates({ applyTripFixture }) {
  const open = async (page, trip, tab) => {
    await loadTrip(page, applyTripFixture, trip);
    await goTo(page, 'dining');
    if (tab) await openTab(page, tab);
  };
  return {
    async 'dining-plan'(page) {
      await loadTrip(page, applyTripFixture, { ...PB_TRIP, diningPlan: null });
      const s = await runScenario(page);
      report(`dining plan (${s.start.phone ? 'phone' : 'desktop'})`, [...tabChecks(s), ...planChecks(s), ...creditChecks(s)]);
    },
    'dining-plan:reservations': page => open(page, PAID_TRIP),
    'dining-plan:editor': page => open(page, PAID_TRIP, 'plan'),
    async 'dining-plan:reservation'(page) {
      await loadTrip(page, applyTripFixture, PAID_TRIP);
      await openReservation(page);
    },
  };
}

module.exports = { diningPlanStates, loadTrip, goTo, isPhone };
