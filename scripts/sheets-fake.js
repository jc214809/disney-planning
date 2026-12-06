// Dev-only: Google Sheets sync states for scripts/screenshot.js. Each state loads the page with `gapi` and
// Google Identity Services replaced by an in-memory fake spreadsheet (scripts/sheets-fake-page.js), drives
// one flow (sign-in, save, load, rename, delete, new trip, error paths), and the dump records the sheets
// DOM plus every gapi call in order and the spreadsheet's final contents (`<state>.sheets.html`,
// `<state>.calls.json`), so a refactor of the sheets scripts can be diffed before and after.

const path = require('node:path');

const FAKE_PAGE = path.join(__dirname, 'sheets-fake-page.js');
const WORKBOOK_ID = 'fake-spreadsheet-id';

const rowsFor = (state) => [['key', 'value'], ...Object.entries(state).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])];
const hotel = (resort, checkIn, checkOut) => [{ id: 1, resort, checkIn, checkOut, ratePerNight: 900 }];

const TRIP_JUNE = 'Jun 28 – Jul 4 · Grand Floridian';
const TRIP_MARCH = 'Mar 1 – Mar 5 · Yacht Club';
const TRIP_DEC = 'Dec 20 – Dec 27 · Contemporary';
const TRIP_EMPTY = 'Empty Tab';

const TABS = [
  { title: TRIP_JUNE, rows: rowsFor({ startDate: '2027-06-28', endDate: '2027-07-04', travelers: 3, flights: 450, flightsMode: 'person', transport: 100, hotels: hotel('Grand Floridian Resort & Spa', '2027-06-28', '2027-07-04') }) },
  { title: TRIP_MARCH, rows: rowsFor({ startDate: '2027-03-01', endDate: '2027-03-05', travelers: 2, flights: 300, hotels: hotel('Yacht Club Resort', '2027-03-01', '2027-03-05') }) },
  { title: TRIP_DEC, rows: rowsFor({ startDate: '2026-12-20', endDate: '2026-12-27', travelers: 4, flights: 800, hotels: [] }) },
  { title: TRIP_EMPTY, rows: [] },
];

// Regression tab pair for 'sheets:load-missing-keys': a fully populated trip, and an older trip saved before most keys existed
const TRIP_FULL = 'Full Trip';
const TRIP_OLD = 'Old Trip';
const FULL_STATE = {
  stateVersion: 5, startDate: '2030-01-01', endDate: '2030-01-05', travelers: 5, guests: { ages10plus: 2, ages3to9: 1, under3: 2 }, flights: 900, flightsMode: 'trip', arriveAt: '2030-01-01T10:00', departAt: '2030-01-05T18:00',
  transport: 120, otherTransport: 75, annualPass: true, ticketPerPersonPerDay: 150, ticketChildPerDay: 100, skippedParkDays: ['2030-01-02'], activeParkFilters: ['EPCOT'],
  hotels: hotel('Yacht Club Resort', '2030-01-01', '2030-01-05'),
  mears: { enabled: true, under3: 2, ages3to9: 1, ages10plus: 2, ways: 1 },
  cruise: { enabled: true, ship: 'Wish', sailDate: '2030-01-05', nights: 4, cabinCost: 2000, portFees: 100, onboard: 50 },
  dining: [{ id: 1, restaurantId: 'x', date: '2030-01-02', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 50, childCostPerPerson: 0 }],
  extras: [{ id: 1, kind: 'event', name: 'Party', date: '2030-01-02', amount: 487.78 }],
  diningPlan: { type: 'standard', adults: 2, children: 1, nights: 4, adultPerNight: 62.5, childPerNight: 21.25 },
  showPremierPass: true,
  llspRiders: [['Seven Dwarfs Mine Train|2030-01-02', 2]], llmpIncluded: [['Magic Kingdom|2030-01-02', true]], llppIncluded: [['EPCOT|2030-01-02', true]],
};
const LOAD_MISSING_KEYS_TABS = [
  { title: TRIP_FULL, rows: rowsFor(FULL_STATE) },
  { title: TRIP_OLD, rows: rowsFor({ startDate: '2030-06-01', endDate: '2030-06-03', travelers: 2 }) },
];

// The state the full tab saved, as loaded.
const hasFullPlan = s => s.diningPlan?.adultPerNight === 62.5 && s.diningPlan.children === 1 && !('diningPlans' in s);
const isFullTrip = s => s.hotels.length === 1 && s.travelers === 5 && s.guests.under3 === 2 && s.ticketChildPerDay === 100 && s.skippedParkDays.join() === '2030-01-02' && s.extras.length === 1 && s.extras[0].amount === 487.78
  && hasFullPlan(s);

