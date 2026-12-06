#!/usr/bin/env node
// Dev-only visual verification helper. Opens index.html in headless Chromium,
// drives common UI states (open budget panel, toggle a section), and saves a
// screenshot. Not part of the app — see README "Front-end verification".
//
// Usage:
//   node scripts/screenshot.js <state>[@viewport][#theme] [outfile]   e.g. full@phone, budget@tablet#park-day
//   (viewports phone 390x844 / tablet 820x1180 / desktop 1280x900 (default); themes castle / main-street / park-day, also THEME=<name>;
//   see scripts/screenshot-variants.js. The default --dump adds full@phone, budget@phone, trip-state@phone, sheets:signin@phone and
//   full#castle / full#main-street / full#park-day; DUMP_ONLY takes any suffixed name.)
//
// States:
//   full                 full page, panel closed
//   budget                budget panel open, Air section visible
//   budget:cruise          budget panel open, Cruise section toggled on
//   budget:mears            budget panel open, Transportation + Mears Connect toggled on
//   budget:dining           budget panel open, a dining reservation row added
//                           (these budget states, trip-state* and budget-interactions are in scripts/screenshot-budget.js; at desktop width they
//                           open the desktop budget editor on the matching item instead of the old panel, which is no longer shown there)
//   header-budget-click     clicks the first line (Hotels) of the desktop budget column (the old header Budget button is gone, step 14; opens the budget editor)
//   db:hotels|tickets|flights|ll|dining|transport|cruise|cruise-off|dining-add|nav, db:edit-*   the desktop budget editor (scripts/screenshot-desktop-budget.js)
//   blank-trip              asserts blankAppState() fully resets a populated trip (exits 1 on mismatch)
//   events-dec              loads Dec 22–26 2026 (holiday-crowded notes row)
//   events-sept             loads Sep 5–9 2026 through the real Load button, prints Notes + Events rows
//   trip-loaded             shows the trip-name bar and date controls as after loading a saved trip
//   sheets:*                Google Sheets flows against a fake gapi/GIS (scripts/sheets-fake.js): sign-in, reconnect,
//                           save, load, switch, rename, delete, new trip and their error paths
//   trip-state              applies a rich saved-trip fixture (every getAppState field: overlapping hotels, dining, cruise,
//                           Mears, Premier Pass, park filters, LL riders/included) once, waits for the load, budget panel open
//   plan, plan:scrolled, plan:pick, tab:budget, tab:trips, settings, settings:error|dates|controls|name, theme:pick   phone-layout states (use with @phone; see scripts/screenshot-phone.js)
//   desk, desk:day|week|pick|line|empty|settings|error|dates|controls|theme   desktop Layout 2 states (scripts/screenshot-desktop.js)
//   trip-state:pass         a second fixture (annual pass, total-rate hotel, legacy hotel/dining fields, Mears off, no cruise)
//   budget-interactions    trip-state, then drives the budget listeners (hotel resort/rate/dates, dining restaurant/meal/party/prices,
//                           Single Pass riders, Multi Pass include with same-day exclusion) and leaves the panel open
//   state-roundtrip         asserts getAppState() -> applyAppState() -> getAppState() is lossless for both fixtures
//   homescreen-zoom         asserts a home-screen launch (?homescreen=1) turns zoom off, drops the flag from the address and keeps it on reload,
//                           while a plain browser tab keeps zoom (exits 1 on mismatch)
//   stale-load              asserts an older, slower load() cannot overwrite a newer one (delays the Sep schedule responses, loads
//                           Sep then Oct, expects the Oct planner and a clear status; exits 1 on mismatch)
//
// Dump mode: node scripts/screenshot.js --dump <dir>
//   Runs every state on a fresh page with the clock fixed to 2026-12-02, and writes
//   <state>.png plus <state>.planner.html, <state>.budget.html and <state>.events.html (outerHTML of
//   #planner, #budget-panel, and the Notes + per-park Events rows), <state>.cost.html (the cost bar) and
//   <state>.fields.html (value/checked/disabled/hidden/class of every element with an id, which outerHTML misses) to <dir>. Dump before and after a
//   refactor (same EVENTS_JSON) and `diff -r` the two directories; they must be identical.
//   sheets:* states write <state>.sheets.html (sheets DOM) and <state>.calls.json (every gapi call in order, the
//   fake spreadsheet's final contents, input values, localStorage, app state, console warnings) instead of
//   the screenshot and planner/budget/events HTML.
//   stale-load (DUMP_RESULT_ONLY) writes only <state>.result.txt with its console output; the dump exits non-zero if an
//   assertion state (blank-trip, state-roundtrip, stale-load) fails. blank-trip and state-roundtrip also dump the page.
//   The dump is deterministic: the schedule API is answered from a fixture (scheduleFixture), Google's scripts are stubbed, each
//   page waits for dining data, events and fonts before the state runs and for any planner load after it, and animations are off,
//   so two dumps of identical code (same EVENTS_JSON) are byte-identical, screenshots included.
//
// Set VIEWPORT_ONLY=1 to capture only the viewport instead of the full page (phone states: the fixed tab bar lands at the bottom).
// Set DUMP_ONLY=state1,state2 to dump just those states. Each state runs in its own Chromium process.
// Set EVENTS_JSON=<file> to serve that file instead of the published events-data.json (needed for a reproducible dump; the
// schedule API is always the built-in fixture).
// Set BASE_URL=https://jc214809.github.io/disney-planning/ to check the deployed site instead.
// Requires a local server on :8765 (Google OAuth is registered to that origin):
//   python3 -m http.server 8765

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { SHEETS_STATES, installFake, collectSheets } = require('./sheets-fake');
const { tripsStates } = require('./screenshot-trips'); // the trips and account states (step 14)
const { DUMP_VARIANTS, parseName, fileBase, applyTheme } = require('./screenshot-variants');
const { phoneStates, PHONE_STATES } = require('./screenshot-phone');
const { deskStates } = require('./screenshot-desktop');
const { deskBudgetStates } = require('./screenshot-desktop-budget');
const { budgetPanelStates } = require('./screenshot-budget');
const { flightStates } = require('./screenshot-flights');
const { premierStates } = require('./screenshot-premier');
const { parkDayStates } = require('./screenshot-parkdays');
const { extrasStates } = require('./screenshot-extras');
const { diningPlanStates } = require('./screenshot-dining-plan');
const { characterStates } = require('./screenshot-characters');
const { accountStates } = require('./screenshot-account');

