// Phone price-by-day states (step 6) for scripts/screenshot.js (dev-only). Run with @phone, e.g. `compare@phone`, `compare@phone#park-day`.
//   compare            the Plan tab's Seven Dwarfs price chip opened: the bottom sheet (dialog semantics, focus in the title, scroll locked),
//                      one row per trip day with the cheapest day (Fri) and the viewed day (Tue) marked, the banner and the trip total
//   compare:pick       steppers in the sheet go through setLlspRiders (state, markDirty, totals, the agenda behind it, focus kept) and the Multi
//                      Pass sheet's boxes through setLlmpIncluded
//   compare:keys       Tab stays inside the sheet, Escape / Done / a backdrop tap close it and focus returns to the price chip
//   compare:last-seen  after a failed reload the sheet marks every price "last seen", as the agenda does
// Assertion states fail the dump (exit 1) like the others. Phone states only: the dump runs them through DUMP_VARIANTS (with @phone).

const { report, loadPhoneTrip } = require('./phone-common');
const { scheduleSwitch } = require('./screenshot-phone-feedback');

const DWARFS = '.phone-agenda .ph-day[data-date="2026-12-22"] .ph-price[data-name="Seven Dwarfs Mine Train"]';
const MULTI = '.phone-agenda .ph-day[data-date="2026-12-22"] .ph-price[data-kind="multi"][data-park="Magic Kingdom"]';

async function openSheet(page, chip) {
  await page.click(chip);
  await page.waitForSelector('.pc:not([hidden])');
}

// Done sits on the footer's right edge, with or without the (phone-hidden) "Go to" link before it.
const doneAtRight = (page) => page.evaluate(() => {
  const foot = document.querySelector('.pc-foot'), done = foot.querySelector('.pc-done');
  const gap = () => Math.abs(foot.getBoundingClientRect().right - done.getBoundingClientRect().right);
  const link = foot.querySelector('.pc-go') || done.insertAdjacentElement('beforebegin', Object.assign(document.createElement('button'), { className: 'pc-go' }));
  const withLink = gap();
  link.remove();
  return withLink < 1 && gap() < 1;
});

async function openedCheck(page) {
  return page.evaluate(() => {
    const el = document.querySelector('.pc');
    const rect = el.getBoundingClientRect();
    return {
      role: el.getAttribute('role'), modal: el.getAttribute('aria-modal'), label: el.getAttribute('aria-label'), focus: document.activeElement.classList.contains('pc-title'),
      chipPopup: document.querySelector('.phone-agenda .ph-price').getAttribute('aria-haspopup'), chipTag: document.querySelector('.phone-agenda .ph-price').tagName,
      rows: [...el.querySelectorAll('.pc-row')].map((r) => r.dataset.date), cheapest: el.querySelector('.pc-row.is-cheapest')?.dataset.date, viewing: el.querySelector('.pc-row.is-viewing')?.dataset.date,
      banner: el.querySelector('.pc-banner').textContent, eyebrow: el.querySelector('.pc-eyebrow').textContent, total: el.querySelector('.pc-total b').textContent,
      locked: getComputedStyle(document.body).overflow, atBottom: Math.round(rect.bottom) === window.innerHeight, wide: Math.round(rect.width) === window.innerWidth,
      goShown: !!el.querySelector('.pc-go') && getComputedStyle(el.querySelector('.pc-go')).display !== 'none',
    };
  });
}

