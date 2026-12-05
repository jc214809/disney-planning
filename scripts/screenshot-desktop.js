// Desktop Layout 2 states for scripts/screenshot.js (dev-only): week strip, day detail, budget column, settings panel. Desktop viewport
// (1280x900, the default), so unlike the phone states they run in the default dump; `desk` is also dumped in each theme.
//   desk             the December trip (Dec 22-26, 2 guests, a Yacht Club stay, one Multi Pass + one Single Pass pick) loaded; asserts the
//                    strip, the selected day, four park panels and that the budget column's total is the cost bar's total
//   desk:day         selects Dec 24 on the strip and via Next day; asserts aria-pressed, the heading and keyboard focus staying put
//   desk:week        an 8-day trip: asserts only five day cards show, paging selects the first day of the next page, and the ends disable
//   desk:pick        picks (a stepper to its cap, a Multi Pass, the same-day exclusion) on the desktop view; asserts getAppState(), markDirty
//                    and that the budget column, cost bar and phone summary card all show the same total
//   desk:compare     the day-detail Seven Dwarfs price opened: the price-by-day popover beside it (dialog semantics, focus, scrim), the per-ride "Fri $15 cheapest"
//                    hints and the "Cheapest LL day" chip on the week strip (step 6)
//   desk:compare-pick  steppers / Multi Pass boxes in the popover go through setLlspRiders / setLlmpIncluded (state, markDirty, totals, focus kept)
//   desk:compare-go  "Go to Fri 25" selects that day; the popover's Tab trap, Escape and scrim close
//   desk:line        a budget line opens the desktop budget editor on its item (the editor's own states: db:*, scripts/screenshot-desktop-budget.js)
//   desk:empty       before any trip is loaded: the empty state offers "Pick your dates"
//   desk:settings    the settings panel open (a signed-in trip, so the name field shows); asserts focus moved into it, dialog semantics, fields
//   desk:error       an end date before the start: asserts the inline error, aria-invalid and that no load ran / dates unchanged
//   desk:dates       asserts two quick date edits reload the planner once, the strip shows the new days, Escape closes and returns focus
//   desk:controls    asserts the guests summary (and that it opens Who's going), a park chip, Premier Pass and Cruise reach getAppState()/the totals and the old controls
//   desk:theme       asserts the avatar menu's Theme submenu sets <html data-theme> and localStorage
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

// Each day: do the first ride row and the Multi Pass row sit at the same offsetTop in every park column (the events rows share one height)?
async function alignCheck(page) {
  const dates = await page.evaluate(() => [...document.querySelectorAll('.dk-card')].map(c => c.dataset.date));
  const out = [];
  for (const date of dates) {
    await page.click(`.dk-card[data-date="${date}"]`);
    out.push(await page.evaluate(() => {
      const parks = [...document.querySelectorAll('.dk-park')];
      const same = sel => new Set(parks.map(p => p.querySelector(sel)?.offsetTop - p.offsetTop)).size === 1;
      const counts = parks.map(p => p.querySelectorAll('.dk-events .dk-chip').length);
      const inset = parks.every(p => p.getBoundingClientRect().right - p.querySelector('.dk-multi').getBoundingClientRect().right >= 8);
      return { inset, rides: same('.dk-ride'), multi: same('.dk-multi'), uneven: counts.some(n => n > 0) && counts.some(n => n === 0) };
    }));
  }
  await page.click(`.dk-card[data-date="${dates[0]}"]`);
  return out;
}

