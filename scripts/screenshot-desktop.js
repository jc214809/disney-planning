// Desktop Layout 2 states for scripts/screenshot.js (dev-only): week strip, day detail, budget column, settings panel. Desktop viewport
// (1280x900, the default), so unlike the phone states they run in the default dump; `desk` is also dumped in each theme.
//   desk             the December trip (Dec 22-26, 2 guests, a Yacht Club stay, one Multi Pass + one Single Pass pick) loaded; asserts the
//                    strip, the selected day, four park panels and that the budget column's total is the cost bar's total
//   desk:day         selects Dec 24 on the strip and via Next day; asserts aria-pressed, the heading and keyboard focus staying put
//   desk:week        an 8-day trip: asserts only five day cards show, paging selects the first day of the next page, and the ends disable
//   desk:pick        picks (a stepper to its cap, a Multi Pass, the same-day exclusion) on the desktop view; asserts getAppState(), markDirty
//                    and that the budget column, cost bar and phone summary card all show the same total
//   desk:line        a budget line opens the existing budget panel at its field
//   desk:empty       before any trip is loaded: the empty state offers "Pick your dates"
//   desk:settings    the settings panel open (a signed-in trip, so the name field shows); asserts focus moved into it, dialog semantics, fields
//   desk:error       an end date before the start: asserts the inline error, aria-invalid and that no load ran / dates unchanged
//   desk:dates       asserts two quick date edits reload the planner once, the strip shows the new days, Escape closes and returns focus
//   desk:controls    asserts travelers, a park chip, Premier Pass and Cruise reach getAppState()/the totals and the old controls
//   desk:theme       asserts the top bar's Theme menu sets <html data-theme> and localStorage
const { PHONE_TRIP } = require('./screenshot-phone');

// [label, condition] pairs; prints each failure and sets the exit code.
function report(name, checks) {
  const failed = checks.filter(([, ok]) => !ok).map(([label]) => label);
  if (failed.length) { console.error(`FAIL: ${name}: ${failed.join('; ')}`); process.exitCode = 1; } else console.log(`PASS: ${name}`);
}

async function loadDeskTrip(page, applyTripFixture, trip = PHONE_TRIP) {
  await page.evaluate(() => { document.getElementById('trip-name-text').textContent = 'Christmas Week'; });
  await applyTripFixture(page, trip);
  await page.waitForSelector('.dk-card');
}

async function deskSnapshot(page) {
  return page.evaluate(() => ({
    cards: [...document.querySelectorAll('.dk-card')].map(c => [c.dataset.date, c.getAttribute('aria-pressed')]),
    heading: document.querySelector('.dk-h1')?.textContent, sub: document.querySelector('.dk-sub')?.textContent,
    parks: [...document.querySelectorAll('.dk-park')].map(p => p.dataset.park),
    deskTotal: document.querySelector('.dk-total')?.textContent, costBar: document.getElementById('cs-total-val').textContent,
    phoneTotal: document.querySelector('.phone-summary .ps-total').textContent, lines: [...document.querySelectorAll('.dk-line')].map(l => l.dataset.line),
    bar: [...document.querySelectorAll('.desk-bar [data-bar]')].map(el => el.textContent),
    focus: document.activeElement.dataset?.date || document.activeElement.dataset?.dir || '',
  }));
}