async function pickCheck(page) {
  await page.evaluate(() => {
    window.dirtyCalls = 0;
    const original = markDirty;
    window.markDirty = () => { window.dirtyCalls++; original(); };
  });
  const before = await page.evaluate(() => document.getElementById('cs-total-val').textContent);
  await openSheet(page, DWARFS);
  const plus = '.pc [data-act="riders"][data-key$="2026-12-25"][data-delta="1"]';
  await page.click(plus);
  await page.click(plus); // 2 travelers: the cap
  await page.click('.pc [data-act="riders"][data-key$="2026-12-25"][data-delta="-1"]');
  const single = await page.evaluate(() => ({
    riders: Object.fromEntries(getAppState().llspRiders), dirty: window.dirtyCalls, total: document.querySelector('.pc-total b').textContent,
    costBar: document.getElementById('cs-total-val').textContent, summary: document.querySelector('.ps-total').textContent,
    friday: document.querySelector('.ph-day[data-date="2026-12-25"] .ph-dh span').textContent, grid: document.querySelector('.llsp-riders-select[data-key="Seven Dwarfs Mine Train|2026-12-25"]')?.value,
    focus: document.activeElement.closest('.pc') ? `${document.activeElement.dataset.act}:${document.activeElement.dataset.delta}` : 'outside',
    picked: [...document.querySelectorAll('.pc-row output')].map((o) => o.textContent).join(','),
  }));
  await page.keyboard.press('Escape');
  await openSheet(page, MULTI);
  await page.click('.pc [data-act="multi"][data-date="2026-12-24"]');
  const multi = await page.evaluate(() => ({
    included: Object.fromEntries(getAppState().llmpIncluded), total: document.querySelector('.pc-total b').textContent, title: document.querySelector('.pc-title').textContent,
    eyebrow: document.querySelector('.pc-eyebrow').textContent, boxes: [...document.querySelectorAll('.pc [data-act="multi"]')].map((b) => b.checked).join(','),
    grid: document.querySelector('.llmp-include-check[data-key="Magic Kingdom|2026-12-24"]')?.checked, focus: document.activeElement.dataset.date,
  }));
  return { before, single, multi };
}

async function keysCheck(page) {
  await openSheet(page, DWARFS);
  await page.keyboard.press('Shift+Tab'); // from the title: wraps to the last control
  const lastFocus = await page.evaluate(() => document.activeElement.textContent);
  await page.keyboard.press('Tab'); // from the last control: wraps to the first
  const firstFocus = await page.evaluate(() => document.activeElement.getAttribute('aria-label'));
  await page.keyboard.press('Escape');
  const escape = await closedState(page);
  await openSheet(page, DWARFS);
  await page.click('.pc-done');
  const done = await closedState(page);
  await openSheet(page, DWARFS);
  await page.mouse.click(195, 20); // the backdrop above the sheet
  const backdrop = await closedState(page);
  return { lastFocus, firstFocus, escape, done, backdrop };
}

// Whether the sheet is hidden, the page scrolls again, and focus is back on the Seven Dwarfs price chip.
const closedState = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return { hidden: document.querySelector('.pc').hidden, backdropHidden: document.querySelector('.pc-backdrop').hidden, unlocked: getComputedStyle(document.body).overflow !== 'hidden',
    onChip: a.dataset.act === 'compare' && a.dataset.name === 'Seven Dwarfs Mine Train' && a.dataset.date === '2026-12-22' };
});

async function lastSeenCheck(page, applyTripFixture) {
  const sw = await scheduleSwitch(page, 'pass');
  await loadPhoneTrip(page, applyTripFixture);
  sw.mode = 'fail';
  await page.evaluate(() => load());
  await page.waitForSelector('.phone-agenda .ph-alert');
  await openSheet(page, DWARFS);
  return page.evaluate(() => ({
    seen: document.querySelectorAll('.pc .pc-price small').length, rows: document.querySelectorAll('.pc .pc-row').length, note: document.querySelector('.pc-seen')?.textContent,
    price: document.querySelector('.pc-row.is-viewing .pc-price').textContent, banner: document.querySelector('.pc-banner').textContent,
  }));
}