// Opens the full trip, then the old one; every key the old tab lacks must show its blank default, not the full trip's value
async function loadMissingKeys(page) {
  await selectTrip(page, TRIP_FULL);
  const before = await page.evaluate(() => getAppState());
  await selectTrip(page, TRIP_OLD);
  const after = await page.evaluate(() => ({ state: getAppState(), blank: blankAppState() }));
  const { state, blank } = after;
  // guests and the Mears ages (which mirror them) follow the old trip's travelers; the rest must be the blank defaults
  const leaked = Object.keys(blank).filter((k) => !['startDate', 'endDate', 'travelers', 'guests', 'mears'].includes(k) && JSON.stringify(state[k]) !== JSON.stringify(blank[k]));
  if (state.mears.enabled || state.mears.ways !== blank.mears.ways) leaked.push('mears');
  const loadedFull = isFullTrip(before);
  const loadedOld = state.startDate === '2030-06-01' && state.travelers === 2 && JSON.stringify(state.guests) === JSON.stringify({ ages10plus: 2, ages3to9: 0, under3: 0 });
  console.log(JSON.stringify({ loadedFull, loadedOld, leaked }));
  if (!loadedFull || !loadedOld || leaked.length) { console.error('FAIL: a saved tab missing keys kept the previous trip\'s values'); process.exitCode = 1; }
  else console.log('PASS: keys missing from a saved tab load as blank defaults');
}

// Regression tabs saved the way getAppState does since #23: stateVersion is the FIRST key, so startDate is not row 2.
// The dropdown must still date them by year (an undated tab would fall to the current year, 2026 in the dump).
const TRIP_2027 = 'Jan 5 – Jan 9 · Versioned 2027';
const TRIP_2028 = 'Feb 1 – Feb 5 · Versioned 2028';
const VERSIONED_TABS = [
  { title: TRIP_2028, rows: rowsFor({ stateVersion: 2, startDate: '2028-02-01', endDate: '2028-02-05', travelers: 2 }) },
  { title: TRIP_2027, rows: rowsFor({ stateVersion: 2, startDate: '2027-01-05', endDate: '2027-01-09', travelers: 2 }) },
];

// The trip dropdown must group the tabs under their saved start years, in order
async function startDatesVersioned(page) {
  const groups = await page.evaluate(() => [...document.querySelectorAll('#header-trip-select optgroup')]
    .map((g) => ({ year: g.label, trips: [...g.querySelectorAll('option')].map((o) => o.value) })));
  console.log(JSON.stringify(groups));
  const ok = JSON.stringify(groups) === JSON.stringify([{ year: '2027', trips: [TRIP_2027] }, { year: '2028', trips: [TRIP_2028] }]);
  if (!ok) { console.error('FAIL: tabs saved with stateVersion first were not dated/grouped by start year'); process.exitCode = 1; }
  else console.log('PASS: tabs saved with stateVersion first are grouped by start year');
}

// Trips saved as v2 (by the beta since #23, no `guests`): one with Mears on and its ages, one travelers only. Loading must give each the right guests.
const TRIP_V2_MEARS = 'V2 Mears';
const TRIP_V2_PLAIN = 'V2 Plain';
const TRIP_V4_PLANS = 'V4 Plans';
const V2_TABS = [
  { title: TRIP_V2_MEARS, rows: rowsFor({ stateVersion: 2, startDate: '2030-03-01', endDate: '2030-03-04', travelers: 4, mears: { enabled: true, under3: 1, ages3to9: 1, ages10plus: 2, ways: 2 }, llppIncluded: [] }) },
  { title: TRIP_V2_PLAIN, rows: rowsFor({ stateVersion: 2, startDate: '2030-04-01', endDate: '2030-04-04', travelers: 3, mears: { enabled: false, under3: 0, ages3to9: 0, ages10plus: 0, ways: 2 }, transport: 40, llppIncluded: [] }) },
  // A v4 trip with two per-room plans (the Dining plan before it became one plan for the party): loading folds them into one `diningPlan`.
  { title: TRIP_V4_PLANS, rows: rowsFor({ stateVersion: 4, startDate: '2030-05-01', endDate: '2030-05-05', travelers: 3, guests: { ages10plus: 3, ages3to9: 0, under3: 0 }, otherTransport: 0, llppIncluded: [],
    dining: [{ id: 1, restaurantId: 'x', date: '2030-05-02', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 50, childCostPerPerson: 0, planId: 2, credit: 'quick' },
      { id: 2, restaurantId: 'x', date: '2030-05-03', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 50, childCostPerPerson: 0, planId: 9, credit: 'table' }],
    diningPlans: [{ id: 1, label: 'Room 1', hotelId: 1, type: 'standard', adults: 2, children: 0, nights: 4, adultPerNight: 62.5, childPerNight: 0 },
      { id: 2, label: 'Room 2', type: 'quick', adults: 1, children: 1, nights: 3, adultPerNight: 30, childPerNight: 20 }] }) },
];

