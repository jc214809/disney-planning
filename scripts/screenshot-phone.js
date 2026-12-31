// Phone-layout states for scripts/screenshot.js (dev-only). Run them with @phone, e.g. `plan@phone`, `plan:scrolled@phone#park-day`.
//   plan            a December trip (Dec 22-26, 2 guests, a Yacht Club stay, one Multi Pass + one Single Pass pick) loaded, Plan tab
//   plan:scrolled   the same, scrolled so the summary card has collapsed to one line
//   plan:header     asserts the summary card scrolls into its one-line bar with only a small gap under it, even on a short day
//   plan:hours      asserts the longest park hours fit on one line of a tile at 375, 390 and 430px
//   plan:pick       asserts a pick made on the phone agenda (stepper + Multi Pass box) reaches getAppState(), markDirty, the budget
//                   total and the desktop grid's controls, and that Multi Pass stays one per day (exits 1 on mismatch)
//   tab:budget      the same trip, Budget tab (the phone Budget overview, step 7a)
//   tab:trips       the same trip, Trips tab signed out (the "not signed in" card and the theme picker)
//   settings        the trip settings sheet open (a signed-in trip, so the name field shows); asserts focus moved into it
//   settings:error  an end date before the start: asserts the inline error, aria-invalid and that no load ran / dates unchanged
//   settings:dates  asserts two quick date edits reload the planner once with the new range, getAppState() has the new dates,
//                   and Escape closes the sheet and returns focus to the summary button
//   settings:controls  asserts the guests summary (and that it opens Who's going), park chip, Premier Pass and Cruise reach getAppState()/the totals/the desktop controls
//   settings:name   asserts a rename goes through the Rename flow (stubbed here), and a failed rename shows an inline error
//   theme:pick      Trips tab: picks Park Day, asserts <html data-theme>, localStorage and the checked radio, and that it survives a reload
//   pb:overview, pb:hotels|tickets|flights|ll|dining|transport|cruise, pb:edit-*, pb:nav   step 7a: phone Budget overview, editors and edit assertions (scripts/screenshot-phone-budget.js)
//   loading, error, error:retry, error:last-seen, events:error, sheets:save-failed, sheets:save-retry, sheets:unsaved-sheet|-save|-discard|-stay|-save-fails
//                   step 4c: loading skeleton, error banners, save-failed toast, unsaved-changes sheet (scripts/screenshot-phone-feedback.js)
//   compare, compare:pick, compare:keys, compare:last-seen
//                   step 6: the price-by-day sheet (scripts/screenshot-phone-compare.js)
// These are phone states: the default dump runs them only through DUMP_VARIANTS (with @phone), not at desktop size.

const { PHONE_TRIP, report, loadPhoneTrip } = require('./phone-common');
const { phoneFeedbackStates, PHONE_FEEDBACK_STATES } = require('./screenshot-phone-feedback');
const { phoneBudgetStates, PHONE_BUDGET_STATES } = require('./screenshot-phone-budget');
const { phoneCompareStates, PHONE_COMPARE_STATES } = require('./screenshot-phone-compare');

async function pickOnPhone(page) {
  // markDirty only flags a signed-in trip, so count its calls instead (the same function the desktop grid calls).
  const before = await page.evaluate(() => {
    window.dirtyCalls = 0;
    const original = markDirty;
    window.markDirty = () => { window.dirtyCalls++; original(); };
    return { total: document.getElementById('cs-total-val').textContent };
  });
  // Tomorrow's Multi Pass first (box in a collapsed row: expand it), then two riders on Dec 22's TRON (2 travelers: the cap).
  await page.click('.ph-day[data-date="2026-12-23"] [data-act="toggle-park"]');
  await page.click('.ph-day[data-date="2026-12-23"] [data-act="multi"]');
  await page.click('.ph-day[data-date="2026-12-22"] [data-act="riders"][data-key^="TRON"][data-delta="1"]');
  await page.click('.ph-day[data-date="2026-12-22"] [data-act="riders"][data-key^="TRON"][data-delta="1"]');
  const after = await page.evaluate(() => {
    const s = getAppState();
    const summary = document.querySelector('.phone-summary .ps-body .ps-total').textContent;
    return {
      riders: Object.fromEntries(s.llspRiders), included: Object.fromEntries(s.llmpIncluded), dirtyCalls: window.dirtyCalls,
      costBar: document.getElementById('cs-total-val').textContent, summary,
      desktopBox: document.querySelector('.llmp-include-check[data-key="Magic Kingdom|2026-12-23"]')?.checked,
      desktopRiders: document.querySelector('.llsp-riders-select[data-key="TRON Lightcycle / Run|2026-12-22"]')?.value,
      dayHeading: document.querySelector('.ph-day[data-date="2026-12-22"] .ph-dh span').textContent,
      tronPlus: document.querySelector('.ph-day[data-date="2026-12-22"] [data-act="riders"][data-key^="TRON"][data-delta="1"]').disabled,
    };
  });
  return { before, after };
}

