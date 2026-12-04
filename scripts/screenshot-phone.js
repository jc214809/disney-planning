// Phone-layout states for scripts/screenshot.js (dev-only). Run them with @phone, e.g. `plan@phone`, `plan:scrolled@phone#park-day`.
//   plan            a December trip (Dec 22-26, 2 guests, a Yacht Club stay, one Multi Pass + one Single Pass pick) loaded, Plan tab
//   plan:scrolled   the same, scrolled so the summary card has collapsed to one line
//   plan:pick       asserts a pick made on the phone agenda (stepper + Multi Pass box) reaches getAppState(), markDirty, the budget
//                   total and the desktop grid's controls, and that Multi Pass stays one per day (exits 1 on mismatch)
//   tab:budget      the same trip, Budget tab (the existing budget panel, full screen)
//   tab:trips       the same trip, Trips tab (the existing header / Sheets controls)
// These are phone states: the default dump runs them only through DUMP_VARIANTS (with @phone), not at desktop size.

const PHONE_TRIP = {
  startDate: '2026-12-22', endDate: '2026-12-26', travelers: 2, flights: 0, flightsMode: 'person', arriveAt: '', departAt: '', transport: 0,
  annualPass: false, ticketPerPersonPerDay: 120, activeParkFilters: ['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom'],
  hotels: [{ id: 1, resort: 'Yacht Club Resort', checkIn: '2026-12-22', checkOut: '2026-12-26', ratePerNight: 600, rateMode: 'night', rateValue: 600 }],
  mears: { enabled: false, under3: 0, ages3to9: 0, ages10plus: 0, ways: 2 },
  cruise: { enabled: false, ship: '', sailDate: '', nights: 0, cabinCost: 0, portFees: 0, onboard: 0 },
  dining: [], showPremierPass: false,
  llspRiders: [['Seven Dwarfs Mine Train|2026-12-22', 2]], llmpIncluded: [['Magic Kingdom|2026-12-22', true]],
};

// Phone assertions: [label, condition] pairs; prints each failure and sets the exit code.
function report(name, checks) {
  const failed = checks.filter(([, ok]) => !ok).map(([label]) => label);
  if (failed.length) { console.error(`FAIL: ${name}: ${failed.join('; ')}`); process.exitCode = 1; } else console.log(`PASS: ${name}`);
}

async function loadPhoneTrip(page, applyTripFixture) {
  await page.evaluate(() => { document.getElementById('trip-name-text').textContent = 'Christmas Week'; });
  await applyTripFixture(page, PHONE_TRIP);
  await page.waitForSelector('.phone-agenda .ph-day');
}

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

function phoneStates({ applyTripFixture }) {
  return {
    async plan(page) { await loadPhoneTrip(page, applyTripFixture); },
    async 'plan:scrolled'(page) {
      await loadPhoneTrip(page, applyTripFixture);
      await page.evaluate(() => window.scrollTo(0, 420));
      await page.waitForSelector('.phone-summary.is-collapsed');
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
    async 'tab:trips'(page) {
      await loadPhoneTrip(page, applyTripFixture);
      await page.evaluate(() => {
        // normally revealed after sign-in
        document.querySelector('.controls').hidden = false;
        document.getElementById('trip-name-bar').hidden = false;
        document.getElementById('trip-name-slot').hidden = false;
      });
      await page.click('.phone-tab[data-tab="trips"]');
    },
  };
}

const PHONE_STATES = ['plan', 'plan:scrolled', 'plan:pick', 'tab:budget', 'tab:trips'];

module.exports = { phoneStates, PHONE_STATES, PHONE_TRIP };