async function loadV4Plans(page) {
  await selectTrip(page, TRIP_V4_PLANS);
  const s = await page.evaluate(() => getAppState());
  const checks = [
    ['the two plans fold into one: 3 adults, 1 child, the most nights (4), the first plan\'s type and prices', JSON.stringify(s.diningPlan) === JSON.stringify({ type: 'standard', adults: 3, children: 1, nights: 4, adultPerNight: 62.5, childPerNight: 0 })],
    ['the list is gone and the trip is saved as v5', !('diningPlans' in s) && s.stateVersion === 5],
    ['a reservation a folded plan paid keeps its credit; one pointing at a missing plan is cash again; planId is gone', s.dining[0].credit === 'quick' && s.dining[1].credit === undefined && s.dining.every(r => !('planId' in r))],
  ];
  const failed = checks.filter(([, ok]) => !ok).map(([label]) => label);
  if (failed.length) { console.error(`FAIL: a v4 trip's per-room plans load folded into one: ${failed.join('; ')}`); process.exitCode = 1; } else console.log('PASS: a v4 trip\'s per-room plans load folded into one');
}

async function loadV2Guests(page) {
  await selectTrip(page, TRIP_V2_MEARS);
  const withMears = await page.evaluate(() => getAppState());
  await selectTrip(page, TRIP_V2_PLAIN);
  const plain = await page.evaluate(() => getAppState());
  const g = (s) => `${s.guests.ages10plus}/${s.guests.ages3to9}/${s.guests.under3}`;
  const checks = [
    ['Mears trip: guests are the Mears ages', g(withMears) === '2/1/1'], ['Mears trip: travelers is their total', withMears.travelers === 4],
    ['Mears trip: Mears ages and cost kept', withMears.mears.enabled && withMears.transport === (13 + 2 * 16) * 2],
    ['plain trip: every traveler is ages 10+', g(plain) === '3/0/0'], ['plain trip: travelers 3, hand-entered transport kept', plain.travelers === 3 && plain.transport === 40],
    ['both trips are saved as v5', withMears.stateVersion === 5 && plain.stateVersion === 5],
  ];
  const failed = checks.filter(([, ok]) => !ok).map(([label]) => label);
  console.log(JSON.stringify({ withMears: g(withMears), plain: g(plain) }));
  if (failed.length) { console.error(`FAIL: v2 trips load into the right guests: ${failed.join('; ')}`); process.exitCode = 1; } else console.log('PASS: v2 trips load into the right guests');
  await loadV4Plans(page);
}

// Trips saved as v3, when one `transport` amount meant Mears' computed price (Mears on) or a hand-entered amount (Mears off): v4 splits it into
// otherTransport (0 when Mears was on, else the old amount) so the two coexist and Mears is never counted twice.
const TRIP_V3_MEARS = 'V3 Mears';
const TRIP_V3_OTHER = 'V3 Other';
const V3_GUESTS = { ages10plus: 2, ages3to9: 0, under3: 0 };
const V3_TABS = [
  { title: TRIP_V3_MEARS, rows: rowsFor({ stateVersion: 3, startDate: '2030-05-01', endDate: '2030-05-04', travelers: 2, guests: V3_GUESTS, transport: 64, mears: { enabled: true, under3: 0, ages3to9: 0, ages10plus: 2, ways: 2 }, llppIncluded: [] }) },
  { title: TRIP_V3_OTHER, rows: rowsFor({ stateVersion: 3, startDate: '2030-06-01', endDate: '2030-06-04', travelers: 2, guests: V3_GUESTS, transport: 40, mears: { enabled: false, under3: 0, ages3to9: 0, ages10plus: 2, ways: 1 }, llppIncluded: [] }) },
];

async function loadV3Transport(page) {
  const read = () => page.evaluate(() => ({ app: getAppState(), cost: document.getElementById('cs-transport-val').textContent, input: document.getElementById('b-transport').value }));
  await selectTrip(page, TRIP_V3_MEARS);
  const withMears = await read();
  await selectTrip(page, TRIP_V3_OTHER);
  const other = await read();
  const checks = [
    ['Mears on: other transport 0, the cost is Mears alone ($64, not counted twice)', withMears.app.otherTransport === 0 && withMears.cost === '$64' && withMears.app.transport === 64],
    ['Mears on: Mears stays on', withMears.app.mears.enabled === true],
    ['Mears off with transport 40: other transport 40, the cost is $40', other.app.otherTransport === 40 && other.cost === '$40' && other.app.transport === 40 && other.input === '40'],
    ['Mears off: Mears stays off', other.app.mears.enabled === false],
    ['both trips are saved as v5', withMears.app.stateVersion === 5 && other.app.stateVersion === 5],
  ];
  const failed = checks.filter(([, ok]) => !ok).map(([label]) => label);
  console.log(JSON.stringify({ withMears: [withMears.app.otherTransport, withMears.cost], other: [other.app.otherTransport, other.cost] }));
  if (failed.length) { console.error(`FAIL: v3 trips split transport into Mears and other: ${failed.join('; ')}`); process.exitCode = 1; } else console.log('PASS: v3 trips split transport into Mears and other');
}