// Park hours beside the name: in each park column, does the visible hours text sit on the park name's first line, and which form shows?
// (The 13px hours baseline-align with the 17px name, so their offsetTop differs by a pixel or two: "same line" means the hours' top is within the
// name's first line.) Resizes the viewport and restores it.
async function hoursCheck(page, width) {
  const size = page.viewportSize();
  await page.setViewportSize({ width, height: size.height });
  await page.waitForTimeout(150);
  const r = await page.evaluate(() => [...document.querySelectorAll('.dk-park')].map(p => {
    const name = p.querySelector('.dk-park-name').getBoundingClientRect();
    const short = p.querySelector('.dk-hours-short');
    const shown = short && getComputedStyle(short).display !== 'none' ? short : p.querySelector('.dk-hours-full');
    const h = shown?.getBoundingClientRect();
    const line = parseFloat(getComputedStyle(p.querySelector('.dk-park-name')).lineHeight) || 22;
    return { park: p.dataset.park, sameLine: !!h && h.top >= name.top - 1 && h.top < name.top + line, form: shown?.className.replace('dk-hours-', ''), text: shown?.textContent,
      column: p.querySelector('.dk-park-head').clientWidth };
  }));
  await page.setViewportSize(size);
  return r;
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
  await page.evaluate(() => setGuests({ ages10plus: 3 })); // the party changes in Who's going; the panel's row follows on its next sync
  await page.click('.desk-settings .pk[data-park="Animal Kingdom"]');
  await page.click('.desk-settings [data-field="premier"]');
  await page.click('.desk-settings [data-field="cruise"]');
  await page.waitForTimeout(800); // the reloads land
  const r = await page.evaluate((totalBefore) => {
    const s = getAppState();
    return {
      travelers: s.travelers, stepper: document.querySelector('.desk-settings [data-field="guests"]').textContent, budgetInput: document.getElementById('b-travelers').value,
      parks: s.activeParkFilters, chip: document.querySelector('.desk-settings .pk[data-park="Animal Kingdom"]').getAttribute('aria-pressed'),
      oldChip: document.querySelector('.park-toggle[data-park="Animal Kingdom"]').classList.contains('active'),
      premier: s.showPremierPass, oldPremier: document.getElementById('toggle-premier').checked, cruise: s.cruise.enabled, oldCruise: document.getElementById('toggle-cruise').checked,
      totalChanged: document.querySelector('.dk-total').textContent !== totalBefore, deskTotal: document.querySelector('.dk-total').textContent,
      costBar: document.getElementById('cs-total-val').textContent, loadCalls: window.loadCalls,
      panels: [...document.querySelectorAll('.dk-park')].map(p => p.dataset.park), bar: [...document.querySelectorAll('.desk-bar [data-bar]')].map(el => el.textContent),
      cruiseLine: document.querySelector('.dk-line[data-line="cruise"]') !== null,
    };
  }, before);
  await page.click('.desk-settings [data-act="guests"]'); // the Who's going row: closes the panel and opens the budget editor on it
  r.guestsEditor = await page.evaluate(() => [document.querySelector('.desk-settings').hidden, !document.querySelector('.desk-budget').hidden, document.querySelector('.db-nav[aria-current]')?.dataset.item]);
  return r;
}

// ── Price by day (step 6) ───────────────────────────────────────────────────────
const DESK_DWARFS = '.dk-park[data-park="mk"] .dk-price[data-name="Seven Dwarfs Mine Train"]';

async function openPopover(page, chip = DESK_DWARFS) {
  await page.click(chip);
  await page.waitForSelector('.pc:not([hidden])');
}