async function samedayExclusion(page) {
  // Ticking EPCOT's Multi Pass on Dec 22 must untick Magic Kingdom's (one Multi Pass per day).
  await page.click('.ph-day[data-date="2026-12-22"] .ph-park[data-park="epcot"] [data-act="toggle-park"]');
  await page.click('.ph-day[data-date="2026-12-22"] .ph-park[data-park="epcot"] [data-act="multi"]');
  return page.evaluate(() => Object.fromEntries(getAppState().llmpIncluded));
}

async function openSettings(page, { named = false } = {}) {
  if (named) await page.evaluate(() => { signedIn = true; currentSheetName = 'Christmas Week'; }); // as after sign-in: shows the name field
  await page.click('.ps-trip');
  await page.waitForSelector('.phone-sheet:not([hidden])');
}

async function settingsOpen(page, applyTripFixture, opts) {
  await loadPhoneTrip(page, applyTripFixture);
  await openSettings(page, opts);
}

// Counts load() calls (the sheet calls the global, so a wrapper on window sees them) and markDirty calls.
async function countCalls(page) {
  await page.evaluate(() => {
    window.loadCalls = 0; window.dirtyCalls = 0;
    const load0 = window.load, dirty0 = window.markDirty;
    window.load = (...a) => { window.loadCalls++; return load0(...a); };
    window.markDirty = (...a) => { window.dirtyCalls++; return dirty0(...a); };
  });
}

async function settingsErrorCheck(page) {
  await countCalls(page);
  await page.fill('.phone-sheet [data-field="end"]', '2026-12-20');
  await page.waitForTimeout(700); // past the reload delay: nothing may load
  return page.evaluate(() => ({
    error: document.querySelector('.phone-sheet [data-field="date-error"]').textContent,
    invalid: document.querySelector('.phone-sheet [data-field="end"]').getAttribute('aria-invalid'),
    loadCalls: window.loadCalls, start: getAppState().startDate, end: getAppState().endDate,
  }));
}