// A tab whose name has an apostrophe: A1 ranges must double it ('Foster''s Birthday'!A1), and the fake rejects an unescaped one like Google does.
const TRIP_FOSTER = "Foster's Birthday";
const TRIP_CURLY = 'Gretchen\u2019s Birthday'; // a curly apostrophe (phone smart punctuation) is not a quote: left alone
const FOSTER_TABS = [...TABS, { title: TRIP_CURLY, rows: rowsFor({ startDate: '2027-09-01', endDate: '2027-09-03', travelers: 2 }) }, { title: TRIP_FOSTER, rows: rowsFor({ startDate: '2027-08-01', endDate: '2027-08-05', travelers: 2, flights: 111 }) }];
const TRIP_MARKUP = "Fred's <b>Trip</b> & Co"; // user text with markup characters must show literally
const MARKUP_TABS = [...TABS, { title: TRIP_MARKUP, rows: rowsFor({ startDate: '2027-10-01', endDate: '2027-10-03', travelers: 2 }) }];
const fosterRows = (page) => page.evaluate((t) => window.__fake.snapshot().spreadsheet.find((s) => s.title === t)?.rows, TRIP_FOSTER);
const statusText = (page) => page.evaluate(() => document.getElementById('sheets-status')?.textContent || '');

function reportApostrophe(label, checks, extra) {
  const failed = checks.filter(([, ok]) => !ok).map(([name]) => name);
  console.log(JSON.stringify(extra));
  if (failed.length) { console.error(`FAIL: ${label}: ${failed.join('; ')}`); process.exitCode = 1; } else console.log(`PASS: ${label}`);
}

async function apostropheSave(page) {
  await saveChangedTrip(page);
  const rows = await fosterRows(page);
  const status = await statusText(page);
  reportApostrophe('saving a trip named with an apostrophe', [
    ['status says Saved', status.startsWith('Saved')], ['the tab holds the new dates', JSON.stringify(rows).includes('2027-01-10')],
  ], { status });
}

async function apostropheLoad(page) {
  await selectTrip(page, TRIP_FOSTER);
  const state = await page.evaluate(() => getAppState());
  const status = await statusText(page);
  reportApostrophe('loading a trip named with an apostrophe', [
    ['status says Loaded', status.startsWith('Loaded')], ['its dates are applied', state.startDate === '2027-08-01' && state.travelers === 2],
  ], { status });
}

async function apostropheRename(page) {
  await selectTrip(page, TRIP_FOSTER);
  await editName(page, "Foster's Party");
  await submitRename(page);
  await settle(page);
  const titles = await page.evaluate(() => window.__fake.snapshot().spreadsheet.map((s) => s.title));
  const status = await statusText(page);
  const current = await page.evaluate(() => currentSheetName);
  reportApostrophe('renaming a trip to a name with an apostrophe', [
    ['the tab has the new name', titles.includes("Foster's Party") && !titles.includes(TRIP_FOSTER)], ['status says renamed', status.includes('renamed')], ['it is the open trip', current === "Foster's Party"],
  ], { status });
}

// ── A failed trip switch must not leave the app pointing at the tab it could not load (data-loss regression) ──
const tabRows = (page, title) => page.evaluate((t) => window.__fake.snapshot().spreadsheet.find((s) => s.title === t)?.rows, title);
const updateCount = (page) => page.evaluate(() => window.__fake.snapshot().calls.filter((c) => c.method === 'sheets.values.update').length);
const openTripNow = (page) => page.evaluate(() => ({
  current: currentSheetName, loaded: typeof loadedSheetName === 'undefined' ? undefined : loadedSheetName, dirty: stateDirty, stored: localStorage.getItem('sheets_tab_name'), select: document.getElementById('header-trip-select').value,
}));

