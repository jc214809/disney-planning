// Park days and the child ticket price (step 11) for scripts/screenshot.js (dev-only). Runs at either layout: `parkdays` (desktop budget editor)
// and `parkdays@phone` (phone Budget tab), over PB_TRIP (Dec 22-26, 2 adults, $150 a day, so $1,500 for tickets):
//   - every trip day is a park day to start: 5 of 5, $1,500, "$150 x 2 guests x 5 park days";
//   - turning Dec 24 off saves `skippedParkDays`, drops the tickets to $1,200 (4 park days), and the editor's amount, the cost bar's Tickets and
//     total, the layout's own total (phone summary / desktop column + rail) all say the same; a second day off ($900) and back on ($1,200);
//   - with a child (ages 3-9) added in Who's going the child price field appears (and is blank): the child pays the adult price ($1,800), then a
//     child price of $100 gives $1,600 and the math "$150 x 2 adults x 4 park days + $100 x 1 child x 4";
//   - a trip-date change keeps only the skipped days in the new range (the saved list keeps them all, so they come back with the dates):
//     Dec 26 stays skipped in Dec 23-28, is ignored in Dec 27-29, and counts again back in Dec 22-26.
//   The screenshot is left on the Tickets editor with Dec 26 off, a child and a $100 child price.
// Assertion state: a failure fails the dump (exit 1).

const { report } = require('./phone-common');
const { PB_TRIP } = require('./screenshot-phone-budget');

const num = value => Number(String(value).replace(/[^0-9.]/g, ''));
const all = (...conditions) => conditions.every(Boolean);

// What the visible layout shows now: saved state, the editor's figures and buttons, the cost bar and the layout's own total.
const read = page => page.evaluate(() => {
  const phone = window.innerWidth < 1000;
  const root = document.querySelector(phone ? '.phone-budget' : '.desk-budget:not([hidden])');
  const text = (sel, from = root) => from.querySelector(sel)?.textContent ?? null;
  const cost = id => document.getElementById(id).textContent;
  const app = getAppState();
  return {
    phone, skipped: app.skippedParkDays, child: app.ticketChildPerDay, amount: text('.pb-amount'), math: text('.pb-math'), count: text('[data-live="park-days"]'),
    pressed: [...root.querySelectorAll('[data-act="park-day"]')].map(b => (b.getAttribute('aria-pressed') === 'true' ? 1 : 0)).join(''),
    childField: Boolean(root.querySelector('[data-field="ticket-child-price"]')), tickets: cost('cs-tickets-val'), total: cost('cs-total-val'),
    own: phone ? text('.ps-total', document.querySelector('.phone-summary')) : text('.dk-total', document),
    rail: phone ? null : text('[data-rail="total"]', document), railTickets: phone ? null : text('[data-rail="amt-tickets"]', document),
    column: phone ? null : text('.dk-line[data-line="tickets"]', document),
  };
});

// The editor's amount, the cost bar and every total view say the same thing.
const agrees = s => all(num(s.amount) === num(s.tickets), num(s.own) === num(s.total), s.phone || (num(s.rail) === num(s.total) && num(s.railTickets) === num(s.tickets)));

const tile = (page, key) => (key === 'guests' ? page.click('.pb-who') : page.click(`.pb-tile[data-item="${key}"]`));
const isPhone = page => page.evaluate(() => window.innerWidth < 1000);

async function openTickets(page) {
  if (await isPhone(page)) { await page.click('.phone-tab[data-tab="budget"]'); await tile(page, 'tickets'); } else await page.click('.dk-line[data-line="tickets"]');
  await page.waitForSelector('[data-screen="tickets"]');
}

// Who's going -> one more of `field` -> back to Tickets (the editor is drawn again, as it is for a real change of party).
async function addGuest(page, field) {
  const phone = await isPhone(page);
  if (phone) { await page.click('.pb-back'); await tile(page, 'guests'); } else await page.click('.db-nav[data-item="guests"]');
  await page.waitForSelector('[data-screen="guests"]');
  await page.click(`[data-screen="guests"] [data-act="guest-step"][data-field="${field}"][data-dir="1"]`);
  if (phone) { await page.click('.pb-back'); await tile(page, 'tickets'); } else await page.click('.db-nav[data-item="tickets"]');
  await page.waitForSelector('[data-screen="tickets"]');
}

// A trip-date change (as Load or the date inputs make it), then the editor is opened afresh.
async function changeDates(page, applyTripFixture, startDate, endDate) {
  await applyTripFixture(page, { startDate, endDate });
  if (await isPhone(page)) { await page.click('.pb-back'); await tile(page, 'tickets'); } else { await page.click('.db-nav[data-item="hotels"]'); await page.click('.db-nav[data-item="tickets"]'); }
  await page.waitForSelector('[data-screen="tickets"]');
}