async function popoverCheck(page) {
  return page.evaluate(() => {
    const el = document.querySelector('.pc');
    const r = el.getBoundingClientRect();
    const chip = document.querySelector('.dk-park[data-park="mk"] .dk-price[data-name="Seven Dwarfs Mine Train"]').getBoundingClientRect();
    return {
      role: el.getAttribute('role'), modal: el.getAttribute('aria-modal'), label: el.getAttribute('aria-label'), focus: document.activeElement.classList.contains('pc-title'),
      popup: document.querySelector('.dk-price').getAttribute('aria-haspopup'), tag: document.querySelector('.dk-price').tagName, slot: document.querySelector('.dk-price').dataset.slot,
      side: el.dataset.side, besideChip: r.left >= chip.right && Math.abs(r.width - 480) < 2, inView: r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth,
      scrim: !document.querySelector('.pc-backdrop').hidden, rows: el.querySelectorAll('.pc-row').length, cheapest: el.querySelector('.pc-row.is-cheapest')?.dataset.date,
      viewing: el.querySelector('.pc-row.is-viewing')?.dataset.date, banner: el.querySelector('.pc-banner').textContent, go: el.querySelector('.pc-go')?.textContent,
      goShown: !!el.querySelector('.pc-go') && getComputedStyle(el.querySelector('.pc-go')).display !== 'none', total: el.querySelector('.pc-total b').textContent,
      hints: [...document.querySelectorAll('.dk-park[data-park="mk"] .dk-hint')].map(h => h.textContent),
      chips: [...document.querySelectorAll('.dk-card')].map(c => [c.dataset.date, c.textContent.includes('Cheapest LL day')]),
      greenPrices: document.querySelectorAll('.dk-price.is-cheapest').length,
    };
  });
}

async function popoverPickCheck(page) {
  await page.evaluate(() => {
    window.dirtyCalls = 0;
    const original = markDirty;
    window.markDirty = () => { window.dirtyCalls++; original(); };
  });
  const before = await page.evaluate(() => document.getElementById('cs-total-val').textContent);
  await openPopover(page);
  const plus = '.pc [data-act="riders"][data-key$="2026-12-25"][data-delta="1"]';
  await page.click(plus);
  await page.click(plus); // 2 travelers: the cap
  await page.click('.pc [data-act="riders"][data-key$="2026-12-25"][data-delta="-1"]');
  const single = await page.evaluate(() => ({
    riders: Object.fromEntries(getAppState().llspRiders), dirty: window.dirtyCalls, total: document.querySelector('.pc-total b').textContent, costBar: document.getElementById('cs-total-val').textContent,
    deskTotal: document.querySelector('.dk-total').textContent, phoneTotal: document.querySelector('.phone-summary .ps-total').textContent,
    card: document.querySelector('.dk-card[data-date="2026-12-25"] .dk-card-ll').textContent, picked: [...document.querySelectorAll('.pc-row output')].map(o => o.textContent).join(','),
    focus: document.activeElement.closest('.pc') ? `${document.activeElement.dataset.act}:${document.activeElement.dataset.delta}` : 'outside',
    day: document.querySelector('.dk-h1').textContent, legacy: document.querySelector('.llsp-riders-select[data-key="Seven Dwarfs Mine Train|2026-12-25"]')?.value,
  }));
  await page.keyboard.press('Escape');
  await openPopover(page, '.dk-park[data-park="mk"] .dk-multi .dk-price');
  await page.click('.pc [data-act="multi"][data-date="2026-12-24"]');
  const multi = await page.evaluate(() => ({
    included: Object.fromEntries(getAppState().llmpIncluded), total: document.querySelector('.pc-total b').textContent, title: document.querySelector('.pc-title').textContent,
    boxes: [...document.querySelectorAll('.pc [data-act="multi"]')].map(b => b.checked).join(','), legacy: document.querySelector('.llmp-include-check[data-key="Magic Kingdom|2026-12-24"]')?.checked,
    focus: document.activeElement.dataset.date,
  }));
  return { before, single, multi };
}

// Whether the popover is closed, the scrim gone and focus is back on the Seven Dwarfs price button (of the selected day).
const popoverClosed = page => page.evaluate(() => {
  const a = document.activeElement;
  return { hidden: document.querySelector('.pc').hidden, scrimHidden: document.querySelector('.pc-backdrop').hidden, onChip: a.dataset.act === 'compare' && a.dataset.name === 'Seven Dwarfs Mine Train' };
});