// Opens the default trip A, edits it (unsaved), tries to open B with the load failing (Discard), then Saves.
async function switchLoadFailsThenSave(page) {
  const a = (await openTripNow(page)).current;
  const aBefore = JSON.stringify(await tabRows(page, a));
  const bBefore = JSON.stringify(await tabRows(page, TRIP_MARCH));
  await page.evaluate(() => { applyAppState({ startDate: '2027-01-10', endDate: '2027-01-12', travelers: 5 }); markDirty(); });
  await fail(page, 'sheets.values.get');
  await selectTrip(page, TRIP_MARCH);
  if (await page.locator('.unsaved-btn-discard:visible').count()) { await tap(page, '.unsaved-btn-discard'); await settle(page); }
  const after = await openTripNow(page);
  const status = await statusText(page);
  const data = await page.evaluate(() => getAppState());
  await page.evaluate(() => saveToSheet());
  await settle(page);
  const aRows = JSON.stringify(await tabRows(page, a));
  reportApostrophe('a failed switch keeps the app on the open trip', [
    ['current trip is still A', after.current === a], ['the trip list shows A', after.select === a], ['remembered tab is A', after.stored === a],
    ['A stays dirty', after.dirty === true], ['load error shown', status.startsWith('Load failed')], ['A data intact on screen', data.startDate === '2027-01-10' && data.travelers === 5],
    ['Save wrote A', aRows !== aBefore && aRows.includes('2027-01-10')], ['Save left B alone', JSON.stringify(await tabRows(page, TRIP_MARCH)) === bBefore],
  ], { a, after, status });
}

// Forces the mismatch (current = B without a load): Save must refuse, and nothing is written.
async function saveMismatchRefused(page) {
  const writesBefore = await updateCount(page);
  const bBefore = JSON.stringify(await tabRows(page, TRIP_MARCH));
  await page.evaluate((b) => { currentSheetName = b; markDirty(); }, TRIP_MARCH);
  const saved = await page.evaluate(() => saveToSheet());
  const status = await statusText(page);
  reportApostrophe('Save refuses when the screen is not the open tab', [
    ['save returned false', saved === false], ['no values.update call', (await updateCount(page)) === writesBefore],
    ['B untouched', JSON.stringify(await tabRows(page, TRIP_MARCH)) === bBefore], ['error status says not saved', status.startsWith('Not saved')],
  ], { saved, status });
}

// A small valid image (an orange disc), so the avatar photo really loads in the harness.
const PICTURE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#e8590c"/><circle cx="32" cy="26" r="12" fill="#fff"/><circle cx="32" cy="62" r="22" fill="#fff"/></svg>')}`;
const USERINFO = { email: 'test@example.com', name: 'Test User', given_name: 'Test', picture: PICTURE };
const RECONNECT = { sheets_spreadsheet_id: WORKBOOK_ID, sheets_user_email: 'test@example.com', sheets_tab_name: TRIP_MARCH };

const settle = (page) => page.waitForTimeout(300);
const fail = (page, method) => page.evaluate((m) => window.__fake.fail.add(m), method);

// ── Driving the trips and account UI (js/sheets/trips-ui.js) at either layout ──
// Phone (under 1000px): the Trips tab. Desktop: the top bar's trip switcher and avatar menu. The same helpers drive both, so a state
// written once runs at either size (`<state>@phone` or the default desktop size).
const phoneSized = (page) => page.viewportSize().width < 1000;
async function goTripsTab(page) {
  if (phoneSized(page)) await page.evaluate(() => { if (document.body.dataset.phoneTab !== 'trips') document.querySelector('.phone-tab[data-tab="trips"]').click(); });
}
const tap = (page, selector) => page.locator(`${selector}:visible`).first().click(); // the first one on screen: the other layout's copy is hidden
const byName = (name) => `[data-tr="open-trip"][data-name=${JSON.stringify(name)}]`;