async function deskPick(page) {
  await page.evaluate(() => {
    window.dirtyCalls = 0;
    const original = markDirty;
    window.markDirty = () => { window.dirtyCalls++; original(); };
  });
  const before = await page.evaluate(() => document.querySelector('.dk-total').textContent);
  await page.click('.dk-card[data-date="2026-12-23"]');
  await page.click('.dk-park[data-park="mk"] [data-act="multi"]'); // Dec 23 Multi Pass
  await page.click('.dk-card[data-date="2026-12-22"]');
  await page.click('.dk-park[data-park="mk"] [data-act="riders"][data-key^="TRON"][data-delta="1"]');
  await page.click('.dk-park[data-park="mk"] [data-act="riders"][data-key^="TRON"][data-delta="1"]'); // 2 travelers: the cap
  await page.click('.dk-park[data-park="epcot"] [data-act="multi"]'); // Dec 22: clears Magic Kingdom's Multi Pass
  const after = await page.evaluate(() => {
    const s = getAppState();
    return {
      riders: Object.fromEntries(s.llspRiders), included: Object.fromEntries(s.llmpIncluded), dirtyCalls: window.dirtyCalls,
      deskTotal: document.querySelector('.dk-total').textContent, costBar: document.getElementById('cs-total-val').textContent,
      phoneTotal: document.querySelector('.phone-summary .ps-total').textContent, sub: document.querySelector('.dk-sub').textContent,
      tronPlus: document.querySelector('.dk-park[data-park="mk"] [data-act="riders"][data-key^="TRON"][data-delta="1"]').disabled,
      cardLl: document.querySelector('.dk-card[data-date="2026-12-22"] .dk-card-ll').textContent,
      llLine: document.querySelector('.dk-line[data-line="ll"] b').textContent,
      focus: document.activeElement.dataset.act, focusKey: document.activeElement.dataset.key,
      legacyRiders: document.querySelector('.llsp-riders-select[data-key="TRON Lightcycle / Run|2026-12-22"]')?.value,
    };
  });
  return { before, after };
}

async function openDeskSettings(page, { named = false } = {}) {
  if (named) await page.evaluate(() => { signedIn = true; currentSheetName = 'Christmas Week'; });
  await page.click('.desk-bar [data-bar="dates"]');
  await page.waitForSelector('.desk-settings:not([hidden])');
}

async function deskSettingsOpen(page, applyTripFixture, opts) {
  await loadDeskTrip(page, applyTripFixture);
  await openDeskSettings(page, opts);
}

async function countCalls(page) {
  await page.evaluate(() => {
    window.loadCalls = 0; window.dirtyCalls = 0;
    const load0 = window.load, dirty0 = window.markDirty;
    window.load = (...a) => { window.loadCalls++; return load0(...a); };
    window.markDirty = (...a) => { window.dirtyCalls++; return dirty0(...a); };
  });
}

async function weekCheck(page) {
  const read = () => page.evaluate(() => ({
    cards: [...document.querySelectorAll('.dk-card')].map(c => c.dataset.date), selected: document.querySelector('.dk-card[aria-pressed="true"]')?.dataset.date,
    prevDisabled: document.querySelector('.dk-page[data-dir="-1"]')?.disabled, nextDisabled: document.querySelector('.dk-page[data-dir="1"]')?.disabled,
    heading: document.querySelector('.dk-h1').textContent,
  }));
  const first = await read();
  await page.click('.dk-page[data-dir="1"]');
  const second = await read();
  await page.click('.dk-page[data-dir="-1"]');
  const back = await read();
  return { first, second, back };
}

async function dayCheck(page) {
  await page.click('.dk-card[data-date="2026-12-24"]');
  const viaCard = await deskSnapshot(page);
  await page.click('.dk-nav[data-dir="1"]');
  const viaNext = await deskSnapshot(page);
  await page.click('.dk-nav[data-dir="-1"]');
  await page.click('.dk-nav[data-dir="-1"]');
  await page.click('.dk-nav[data-dir="-1"]');
  const atStart = await page.evaluate(() => ({ prevDisabled: document.querySelector('.dk-nav[data-dir="-1"]').disabled, heading: document.querySelector('.dk-h1').textContent }));
  return { viaCard, viaNext, atStart };
}

