// Dining plan states for scripts/screenshot.js (dev-only). Run at either layout: `dining-plan` (desktop) and `dining-plan@phone`, over PB_TRIP (Dec 22-26,
// 2 adults, a Yacht Club stay of 4 nights, one $138 dinner at 1900 Park Fare). Each plan is one room with its own party; prices are typed.
//   dining-plan              the whole flow, as assertions (a failure fails the dump):
//                            - no plan to start: the budget line / tile says None added and $0;
//                            - Add a plan: 2 adults (Who's going), the trip's 4 nights, Quick-Service, no price, the "Enter this year's price per night" hint, cost $0;
//                            - linking the Yacht Club stay sets the nights to the stay's; Standard and $60: cost $480, credits 8 table / 8 quick / 8 snack;
//                            - a second plan with a different party (1 adult + 1 child, 3 nights, $30 / $20, Quick-Service): cost $150, credits 12 quick / 6 snack, no table;
//                            - the plan line (editor header, tile / rail / budget column) and the total rose by $630, every total view agrees;
//                            - paying the dinner with plan 1 (default table credit): its cash leaves Dining ($138 -> $0), the total falls by $138, plan 1 has 6 table credits left;
//                            - the 2-credit toggle (signature meal): 4 used, 4 left;
//                            - moving it to plan 2 (no table credits): 4 over, shown as -4 in the warning colour on the reservation and in the plan editor;
//                            - a quick-service credit on plan 1 uses 2 quick credits and drops the 2-credit flag;
//                            - removing plan 1 clears the reservation (cash again, Dining $138), and the total is the start + plan 2.
//   dining-plan:editor       the Dining plan editor with two plans and a plan-paid reservation
//   dining-plan:reservation  the reservation paid by a plan (phone: its edit screen; desktop: the Dining editor)
// Assertion state: a failure fails the dump (exit 1).

const { report } = require('./phone-common');
const { PB_TRIP } = require('./screenshot-phone-budget');

const PLANS = [
  { id: 1, label: 'Yacht Club', hotelId: 1, type: 'standard', adults: 2, children: 0, nights: 4, adultPerNight: 60, childPerNight: 0 },
  { id: 2, label: 'Pop Century', type: 'quick', adults: 1, children: 1, nights: 3, adultPerNight: 30, childPerNight: 20 },
];
const PAID_TRIP = { ...PB_TRIP, diningPlans: PLANS, dining: [{ ...PB_TRIP.dining[0], planId: 1, credit: 'table' }] };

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

// The phone's reservation is edited on its own screen; the desktop Dining editor has its fields inline.
async function openReservation(page) {
  await goTo(page, 'dining');
  if (await isPhone(page)) {
    await page.click('[data-act="dining-edit"][data-id="1"]');
    await page.waitForSelector('.pb-editor[data-screen="dining-edit"]');
  }
}

// Everything the assertions compare after a step: saved state, the cost bar cells, the layout's own total, the open editor's header and the
// reservation's / plans' on-screen credit text.
const read = page => page.evaluate(() => {
  const cell = id => document.getElementById(id).textContent;
  const phone = window.innerWidth < 1000;
  // The open editor's root: the phone Budget tab, or the desktop dialog (an empty element while it is closed).
  const editor = phone ? document.querySelector('.phone-budget') : (document.querySelector('.desk-budget:not([hidden])') || document.createElement('div'));
  const text = (sel, from = document) => from.querySelector(sel)?.textContent ?? null;
  const app = JSON.parse(JSON.stringify(getAppState()));
  return {
    phone, plans: app.diningPlans, res: app.dining[0], total: cell('cs-total-val'), dining: cell('cs-dining-val'),
    own: phone ? text('.phone-summary .ps-total') : text('.dk-total'), column: phone ? null : text('.dk-line[data-line="diningPlan"] b'),
    rail: phone ? null : text('[data-rail="amt-diningPlan"]'), railTotal: phone ? null : text('[data-rail="total"]'),
    header: text('.pb-amount', editor), math: text('.pb-math', editor), screen: editor.querySelector('.pb-editor')?.dataset.screen,
    credit: text('[data-live="rescr-1"]', editor), over: Boolean(editor.querySelector('[data-live="rescr-1"] .pb-over')),
    planCredits: Object.fromEntries([...editor.querySelectorAll('[data-live^="plan-credits-"]')].map(n => [n.dataset.live.slice(-1), n.textContent])),
    overRows: editor.querySelectorAll('.pb-credit.is-over').length, hint: text('[data-live="plan-hint-1"]', editor), cost1: text('[data-live="plan-cost-1"]', editor),
    balance: Object.fromEntries(budget.diningPlans.map(p => [p.id, diningPlanBalance(p, budget.dining, budget.diningPlans).map(r => [r.kind, r.total, r.used, r.left].join('/'))])),
  };
});