async function popoverGoCheck(page) {
  await openPopover(page);
  await page.click('.pc-go');
  const go = await page.evaluate(() => ({
    hidden: document.querySelector('.pc').hidden, selected: document.querySelector('.dk-card[aria-pressed="true"]')?.dataset.date, heading: document.querySelector('.dk-h1').textContent,
    focusHeading: document.activeElement.classList.contains('dk-h1'), green: document.querySelector('.dk-park[data-park="mk"] .dk-price[data-name="Seven Dwarfs Mine Train"]').classList.contains('is-cheapest'),
    hints: document.querySelectorAll('.dk-park[data-park="mk"] .dk-hint').length, sub: document.querySelector('.dk-sub').textContent,
  }));
  await openPopover(page); // now on Fri: nothing cheaper to go to
  const onCheapest = await page.evaluate(() => ({ go: !!document.querySelector('.pc-go'), viewing: document.querySelector('.pc-row.is-viewing')?.dataset.date }));
  await page.keyboard.press('Shift+Tab');
  const wrapLast = await page.evaluate(() => document.activeElement.textContent);
  await page.keyboard.press('Tab');
  const wrapFirst = await page.evaluate(() => document.activeElement.getAttribute('aria-label'));
  await page.keyboard.press('Escape');
  const escape = await popoverClosed(page);
  await openPopover(page);
  await page.mouse.click(10, 10); // the scrim
  const scrim = await popoverClosed(page);
  return { go, onCheapest, wrapLast, wrapFirst, escape, scrim };
}