async function controlsCheck(page) {
  await countCalls(page);
  const before = await page.evaluate(() => document.querySelector('.dk-total').textContent);
  await page.click('.desk-settings [data-step="1"]');
  await page.click('.desk-settings .pk[data-park="Animal Kingdom"]');
  await page.click('.desk-settings [data-field="premier"]');
  await page.click('.desk-settings [data-field="cruise"]');
  await page.waitForTimeout(800); // the reloads land
  return page.evaluate((totalBefore) => {
    const s = getAppState();
    return {
      travelers: s.travelers, stepper: document.querySelector('.desk-settings [data-field="travelers"]').textContent, budgetInput: document.getElementById('b-travelers').value,
      parks: s.activeParkFilters, chip: document.querySelector('.desk-settings .pk[data-park="Animal Kingdom"]').getAttribute('aria-pressed'),
      oldChip: document.querySelector('.park-toggle[data-park="Animal Kingdom"]').classList.contains('active'),
      premier: s.showPremierPass, oldPremier: document.getElementById('toggle-premier').checked, cruise: s.cruise.enabled, oldCruise: document.getElementById('toggle-cruise').checked,
      totalChanged: document.querySelector('.dk-total').textContent !== totalBefore, deskTotal: document.querySelector('.dk-total').textContent,
      costBar: document.getElementById('cs-total-val').textContent, loadCalls: window.loadCalls,
      panels: [...document.querySelectorAll('.dk-park')].map(p => p.dataset.park), bar: [...document.querySelectorAll('.desk-bar [data-bar]')].map(el => el.textContent),
      cruiseLine: document.querySelector('.dk-line[data-line="cruise"]') !== null,
    };
  }, before);
}