function phoneCompareStates({ applyTripFixture }) {
  return {
    async compare(page) {
      await loadPhoneTrip(page, applyTripFixture);
      await openSheet(page, DWARFS);
      const r = await openedCheck(page);
      report('the price sheet opens on a price chip', [
        ['the chip is a button with aria-haspopup=dialog', r.chipTag === 'BUTTON' && r.chipPopup === 'dialog'],
        ['dialog, aria-modal and a name that says which ride', r.role === 'dialog' && r.modal === 'true' && r.label === 'Seven Dwarfs Mine Train prices by day'],
        ['focus moved to the title', r.focus], ['a bottom sheet across the screen', r.atBottom && r.wide], ['page scroll locked', r.locked === 'hidden'],
        ['one row per trip day', r.rows.join() === '2026-12-22,2026-12-23,2026-12-24,2026-12-25,2026-12-26'],
        ['cheapest day is Fri, the viewed day is Tue', r.cheapest === '2026-12-25' && r.viewing === '2026-12-22'],
        ['banner names the cheapest day and the saving', r.banner.startsWith('Cheapest: Fri Dec 25, $15. $2 less than Tue.')],
        ['eyebrow names the pass and the park', r.eyebrow === 'LIGHTNING LANE SINGLE PASS · MAGIC KINGDOM'], ['trip total = the 2 picked riders on Tue ($17 x 2)', r.total === '$34'],
        ['"Go to" is desktop only', !r.goShown],
        ['Done is at the right edge, with or without the hidden "Go to"', await doneAtRight(page)],
      ]);
    },
    async 'compare:pick'(page) {
      await loadPhoneTrip(page, applyTripFixture);
      const { before, single, multi } = await pickCheck(page);
      report('picks made in the price sheet reach the app state', [
        ['Fri riders = 1 after +, + (cap), -', single.riders['Seven Dwarfs Mine Train|2026-12-25'] === 1], ['the earlier Tue pick is kept', single.riders['Seven Dwarfs Mine Train|2026-12-22'] === 2],
        ['markDirty once per click (3)', single.dirty === 3], ['sheet total = 2 x $17 + $15', single.total === '$49'], ['cost bar changed and equals the summary card', single.costBar !== before && single.costBar === single.summary],
        ['the agenda behind it shows Friday\'s LL total', /LL \$15/.test(single.friday)], ['the desktop grid control agrees', single.grid === '1'],
        ['focus stayed on the stepper button used', single.focus === 'riders:-1'], ['the sheet shows the riders per day', single.picked === '2,0,0,1,0'],
        ['Multi Pass sheet: Thu ticked in state and the grid', multi.included['Magic Kingdom|2026-12-24'] === true && multi.grid === true],
        ['the Tue Multi Pass pick is kept', multi.included['Magic Kingdom|2026-12-22'] === true], ['boxes show the picks', multi.boxes === 'true,false,true,false,false'],
        ['Multi Pass total = ($26 + $28) x 2 guests', multi.total === '$108'], ['title and eyebrow', multi.title === 'Multi Pass' && multi.eyebrow === 'LIGHTNING LANE MULTI PASS · MAGIC KINGDOM'],
        ['focus stayed on the box', multi.focus === '2026-12-24'],
      ]);
    },
    async 'compare:keys'(page) {
      await loadPhoneTrip(page, applyTripFixture);
      const r = await keysCheck(page);
      report('the price sheet is keyboard friendly', [
        ['Shift+Tab from the title wraps to Done', r.lastFocus === 'Done'], ['Tab from Done wraps to Close', r.firstFocus === 'Close'],
        ['Escape closes, unlocks and returns focus to the chip', r.escape.hidden && r.escape.backdropHidden && r.escape.unlocked && r.escape.onChip],
        ['Done closes and returns focus', r.done.hidden && r.done.onChip], ['a backdrop tap closes and returns focus', r.backdrop.hidden && r.backdrop.backdropHidden && r.backdrop.onChip],
      ]);
    },
    async 'compare:last-seen'(page) {
      const r = await lastSeenCheck(page, applyTripFixture);
      report('last-seen prices are marked in the price sheet', [
        ['every priced row says last seen', r.seen === r.rows && r.rows === 5], ['a note says where the prices are from', /last successful load/.test(r.note)],
        ['the prices are the cached ones', r.price.startsWith('$17')], ['the banner still compares', r.banner.startsWith('Cheapest: Fri Dec 25')],
      ]);
    },
  };
}

const PHONE_COMPARE_STATES = ['compare', 'compare:pick', 'compare:keys', 'compare:last-seen'];

module.exports = { phoneCompareStates, PHONE_COMPARE_STATES };