function deskStates({ applyTripFixture }) {
  const states = {
    async desk(page) {
      await loadDeskTrip(page, applyTripFixture);
      const r = await deskSnapshot(page);
      r.align = await alignCheck(page);
      report('desktop view renders the strip, day and budget', [
        ['five day cards, the first one selected', r.cards.length === 5 && r.cards[0][0] === '2026-12-22' && r.cards.every(([, p], i) => p === (i === 0 ? 'true' : 'false'))],
        ['heading and "Day 1 of 5"', r.heading === 'Tuesday, Dec 22' && r.sub.startsWith('Day 1 of 5')],
        ['four park panels in order', r.parks.join() === 'mk,epcot,hs,ak'], ['budget column total = cost bar = phone summary', r.deskTotal === r.costBar && r.costBar === r.phoneTotal],
        ['events rows line up: on every day the first ride and the Multi Pass start at the same height in all parks', r.align.every(d => d.rides && d.multi)],
        ['the Multi Pass row ends at least 8px inside each card\'s right edge', r.align.every(d => d.inset)],
        ['at least one day has events in some parks only (so the check means something)', r.align.some(d => d.uneven)],
        ['budget lines', r.lines.join() === 'hotels,tickets,flights,ll,dining,diningPlan,transport,extras'], ['top bar texts', r.bar.includes('Dec 22 – 26') && r.bar.includes('2 guests') && r.bar.includes('Christmas Week')],
      ]);
    },
    async 'desk:day'(page) {
      await loadDeskTrip(page, applyTripFixture);
      const r = await dayCheck(page);
      const narrow = await hoursCheck(page, 1280);
      const wide = await hoursCheck(page, 1920);
      report('selecting a day updates the detail', [
        ['card click selects Dec 24 only', r.viaCard.cards.filter(([, p]) => p === 'true').map(([d]) => d).join() === '2026-12-24' && r.viaCard.heading === 'Thursday, Dec 24'],
        ['focus stays on the clicked card', r.viaCard.focus === '2026-12-24'], ['Next day goes to Dec 25 and keeps focus on the button', r.viaNext.heading === 'Friday, Dec 25' && r.viaNext.focus === '1'],
        ['Previous day stops at the first day', r.atStart.prevDisabled === true && r.atStart.heading === 'Tuesday, Dec 22'],
        ['1280px: all four park hours share the name\'s line and show the short form', narrow.length === 4 && narrow.every(p => p.sameLine && p.form === 'short' && p.text === '9a–9p')],
        ['1920px: all four show the full form on the name\'s line', wide.length === 4 && wide.every(p => p.sameLine && p.form === 'full' && p.text === '9:00 AM – 9:00 PM')],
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
    async 'desk:compare'(page) {
      await loadDeskTrip(page, applyTripFixture);
      await openPopover(page);
      const r = await popoverCheck(page);
      report('the price-by-day popover opens on the day-detail price', [
        ['the price is a button (hook kept) with aria-haspopup=dialog', r.tag === 'BUTTON' && r.popup === 'dialog' && r.slot === 'price-by-day'],
        ['dialog, aria-modal and a name that says which ride', r.role === 'dialog' && r.modal === 'true' && r.label === 'Seven Dwarfs Mine Train prices by day'], ['focus moved to the title', r.focus],
        ['beside the price, 480 wide, fully on screen', r.besideChip && r.inView && r.side === 'right'], ['a scrim behind it', r.scrim], ['one row per trip day', r.rows === 5],
        ['cheapest day is Fri, the viewed day is Tue', r.cheapest === '2026-12-25' && r.viewing === '2026-12-22'],
        ['banner names the cheapest day and the saving', r.banner.startsWith('Cheapest: Fri Dec 25, $15. $2 less than Tue.')], ['"Go to Fri 25" is offered', r.goShown && r.go === 'Go to Fri 25'],
        ['trip total = the 2 picked riders on Tue ($17 x 2)', r.total === '$34'],
        ['each Magic Kingdom ride says where it is cheapest', r.hints.join('|') === 'Fri $15 cheapest|Fri $20 cheapest'],
        ['only the Fri card has the "Cheapest LL day" chip', r.chips.filter(([, on]) => on).map(([d]) => d).join() === '2026-12-25'], ['no green price on a day that is not the cheapest', r.greenPrices === 0],
      ]);
    },
    async 'desk:compare-pick'(page) {
      await loadDeskTrip(page, applyTripFixture);
      const { before, single, multi } = await popoverPickCheck(page);
      report('picks made in the popover reach the app state', [
        ['Fri riders = 1 after +, + (cap), -', single.riders['Seven Dwarfs Mine Train|2026-12-25'] === 1], ['the earlier Tue pick is kept', single.riders['Seven Dwarfs Mine Train|2026-12-22'] === 2],
        ['markDirty once per click (3)', single.dirty === 3], ['popover total = 2 x $17 + $15', single.total === '$49'],
        ['cost bar changed; budget column, cost bar and phone summary agree', single.costBar !== before && single.deskTotal === single.costBar && single.costBar === single.phoneTotal],
        ['the Fri card shows its LL total', single.card === 'LL $15'], ['the popover shows the riders per day', single.picked === '2,0,0,1,0'], ['the legacy grid control agrees', single.legacy === '1'],
        ['focus stayed on the stepper button used', single.focus === 'riders:-1'], ['the selected day did not change', single.day === 'Tuesday, Dec 22'],
        ['Multi Pass popover: Thu ticked in state and the grid', multi.included['Magic Kingdom|2026-12-24'] === true && multi.legacy === true], ['the Tue Multi Pass pick is kept', multi.included['Magic Kingdom|2026-12-22'] === true],
        ['boxes show the picks', multi.boxes === 'true,false,true,false,false'], ['Multi Pass total = ($26 + $28) x 2 guests', multi.total === '$108' && multi.title === 'Multi Pass'], ['focus stayed on the box', multi.focus === '2026-12-24'],
      ]);
    },
    async 'desk:compare-go'(page) {
      await loadDeskTrip(page, applyTripFixture);
      const r = await popoverGoCheck(page);
      const all = (...conds) => conds.every(Boolean);
      report('the popover can jump to the cheapest day and is keyboard friendly', [
        ['"Go to Fri 25" closes it and selects Fri on the strip', all(r.go.hidden, r.go.selected === '2026-12-25', r.go.heading === 'Friday, Dec 25', r.go.sub.startsWith('Day 4 of 5'))],
        ['focus moves to the day heading', r.go.focusHeading], ['on the cheapest day the price is green and has no hint', all(r.go.green, r.go.hints === 0)],
        ['no "Go to" when this day is the cheapest', all(r.onCheapest.go === false, r.onCheapest.viewing === '2026-12-25')],
        ['Shift+Tab from the title wraps to Done, Tab wraps to Close', all(r.wrapLast === 'Done', r.wrapFirst === 'Close')],
        ['Escape closes and returns focus to the price', all(r.escape.hidden, r.escape.scrimHidden, r.escape.onChip)], ['a scrim click closes and returns focus', all(r.scrim.hidden, r.scrim.scrimHidden, r.scrim.onChip)],
      ]);
    },
    async 'desk:line'(page) {
      await loadDeskTrip(page, applyTripFixture);
      await page.click('.dk-line[data-line="flights"]');
      await page.waitForSelector('.desk-budget:not([hidden]) [data-screen="flights"]');
      const r = await page.evaluate(() => ({
        open: !document.querySelector('.desk-budget').hidden, focus: document.activeElement.classList.contains('pb-title'), title: document.querySelector('.desk-budget .pb-title').textContent,
        oldPanel: document.getElementById('budget-panel').classList.contains('open'),
      }));
      report('a budget line opens the budget editor on its item', [['editor open on Flights', r.open && r.title === 'Flights'], ['its heading focused', r.focus], ['the old panel stays closed', !r.oldPanel]]);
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
        travelers: document.querySelector('.desk-settings [data-field="guests"]').textContent, chips: [...document.querySelectorAll('.desk-settings .pk')].map(c => c.getAttribute('aria-pressed')).join(),
      }));
      report('settings panel opens filled from state', [
        ['focus moved into the panel', r.focus === 'title'], ['dialog and aria-modal', r.role === 'dialog' && r.modal === 'true'], ['name shown for a saved trip', r.nameShown && r.name === 'Christmas Week'],
        ['dates from the trip', r.start === '2026-12-22' && r.end === '2026-12-26'], ['guests row says 2 guests', r.travelers === '2 guests'], ['four park chips pressed', r.chips === 'true,true,true,true'],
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
        ['3 guests in state, the Who\'s going row and budget input', r.travelers === 3 && r.stepper === '3 guests' && r.budgetInput === '3'],
        ['the Who\'s going row closes the panel and opens the budget editor on Who\'s going', r.guestsEditor.join() === 'true,true,guests'],
        ['totals changed, column = cost bar', r.totalChanged && r.deskTotal === r.costBar],
        ['Animal Kingdom off in state, chip and old button', !r.parks.includes('Animal Kingdom') && r.chip === 'false' && !r.oldChip],
        ['Premier Pass in state and old checkbox', r.premier === true && r.oldPremier === true], ['Cruise in state and old checkbox', r.cruise === true && r.oldCruise === true],
        ['planner reloaded for park/Premier', r.loadCalls >= 2], ['panels drop the hidden park', !r.panels.includes('ak')], ['cruise budget line appears', r.cruiseLine],
        ['top bar says 3 guests (Premier and Cruise are only in Trip settings)', r.bar.includes('3 guests') && !r.bar.some(t => /Premier|Cruise/.test(t))],
      ]);
    },
    async 'desk:theme'(page) {
      await loadDeskTrip(page, applyTripFixture);
      await page.click('.dk-av'); // the Theme submenu is in the avatar menu (step 14)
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

const DESK_STATES = ['desk', 'desk:day', 'desk:week', 'desk:pick', 'desk:compare', 'desk:compare-pick', 'desk:compare-go', 'desk:line', 'desk:empty', 'desk:settings', 'desk:error', 'desk:dates', 'desk:controls', 'desk:theme'];

module.exports = { deskStates, DESK_STATES };