const PORT = 8765;
// Assertion state whose dump records only its console result: stale-load stubs the schedule API with its own delays, and its
// page afterwards is not a state worth diffing. The other assertion states (blank-trip, state-roundtrip) dump the page like any state.
const DUMP_RESULT_ONLY = new Set(['stale-load', 'homescreen-zoom']);
// Text rasterization is pinned (no hinting, LCD text or fractional glyph positions; Skia CPU-feature variants and partial raster off): without it a few
// states came out with slightly different glyph anti-aliasing in about 1 run in 20 for no visible reason.
const CHROMIUM_ARGS = [
  '--font-render-hinting=none', '--disable-lcd-text', '--disable-font-subpixel-positioning', '--disable-gpu', '--disable-skia-runtime-opts',
  '--disable-partial-raster',
];
const DUMP_NOW = new Date('2026-12-02T12:00:00');
const GOOGLE_SCRIPTS = /accounts\.google\.com\/gsi\/client|apis\.google\.com\/js\/api\.js/;
const SCHEDULE_URL = /\/entity\/([^/]+)\/schedule\/(\d{4})\/(\d{2})/;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}/index.html`;

async function openBudgetPanel(page) {
  await page.evaluate(() => {
    const panel = document.getElementById('budget-panel');
    panel.hidden = false;
    panel.classList.add('open');
  });
}

async function toggleCheckbox(page, id) {
  await page.evaluate((elId) => {
    const el = document.getElementById(elId);
    el.checked = true;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, id);
}

async function loadRange(page, start, end) {
  await page.evaluate(([s, e]) => {
    document.querySelector('.controls').hidden = false; // normally revealed after sign-in
    document.getElementById('start-date').value = s;
    document.getElementById('end-date').value = e;
  }, [start, end]);
  // The old Load button and the grid are hidden on desktop (Layout 2: dates live in the settings panel): call load() and read the grid's DOM.
  await page.evaluate(() => window.load());
  await page.waitForSelector('.calendar-grid', { state: 'attached', timeout: 20000 });
  // Print the Notes row and each park's Events row as text, so event checks don't need eyeballing
  const rows = await page.evaluate(() => {
    const cells = (row) => [...row.querySelectorAll('.cal-cell')].map(c => c.textContent.trim());
    const out = { notes: cells(document.querySelector('.cal-notes-row')) };
    for (const g of document.querySelectorAll('.cal-park-group')) {
      const ev = [...g.querySelectorAll('.cal-row')].find(r => r.textContent.trim().startsWith('Events'));
      if (ev) out[g.querySelector('.cal-park-name').textContent] = cells(ev);
    }
    return out;
  });
  console.log(JSON.stringify(rows, null, 1));
}

// Saved-trip fixtures: every field getAppState() returns, so applyAppState is pinned for each section.
// The LL keys match the rides/parks in the live Sep 5-9 2026 schedule the events states already load.
const TRIP_FIXTURES = {
  rich: {
    stateVersion: 5,
    startDate: '2026-09-05', endDate: '2026-09-09',
    travelers: 4, guests: { ages10plus: 2, ages3to9: 1, under3: 1 }, flights: 350, flightsMode: 'person', arriveAt: '2026-09-05T10:30', departAt: '2026-09-09T18:00',
    transport: 120, otherTransport: 30, annualPass: false, ticketPerPersonPerDay: 120, ticketChildPerDay: 90, skippedParkDays: ['2026-09-07'],
    activeParkFilters: ['Magic Kingdom', 'EPCOT'],
    hotels: [
      { id: 1, resort: 'Yacht Club Resort', checkIn: '2026-09-05', checkOut: '2026-09-07', ratePerNight: 600, rateMode: 'night', rateValue: 600 },
      { id: 2, resort: 'Pop Century Resort', checkIn: '2026-09-06', checkOut: '2026-09-08', ratePerNight: 150, rateMode: 'night', rateValue: 150 },
      { id: 5, resort: 'Animal Kingdom Lodge', checkIn: '2026-09-08', checkOut: '2026-09-09', ratePerNight: 200, rateMode: 'night', rateValue: 200 },
    ],
    mears: { enabled: true, under3: 1, ages3to9: 1, ages10plus: 2, ways: 2 },
    cruise: { enabled: true, ship: 'Disney Wish', sailDate: '2026-09-09', nights: 4, cabinCost: 2400, portFees: 300, onboard: 250 },
    dining: [
      { id: 3, restaurantId: 'dd39f200-6465-42e6-bff1-6a8b25512e6e', _nameInput: '1900 Park Fare', date: '2026-09-06T08:00', meal: 'Breakfast',
        adults: 2, children: 2, costPerPerson: 40, childCostPerPerson: 25 },
      { id: 4, restaurantId: null, _nameInput: '', date: '2026-09-07T18:00', meal: 'Dinner', adults: 4, children: 0, costPerPerson: 0, childCostPerPerson: 0,
        credit: 'table', twoCredits: true }, // paid by the dining plan: 2 table credits each
    ],
    diningPlan: { type: 'standard', adults: 2, children: 1, nights: 2, adultPerNight: 62.5, childPerNight: 21.25 },
    extras: [{ id: 6, kind: 'event', name: "Mickey's Very Merry Christmas Party", date: '2026-09-06', amount: 487.78 }, { id: 7, kind: 'custom', name: 'Souvenirs', amount: 150 }],
    showPremierPass: true,
    llspRiders: [['Seven Dwarfs Mine Train|2026-09-05', 2], ['TRON Lightcycle / Run|2026-09-06', 0], ['Seven Dwarfs Mine Train|2026-09-07', 4]],
    llmpIncluded: [['Magic Kingdom|2026-09-05', true], ['Magic Kingdom|2026-09-06', false], ['EPCOT|2026-09-06', true]],
    llppIncluded: [['Magic Kingdom|2026-09-05', true], ['EPCOT|2026-09-06', false]],
  },
  pass: {
    stateVersion: 5,
    startDate: '2026-09-06', endDate: '2026-09-08',
    travelers: 2, guests: { ages10plus: 1, ages3to9: 1, under3: 0 }, flights: 700, flightsMode: 'total', arriveAt: '', departAt: '',
    transport: 85, otherTransport: 85, annualPass: true, ticketPerPersonPerDay: 0, ticketChildPerDay: 0, skippedParkDays: [],
    activeParkFilters: ['Hollywood Studios', 'Animal Kingdom', 'Magic Kingdom'],
    hotels: [
      { id: 7, resort: 'Beach Club Resort', checkIn: '2026-09-06', checkOut: '2026-09-08', rateMode: 'total', rateValue: 1000, ratePerNight: 500 },
      { id: 8, resort: 'Off-site / Day Guest', checkIn: '2026-09-08', checkOut: '2026-09-09', ratePerNight: 90 },
    ],
    mears: { enabled: false, under3: 0, ages3to9: 1, ages10plus: 1, ways: 1 }, // the Mears ages mirror guests
    cruise: { enabled: false, ship: '', sailDate: '', nights: 0, cabinCost: 0, portFees: 0, onboard: 0 },
    dining: [{ id: 9, restaurantId: 'x-unknown', date: '2026-09-07T12:00', meal: 'Lunch', partySize: 3, costPerPerson: 30, childCostPerPerson: 0 }],
    diningPlan: null,
    extras: [{ id: 2, kind: 'custom', name: 'Spa', date: '2026-09-07', amount: 90.5 }],
    showPremierPass: false,
    llspRiders: [['TRON Lightcycle / Run|2026-09-07', 1]], llmpIncluded: [['Magic Kingdom|2026-09-07', true]],
    llppIncluded: [['Animal Kingdom|2026-09-07', true]], // picked, then Premier switched off: kept saved
  },
};

async function applyTripFixture(page, nameOrState) {
  await page.evaluate((state) => applyAppState(state), typeof nameOrState === 'string' ? TRIP_FIXTURES[nameOrState] : nameOrState);
  // applyAppState starts an async planner load; wait for the grid and an empty status line
  await page.waitForFunction(() => document.querySelector('#planner .calendar-grid') && !document.getElementById('status').textContent,
    null, { timeout: 20000 });
}

// getAppState -> applyAppState -> getAppState must be lossless; also every getAppState key must be in the fixture.
async function roundTripFixture(page, name) {
  return page.evaluate((state) => {
    applyAppState(state);
    const keys = (o) => Object.keys(o).sort().join(',');
    const first = JSON.parse(JSON.stringify(getAppState()));
    applyAppState(JSON.parse(JSON.stringify(first)));
    const second = JSON.parse(JSON.stringify(getAppState()));
    return { keysCovered: keys(state) === keys(first), lossless: JSON.stringify(first) === JSON.stringify(second) };
  }, TRIP_FIXTURES[name]);
}

// What getAppState() must report after blankAppState() is applied over a populated trip.
const BLANK_TRIP_EXPECTED = {
  travelers: 1, guests: '1/0/0', flights: 0, transport: 0, annualPass: false, ticket: 0, childTicket: 0, skipped: 0, hotels: 0, dining: 0, diningPlan: null, extras: 0, cruise: false, mears: false, premier: false,
  notOldDates: true,
};

const STATES = {
  async full() {
    // default state, nothing to do
  },
  async 'header-budget-click'(page) {
    await page.click('.dk-line[data-line="hotels"]'); // the header Budget button is gone (step 14): the budget column's first line
  },
  async 'blank-trip'(page) {
    const result = await page.evaluate(() => {
      // Populate every area, then reset, as loading an empty tab does
      applyAppState({
        travelers: 5, guests: { ages10plus: 2, ages3to9: 2, under3: 1 }, flights: 900, otherTransport: 120, annualPass: true, ticketPerPersonPerDay: 150,
        ticketChildPerDay: 60, skippedParkDays: ['2030-01-02'],
        hotels: [{ id: 1, resort: 'Yacht Club', checkIn: '2026-12-01', checkOut: '2026-12-05', ratePerNight: 500 }],
        dining: [{ id: 1, restaurantId: 'x', date: '2026-12-02', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 50, childCostPerPerson: 0 }],
        cruise: { enabled: true, ship: 'Wish', nights: 4, cabinCost: 2000 },
        extras: [{ id: 1, kind: 'custom', name: 'Spa', amount: 90 }],
        diningPlan: { type: 'standard', adults: 2, children: 0, nights: 3, adultPerNight: 60, childPerNight: 0 },
        mears: { enabled: true, under3: 1, ages3to9: 1, ages10plus: 2, ways: 1 },
        showPremierPass: true,
        startDate: '2030-01-01', endDate: '2030-01-05',
      });
      applyAppState(blankAppState());
      const s = getAppState();
      return {
        travelers: s.travelers, guests: [s.guests.ages10plus, s.guests.ages3to9, s.guests.under3].join('/'), flights: s.flights, transport: s.transport, annualPass: s.annualPass,
        ticket: s.ticketPerPersonPerDay, childTicket: s.ticketChildPerDay, skipped: s.skippedParkDays.length, hotels: s.hotels.length, dining: s.dining.length, diningPlan: s.diningPlan, extras: s.extras.length,
        cruise: s.cruise.enabled, mears: s.mears.enabled, premier: s.showPremierPass,
        start: s.startDate, notOldDates: s.startDate !== '2030-01-01',
      };
    });
    console.log(JSON.stringify(result));
    const ok = Object.entries(BLANK_TRIP_EXPECTED).every(([key, expected]) => result[key] === expected);
    if (!ok) { console.error('FAIL: blank trip did not fully reset'); process.exitCode = 1; }
    else console.log('PASS: blank trip fully resets');
  },
  async 'state-roundtrip'(page) {
    let ok = true;
    for (const name of Object.keys(TRIP_FIXTURES)) {
      const r = await roundTripFixture(page, name);
      console.log(`${name}: ${JSON.stringify(r)}`);
      ok = ok && r.keysCovered && r.lossless;
    }
    if (!ok) { console.error('FAIL: app state did not round-trip'); process.exitCode = 1; }
    else console.log('PASS: app state round-trips');
  },
  async 'stale-load'(page) {
    // Stub the schedule API: September (range A, loaded first) answers slowly, October (range B, loaded second) at once,
    // so without a staleness check A's render lands last and the planner shows the wrong dates.
    await page.route('https://api.themeparks.wiki/**', async (route) => {
      const slow = /\/schedule\/\d+\/09$/.test(route.request().url());
      await new Promise((resolve) => setTimeout(resolve, slow ? 1500 : 50));
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ schedule: [] }) });
    });
    await page.evaluate(() => { document.querySelector('.controls').hidden = false; });
    for (const [s, e] of [['2026-09-05', '2026-09-07'], ['2026-10-05', '2026-10-07']]) {
      await page.evaluate(([s, e]) => {
        document.getElementById('start-date').value = s;
        document.getElementById('end-date').value = e;
        window.load();
      }, [s, e]);
    }
    await page.waitForTimeout(2500); // past the slow response, so a stale render would have landed
    const result = await page.evaluate(() => ({
      dates: [...document.querySelectorAll('.cal-header-cell .cal-date')].map((el) => el.textContent.trim()),
      status: document.getElementById('status').textContent,
    }));
    console.log(JSON.stringify(result));
    const ok = result.dates.length === 3 && result.dates.every((d) => d.startsWith('10/')) && result.status === '';
    if (!ok) { console.error('FAIL: stale load overwrote the newer planner'); process.exitCode = 1; }
    else console.log('PASS: stale load is ignored');
  },
  async 'homescreen-zoom'(page) {
    const viewport = p => p.evaluate(() => ({ content: document.querySelector('meta[name="viewport"]').content, search: location.search }));
    const plain = await viewport(page); // this page opened on the browser link
    await page.goto(`${BASE_URL}?homescreen=1`);
    const home = await viewport(page);
    await page.reload();
    const reloaded = await viewport(page);
    const results = { plain, home, reloaded };
    console.log(JSON.stringify(results));
    const noZoom = r => r.content.includes('maximum-scale=1.0');
    const ok = !noZoom(plain) && noZoom(home) && home.search === '' && noZoom(reloaded);
    if (!ok) { console.error('FAIL: home-screen launch zoom'); process.exitCode = 1; }
    else console.log('PASS: home-screen launch turns zoom off, the browser link keeps it');
  },
  async 'events-dec'(page) {
    await loadRange(page, '2026-12-22', '2026-12-26');
  },
  async 'events-sept'(page) {
    await loadRange(page, '2026-09-05', '2026-09-09');
  },
  async 'trip-loaded'(page) {
    await page.evaluate(() => {
      document.querySelector('.controls').hidden = false;
      document.getElementById('trip-name-bar').hidden = false;
      document.getElementById('trip-name-slot').hidden = false;
      document.getElementById('trip-name-text').textContent = 'My WDW Trip 2026';
      document.getElementById('start-date').value = '2026-08-01';
      document.getElementById('end-date').value = '2026-08-07';
    });
  },
  ...budgetPanelStates({ applyTripFixture, openBudgetPanel, toggleCheckbox }), // scripts/screenshot-budget.js: budget, budget:*, trip-state*, budget-interactions
  ...SHEETS_STATES,
  ...tripsStates(), // scripts/screenshot-trips.js: trips:* (run at either layout)
  ...phoneStates({ applyTripFixture }), // scripts/screenshot-phone.js: run with @phone
  ...premierStates({ applyTripFixture }), // scripts/screenshot-premier.js: Premier Pass picks (premier, premier@phone)
  ...parkDayStates({ applyTripFixture }), // scripts/screenshot-parkdays.js: park days + child ticket price (parkdays, parkdays@phone)
  ...extrasStates({ applyTripFixture }), // scripts/screenshot-extras.js: events & extras (extras, extras:card|added|editor; extras@phone)
  ...diningPlanStates({ applyTripFixture }), // scripts/screenshot-dining-plan.js: dining plans (dining-plan, dining-plan:editor|reservation; @phone)
  ...characterStates({ applyTripFixture }), // scripts/screenshot-characters.js: character faces on the Dining cards (characters, characters:search; @phone)
  ...flightStates({ applyTripFixture }), // scripts/screenshot-flights.js: flight times on Plan (flights, flights@phone)
  ...deskStates({ applyTripFixture }), // scripts/screenshot-desktop.js: desktop Layout 2 (week strip, day detail, budget column, settings panel)
  ...accountStates({ applyTripFixture }), // scripts/screenshot-account.js: account avatar, menus over the editor, settings parks, Annual Pass logo, top bar
  ...deskBudgetStates({ applyTripFixture }), // scripts/screenshot-desktop-budget.js: the desktop budget editor (step 7b)
};

// Fixed stand-in for the themeparks.wiki schedule API, so a dump never depends on live hours or prices. Every day of the
// requested month is OPERATING with one Single Pass per ride, a Multi Pass and a Premier Pass; every 9th day also has an
// extra-hours entry (a special event). The ride names match the LL keys in TRIP_FIXTURES.
const FIXTURE_RIDES = {
  'Magic Kingdom': ['Seven Dwarfs Mine Train', 'TRON Lightcycle / Run'], EPCOT: ["Remy's Ratatouille Adventure"],
  'Hollywood Studios': ['Star Wars: Rise of the Resistance'], 'Animal Kingdom': ['Avatar Flight of Passage'],
};
const PARK_BY_ID = {
  '75ea578a-adc8-4116-a54d-dccb60765ef9': 'Magic Kingdom', '47f90d2c-e191-4239-a466-5892ef59a88b': 'EPCOT',
  '288747d1-8b4f-4a64-867e-ea7c9b27bad8': 'Hollywood Studios', '1c84a229-8862-4648-9c71-378ddd2c7693': 'Animal Kingdom',
};

function scheduleFixture(parkId, year, month) {
  const rides = FIXTURE_RIDES[PARK_BY_ID[parkId]] || [];
  const purchase = (name, type, amount) => ({ name, type, available: true, price: { amount, formatted: `$${amount / 100}.00` } });
  const schedule = [];
  for (let day = 1; day <= new Date(Number(year), Number(month), 0).getDate(); day++) {
    const date = `${year}-${month}-${String(day).padStart(2, '0')}`;
    const purchases = [
      ...rides.map((ride, i) => purchase(`Lightning Lane for ${ride}`, 'ATTRACTION', 1500 + 500 * i + 100 * (day % 5))),
      purchase('Lightning Lane Multi Pass', 'PACKAGE', 2500 + 100 * (day % 7)),
      purchase('Lightning Lane Premier Pass', 'PACKAGE', 18900),
    ];
    schedule.push({ date, type: 'OPERATING', openingTime: `${date}T09:00:00-05:00`, closingTime: `${date}T21:00:00-05:00`, purchases });
    if (day % 9 === 0) {
      schedule.push({ date, type: 'EXTRA_HOURS', description: 'Early Entry', openingTime: `${date}T08:30:00-05:00`, closingTime: `${date}T09:00:00-05:00` });
    }
  }
  return { schedule };
}

// Network the app touches, answered locally so nothing varies between runs: the schedule API gets scheduleFixture,
// the events JSON comes from EVENTS_JSON (set it for a reproducible dump), and Google's scripts are empty (the sheets:*
// states install their own fake gapi/GIS; the rest never sign in). A route registered later wins over these.
async function stubNetwork(page) {
  await page.route(GOOGLE_SCRIPTS, (route) => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.route('https://api.themeparks.wiki/**', (route) => {
    const m = SCHEDULE_URL.exec(route.request().url());
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(m ? scheduleFixture(m[1], m[2], m[3]) : { schedule: [] }) });
  });
  if (process.env.EVENTS_JSON) await page.route('**/events-data.json', (route) => route.fulfill({ path: process.env.EVENTS_JSON }));
}

// Waits for everything the page starts on its own (dining data, events JSON, fonts), then freezes animations, so a
// capture never lands mid-load or mid-transition (and hides scrollbars: the budget panel's overlay scrollbar flickered between two renders).
async function settlePage(page, state) {
  // sheets:* states: the fake gapi/GIS finish their async bootstrap (which reveals the sign-in button) before the state's steps run
  if (state.sheets) await page.waitForFunction(() => gapiReady && gisReady, null, { timeout: 20000 });
  await page.waitForFunction(() => typeof diningData !== 'undefined' && diningData.length > 0, null, { timeout: 20000 });
  await page.evaluate(async () => {
    await specialEventsReady;
    // css/base.css @imports Inter (weights 300-700, display=swap) from Google Fonts; a weight not asked for yet would swap in mid-capture
    await Promise.all([300, 400, 500, 600, 700].map((weight) => document.fonts.load(`${weight} 16px Inter`)));
    await document.fonts.ready;
  });
  await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; scrollbar-width: none !important; }' });
}

// After a state's steps: waits for any planner load they started (load() shows "Loading park data…" synchronously and
// clears it when its render lands), then for any font file the new text needed (Inter comes in unicode-range subsets, so text
// the page did not have at open can pull one in) and two frames. The sheets states keep a short fixed settle for their own async work.
async function settleState(page, state) {
  if (!state.holdsLoad) await page.waitForFunction(() => !document.getElementById('status').textContent.startsWith('Loading'), null, { timeout: 20000 }); // holdsLoad: the state leaves a load pending on purpose
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await document.fonts.ready;
  });
  if (state.sheets) await page.waitForTimeout(300);
}

async function openPageOnce(browser, { fixedClock, state, viewport, theme }) {
  const page = await browser.newPage({ viewport });
  const failed = [];
  page.on('requestfailed', (req) => { if (req.url().startsWith(new URL(BASE_URL).origin)) failed.push(req.url()); });
  await stubNetwork(page); // before installFake, whose own routes (registered later) take precedence
  if (STATES[state]?.sheets) await installFake(page, STATES[state].sheets); // gapi/GIS replaced by an in-memory fake
  await applyTheme(page, theme); // before goto: the app's <head> script reads localStorage `theme`
  if (fixedClock) await page.clock.setFixedTime(DUMP_NOW); // `new Date()` in the app must not vary between dumps
  await page.goto(BASE_URL);
  await settlePage(page, STATES[state] || {});
  return { page, failed };
}

// `python3 -m http.server` (listen backlog 5) now and then resets a connection while Chromium fetches the ~20 scripts, so a page
// can come up missing a script (no initial dates, no sheets wiring). That is the one thing that made dumps differ run to run
// beyond the network data above; a page whose own-origin request failed is discarded, with its whole Chromium process (a retry in
// the same process rendered text slightly differently), and opened again in a new one. Every state gets its own process: text
// anti-aliasing in a screenshot depended on which pages the same browser had already rendered. Returns { browser, page }.
async function openPage({ fixedClock = false, state = '', viewport, theme = null } = {}) {
  const attempts = 5;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const browser = await chromium.launch({ args: CHROMIUM_ARGS });
    try {
      const { page, failed } = await openPageOnce(browser, { fixedClock, state, viewport, theme });
      if (!failed.length) return { browser, page };
      console.warn(`Page load attempt ${attempt} failed requests: ${failed.join(', ')}`);
    } catch (err) {
      console.warn(`Page load attempt ${attempt} threw: ${err.message.split('\n')[0]}`);
    }
    await browser.close();
  }
  throw new Error(`Page did not load cleanly in ${attempts} attempts`);
}

// Saves a full-page screenshot once the render has settled: two consecutive captures byte-identical, or (the full-page capture
// resizes the viewport, which makes a rounded border's anti-aliasing flip by one colour level between captures) two renders
// alternating, in which case the lower one by byte order is written so the choice does not depend on the capture count.
async function stableScreenshot(page, file) {
  const shots = [];
  for (let i = 0; i < 12; i++) {
    if (i) await page.waitForTimeout(100);
    shots.push(await page.screenshot({ fullPage: !process.env.VIEWPORT_ONLY })); // VIEWPORT_ONLY=1: just the viewport (the phone's fixed tab bar sits at its bottom)
    const [last, prev, before] = shots.slice().reverse();
    if (prev && last.equals(prev)) return fs.writeFileSync(file, last);
    if (before && last.equals(before)) return fs.writeFileSync(file, Buffer.compare(last, prev) < 0 ? last : prev);
  }
  console.warn(`${file}: screenshot still changing after ${shots.length} captures`);
  return fs.writeFileSync(file, shots[shots.length - 1]);
}

// Outer HTML of the planner grid, budget panel and events rows (the Notes row plus each park's
// Events row), so two dumps can be compared with `diff -r`.
async function collectHtml(page) {
  return page.evaluate(() => {
    const outer = (el) => (el ? el.outerHTML : '');
    // Properties outerHTML misses (values set from script): one line per element with an id, plus the toggle buttons.
    const fieldLines = () => [...document.querySelectorAll('[id], .park-toggle, .mears-way-btn, .mode-toggle-btn, .llmp-include-check, .llsp-riders-select')]
      .filter((el) => el.tagName !== 'IFRAME') // Google's api proxy iframes get random ids
      .map((el) => {
      const text = el.children.length ? '' : el.textContent.trim().slice(0, 80);
      return [el.tagName, el.id, el.dataset.key, el.value, el.checked, el.disabled, el.hidden, el.style.opacity, el.className, text].join('|');
    });
    const eventRows = [document.querySelector('.cal-notes-row')];
    for (const g of document.querySelectorAll('.cal-park-group')) {
      eventRows.push([...g.querySelectorAll('.cal-row')].find((r) => r.textContent.trim().startsWith('Events')));
    }
    return {
      planner: outer(document.getElementById('planner')),
      budget: outer(document.getElementById('budget-panel')),
      events: eventRows.map(outer).join('\n'),
      cost: outer(document.getElementById('cost-summary-bar')),
      fields: fieldLines().join('\n'),
    };
  });
}

// Runs fn and returns what it logged (console.log and console.error), still echoing it.
async function captureConsole(fn) {
  const lines = [];
  const { log, error } = console;
  console.log = (...a) => { lines.push(a.join(' ')); log(...a); };
  console.error = (...a) => { lines.push(a.join(' ')); error(...a); };
  try {
    await fn();
  } finally {
    console.log = log;
    console.error = error;
  }
  return lines;
}

// Dumps one state from a freshly opened page; returns what it wrote, for the progress line.
async function dumpState(page, dir, entry) {
  const { state } = parseName(entry);
  const name = fileBase(entry);
  if (DUMP_RESULT_ONLY.has(state)) {
    const lines = await captureConsole(async () => { await STATES[state](page); await settleState(page, STATES[state]); });
    fs.writeFileSync(path.join(dir, `${name}.result.txt`), lines.join('\n') + '\n');
    return ' (result only)'; // a failed assertion sets process.exitCode, so the dump exits non-zero
  }
  await STATES[state](page);
  await settleState(page, STATES[state]);
  if (STATES[state].sheets) {
    // Sheets states dump the sheets DOM and the fake's gapi call log, not the planner (its async loads race)
    for (const [part, text] of Object.entries(await collectSheets(page))) fs.writeFileSync(path.join(dir, `${name}.${part}`), text);
    return ' (sheets)';
  }
  await stableScreenshot(page, path.join(dir, `${name}.png`));
  const html = await collectHtml(page);
  for (const [part, text] of Object.entries(html)) fs.writeFileSync(path.join(dir, `${name}.${part}.html`), text + '\n');
  return '';
}

async function dumpAll(dir) {
  fs.mkdirSync(dir, { recursive: true });
  // e.g. DUMP_ONLY=budget,budget:cruise,full@phone dumps just those (any state name, with optional @viewport / #theme suffix)
  const entries = process.env.DUMP_ONLY ? process.env.DUMP_ONLY.split(',') : [...Object.keys(STATES).filter((name) => !PHONE_STATES.includes(name)), ...DUMP_VARIANTS];
  for (const entry of entries) {
    const { state, viewport, theme } = parseName(entry);
    if (!STATES[state]) throw new Error(`Unknown state "${state}"`);
    const { browser, page } = await openPage({ fixedClock: true, state, viewport, theme });
    try {
      console.log(`Dumped ${entry}${await dumpState(page, dir, entry)}`);
    } finally {
      await browser.close();
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dumpAt = args.indexOf('--dump');
  if (dumpAt !== -1) {
    const dir = args[dumpAt + 1];
    if (!dir) {
      console.error('Usage: node scripts/screenshot.js --dump <dir>');
      process.exit(1);
    }
    await dumpAll(dir);
    return;
  }

  const [entry = 'full', outfile = `${fileBase(entry)}.png`] = args;
  const { state, viewport, theme } = parseName(entry);

  if (!STATES[state]) {
    console.error(`Unknown state "${state}". Available: ${Object.keys(STATES).join(', ')}`);
    process.exit(1);
  }

  const { browser, page } = await openPage({ state, viewport, theme });
  try {
    await STATES[state](page);
    await settleState(page, STATES[state]);
    await stableScreenshot(page, outfile);
    console.log(`Saved ${outfile}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