async function settingsDatesCheck(page) {
  await countCalls(page);
  await page.fill('.phone-sheet [data-field="start"]', '2026-12-21');
  await page.fill('.phone-sheet [data-field="end"]', '2026-12-28'); // two edits inside the delay: one load
  await page.waitForFunction(() => document.querySelectorAll('.phone-agenda .ph-day').length === 8, null, { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('.phone-sheet [data-field="load-note"]').textContent);
  const r = await page.evaluate(() => ({
    loadCalls: window.loadCalls, dirtyCalls: window.dirtyCalls, start: getAppState().startDate, end: getAppState().endDate,
    gridDays: document.querySelectorAll('.cal-header-cell').length, firstDay: document.querySelector('.phone-agenda .ph-day').dataset.date,
    meta: document.querySelector('.phone-summary .ps-meta').textContent,
  }));
  await page.keyboard.press('Escape');
  r.closed = await page.evaluate(() => document.querySelector('.phone-sheet').hidden);
  r.focusBack = await page.evaluate(() => document.activeElement.classList.contains('ps-trip'));
  return r;
}

async function settingsControlsCheck(page) {
  await countCalls(page);
  const before = await page.evaluate(() => document.getElementById('cs-total-val').textContent);
  await page.evaluate(() => setGuests({ ages10plus: 3 })); // the party changes in Who's going; the sheet's row follows on its next sync
  await page.click('.phone-sheet .pk[data-park="Animal Kingdom"]');
  await page.click('.phone-sheet [data-field="premier"]');
  await page.click('.phone-sheet [data-field="cruise"]');
  await page.waitForTimeout(800); // the two reloads land
  const r = await page.evaluate((totalBefore) => {
    const s = getAppState();
    return {
      travelers: s.travelers, stepper: document.querySelector('.phone-sheet [data-field="guests"]').textContent,
      budgetInput: document.getElementById('b-travelers').value, parks: s.activeParkFilters,
      chip: document.querySelector('.phone-sheet .pk[data-park="Animal Kingdom"]').getAttribute('aria-pressed'),
      deskChipActive: document.querySelector('.park-toggle[data-park="Animal Kingdom"]').classList.contains('active'),
      premier: s.showPremierPass, deskPremier: document.getElementById('toggle-premier').checked,
      cruise: s.cruise.enabled, deskCruise: document.getElementById('toggle-cruise').checked,
      totalChanged: document.getElementById('cs-total-val').textContent !== totalBefore,
      meta: document.querySelector('.phone-summary .ps-meta').textContent,
      summary: document.querySelector('.phone-summary .ps-total').textContent, costBar: document.getElementById('cs-total-val').textContent,
      loadCalls: window.loadCalls, dirtyCalls: window.dirtyCalls,
      agendaParks: [...document.querySelectorAll('.phone-agenda .ph-day:first-child .ph-park')].map(p => p.dataset.park),
    };
  }, before);
  await page.click('.phone-sheet [data-act="guests"]'); // the Who's going row: closes the sheet and opens the Budget tab's editor
  r.guestsEditor = await page.evaluate(() => [document.querySelector('.phone-sheet').hidden, document.body.dataset.phoneTab, document.activeElement.className, document.querySelector('.pb-editor')?.dataset.screen]);
  return r;
}

async function settingsNameCheck(page) {
  await page.evaluate(() => {
    window.renames = [];
    window.renameCurrentTab = async () => { // stands in for the Sheets Rename flow (covered by the sheets:rename states)
      const name = document.getElementById('sheets-tab-name').value;
      window.renames.push(name);
      if (name !== 'Fail Trip') { currentSheetName = name; setTripNameDisplay(name); } else setSheetsStatus('Failed: network down', true);
    };
  });
  await page.fill('.phone-sheet [data-field="name"]', 'Summer Trip');
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => window.renames.length === 1);
  const ok = await page.evaluate(() => ({
    summary: document.querySelector('.phone-summary .ps-name').textContent, current: currentSheetName,
    noError: document.querySelector('.phone-sheet [data-field="name-error"]').hidden,
  }));
  await page.fill('.phone-sheet [data-field="name"]', 'Fail Trip');
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => window.renames.length === 2);
  await page.waitForFunction(() => !document.querySelector('.phone-sheet [data-field="name-error"]').hidden);
  const bad = await page.evaluate(() => ({
    error: document.querySelector('.phone-sheet [data-field="name-error"]').textContent,
    field: document.querySelector('.phone-sheet [data-field="name"]').value, current: currentSheetName,
  }));
  return { ok, bad, renames: await page.evaluate(() => window.renames) };
}

async function themePickCheck(page) {
  await page.click('.phone-theme-options input[value="park-day"]');
  const read = () => page.evaluate(() => ({
    attr: document.documentElement.dataset.theme, stored: localStorage.getItem('theme'),
    checked: document.querySelector('.phone-theme-options input:checked')?.value,
    cards: [...document.querySelectorAll('.phone-theme-options .pt-name')].map(el => el.textContent),
    focus: document.activeElement.value,
  }));
  const after = await read();
  await page.reload();
  await page.waitForSelector('.phone-theme-options input', { state: 'attached' }); // the reload lands on the Plan tab
  const reloaded = await read();
  return { after, reloaded };
}