async function signIn(page) {
  await goTripsTab(page);
  await tap(page, '[data-tr="sign-in"]');
  await settle(page);
}
// Opens the menu holding the open trip's actions: its ⋯ on the phone, the trip switcher on desktop (also lists every trip).
async function openTripMenu(page) {
  if (phoneSized(page)) { await goTripsTab(page); await tap(page, '.tr-more'); } else await tap(page, '.dk-bar-name');
}
async function selectTrip(page, name) {
  if (phoneSized(page)) await goTripsTab(page); else await tap(page, '.dk-bar-name');
  await tap(page, byName(name));
  await settle(page);
}
async function openRename(page) {
  await openTripMenu(page);
  await tap(page, '[data-tr="rename"]');
}
async function editName(page, name) {
  await openRename(page);
  await page.fill('.tr-rename [data-field="name"]', name);
}
const submitRename = (page) => tap(page, '[data-tr="rename-ok"]');
async function openDelete(page) {
  await openTripMenu(page);
  await tap(page, '[data-tr="delete"]');
}
async function signOutUi(page) {
  if (phoneSized(page)) { await goTripsTab(page); await tap(page, '.tr-account [data-tr="sign-out"]'); } else { await tap(page, '.dk-av'); await tap(page, '.dk-account [data-tr="sign-out"]'); }
}
async function saveChangedTrip(page) {
  await page.evaluate(() => {
    applyAppState({ startDate: '2027-01-10', endDate: '2027-01-12', travelers: 5 });
    markDirty();
  });
  await tap(page, '[data-tr="save"]');
  await settle(page);
}
async function openNewTripSheet(page) {
  if (phoneSized(page)) await goTripsTab(page); else await tap(page, '.dk-bar-name');
  await tap(page, '[data-tr="new-trip"]');
}
async function stepTo(page, who, target) {
  const now = Number(await page.textContent(`.tr-new [data-field="${who}"]`));
  const dir = target > now ? 1 : -1;
  for (let i = 0; i < Math.abs(target - now); i++) await page.click(`.tr-new [data-who="${who}"][data-dir="${dir}"]`);
}
async function openNewTrip(page) {
  await openNewTripSheet(page);
  await page.fill('.tr-new [data-field="start"]', '2027-05-01');
  await page.fill('.tr-new [data-field="end"]', '2027-05-05');
  await stepTo(page, 'ages10plus', 4);
  await stepTo(page, 'ages3to9', 1);
}
// The unsaved banner names the open trip: its markup characters show as text and make no element.
async function markupBanner(page) {
  await selectTrip(page, TRIP_MARKUP);
  await page.evaluate(() => markDirty());
  await selectTrip(page, TRIP_MARCH);
  const banner = await page.evaluate(() => {
    const msg = document.querySelector('.unsaved-banner-msg');
    return { text: msg?.textContent || '', bold: msg?.querySelectorAll('b').length ?? -1 };
  });
  reportApostrophe('unsaved banner for a trip named with markup', [
    ['shows the literal name', banner.text === `You have unsaved changes to ${TRIP_MARKUP}.`], ['contains no <b> element', banner.bold === 0],
  ], banner);
}
async function dirtyThenSwitch(page) {
  await signIn(page);
  await page.evaluate(() => markDirty());
  await selectTrip(page, TRIP_MARCH);
}

// A state is `sheets(seedOverrides, run)`: the seed describes the fake spreadsheet and what the page starts with.
function sheets(seed, run) {
  const fn = async (page) => { await settle(page); await run(page); await settle(page); };
  fn.sheets = { workbook: true, tabs: TABS, userinfo: USERINFO, localStorage: {}, ...seed };
  return fn;
}
const signedIn = (seed, run) => sheets(seed, async (page) => { await signIn(page); await run(page); });