// The total views say one number: cost bar, the layout's own total, and on desktop the rail total beside the plan line.
const agrees = s => all(s.own === s.total, !s.rail || s.railTotal === s.total, !s.column || !s.rail || s.column === s.rail);

const field = (name, id) => `.pb-editor [data-field="${name}"][data-id="${id}"]`;

async function addPlan(page) {
  await goTo(page, 'diningPlan');
  await page.click('[data-act="plan-add"]');
}

async function fillPlan(page, { id, label, nights, prices }) {
  await page.fill(field('plan-label', id), label);
  await page.fill(field('plan-nights', id), String(nights));
  await page.fill(field('plan-adult-price', id), String(prices[0]));
  if (prices[1]) await page.fill(field('plan-child-price', id), String(prices[1]));
}

async function planOne(page, s) {
  s.start = await read(page);
  await addPlan(page);
  s.added = await read(page);
  await page.fill(field('plan-nights', 1), '2');
  await page.selectOption(field('plan-hotel', 1), '1');
  s.linked = await read(page);
  await page.fill(field('plan-label', 1), 'Yacht Club');
  await page.click('[data-act="plan-type"][data-id="1"][data-value="standard"]');
  await page.fill(field('plan-adult-price', 1), '60');
  s.one = await read(page);
}

async function planTwo(page, s) {
  await page.click('[data-act="plan-add"]');
  await page.click('[data-act="plan-step"][data-id="2"][data-field="adults"][data-dir="-1"]');
  await page.click('[data-act="plan-step"][data-id="2"][data-field="children"][data-dir="1"]');
  await fillPlan(page, { id: 2, label: 'Pop Century', nights: 3, prices: [30, 20] });
  s.two = await read(page);
}

async function payWithPlan(page, s) {
  await openReservation(page);
  await page.selectOption(field('res-plan', 1), '1');
  s.paid = await read(page);
  await page.check(field('res-two', 1));
  s.twoCredits = await read(page);
  await page.selectOption(field('res-plan', 1), '2');
  s.over = await read(page);
  await goTo(page, 'diningPlan');
  s.overEditor = await read(page);
}

async function finish(page, s) {
  await openReservation(page);
  await page.selectOption(field('res-plan', 1), '1');
  await page.selectOption(field('res-credit', 1), 'quick');
  s.quick = await read(page);
  await goTo(page, 'diningPlan');
  await page.click('[data-act="plan-remove"][data-id="1"]');
  s.removed = await read(page);
}

async function runScenario(page) {
  const s = {};
  await planOne(page, s);
  await planTwo(page, s);
  await payWithPlan(page, s);
  await finish(page, s);
  return s;
}

const rows = text => String(text).split(/(?<=left)/).map(t => t.trim());

