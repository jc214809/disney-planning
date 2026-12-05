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
  stateVersion: 4, startDate: '2030-01-01', endDate: '2030-01-05', travelers: 5, guests: { ages10plus: 2, ages3to9: 1, under3: 2 }, flights: 900, flightsMode: 'trip', arriveAt: '2030-01-01T10:00', departAt: '2030-01-05T18:00',
  transport: 120, otherTransport: 75, annualPass: true, ticketPerPersonPerDay: 150, ticketChildPerDay: 100, skippedParkDays: ['2030-01-02'], activeParkFilters: ['EPCOT'],
  hotels: hotel('Yacht Club Resort', '2030-01-01', '2030-01-05'),
  mears: { enabled: true, under3: 2, ages3to9: 1, ages10plus: 2, ways: 1 },
  cruise: { enabled: true, ship: 'Wish', sailDate: '2030-01-05', nights: 4, cabinCost: 2000, portFees: 100, onboard: 50 },
  dining: [{ id: 1, restaurantId: 'x', date: '2030-01-02', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 50, childCostPerPerson: 0 }],
  extras: [{ id: 1, kind: 'event', name: 'Party', date: '2030-01-02', amount: 487.78 }],
  showPremierPass: true,
  llspRiders: [['Seven Dwarfs Mine Train|2030-01-02', 2]], llmpIncluded: [['Magic Kingdom|2030-01-02', true]], llppIncluded: [['EPCOT|2030-01-02', true]],
};
const LOAD_MISSING_KEYS_TABS = [
  { title: TRIP_FULL, rows: rowsFor(FULL_STATE) },
  { title: TRIP_OLD, rows: rowsFor({ startDate: '2030-06-01', endDate: '2030-06-03', travelers: 2 }) },
];

// The state the full tab saved, as loaded.
const isFullTrip = s => s.hotels.length === 1 && s.travelers === 5 && s.guests.under3 === 2 && s.ticketChildPerDay === 100 && s.skippedParkDays.join() === '2030-01-02' && s.extras.length === 1 && s.extras[0].amount === 487.78;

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
const V2_TABS = [
  { title: TRIP_V2_MEARS, rows: rowsFor({ stateVersion: 2, startDate: '2030-03-01', endDate: '2030-03-04', travelers: 4, mears: { enabled: true, under3: 1, ages3to9: 1, ages10plus: 2, ways: 2 }, llppIncluded: [] }) },
  { title: TRIP_V2_PLAIN, rows: rowsFor({ stateVersion: 2, startDate: '2030-04-01', endDate: '2030-04-04', travelers: 3, mears: { enabled: false, under3: 0, ages3to9: 0, ages10plus: 0, ways: 2 }, transport: 40, llppIncluded: [] }) },
];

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
    ['both trips are saved as v4', withMears.stateVersion === 4 && plain.stateVersion === 4],
  ];
  const failed = checks.filter(([, ok]) => !ok).map(([label]) => label);
  console.log(JSON.stringify({ withMears: g(withMears), plain: g(plain) }));
  if (failed.length) { console.error(`FAIL: v2 trips load into the right guests: ${failed.join('; ')}`); process.exitCode = 1; } else console.log('PASS: v2 trips load into the right guests');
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
    ['both trips are saved as v4', withMears.app.stateVersion === 4 && other.app.stateVersion === 4],
  ];
  const failed = checks.filter(([, ok]) => !ok).map(([label]) => label);
  console.log(JSON.stringify({ withMears: [withMears.app.otherTransport, withMears.cost], other: [other.app.otherTransport, other.cost] }));
  if (failed.length) { console.error(`FAIL: v3 trips split transport into Mears and other: ${failed.join('; ')}`); process.exitCode = 1; } else console.log('PASS: v3 trips split transport into Mears and other');
}