function deskStates({ applyTripFixture }) {
  const states = {
    async desk(page) {
      await loadDeskTrip(page, applyTripFixture);
      const r = await deskSnapshot(page);
      report('desktop view renders the strip, day and budget', [
        ['five day cards, the first one selected', r.cards.length === 5 && r.cards[0][0] === '2026-12-22' && r.cards.every(([, p], i) => p === (i === 0 ? 'true' : 'false'))],
        ['heading and "Day 1 of 5"', r.heading === 'Tuesday, Dec 22' && r.sub.startsWith('Day 1 of 5')],
        ['four park panels in order', r.parks.join() === 'mk,epcot,hs,ak'], ['budget column total = cost bar = phone summary', r.deskTotal === r.costBar && r.costBar === r.phoneTotal],
        ['budget lines', r.lines.join() === 'hotels,tickets,flights,ll,dining,transport'], ['top bar texts', r.bar.includes('Dec 22 – 26') && r.bar.includes('2 guests') && r.bar.includes('Christmas Week')],
      ]);
    },
    async 'desk:day'(page) {
      await loadDeskTrip(page, applyTripFixture);
      const r = await dayCheck(page);
      report('selecting a day updates the detail', [
        ['card click selects Dec 24 only', r.viaCard.cards.filter(([, p]) => p === 'true').map(([d]) => d).join() === '2026-12-24' && r.viaCard.heading === 'Thursday, Dec 24'],
        ['focus stays on the clicked card', r.viaCard.focus === '2026-12-24'], ['Next day goes to Dec 25 and keeps focus on the button', r.viaNext.heading === 'Friday, Dec 25' && r.viaNext.focus === '1'],
        ['Previous day stops at the first day', r.atStart.prevDisabled === true && r.atStart.heading === 'Tuesday, Dec 22'],
      ]);
    },
    async 'desk:week'(page) {
      await loadDeskTrip(page, applyTripFixture, { ...PHONE_TRIP, startDate: '2026-12-21', endDate: '2026-12-28' });
      const r = await weekCheck(page);
      report('a long trip pages through the week strip', [
        ['five cards from Dec 21', r.first.cards.join() === '2026-12-21,2026-12-22,2026-12-23,2026-12-24,2026-12-25'], ['earlier disabled, later enabled', r.first.prevDisabled === true && r.first.nextDisabled === false],
        ['next page ends at Dec 28 (Later disabled) and selects its first day, Dec 24', r.second.cards.join() === '2026-12-24,2026-12-25,2026-12-26,2026-12-27,2026-12-28' && r.second.nextDisabled === true && r.second.selected === '2026-12-24'],
        ['back returns to the first page', r.back.cards[0] === '2026-12-21' && r.back.prevDisabled === true],
      ]);
    },
    async 'desk:pick'(page) {
      await loadDeskTrip(page, applyTripFixture);
      const { before, after } = await deskPick(page);
      report('desktop picks sync to app state and totals', [
        ['TRON riders = 2 (capped at travelers) in getAppState', after.riders['TRON Lightcycle / Run|2026-12-22'] === 2], ['earlier Dwarfs pick kept', after.riders['Seven Dwarfs Mine Train|2026-12-22'] === 2],
        ['Dec 23 Multi Pass in getAppState', after.included['Magic Kingdom|2026-12-23'] === true],
        ['same-day exclusion', after.included['EPCOT|2026-12-22'] === true && after.included['Magic Kingdom|2026-12-22'] === false],
        ['markDirty once per pick (4 picks)', after.dirtyCalls === 4], ['"+" disabled at the cap', after.tronPlus === true],
        ['total changed; budget column = cost bar = phone summary', after.deskTotal !== before && after.deskTotal === after.costBar && after.costBar === after.phoneTotal],
        ['heading and card show the LL total', /Lightning Lane \$\d+/.test(after.sub) && /^LL \$\d+/.test(after.cardLl)], ['Lightning Lane line is non-zero', after.llLine !== '$0'],
        ['focus stays on the multi box that was used', after.focus === 'multi' && after.focusKey === 'EPCOT|2026-12-22'], ['hidden legacy grid control agrees', after.legacyRiders === '2'],
      ]);
    },
    async 'desk:line'(page) {
      await loadDeskTrip(page, applyTripFixture);
      await page.click('.dk-line[data-line="flights"]');
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => ({ open: document.getElementById('budget-panel').classList.contains('open'), focus: document.activeElement.id }));
      report('a budget line opens the budget panel at its field', [['panel open', r.open], ['flights field focused', r.focus === 'b-flights']]);
    },
    async 'desk:empty'(page) {
      const r = await page.evaluate(() => ({ text: document.querySelector('.dk-day').textContent, hasBtn: !!document.querySelector('.dk-day [data-act="open-settings"]'), cards: document.querySelectorAll('.dk-card').length }));
      report('no trip loaded shows the empty state', [['message', r.text.includes('No trip loaded yet')], ['Pick your dates button', r.hasBtn], ['no cards', r.cards === 0]]);
    },
    async 'desk:settings'(page) {
      await deskSettingsOpen(page, applyTripFixture, { named: true });
      const r = await page.evaluate(() => ({
        focus: document.activeElement.dataset.field, modal: document.querySelector('.desk-settings').getAttribute('aria-modal'), role: document.querySelector('.desk-settings').getAttribute('role'),
        name: document.querySelector('.desk-settings [data-field="name"]').value, nameShown: !document.querySelector('.desk-settings [data-field="name-row"]').hidden,
        start: document.querySelector('.desk-settings [data-field="start"]').value, end: document.querySelector('.desk-settings [data-field="end"]').value,
        travelers: document.querySelector('.desk-settings [data-field="travelers"]').textContent, chips: [...document.querySelectorAll('.desk-settings .pk')].map(c => c.getAttribute('aria-pressed')).join(),
      }));
      report('settings panel opens filled from state', [
        ['focus moved into the panel', r.focus === 'title'], ['dialog and aria-modal', r.role === 'dialog' && r.modal === 'true'], ['name shown for a saved trip', r.nameShown && r.name === 'Christmas Week'],
        ['dates from the trip', r.start === '2026-12-22' && r.end === '2026-12-26'], ['travelers 2', r.travelers === '2'], ['four park chips pressed', r.chips === 'true,true,true,true'],
      ]);
    },
    async 'desk:error'(page) {
      await deskSettingsOpen(page, applyTripFixture);
      await countCalls(page);
      await page.fill('.desk-settings [data-field="end"]', '2026-12-20');
      await page.waitForTimeout(700); // past the reload delay: nothing may load
      const r = await page.evaluate(() => ({
        error: document.querySelector('.desk-settings [data-field="date-error"]').textContent, invalid: document.querySelector('.desk-settings [data-field="end"]').getAttribute('aria-invalid'),
        loadCalls: window.loadCalls, start: getAppState().startDate, end: getAppState().endDate,
      }));
      report('invalid date range shows an error and does not load', [
        ['inline message', r.error === 'Last day is before first day'], ['end field aria-invalid', r.invalid === 'true'], ['no load()', r.loadCalls === 0],
        ['trip dates unchanged', r.start === '2026-12-22' && r.end === '2026-12-26'],
      ]);
    },
    async 'desk:dates'(page) {
      await deskSettingsOpen(page, applyTripFixture);
      await countCalls(page);
      await page.fill('.desk-settings [data-field="start"]', '2026-12-21');
      await page.fill('.desk-settings [data-field="end"]', '2026-12-28'); // two edits inside the delay: one load
      await page.waitForFunction(() => document.querySelectorAll('.phone-agenda .ph-day').length === 8, null, { timeout: 15000 });
      await page.waitForFunction(() => !document.querySelector('.desk-settings [data-field="load-note"]').textContent);
      const r = await page.evaluate(() => ({
        loadCalls: window.loadCalls, dirtyCalls: window.dirtyCalls, start: getAppState().startDate, end: getAppState().endDate,
        cards: [...document.querySelectorAll('.dk-card')].map(c => c.dataset.date), sub: document.querySelector('.dk-sub').textContent, bar: document.querySelector('.desk-bar [data-bar="dates"]').textContent,
      }));
      await page.keyboard.press('Escape');
      r.closed = await page.evaluate(() => document.querySelector('.desk-settings').hidden);
      r.focusBack = await page.evaluate(() => document.activeElement.dataset.bar);
      report('a date change reloads the planner once with the new range', [
        ['one load() for two edits', r.loadCalls === 1], ['getAppState has the new dates', r.start === '2026-12-21' && r.end === '2026-12-28'], ['markDirty called', r.dirtyCalls >= 1],
        ['strip shows five cards from Dec 21 and keeps Dec 22 selected (Day 2 of 8)', r.cards.join() === '2026-12-21,2026-12-22,2026-12-23,2026-12-24,2026-12-25' && r.sub.startsWith('Day 2 of 8')],
        ['top bar dates updated', r.bar === 'Dec 21 – 28'], ['Escape closed the panel', r.closed === true], ['focus returned to the dates button', r.focusBack === 'dates'],
      ]);
    },
    async 'desk:controls'(page) {
      await deskSettingsOpen(page, applyTripFixture);
      const r = await controlsCheck(page);
      report('settings controls drive the existing state', [
        ['travelers 3 in state, stepper and budget input', r.travelers === 3 && r.stepper === '3' && r.budgetInput === '3'],
        ['totals changed, column = cost bar', r.totalChanged && r.deskTotal === r.costBar],
        ['Animal Kingdom off in state, chip and old button', !r.parks.includes('Animal Kingdom') && r.chip === 'false' && !r.oldChip],
        ['Premier Pass in state and old checkbox', r.premier === true && r.oldPremier === true], ['Cruise in state and old checkbox', r.cruise === true && r.oldCruise === true],
        ['planner reloaded for park/Premier', r.loadCalls >= 2], ['panels drop the hidden park', !r.panels.includes('ak')], ['cruise budget line appears', r.cruiseLine],
        ['top bar says 3 guests, Premier on, Cruise on', r.bar.includes('3 guests') && r.bar.includes('Premier Pass: on') && r.bar.includes('Cruise: on')],
      ]);
    },
    async 'desk:theme'(page) {
      await loadDeskTrip(page, applyTripFixture);
      await page.click('.dk-theme summary');
      await page.click('.dk-theme-options input[value="park-day"]', { force: true });
      const r = await page.evaluate(() => ({
        attr: document.documentElement.dataset.theme, stored: localStorage.getItem('theme'), checked: document.querySelector('.dk-theme-options input:checked')?.value,
        phoneChecked: document.querySelector('.phone-theme-options input:checked')?.value, cards: [...document.querySelectorAll('.dk-theme-options .pt-name')].map(el => el.textContent).join('|'),
      }));
      report('the Theme menu sets and saves the theme', [
        ['three themes by name', r.cards === 'Castle Morning|Main Street|Park Day'], ['html data-theme', r.attr === 'park-day'], ['localStorage theme', r.stored === 'park-day'],
        ['checked radio, in both pickers', r.checked === 'park-day' && r.phoneChecked === 'park-day'],
      ]);
    },
  };
  return states;
}

const DESK_STATES = ['desk', 'desk:day', 'desk:week', 'desk:pick', 'desk:line', 'desk:empty', 'desk:settings', 'desk:error', 'desk:dates', 'desk:controls', 'desk:theme'];

module.exports = { deskStates, DESK_STATES };
