// Premier Pass picks (step 8) for scripts/screenshot.js (dev-only). Runs at either layout: `premier` (desktop) and `premier@phone`.
//   premier   Premier on for the PHONE_TRIP fixture (2 guests, $189 Premier per park/day in the schedule fixture):
//             - off: no Premier pick on the page and the cost bar's Premier item is hidden;
//             - on, pick Magic Kingdom Dec 23: the saved `llppIncluded` has it, the cost bar's LL Premier is $378 (189 x 2 guests), the cost bar total
//               rose by $378, and the layout's own total (phone summary / desktop budget column) shows the same total (desktop: its Lightning Lane
//               line rose by $378 too); no warning;
//             - Dec 22 at Magic Kingdom already has a Multi Pass and Single Pass riders: picking Premier there shows the "paying twice" warning, and
//               unpicking removes it;
//             - Premier switched off keeps the picks saved but drops them from the totals and the page; switched on again they are back.
//             The screenshot is left with both picks made (the warning showing on Dec 22 at desktop; on phone, both days expanded).
// Assertion state: a failure fails the dump (exit 1).

const { PHONE_TRIP, report } = require('./phone-common');

const money = text => Number(String(text).replace(/[^0-9.]/g, ''));

// What the visible layout shows now: the saved picks, the cost bar's Premier item and total, the layout's own total, and any warnings.
async function read(page) {
  return page.evaluate(() => {
    const phone = getComputedStyle(document.querySelector('.phone-agenda')).display !== 'none';
    const root = document.querySelector(phone ? '.phone-agenda' : '.desk');
    const own = phone ? document.querySelector('.phone-summary .ps-body .ps-total') : document.querySelector('.dk-total');
    return {
      layout: phone ? 'phone' : 'desktop',
      picks: Object.fromEntries(getAppState().llppIncluded),
      boxes: root.querySelectorAll('[data-act="premier"]').length,
      wrapHidden: document.getElementById('cs-llpp-wrap').hidden,
      llpp: document.getElementById('cs-llpp-val').textContent,
      total: document.getElementById('cs-total-val').textContent,
      own: own?.textContent ?? '',
      line: document.querySelector('.dk-line[data-line="ll"] b')?.textContent ?? '',
      warnings: [...root.querySelectorAll('.ph-warn, .dk-warn')].map(el => el.textContent),
    };
  });
}

// Shows the day and expands the park (phone) or selects the day (desktop) so its Premier row is on the page.
async function openPark(page, date, slug) {
  const phone = await page.evaluate(() => getComputedStyle(document.querySelector('.phone-agenda')).display !== 'none');
  if (!phone) { await page.click(`.dk-card[data-date="${date}"]`); return `.dk-park[data-park="${slug}"] [data-act="premier"]`; }
  const row = `.ph-day[data-date="${date}"] .ph-park[data-park="${slug}"]`;
  if ((await page.getAttribute(`${row} [data-act="toggle-park"]`, 'aria-expanded')) !== 'true') await page.click(`${row} [data-act="toggle-park"]`);
  return `${row} [data-act="premier"]`;
}

async function setPremier(page, on) {
  await page.evaluate(value => {
    const box = document.getElementById('toggle-premier');
    box.checked = value;
    box.dispatchEvent(new Event('change', { bubbles: true }));
  }, on);
  await page.waitForFunction(() => !document.getElementById('status').textContent);
}

async function runScenario(page) {
  const off = await read(page);
  await setPremier(page, true);
  const idle = await read(page);
  await page.click(await openPark(page, '2026-12-23', 'mk'));
  const mk23 = await read(page);
  await page.click(await openPark(page, '2026-12-22', 'mk'));
  const mk22 = await read(page);
  await page.click(await openPark(page, '2026-12-22', 'mk'));
  const unpicked = await read(page);
  await page.click(await openPark(page, '2026-12-22', 'mk'));
  await setPremier(page, false);
  const hidden = await read(page);
  await setPremier(page, true);
  await openPark(page, '2026-12-23', 'mk');
  await openPark(page, '2026-12-22', 'mk');
  return { off, idle, mk23, mk22, unpicked, hidden, back: await read(page) };
}

// The assertions on what the scenario showed, as [label, ok] pairs for report().
function pickChecks({ off, idle, mk23 }) {
  const picks23 = { 'Magic Kingdom|2026-12-23': true };
  return [
    ['off: no Premier pick on the page and the cost bar item is hidden', off.boxes === 0 && off.wrapHidden],
    ['on, nothing picked: a pick per park day, none saved, $0 Premier, no warning', idle.boxes > 0 && !idle.wrapHidden && !Object.keys(idle.picks).length && money(idle.llpp) === 0 && !idle.warnings.length],
    ['a pick is saved as llppIncluded', JSON.stringify(mk23.picks) === JSON.stringify(picks23)],
    ['the cost bar Premier item is price x guests', money(mk23.llpp) === 378],
    ['the cost bar total rose by the Premier price', money(mk23.total) - money(idle.total) === 378],
    [`the ${off.layout} total matches the cost bar`, money(mk23.own) === money(mk23.total) && money(idle.own) === money(idle.total)],
    ['desktop: the Lightning Lane line rose by the Premier price', off.layout !== 'desktop' || money(mk23.line) - money(idle.line) === 378],
  ];
}

function warningChecks({ mk23, mk22, unpicked }) {
  const both = { 'Magic Kingdom|2026-12-23': true, 'Magic Kingdom|2026-12-22': true };
  return [
    ['no warning for a lone Premier pick', !mk23.warnings.length],
    ['Premier beside a Multi Pass and Single Pass riders at the same park and day warns', mk22.warnings.length === 1 && /Multi Pass and Single Pass would be paying twice/.test(mk22.warnings[0])],
    ['the second pick is saved and counted', JSON.stringify(mk22.picks) === JSON.stringify(both) && money(mk22.llpp) === 756],
    ['unpicking removes the warning and the cost', !unpicked.warnings.length && money(unpicked.llpp) === 378 && JSON.stringify(unpicked.picks) === JSON.stringify({ ...both, 'Magic Kingdom|2026-12-22': false })],
  ];
}

function toggleChecks({ idle, hidden, back }) {
  const both = { 'Magic Kingdom|2026-12-23': true, 'Magic Kingdom|2026-12-22': true };
  return [
    ['Premier switched off hides the picks and their cost but keeps them saved', hidden.boxes === 0 && hidden.wrapHidden && money(hidden.total) === money(idle.total) && JSON.stringify(hidden.picks) === JSON.stringify(both)],
    ['switched on again the picks are back with their cost', money(back.llpp) === 756 && back.warnings.length === 1 && money(back.total) - money(idle.total) === 756],
  ];
}

function premierStates({ applyTripFixture }) {
  return {
    async premier(page) {
      await page.evaluate(() => { document.getElementById('trip-name-text').textContent = 'Christmas Week'; });
      await applyTripFixture(page, PHONE_TRIP);
      await page.waitForFunction(() => document.querySelectorAll('.ph-day').length === 5 && document.querySelectorAll('.dk-card').length === 5);
      const seen = await runScenario(page);
      report(`Premier Pass picks (${seen.off.layout})`, [...pickChecks(seen), ...warningChecks(seen), ...toggleChecks(seen)]);
    },
  };
}

module.exports = { premierStates };