function phoneStates({ applyTripFixture }) {
  return {
    async plan(page) { await loadPhoneTrip(page, applyTripFixture); },
    async 'plan:scrolled'(page) {
      await loadPhoneTrip(page, applyTripFixture);
      await page.evaluate(() => window.scrollTo(0, 420));
      await page.waitForSelector('.phone-summary.is-collapsed');
    },
    async 'plan:header'(page) {
      await loadPhoneTrip(page, applyTripFixture);
      // A day too short to scroll on its own: the page still has to reach the bar, with no gap under it.
      await page.evaluate(() => { document.querySelector('.phone-agenda').style.cssText = 'height: 200px; overflow: hidden'; });
      const at = (y) => page.evaluate(async (to) => {
        window.scrollTo(0, to);
        await new Promise((done) => setTimeout(done, 400));
        const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
        return { y: window.scrollY, collapsed: document.querySelector('.phone-summary').classList.contains('is-collapsed'),
          box: rect('.phone-summary').bottom, card: rect('.ps-card').bottom, content: rect('.phone-agenda').top };
      }, y);
      const top = await at(0), part = await at(40), end = await at(9999);
      report('the summary card scrolls into its bar without opening a gap', [
        ['still the full card part way', part.collapsed === false],
        ['content moves with the card part way', Math.abs((top.content - part.content) - 40) < 1],
        [`a short day still scrolls far enough (${end.y}px)`, end.y >= 66],
        ['collapsed at the end', end.collapsed === true],
        [`a small gap under the bar (bar ${end.card}, content ${end.content})`, Math.abs(end.content - end.card - 12) < 1],
        ['bar is one line tall at the top of the screen', Math.abs(end.card - 56) < 3],
      ]);
    },
    async 'plan:hours'(page) {
      await loadPhoneTrip(page, applyTripFixture);
      const checks = [];
      for (const width of [375, 390, 430]) {
        await page.setViewportSize({ width, height: 844 });
        const fit = await page.evaluate(() => [...document.querySelectorAll('.ph-tile')].map((tile) => {
          const pill = tile.querySelector('.ph-tile-hours'), was = pill.textContent;
          pill.textContent = '10:00 AM – 12:00 AM'; // the longest hours a park can have
          const r = { spare: tile.clientWidth - pill.getBoundingClientRect().width, lines: pill.getClientRects().length };
          pill.textContent = was;
          return r;
        }));
        checks.push([`longest hours fit one line at ${width}px (spare ${Math.min(...fit.map((f) => f.spare)).toFixed(1)}px)`, fit.every((f) => f.spare >= 0 && f.lines === 1)]);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      report('park tiles show full hours on one line', checks);
    },
    async 'plan:pick'(page) {
      await loadPhoneTrip(page, applyTripFixture);
      const { before, after } = await pickOnPhone(page);
      const included = await samedayExclusion(page);
      report('phone picks sync to app state', [
        ['TRON riders = 2 (capped at travelers) in getAppState', after.riders['TRON Lightcycle / Run|2026-12-22'] === 2],
        ['earlier Dwarfs pick kept', after.riders['Seven Dwarfs Mine Train|2026-12-22'] === 2],
        ['Dec 23 Multi Pass in getAppState', after.included['Magic Kingdom|2026-12-23'] === true],
        ['markDirty called once per pick (3 picks)', after.dirtyCalls === 3],
        ['"+" disabled at the cap', after.tronPlus === true],
        ['cost bar total changed and equals the summary card', after.costBar !== before.total && after.costBar === after.summary],
        ['day heading shows the LL total', /LL \$\d+/.test(after.dayHeading)],
        ['desktop grid controls agree', after.desktopBox === true && after.desktopRiders === '2'],
        ['same-day Multi Pass exclusion', included['EPCOT|2026-12-22'] === true && included['Magic Kingdom|2026-12-22'] === false],
      ]);
    },
    async 'tab:budget'(page) {
      await loadPhoneTrip(page, applyTripFixture);
      await page.click('.phone-tab[data-tab="budget"]');
    },
    async settings(page) {
      await settingsOpen(page, applyTripFixture, { named: true });
      const r = await page.evaluate(() => ({
        focus: document.activeElement.dataset.field, modal: document.querySelector('.phone-sheet').getAttribute('aria-modal'),
        name: document.querySelector('.phone-sheet [data-field="name"]').value,
        nameShown: !document.querySelector('.phone-sheet [data-field="name-row"]').hidden,
        start: document.querySelector('.phone-sheet [data-field="start"]').value, end: document.querySelector('.phone-sheet [data-field="end"]').value,
        travelers: document.querySelector('.phone-sheet [data-field="guests"]').textContent, scrollLocked: getComputedStyle(document.body).overflow,
      }));
      report('settings sheet opens filled from state', [
        ['focus moved into the sheet', r.focus === 'title'], ['aria-modal', r.modal === 'true'],
        ['name shown for a saved trip', r.nameShown && r.name === 'Christmas Week'],
        ['dates from the trip', r.start === '2026-12-22' && r.end === '2026-12-26'], ['guests row says 2 guests', r.travelers === '2 guests'],
        ['page scroll locked', r.scrollLocked === 'hidden'],
      ]);
    },
    async 'settings:error'(page) {
      await settingsOpen(page, applyTripFixture);
      const r = await settingsErrorCheck(page);
      report('invalid date range shows an error and does not load', [
        ['inline message', r.error === 'Last day is before first day'], ['end field aria-invalid', r.invalid === 'true'], ['no load()', r.loadCalls === 0],
        ['trip dates unchanged', r.start === '2026-12-22' && r.end === '2026-12-26'],
      ]);
    },
    async 'settings:dates'(page) {
      await settingsOpen(page, applyTripFixture);
      const r = await settingsDatesCheck(page);
      report('a date change reloads the planner once with the new range', [
        ['one load() for two edits', r.loadCalls === 1], ['getAppState has the new dates', r.start === '2026-12-21' && r.end === '2026-12-28'],
        ['grid and agenda show 8 days', r.gridDays === 8 && r.firstDay === '2026-12-21'], ['markDirty called', r.dirtyCalls >= 1],
        ['summary dates updated', r.meta.includes('21')], ['Escape closed the sheet', r.closed === true],
        ['focus returned to the summary button', r.focusBack === true],
      ]);
    },
    async 'settings:controls'(page) {
      await settingsOpen(page, applyTripFixture);
      const r = await settingsControlsCheck(page);
      report('settings controls drive the existing state', [
        ['3 guests in state, the Who\'s going row and budget input', r.travelers === 3 && r.stepper === '3 guests' && r.budgetInput === '3'],
        ['the Who\'s going row closes the sheet and opens the Budget tab\'s editor with the heading focused', r.guestsEditor.join() === 'true,budget,pb-title,guests'],
        ['totals changed, summary = cost bar', r.totalChanged && r.summary === r.costBar], ['summary says 3 guests', r.meta.includes('3 guests')],
        ['Animal Kingdom off in state, chip and desktop button', !r.parks.includes('Animal Kingdom') && r.chip === 'false' && !r.deskChipActive],
        ['Premier Pass in state and desktop checkbox', r.premier === true && r.deskPremier === true],
        ['Cruise in state and desktop checkbox', r.cruise === true && r.deskCruise === true],
        ['planner reloaded for park/Premier', r.loadCalls >= 2], ['park chip, Premier and Cruise each flag the trip unsaved (+ guests)', r.dirtyCalls >= 4], ['agenda drops the hidden park', !r.agendaParks.includes('ak')],
      ]);
    },
    async 'settings:name'(page) {
      await settingsOpen(page, applyTripFixture, { named: true });
      const r = await settingsNameCheck(page);
      report('renaming goes through the Rename flow', [
        ['Rename flow called with the new name', r.renames[0] === 'Summer Trip'],
        ['summary shows the new name', r.ok.summary === 'Summer Trip' && r.ok.current === 'Summer Trip' && r.ok.noError],
        ['failed rename shows the status and restores the name', r.bad.error === 'Failed: network down' && r.bad.field === 'Summer Trip' && r.bad.current === 'Summer Trip'],
      ]);
    },
    async 'theme:pick'(page) {
      await loadPhoneTrip(page, applyTripFixture);
      await page.click('.phone-tab[data-tab="trips"]');
      const { after, reloaded } = await themePickCheck(page);
      report('theme picker sets and saves the theme', [
        ['three themes by name', after.cards.join('|') === 'Castle Morning|Main Street|Park Day'], ['html data-theme', after.attr === 'park-day'],
        ['localStorage theme', after.stored === 'park-day'], ['checked radio and focus kept', after.checked === 'park-day' && after.focus === 'park-day'],
        ['survives a reload', reloaded.attr === 'park-day' && reloaded.checked === 'park-day'],
      ]);
    },
    ...phoneFeedbackStates({ applyTripFixture }),
    ...phoneBudgetStates({ applyTripFixture }),
    ...phoneCompareStates({ applyTripFixture }),
    async 'tab:trips'(page) {
      await loadPhoneTrip(page, applyTripFixture);
      await page.click('.phone-tab[data-tab="trips"]'); // signed out here: the Trips tab's signed-out view (scripts/screenshot-trips.js covers it signed in)
    },
  };
}

const PHONE_STATES = ['plan', 'plan:scrolled', 'plan:header', 'plan:hours', 'plan:pick', 'tab:budget', 'tab:trips', 'settings', 'settings:error', 'settings:dates', 'settings:controls', 'settings:name', 'theme:pick', ...PHONE_FEEDBACK_STATES, ...PHONE_COMPARE_STATES, ...PHONE_BUDGET_STATES];

module.exports = { phoneStates, PHONE_STATES, PHONE_TRIP };
