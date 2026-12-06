// Flight-time state (step 13) for scripts/screenshot.js (dev-only). Runs at either layout: `flights` (desktop) and `flights@phone`.
//   flights   sets the Arrival / Departure inputs the way the budget panel does (value + a bubbling `change`), then checks the Plan view of the
//             current layout: "Lands 10:05 AM" only on the first trip day, "Flight home 6:00 PM" only on the last, nothing for a time outside the
//             trip, 12 AM / 12 PM edges, and everything gone once the inputs are cleared. The screenshot is the set state (re-set after the checks).
// Assertion state: a failure fails the dump (exit 1).

const { PHONE_TRIP, report } = require('./phone-common');

const ARRIVE = '2026-12-22T10:05';
const DEPART = '2026-12-26T18:00';

async function setFlights(page, arrive, depart) {
  await page.evaluate(([a, d]) => {
    for (const [id, value] of [['b-arrive', a], ['b-depart', d]]) {
      const input = document.getElementById(id);
      input.value = value;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }, [arrive, depart]);
}

// The flight lines of the visible layout, by trip date: { '2026-12-22': ['Lands 10:05 AM'], ... }.
async function flightLines(page) {
  return page.evaluate(() => {
    const phone = getComputedStyle(document.querySelector('.phone-agenda')).display !== 'none';
    const days = {};
    if (phone) {
      for (const day of document.querySelectorAll('.ph-day')) days[day.dataset.date] = [...day.querySelectorAll('.ph-flight')].map(el => el.textContent);
    } else {
      for (const card of document.querySelectorAll('.dk-card')) days[card.dataset.date] = [...card.querySelectorAll('.dk-flight')].map(el => el.textContent);
    }
    return { layout: phone ? 'phone' : 'desktop', days, state: getAppState() };
  });
}

const nonEmpty = days => Object.entries(days).filter(([, lines]) => lines.length).map(([date, lines]) => `${date}=${lines.join('+')}`).join(',');
const detailText = page => page.evaluate(() => document.querySelector('.dk-day .dk-flights')?.textContent ?? '');

// Runs the whole scenario and returns what each step showed.
async function runScenario(page) {
  const none = await flightLines(page);
  await setFlights(page, ARRIVE, DEPART);
  const set = await flightLines(page);
  const desktop = set.layout === 'desktop';
  const firstDetail = desktop ? await detailText(page) : '';
  if (desktop) await page.click('.dk-card[data-date="2026-12-26"]');
  const lastDetail = desktop ? await detailText(page) : '';
  await setFlights(page, '2026-12-20T09:00', '2026-12-30T07:30'); // outside the trip: nothing on either end
  const outside = await flightLines(page);
  await setFlights(page, '2026-12-22T00:00', '2026-12-26T12:30'); // midnight and noon read as 12 AM / 12 PM
  const edge = await flightLines(page);
  await setFlights(page, '', '');
  const cleared = await flightLines(page);
  const clearedDetail = desktop ? await detailText(page) : '';
  await setFlights(page, ARRIVE, DEPART);
  return { none, set, outside, edge, cleared, detail: !desktop || (firstDetail === 'Lands 10:05 AM' && lastDetail === 'Flight home 6:00 PM' && clearedDetail === '') };
}

function flightStates({ applyTripFixture }) {
  return {
    async flights(page) {
      await page.evaluate(() => { document.getElementById('trip-name-text').textContent = 'Christmas Week'; });
      await applyTripFixture(page, PHONE_TRIP);
      await page.waitForFunction(() => document.querySelectorAll('.ph-day').length === 5 && document.querySelectorAll('.dk-card').length === 5);
      const { none, set, outside, edge, cleared, detail } = await runScenario(page);
      report(`flight times show on the first and last day (${set.layout})`, [
        ['no flight lines before any time is set', nonEmpty(none.days) === ''],
        ['arrival on the first day and departure on the last, nowhere else', nonEmpty(set.days) === '2026-12-22=Lands 10:05 AM,2026-12-26=Flight home 6:00 PM'],
        ['the saved state holds the typed values', set.state.arriveAt === ARRIVE && set.state.departAt === DEPART],
        ['times outside the trip show nothing', nonEmpty(outside.days) === ''],
        ['midnight and noon read as 12 AM / 12 PM', nonEmpty(edge.days) === '2026-12-22=Lands 12:00 AM,2026-12-26=Flight home 12:30 PM'],
        ['clearing the inputs removes both lines', nonEmpty(cleared.days) === '' && cleared.state.arriveAt === '' && cleared.state.departAt === ''],
        ['desktop: the day detail shows the selected day\'s line (first day, last day, gone when cleared)', detail],
      ]);
    },
  };
}

module.exports = { flightStates };