const USERINFO = { email: 'test@example.com', name: 'Test User', given_name: 'Test', picture: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' };
const RECONNECT = { sheets_spreadsheet_id: WORKBOOK_ID, sheets_user_email: 'test@example.com', sheets_tab_name: TRIP_MARCH };

const settle = (page) => page.waitForTimeout(300);
const fail = (page, method) => page.evaluate((m) => window.__fake.fail.add(m), method);
const click = (page, selector) => page.evaluate((s) => document.querySelector(s).click(), selector);

async function signIn(page) {
  // The sign-in button lives on the phone layout's Trips tab
  await page.evaluate(() => { if (window.matchMedia('(max-width: 999px)').matches) document.querySelector('.phone-tab[data-tab="trips"]').click(); });
  await page.click('#google-auth-btn');
  await settle(page);
}
async function selectTrip(page, name) {
  await page.selectOption('#header-trip-select', name);
  await settle(page);
}
async function editName(page, name) {
  await page.click('#trip-name-edit-btn');
  await page.fill('#sheets-tab-name', name);
}
async function saveChangedTrip(page) {
  await page.evaluate(() => {
    applyAppState({ startDate: '2027-01-10', endDate: '2027-01-12', travelers: 5 });
    markDirty();
  });
  await page.click('#sheets-save-btn');
  await settle(page);
}
async function openNewTrip(page) {
  await page.click('#sheets-new-tab-btn');
  await page.fill('#nt-start', '2027-05-01');
  await page.fill('#nt-end', '2027-05-05');
  await page.selectOption('#nt-resort', { label: 'Yacht Club Resort' });
  await page.fill('#nt-travelers', '4');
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
  'sheets:user-menu': signedIn({}, (page) => page.click('#google-auth-btn')),
  'sheets:signout': signedIn({}, async (page) => { await page.click('#google-auth-btn'); await page.click('#google-signout-btn'); }),
  'sheets:toggle-panel': sheets({}, (page) => click(page, '#sheets-toggle-btn')),

  'sheets:save': signedIn({}, saveChangedTrip),
  'sheets:save-update-error': signedIn({}, async (page) => { await fail(page, 'sheets.values.update'); await saveChangedTrip(page); }),
  'sheets:save-clear-error': signedIn({}, async (page) => { await fail(page, 'sheets.values.clear'); await saveChangedTrip(page); }),
  'sheets:rename-prompt-yes': signedIn({}, async (page) => { await saveChangedTrip(page); await page.click('.rename-prompt-yes'); await settle(page); }),
  'sheets:rename-prompt-no': signedIn({}, async (page) => { await saveChangedTrip(page); await page.click('.rename-prompt-no'); }),

  'sheets:load-switch': signedIn({}, (page) => selectTrip(page, TRIP_MARCH)),
  'sheets:load-empty-tab': signedIn({}, (page) => selectTrip(page, TRIP_EMPTY)),
  'sheets:load-missing-keys': signedIn({ tabs: LOAD_MISSING_KEYS_TABS, localStorage: { sheets_tab_name: TRIP_FULL } }, loadMissingKeys),
  'sheets:load-v3-transport': signedIn({ tabs: V3_TABS, localStorage: { sheets_tab_name: TRIP_V3_MEARS } }, loadV3Transport),
  'sheets:load-v2-guests': signedIn({ tabs: V2_TABS, localStorage: { sheets_tab_name: TRIP_V2_MEARS } }, loadV2Guests),
  'sheets:load-error': signedIn({}, async (page) => { await fail(page, 'sheets.values.get'); await selectTrip(page, TRIP_MARCH); }),
  'sheets:switch-dirty': signedIn({}, async (page) => { await page.evaluate(() => markDirty()); await selectTrip(page, TRIP_MARCH); }),
  'sheets:switch-dirty-save': sheets({}, async (page) => { await dirtyThenSwitch(page); await page.click('.unsaved-btn-save'); await settle(page); }),
  'sheets:switch-dirty-discard': sheets({}, async (page) => { await dirtyThenSwitch(page); await page.click('.unsaved-btn-discard'); await settle(page); }),

  'sheets:rename-open': signedIn({}, (page) => page.click('#trip-name-edit-btn')),
  'sheets:rename-cancel': signedIn({}, async (page) => { await page.click('#trip-name-edit-btn'); await page.click('#trip-name-cancel-btn'); }),
  'sheets:rename': signedIn({}, async (page) => { await editName(page, 'Renamed Trip'); await page.click('#sheets-rename-btn'); }),
  'sheets:rename-same-name': signedIn({}, async (page) => { await editName(page, TRIP_DEC); await page.evaluate(() => renameCurrentTab()); }),
  'sheets:rename-collision': signedIn({}, async (page) => { await editName(page, TRIP_MARCH); await page.click('#sheets-rename-btn'); }),
  'sheets:rename-error': signedIn({}, async (page) => { await fail(page, 'sheets.values.update'); await editName(page, 'Renamed Trip'); await page.click('#sheets-rename-btn'); }),
  'sheets:rename-tab-missing': signedIn({}, async (page) => {
    await page.evaluate((t) => window.__fake.dropTab(t), TRIP_DEC);
    await editName(page, 'Renamed Trip');
    await page.evaluate(() => renameCurrentTab());
  }),

  'sheets:delete-open': signedIn({}, (page) => page.click('#trip-delete-btn')),
  'sheets:delete-cancel': signedIn({}, async (page) => { await page.click('#trip-delete-btn'); await page.click('#dt-cancel-btn'); }),
  'sheets:delete': signedIn({}, async (page) => { await page.click('#trip-delete-btn'); await page.click('#dt-confirm-btn'); }),
  'sheets:delete-last-tab': signedIn({ tabs: [TABS[1]], localStorage: { sheets_tab_name: TRIP_MARCH } }, async (page) => {
    await page.click('#trip-delete-btn');
    await page.click('#dt-confirm-btn');
  }),
  'sheets:delete-error': signedIn({}, async (page) => { await fail(page, 'sheets.batchUpdate'); await page.click('#trip-delete-btn'); await page.click('#dt-confirm-btn'); }),
  'sheets:delete-tab-missing': signedIn({}, async (page) => {
    await page.evaluate((t) => window.__fake.dropTab(t), TRIP_DEC);
    await page.click('#trip-delete-btn');
    await page.click('#dt-confirm-btn');
  }),

  'sheets:new-trip-open': signedIn({}, (page) => page.click('#sheets-new-tab-btn')),
  'sheets:new-trip-cancel': signedIn({}, async (page) => { await page.click('#sheets-new-tab-btn'); await page.click('#nt-cancel-btn'); }),
  'sheets:new-trip': signedIn({}, async (page) => { await openNewTrip(page); await page.click('#nt-create-btn'); }),
  'sheets:new-trip-named': signedIn({}, async (page) => {
    await openNewTrip(page);
    await page.fill('#nt-name', 'My Custom Trip');
    await page.click('#nt-create-btn');
  }),
  'sheets:new-trip-collision': signedIn({}, async (page) => {
    await openNewTrip(page);
    await page.fill('#nt-name', TRIP_MARCH);
    await page.click('#nt-create-btn');
  }),
  'sheets:new-trip-error': signedIn({}, async (page) => { await fail(page, 'sheets.batchUpdate'); await openNewTrip(page); await page.click('#nt-create-btn'); }),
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
    const ids = ['google-auth-area', 'trip-name-slot', 'trip-name-bar', 'unsaved-banner', 'rename-prompt', 'sheets-panel', 'new-trip-modal', 'delete-trip-modal'];
    const outer = (el) => (el ? el.outerHTML : '(absent)');
    const html = ids.map((id) => `<!-- #${id} -->\n${outer(document.getElementById(id))}`);
    const visible = ['.controls', '#budget-panel', '#cost-summary-bar', '#header-trips'].map((sel) => {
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

module.exports = { SHEETS_STATES, installFake, collectSheets, phoneHelpers };