const SHEETS_STATES = {
  'sheets:signin': signedIn({}, async () => {}),
  'sheets:signin-new-workbook': signedIn({ workbook: false, tabs: [] }, async () => {}),
  'sheets:signin-list-error': sheets({ fail: ['drive.files.list'] }, signIn),
  'sheets:signin-token-error': sheets({ tokenError: 'access_denied' }, signIn),
  'sheets:signin-start-dates-versioned': signedIn({ tabs: VERSIONED_TABS }, startDatesVersioned),
  'sheets:signin-start-dates-error': sheets({ fail: ['sheets.values.batchGet'] }, signIn),
  'sheets:reconnect': sheets({ localStorage: RECONNECT }, async () => {}),
  'sheets:reconnect-denied': sheets({ localStorage: RECONNECT, tokenError: 'interaction_required' }, async () => {}),
  'sheets:reconnect-load-error': sheets({ localStorage: RECONNECT, fail: ['sheets.get'] }, async () => {}),
  'sheets:user-menu': signedIn({}, (page) => (phoneSized(page) ? goTripsTab(page) : tap(page, '.dk-av'))),
  'sheets:signout': signedIn({}, signOutUi),

  'sheets:save': signedIn({}, saveChangedTrip),
  'sheets:save-apostrophe': signedIn({ tabs: FOSTER_TABS, localStorage: { sheets_tab_name: TRIP_FOSTER } }, apostropheSave),
  'sheets:save-update-error': signedIn({}, async (page) => { await fail(page, 'sheets.values.update'); await saveChangedTrip(page); }),
  'sheets:save-clear-error': signedIn({}, async (page) => { await fail(page, 'sheets.values.clear'); await saveChangedTrip(page); }),
  'sheets:rename-prompt-yes': signedIn({}, async (page) => { await saveChangedTrip(page); await goTripsTab(page); await tap(page, '.rename-prompt-yes'); await settle(page); }),
  'sheets:rename-prompt-no': signedIn({}, async (page) => { await saveChangedTrip(page); await goTripsTab(page); await tap(page, '.rename-prompt-no'); }),

  'sheets:load-switch': signedIn({}, (page) => selectTrip(page, TRIP_MARCH)),
  'sheets:load-empty-tab': signedIn({}, (page) => selectTrip(page, TRIP_EMPTY)),
  'sheets:load-missing-keys': signedIn({ tabs: LOAD_MISSING_KEYS_TABS, localStorage: { sheets_tab_name: TRIP_FULL } }, loadMissingKeys),
  'sheets:load-v3-transport': signedIn({ tabs: V3_TABS, localStorage: { sheets_tab_name: TRIP_V3_MEARS } }, loadV3Transport),
  'sheets:load-v2-guests': signedIn({ tabs: V2_TABS, localStorage: { sheets_tab_name: TRIP_V2_MEARS } }, loadV2Guests),
  'sheets:load-apostrophe': signedIn({ tabs: FOSTER_TABS }, apostropheLoad),
  'sheets:load-error': signedIn({}, async (page) => { await fail(page, 'sheets.values.get'); await selectTrip(page, TRIP_MARCH); }),
  'sheets:switch-load-fails-save': signedIn({}, switchLoadFailsThenSave),
  'sheets:save-mismatch-refused': signedIn({}, saveMismatchRefused),
  'sheets:reconnect-tab-load-fails': sheets({ localStorage: RECONNECT, fail: ['sheets.values.get'] }, async (page) => {
    const now = await openTripNow(page);
    const rowsBefore = JSON.stringify(await tabRows(page, TRIP_MARCH));
    const saved = await page.evaluate(() => saveToSheet());
    reportApostrophe('a saved tab that fails to load on reconnect is not open or saveable', [
      ['no current trip', now.current === null], ['save refused', saved === false], ['tab untouched', JSON.stringify(await tabRows(page, TRIP_MARCH)) === rowsBefore],
    ], { now });
  }),
  'sheets:switch-dirty': signedIn({}, async (page) => { await page.evaluate(() => markDirty()); await selectTrip(page, TRIP_MARCH); }),
  'sheets:switch-dirty-markup': signedIn({ tabs: MARKUP_TABS, localStorage: { sheets_tab_name: TRIP_MARKUP } }, markupBanner),
  'sheets:switch-dirty-save': sheets({}, async (page) => { await dirtyThenSwitch(page); await tap(page, '.unsaved-btn-save'); await settle(page); }),
  'sheets:switch-dirty-discard': sheets({}, async (page) => { await dirtyThenSwitch(page); await tap(page, '.unsaved-btn-discard'); await settle(page); }),

  'sheets:rename-open': signedIn({}, openRename),
  'sheets:rename-cancel': signedIn({}, async (page) => { await openRename(page); await tap(page, '[data-tr="rename-cancel"]'); }),
  'sheets:rename': signedIn({}, async (page) => { await editName(page, 'Renamed Trip'); await submitRename(page); }),
  // the same-name path in renameCurrentTab itself (the dialog closes without calling it): set the name and call it, as before
  'sheets:rename-same-name': signedIn({}, async (page) => { await page.evaluate((n) => { document.getElementById('sheets-tab-name').value = n; return renameCurrentTab(); }, TRIP_DEC); }),
  'sheets:rename-apostrophe': signedIn({ tabs: FOSTER_TABS }, apostropheRename),
  'sheets:save-curly-apostrophe': signedIn({ tabs: FOSTER_TABS, localStorage: { sheets_tab_name: TRIP_CURLY } }, async (page) => {
    await saveChangedTrip(page);
    const status = await statusText(page);
    reportApostrophe('saving a trip named with a curly apostrophe', [['status says Saved', status.startsWith('Saved')]], { status });
  }),
  'sheets:rename-collision': signedIn({}, async (page) => { await editName(page, TRIP_MARCH); await submitRename(page); }),
  'sheets:rename-error': signedIn({}, async (page) => { await fail(page, 'sheets.values.update'); await editName(page, 'Renamed Trip'); await submitRename(page); }),
  'sheets:rename-tab-missing': signedIn({}, async (page) => {
    await page.evaluate((t) => window.__fake.dropTab(t), TRIP_DEC);
    await editName(page, 'Renamed Trip');
    await submitRename(page);
  }),

  'sheets:delete-open': signedIn({}, openDelete),
  'sheets:delete-cancel': signedIn({}, async (page) => { await openDelete(page); await page.click('#dt-cancel-btn'); }),
  'sheets:delete': signedIn({}, async (page) => { await openDelete(page); await page.click('#dt-confirm-btn'); }),
  'sheets:delete-last-tab': signedIn({ tabs: [TABS[1]], localStorage: { sheets_tab_name: TRIP_MARCH } }, async (page) => {
    await openDelete(page);
    await page.click('#dt-confirm-btn');
  }),
  'sheets:delete-error': signedIn({}, async (page) => { await fail(page, 'sheets.batchUpdate'); await openDelete(page); await page.click('#dt-confirm-btn'); }),
  'sheets:delete-tab-missing': signedIn({}, async (page) => {
    await page.evaluate((t) => window.__fake.dropTab(t), TRIP_DEC);
    await openDelete(page);
    await page.click('#dt-confirm-btn');
  }),

  'sheets:new-trip-open': signedIn({}, openNewTripSheet),
  'sheets:new-trip-cancel': signedIn({}, async (page) => { await openNewTripSheet(page); await tap(page, '[data-tr="nt-cancel"]'); }),
  'sheets:new-trip': signedIn({}, async (page) => { await openNewTrip(page); await tap(page, '[data-tr="nt-create"]'); }),
  'sheets:new-trip-named': signedIn({}, async (page) => {
    await openNewTrip(page);
    await page.fill('.tr-new [data-field="name"]', 'My Custom Trip');
    await tap(page, '[data-tr="nt-create"]');
  }),
  'sheets:new-trip-collision': signedIn({}, async (page) => {
    await openNewTrip(page);
    await page.fill('.tr-new [data-field="name"]', TRIP_MARCH);
    await tap(page, '[data-tr="nt-create"]');
  }),
  'sheets:new-trip-error': signedIn({}, async (page) => { await fail(page, 'sheets.batchUpdate'); await openNewTrip(page); await tap(page, '[data-tr="nt-create"]'); }),
};