function planChecks({ start, added, linked, one, two }) {
  return [
    ['start: no plan, the plan figures are $0', all(start.plans.length === 0, num(start.header) === 0, !start.column || start.column === '$0')],
    ['Add: one plan with the 2 adults, the trip\'s 4 nights, Quick-Service and no price; the hint asks for this year\'s price; $0', all(added.plans.length === 1, added.plans[0].adults === 2, added.plans[0].children === 0, added.plans[0].nights === 4, added.plans[0].type === 'quick', added.plans[0].adultPerNight === 0, /Enter this year/.test(added.hint), num(added.header) === 0, added.total === start.total)],
    ['linking the stay sets the nights to its 4 (after typing 2) and saves the link', all(linked.plans[0].nights === 4, linked.plans[0].hotelId === 1)],
    ['Standard at $60: cost $480 = 4 x 2 x $60, credits 8 table / 8 quick / 8 snack, the hint is gone', all(one.plans[0].type === 'standard', num(one.cost1) === 480, one.balance[1].join() === 'table/8/0/8,quick/8/0/8,snack/8/0/8', one.hint === '')],
    ['the plan line and the total rose by $480 and every total view agrees', all(num(one.header) === 480, num(one.total) - num(start.total) === 480, agrees(one))],
    ['plan 2 has its own party (1 adult, 1 child, 3 nights): $150, credits 12 quick / 6 snack and no table', all(two.plans[1].adults === 1, two.plans[1].children === 1, two.plans[1].nights === 3, two.balance[2].join() === 'table/0/0/0,quick/12/0/12,snack/6/0/6')],
    ['both plans: the line is $630, the total rose by $630, the header math counts 2 plans, every total view agrees', all(num(two.header) === 630, num(two.total) - num(start.total) === 630, /2 plans/.test(two.math), agrees(two))],
  ];
}

function creditChecks({ start, two, paid, twoCredits, over, overEditor, quick, removed }) {
  return [
    ['paying the dinner with plan 1: table credit by default, its cash leaves Dining and the total falls by $138', all(paid.res.planId === 1, paid.res.credit === 'table', num(paid.dining) === 0, num(two.total) - num(paid.total) === 138, agrees(paid))],
    ['plan 1 has 6 of 8 table credits left, and the reservation says so', all(paid.balance[1][0] === 'table/8/2/6', /Uses 2 table-service credits · 6 left on Yacht Club/.test(paid.credit), !paid.over)],
    ['2 credits each (signature meal): 4 used, 4 left, saved as twoCredits', all(twoCredits.res.twoCredits === true, twoCredits.balance[1][0] === 'table/8/4/4', /Uses 4 table-service credits · 4 left/.test(twoCredits.credit))],
    ['on plan 2 (no table credits) it is 4 over: -4 in the warning colour on the reservation', all(over.res.planId === 2, over.balance[2][0] === 'table/0/4/-4', over.over, /4 over on Pop Century/.test(over.credit))],
    ['the plan editor shows -4 left in the warning colour', all(rows(overEditor.planCredits[2])[0].includes('−4 left'), overEditor.overRows === 1)],
    ['a quick-service credit on plan 1 uses 2 quick credits, drops the 2-credit flag and shows 2 quick credits used', all(quick.res.credit === 'quick', quick.res.twoCredits === undefined, quick.balance[1][1] === 'quick/8/2/6')],
    ['removing plan 1 clears the reservation (cash again, Dining $138) and leaves plan 2', all(removed.plans.length === 1, removed.plans[0].id === 2, removed.res.planId === undefined, removed.res.credit === undefined, num(removed.dining) === 138)],
    ['the total is the start plus plan 2 ($150), every total view agrees', all(num(removed.total) - num(two.total) === -480, num(removed.total) - num(start.total) === 150, agrees(removed))],
  ];
}

function diningPlanStates({ applyTripFixture }) {
  return {
    async 'dining-plan'(page) {
      await loadTrip(page, applyTripFixture, { ...PB_TRIP, diningPlans: [] });
      const s = await runScenario(page);
      report(`dining plan (${s.start.phone ? 'phone' : 'desktop'})`, [...planChecks(s), ...creditChecks(s)]);
    },
    async 'dining-plan:editor'(page) {
      await loadTrip(page, applyTripFixture, PAID_TRIP);
      await goTo(page, 'diningPlan');
    },
    async 'dining-plan:reservation'(page) {
      await loadTrip(page, applyTripFixture, PAID_TRIP);
      await openReservation(page);
    },
  };
}

module.exports = { diningPlanStates };