const dayButton = date => `[data-act="park-day"][data-date="${date}"]`;

async function runScenario(page, applyTripFixture) {
  const s = {};
  await openTickets(page);
  s.start = await read(page);
  await page.click(dayButton('2026-12-24'));
  s.off24 = await read(page);
  s.focus = await page.evaluate(() => document.activeElement?.dataset?.date);
  await page.click(dayButton('2026-12-26'));
  s.off26 = await read(page);
  await page.click(dayButton('2026-12-24'));
  s.on24 = await read(page);
  await addGuest(page, 'ages3to9');
  s.kid = await read(page);
  await page.fill('[data-field="ticket-child-price"]', '100');
  s.kidPrice = await read(page);
  await changeDates(page, applyTripFixture, '2026-12-23', '2026-12-28');
  s.wider = await read(page);
  await changeDates(page, applyTripFixture, '2026-12-27', '2026-12-29');
  s.away = await read(page);
  await changeDates(page, applyTripFixture, '2026-12-22', '2026-12-26');
  s.back = await read(page);
  return s;
}

function dayChecks({ start, off24, focus, off26, on24 }) {
  return [
    ['start: every trip day is a park day (5 of 5), $1,500, nothing saved as skipped', all(start.pressed === '11111', start.count === '5 of 5 trip days', num(start.tickets) === 1500, !start.skipped.length, start.math === '$150 × 2 guests × 5 park days')],
    ['Dec 24 off: saved as skipped, 4 of 5, $1,200 and "4 park days"', all(off24.skipped.join() === '2026-12-24', off24.pressed === '11011', off24.count === '4 of 5 trip days', num(off24.tickets) === 1200, off24.math === '$150 × 2 guests × 4 park days')],
    ['the editor, cost bar, summary / column and rail agree (every step)', [start, off24, off26, on24].every(agrees)],
    ['the total fell with the tickets', num(start.total) - num(off24.total) === 300],
    ['focus stays on the button just pressed', focus === '2026-12-24'],
    ['a second day off: $900 (3 days), both dates saved in order', all(off26.skipped.join() === '2026-12-24,2026-12-26', num(off26.tickets) === 900, off26.pressed === '11010')],
    ['Dec 24 back on: only Dec 26 stays skipped, $1,200', all(on24.skipped.join() === '2026-12-26', num(on24.tickets) === 1200, on24.pressed === '11110')],
  ];
}

function childChecks({ on24, kid, kidPrice }) {
  return [
    ['no child field without a child (a hint instead)', !on24.childField],
    ['a child appears with a blank price field and pays the adult price: 4 x (2 x $150 + $150) = $1,800', all(kid.childField, kid.child === 0, num(kid.tickets) === 1800, kid.math === '$150 × 2 adults × 4 park days + $150 × 1 child × 4')],
    ['a child price of $100 is saved: 4 x (2 x $150 + $100) = $1,600 and the math says so', all(kidPrice.child === 100, num(kidPrice.tickets) === 1600, kidPrice.math === '$150 × 2 adults × 4 park days + $100 × 1 child × 4')],
    ['the child price agrees with every total', [kid, kidPrice].every(agrees)],
  ];
}

function dateChecks({ wider, away, back }) {
  return [
    ['Dec 23-28: 6 trip days, Dec 26 still off: 5 park days, $2,000', all(wider.pressed === '111011', wider.count === '5 of 6 trip days', num(wider.tickets) === 2000)],
    ['Dec 27-29: the skipped Dec 26 is outside the trip and ignored: 3 of 3, $1,200 (the saved list still holds it)', all(away.pressed === '111', away.count === '3 of 3 trip days', num(away.tickets) === 1200, away.skipped.join() === '2026-12-26')],
    ['back in Dec 22-26: Dec 26 is off again, 4 park days, $1,600', all(back.pressed === '11110', num(back.tickets) === 1600, back.skipped.join() === '2026-12-26')],
    ['every total agrees after each date change', [wider, away, back].every(agrees)],
  ];
}

function parkDayStates({ applyTripFixture }) {
  return {
    async parkdays(page) {
      await page.evaluate(() => { document.getElementById('trip-name-text').textContent = 'Christmas Week'; });
      await applyTripFixture(page, PB_TRIP);
      await page.waitForSelector('.dk-card', { state: 'attached' });
      await runAndReport(page, applyTripFixture);
    },
  };
}

async function runAndReport(page, applyTripFixture) {
  const s = await runScenario(page, applyTripFixture);
  // Leave the screenshot on the Tickets editor with a skipped day, a child and a child price.
  report(`park days and the child ticket price (${s.start.phone ? 'phone' : 'desktop'})`, [...dayChecks(s), ...childChecks(s), ...dateChecks(s)]);
}

module.exports = { parkDayStates };