const consoleLogs = new WeakMap();

// Call before page.goto: swaps the Google scripts for the fake (their onload handlers still fire, so the
// app's gapiLoaded/gisLoaded run as they would for the real scripts) and keeps Disney's API out of the dump.
async function installFake(page, seed) {
  const lines = [];
  consoleLogs.set(page, lines);
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type()) && !m.text().startsWith('Failed to load resource')) lines.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => lines.push(`pageerror: ${e.message}`));
  await page.addInitScript((s) => { window.__FAKE_SEED = s; }, seed);
  await page.addInitScript({ path: FAKE_PAGE });
  await page.route(/accounts\.google\.com\/gsi\/client|apis\.google\.com\/js\/api\.js/, (route) => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.route('**/api.themeparks.wiki/**', (route) => route.abort());
}

// The DOM the sheets scripts own, plus input values, storage, app state, console output and the fake's call log.
async function collectSheets(page) {
  const dom = await page.evaluate(() => {
    const ids = ['trip-name-bar', 'unsaved-banner', 'rename-prompt', 'delete-trip-modal'];
    const outer = (el) => (el ? el.outerHTML : '(absent)');
    const html = ids.map((id) => `<!-- #${id} -->\n${outer(document.getElementById(id))}`);
    const parts = ['.phone-trips', '.phone-savebar', '.desk-bar .dk-trip', '.desk-bar .dk-slot', '.desk-bar .dk-acct', '.tr-new', '.tr-rename'];
    html.push(...parts.map((sel) => `<!-- ${sel} -->\n${outer(document.querySelector(sel))}`));
    const visible = ['.controls', '#budget-panel', '#cost-summary-bar'].map((sel) => {
      const el = document.querySelector(sel);
      return `${sel} hidden=${el.hidden} class="${el.className}"`;
    });
    const values = {};
    for (const el of document.querySelectorAll('input, select')) {
      if (el.id) values[el.id] = el.type === 'checkbox' ? el.checked : el.value;
    }
    const store = {};
    for (let i = 0; i < localStorage.length; i++) store[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
    return { html: html.join('\n') + '\n' + visible.join('\n') + '\n', values, store, appState: getAppState() };
  });
  const snap = await page.evaluate(() => window.__fake.snapshot());
  const json = { spreadsheet: snap.spreadsheet, calls: snap.calls, values: dom.values, localStorage: dom.store, appState: dom.appState, console: consoleLogs.get(page) };
  return { 'sheets.html': dom.html, 'calls.json': JSON.stringify(json, null, 1) + '\n' };
}

// For the phone feedback states (scripts/screenshot-phone-feedback.js), which drive the same flows at phone size.
const phoneHelpers = { sheets, signedIn, signIn, selectTrip, fail, settle, TRIP_MARCH };

// For the trips and account states (scripts/screenshot-trips.js): the fake spreadsheet's trips and the same UI helpers.
const tripHelpers = {
  sheets, signedIn, fail, settle, tap, byName, goTripsTab, phoneSized, signIn, selectTrip, openTripMenu, openRename, editName, submitRename, openDelete, signOutUi, openNewTripSheet, openNewTrip,
  saveChangedTrip, stepTo, TABS, TRIP_JUNE, TRIP_MARCH, TRIP_DEC, TRIP_EMPTY, USERINFO, WORKBOOK_ID,
};

module.exports = { SHEETS_STATES, installFake, collectSheets, phoneHelpers, tripHelpers };
