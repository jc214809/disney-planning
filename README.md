# Disney Trip Planner

[![codecov](https://codecov.io/gh/jc214809/disney-planning/graph/badge.svg)](https://codecov.io/gh/jc214809/disney-planning)

A personal web app for planning Walt Disney World vacations. It shows you park hours, Lightning Lane prices, and special events in a calendar-style grid — one column per day, one row per park. You can track your travel budget, save everything to Google Sheets, and manage multiple trips from a single workbook.

No frameworks. No build tools. No install step. Just open `index.html` in a browser and it works.

---

## Table of Contents

1. [What It Does](#what-it-does)
2. [How the App Is Structured](#how-the-app-is-structured)
3. [Setting Up](#setting-up)
4. [File-by-File Breakdown](#file-by-file-breakdown)
5. [How the Calendar Works](#how-the-calendar-works)
6. [How the Budget Works](#how-the-budget-works)
7. [How Google Sheets Sync Works](#how-google-sheets-sync-works)
8. [How Special Events Work](#how-special-events-work)
9. [How the Scraper Works](#how-the-scraper-works)
10. [How GitHub Actions Keeps Data Fresh](#how-github-actions-keeps-data-fresh)
11. [Security Notes](#security-notes)

---

## What It Does

Pick a date range — say, June 28 to July 4 — and the app fetches live data from Disney's scheduling API and draws a grid like this:

```
              | Mon 6/28  | Tue 6/29  | Wed 6/30  | ...
──────────────┼───────────┼───────────┼───────────┼────
Magic Kingdom │ 9am–11pm  │ 9am–10pm  │ 9am–11pm  │
  Hours       │           │           │           │
  Events      │           │ 🎟 MNSSHP │           │
  LL Single   │ TRON $20  │ TRON $22  │ TRON $18  │
  LL Multi    │ $24/person│ $24/person│ $22/person│
──────────────┼───────────┼───────────┼───────────┼────
EPCOT         │ 9am–9pm   │ ...       │
  ...
```

For each park and each day you can see:

- **Hours** — What time the park opens and closes. If you're staying at a Disney resort hotel, Early Entry time is shown (resort guests get in 30 minutes early). If you're at a Deluxe resort, Extended Evening Hours are highlighted.
- **Events** — Special ticketed parties (like Mickey's Not-So-Scary Halloween Party) or free festivals (like EPCOT's Festival of the Arts) that fall on that day. Only shown if there's actually something happening — blank event rows are hidden automatically.
- **LL Single Pass** — The per-ride Lightning Lane prices for that day. You can select how many riders for each ride and the cost feeds into your budget total automatically.
- **LL Multi Pass** — The daily Lightning Lane Multi Pass price per person. Check the box to include it in your budget.
- **Premier Pass** — Shown only if you toggle it on. The all-in-one Lightning Lane pass price.

At the bottom of the screen is a sticky cost summary bar that always shows your running totals: Hotel · Flights · Transport · Tickets · LL Single · LLMP · **TOTAL** · **/ PERSON**.

---

## How the App Is Structured

Everything runs in the browser. There is no server, no database, no back end of any kind. The app is made of five files you edit directly:

```
index.html      — The page structure (all the HTML elements)
css/*.css       — All the visual styling (colors, layout, fonts), one stylesheet per panel (see "The stylesheets" below)
js/app/, js/budget/ — The main app logic, split by area (see "The app scripts" below)
js/planner/     — calendar.js, api.js (talks to the themeparks.wiki API and events data), planner-data.js (turns the schedule responses into the date/park map; pure, tested) and the phone layout: agenda-model.js, phone-render.js, settings-model.js and feedback-model.js (pure, tested), phone.js, phone-load.js, phone-settings.js and phone-unsaved.js, and the desktop layout: desk-model.js, desk-render.js (pure, tested), desk.js, desk-settings.js and the shared settings-controller.js; price by day: price-model.js, price-render.js (pure, tested), price-compare.js (the dialog) and dialog-focus.js (the Tab trap shared with the settings dialogs)
js/sheets/      — Google Sheets sync (sign-in, save, load, trips), split by area (see "The Sheets scripts" below), plus trip-sort.js
data/           — dining-data.json (the dining reservation dropdown data; the curated source, a checked copy is published weekly to the `data` branch)
config.js       — YOUR secret credentials (never committed to git)
```

Plus supporting files:

```
config.example.js   — A safe template showing what config.js should look like
scraper/events/scrape-events.py — Python script that fetches event pricing from mousesavers.com
scraper/events/scrape_events_data.py   — the scraper's event tables (add or change an event here)
scraper/events/scrape_events_report.py — the scraper's date pruning and change report
scraper/dining/     — check_dining_data.py (checks data/dining-data.json against Disney; the weekly copy it publishes), check_dining_urls.py (menu links)
scraper/publish-data.sh — commits one file to the `data` branch (both workflows), never force-pushing
icons/              — Park logo SVGs (Magic Kingdom, EPCOT, etc.), the favicon, and the app icon (icon-512.svg is the source)
manifest.webmanifest — Home-screen name ("Trip Planner") and icon PNGs; regenerate the PNGs with `node scripts/build-app-icons.js`
docs/MOUSETOOLS.md  — Reference doc for the MouseTools Python library (future use)
.github/workflows/  — GitHub Actions automation (events scrape and dining check weekly, tests, deploy)
scripts/stamp-version.js — run by the deploy: writes the app version into the published page (js/app/version.js shows it)
```

---

## Setting Up

### 1. Clone the repo

```bash
git clone https://github.com/jc214809/disney-planning.git
cd disney-planning
```

### 2. Create your config file

Copy the example:

```bash
cp config.example.js config.js
```

Then open `config.js` and fill in your real values:

```javascript
const GOOGLE_CLIENT_ID = 'your-client-id-here.apps.googleusercontent.com';
const GOOGLE_API_KEY   = 'your-api-key-here';
```

**Where do you get these?**

1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Create a project (or pick an existing one)
3. Enable the **Google Sheets API** and **Google Drive API**
4. Under **Credentials**, create an **OAuth 2.0 Client ID** — choose "Web application", add your site URL to "Authorized JavaScript origins"
5. Also create an **API Key** and restrict it to Sheets + Drive APIs
6. Paste both into `config.js`

> ⚠️ `config.js` is listed in `.gitignore`. It will never be committed. Do not remove it from `.gitignore`.

### 3. Open the app

Just open `index.html` in Chrome or Firefox. No `npm install`. No build step. No local server required (though one helps for development — VS Code's Live Server extension works great).

**Dev tooling (optional, not needed to run the app):** `npm install` once, then `npm test` (Node + Python tests, including a source-file length check; `npm run coverage` runs both with coverage and writes `lcov.info` and `coverage.xml`, which CI uploads to Codecov) and `npm run lint` (ESLint, plus `ruff check` / `ruff format --check` through `uvx ruff@0.17.5`, so [uv](https://docs.astral.sh/uv/) must be installed). `.github/workflows/checks.yml` runs both on every PR and push to `main`. `node scripts/screenshot.js --dump <dir>` saves every UI state's screenshot and HTML for before/after comparison (deterministic: the themeparks.wiki schedule is answered from a built-in fixture and Google's scripts are stubbed, so two dumps of the same code with the same `EVENTS_JSON` are byte-identical; `stale-load` saves only a `.result.txt`). Any state name takes `@phone` / `@tablet` / `@desktop` and `#castle` / `#main-street` / `#park-day` suffixes (or `THEME=<name>`), e.g. `full@phone`, `budget@tablet#park-day`; the default dump also runs `full@phone`, `budget@phone`, `trip-state@phone`, `sheets:signin@phone` and `full` once per theme (`DUMP_VARIANTS` in `scripts/screenshot-variants.js`). The rules and the plan for paying down existing offenders are in [docs/CODE-HEALTH-PLAN.md](docs/CODE-HEALTH-PLAN.md).

---

## File-by-File Breakdown

### `index.html`

The skeleton of the entire page. Every button, input, and panel lives here. Key sections:

- **`header`** — No visible chrome since step 14 (the old logo bar is gone). It holds hidden legacy state the scripts still read (`#header-trip-select` is the trip list, `#trip-name-text`, `#sheets-tab-name`, the date controls) and the old budget drawer. Trips and sign-in live in the phone Trips tab (`.phone-trips`) and the desktop top bar (`.desk-bar`: trip switcher, save pill, avatar menu).
- **`.controls`** — The date pickers (Start / End), the Load button, park filter toggles (Magic Kingdom, EPCOT, etc.), the Lightning Lane Premier Pass checkbox, and the Budget button. All on one row.
- **`#budget-panel`** — Hidden by default, slides open when you click Budget. Contains the Travel, Hotels, and Tickets sections.
- **`#trip-name-bar`** — The Sheets status line (hidden while empty); the desktop unsaved-changes banner appears right below it. Save is the phone Save bar (`.phone-savebar`) and the desktop save pill.
- **`#planner`** — Empty `<div>` that `js/planner/calendar.js` fills in with the calendar grid when you load dates.
- **`.cost-summary-bar`** — Sticky bar at the bottom of the page showing live cost totals.
- **`.tr-new`** / **`.tr-rename`** — The New Trip sheet (name, dates, who's going; bottom sheet on the phone, dialog on desktop) and the Rename dialog (`js/sheets/new-trip.js`, `js/sheets/trips-ui.js`).
- **`#delete-trip-modal`** — A confirmation popup that asks "Are you sure?" before deleting a trip tab from Google Sheets.

### The phone layout (under 1000px)

Below 1000px the page shows a phone layout instead of the calendar grid: a summary card (trip name, countdown, budget total; it collapses to one line on scroll), a day-by-day agenda (each park's hours, Lightning Lane prices with Multi Pass / Single Pass picks, and special events) and a fixed bottom tab bar (Plan / Budget / Trips). Budget opens the existing budget panel full screen; Trips shows the existing trip and Sheets controls. At 1000px and wider the page is the desktop grid, unchanged. The agenda renders from the same data and the same pick maps as the grid, so a pick made on a phone is what Save writes to the sheet. Tapping the trip name on the summary card opens a trip settings sheet (name, dates, travelers, parks, Premier Pass, Cruise; a valid date change reloads the planner by itself), and the Trips tab has a theme picker (Castle Morning / Main Street / Park Day, saved on the device). While the schedule loads the agenda shows skeleton day cards (the saved trip's name, dates and totals are already in the summary card); if it fails, a Retry banner appears and, if the same dates loaded earlier in the session, those prices stay on screen marked "last seen"; a failed special-events fetch is a quiet note with Try again; a failed Google Sheets save shows a toast (the changes stay unsaved) with Retry; and switching trips with unsaved changes opens a Save and open / Discard / Stay sheet. Tapping a Lightning Lane price (a ride's Single Pass or a park's Multi Pass) opens a bottom sheet with that price on every day of the trip: the cheapest day is highlighted, and each day has the same riders stepper / Multi Pass box as the agenda so you can pick from it. Details for developers are in `docs/dev/redesign.md`.

### The desktop layout (1000px and wider)

At 1000px and wider the page is a week strip with a day detail: a top bar (trip name, countdown, dates / guests / Premier Pass / Cruise buttons that open the trip settings panel, and a Theme menu), five day cards (arrows page through longer trips; each card shows the day's events and Lightning Lane total), the selected day's park panels side by side (hours, events, Single Pass riders steppers, a Multi Pass box) and a budget column (trip total, per person, and one line per cost; a line opens the budget editor, a right-hand panel with a rail of every cost and that cost's fields, over the day view). Trip settings is a dialog with the same fields as the phone sheet (name, dates with automatic reload and an error for an invalid range, travelers, parks, Premier Pass, Cruise). Clicking a Lightning Lane price opens a popover with that price on every trip day (cheapest day highlighted, steppers to pick from it, "Go to" the cheapest day); a ride's price turns green on its cheapest day and says "Fri $15 cheapest" on the others, and the week strip marks the cheapest Lightning Lane day. It renders from the same data and pick maps as the phone agenda, so a pick made here is what Save writes to the sheet. The old calendar grid is still built but hidden on desktop; the phone layout and the budget panel read its controls. Details for developers are in `docs/dev/redesign.md`.

### The stylesheets (`css/*.css`)

All visual styling, split per panel into plain CSS files (no preprocessors, each under 600 lines). `index.html` links them in this order, which is the cascade order: `theme.css` (the `--c-*` colour roles for the themes, linked first), `base.css` (Google Fonts `@import`, root rules, header), `budget.css` (budget toggle and panel), `hotel.css` (hotel rows, datetime-local and cruise fields), `planner.css` (status, calendar grid, Lightning Lane, special events), `cost-bar.css` (cost summary bar, header top row), `sheets.css` (Sheets panel, unsaved and rename banners), `trips.css` (trip selector, trip name bar, New Trip modal), `dining.css`, `signin.css`, `phone.css` (phone shell: summary card, tab bar, tab visibility) and `phone-agenda.css` (the phone Plan agenda) `switch.css` (settings switches), `phone-settings.css` (settings sheet, theme picker) and `phone-feedback.css` (loading skeleton, error banners, toast, unsaved sheet); `price-compare.css` (the price-by-day sheet / popover, linked last); `startup.css` (the "Opening your trip" screen while a remembered trip reopens); `desk.css` (desktop layout) and `desk-settings.css` (desktop settings panel); the phone files only apply under 1000px and the desk files at 1000px and wider. A new file needs its own `<link>` (`tests/stylesheets.test.js` checks). Key things to know:

- **`.modal-backdrop[hidden] { display: none }`** (`css/trips.css`) — This is a critical rule. CSS `display: flex` on `.modal-backdrop` would normally override the HTML `hidden` attribute and show the modal even when it's supposed to be hidden. This rule fixes that by making `[hidden]` always win.
- **`--num-rows`** (set inline by `js/planner/calendar.js`) — A CSS custom property set per park group. Controls how tall the park's left-side label column is. It's calculated dynamically in JavaScript based on how many rows are actually shown (events row is skipped if there's nothing to show).
- **`.phone-savebar`** (`css/phone-trips.css`) — The floating Save bar above the phone tab bar: shown only when signed in and there are unsaved changes (the desktop equivalent is the "Unsaved · Save" pill in the top bar).
- **`.unsaved-banner`** (`css/trips.css`) — The warning strip (desktop) that appears when you try to switch trips with unsaved changes. It has "Save & Switch" and "Discard" buttons; the phone shows the same choice as a bottom sheet.

### Themes (`css/theme.css`, `js/app/theme.js`)

The redesign has three light themes: Castle Morning (`castle`, the default), Main Street (`main-street`) and Park Day (`park-day`). `css/theme.css` defines the same 16 colour roles (`--c-bg`, `--c-surface`, `--c-ink`, `--c-primary`, ...) for each under `[data-theme="..."]` (castle is also `:root`). The choice is saved per device in localStorage `theme`; a small inline script in `index.html`'s `<head>` sets `data-theme` on `<html>` before first paint, and `js/app/theme.js` holds `THEMES`, `resolveTheme` and `setTheme` for the (future) theme picker. The older stylesheets keep their hardcoded colours; only new redesign CSS uses the roles. See `docs/dev/redesign.md`.

### The app scripts (`js/app/app-constants.js` ... `js/app/app-init.js`)

The brain of the app. Everything about what you see in the calendar, how the budget is calculated, and how app state is serialized/restored lives in these eight classic scripts. They used to be one `app.js`; they were split by area with no code changes, so they share globals and **load order matters** (each name must exist before a top-level statement uses it). `index.html` loads them in this order, after `api.js` and before `trip-sort.js` and the `sheets-*.js` scripts:

| File | Owns |
|---|---|
| `js/app/app-constants.js` | `DCL_SHIPS`, `RESORT_GROUPS`, `PARK_ICONS` tables |
| `js/app/app-core.js` | Dining data fetch and filter, shared state (`budget`, `llspRiders`, `llmpIncluded`, `lastPlannerData`), small helpers |
| `js/budget/budget-costs.js` | Pure cost arithmetic with no DOM (`computeCosts` and one function per cost line: `hotelsCost`, `flightsCost`, `ticketsCost`, `llspCost`, `llmpCost`, `cruiseCost`, `diningCost`; the hotel/dining helpers `nightsBetween`, `overlappingHotelIds`, `hotelEffectiveRate`, `diningMealPrice`, `diningSubtotal`); unit-tested in `tests/budget-costs.test.js` |
| `js/budget/budget.js` | Hotel and dining rows (`renderDining` builds each row from small `dining*Field` helpers), `getParkDays`, `recalcTotals` |
| `js/planner/calendar.js` | `renderPlanner`, `setStatus`, `load`, park/Premier/cruise toggle listeners |
| `js/budget/budget-events.js` | Budget panel open/close and all budget input listeners (hotels, dining, cruise, flights, transport, Mears, tickets, planner and cost-bar clicks) |
| `js/app/app-state.js` | `getAppState`, `blankAppState`, `applyAppState` (runs the `APP_STATE_SECTIONS` table: one small apply function per saved-state section) |
| `js/app/app-init.js` | Initial date defaults and first `loadSpecialEvents()` / `recalcTotals()` |

**Key data structures:**

```javascript
let budget = {
  travelers: 1,
  hotels: [],           // array of hotel objects with check-in/out dates and rate
  flights: 0,
  flightsMode: 'person', // 'person' (per person) or 'total' (flat total)
  transportItems: [],   // Getting around: Mears, Uber / Lyft, rental car, own car, parking, other (docs/dev/redesign.md)
  ticketPerPersonPerDay: 0,
  ticketChildPerDay: 0,     // ages 3-9; 0 = the adult price
  skippedParkDays: [],      // trip days that are not park days
  annualPass: false,
};

const llspRiders   = new Map(); // "Ride Name|2026-06-28" → rider count
const llmpIncluded = new Map(); // "Magic Kingdom|2026-06-28" → true/false
```

**Key functions:**

- **`load()`** — Reads the start/end date inputs, calls `loadPlannerData()` from `api.js`, then passes the result to `renderPlanner()` (which ends in `recalcTotals()`, so a late render would also overwrite the budget totals). Each call takes a number from the module-level `loadSeq` counter, before validating the dates; when overlapping loads resolve out of order (trip switch, park/Premier toggles), a load that finds a newer number after its await returns without rendering or touching the status, so the newest call always wins. Pinned by `node scripts/screenshot.js stale-load`.
- **`renderPlanner(data)`** — Builds the entire calendar HTML as a big template string and injects it into `#planner`. Called every time data changes (dates, park filters, traveler count, etc.).
- **`recalcTotals()`** — Calls `computeCosts()` (`budget-costs.js`) and writes the result into the cost bar. `computeCosts` adds up hotel costs (nights × rate per hotel), flights, transport, tickets, LL Single Pass selections, and LLMP checkboxes. Updates all the numbers in the bottom cost bar.
- **`getAppState()`** — Snapshots all current state (dates, budget fields, hotel list, LL selections, park filters) into a plain JavaScript object. This is what gets saved to Google Sheets.
- **`applyAppState(state)`** — Takes a saved state object and restores all the fields, checkboxes, and budget values, one section at a time (`APP_STATE_SECTIONS`, in a fixed order that matters: hotels and dining render from the date inputs set before them). Then calls `load()` to fetch fresh park data for the restored dates.
- **`markDirty()`** — Called whenever the user changes anything. Sets a `stateDirty` flag and makes the Save button amber/pulsing. Called from every input listener.
- **`clearDirty()`** — Called after saving or loading. Resets the flag and removes the amber styling.

**Hotel overlap detection:**

If you add two hotels with overlapping date ranges (e.g., Grand Floridian June 28–July 1 AND Polynesian June 30–July 4), the overlapping ones are highlighted in red and excluded from the hotel cost total. This prevents accidentally double-counting nights.

**Resort tier awareness:**

The app tracks what tier your hotel is (Value / Moderate / Deluxe). This affects what's shown in the calendar:
- Resort guests (any tier): Early Entry time shown on Hours row
- Deluxe guests: Extended Evening Hours badge highlighted with a ⭐

### `js/planner/api.js`

Handles all network requests. Two jobs:

**1. Load park schedule data** from [themeparks.wiki](https://themeparks.wiki):

```
https://api.themeparks.wiki/v1/entity/{parkId}/schedule/{year}/{month}
```

This is a free, unofficial API that mirrors Disney's scheduling data. The app calls it once per park per month covered by your date range — so a 2-week trip spanning two months makes 8 calls (4 parks × 2 months). All 8 calls happen in parallel.

The API returns a `schedule` array with entries of different types:
- `OPERATING` — Normal park hours (open/close times)
- `EARLY_ENTRY` — Resort guest early access window
- `EXTRA_EVENING` — Deluxe resort extended hours
- `SPECIAL_EVENT` — After-hours ticketed parties

Each entry also has a `purchases` array with Lightning Lane pricing embedded directly in the schedule response.

**2. Load special events data** from a JSON file hosted on GitHub:

```
https://raw.githubusercontent.com/jc214809/disney-planning/data/events-data.json
```

This file lives on a special `data` branch of the repo (separate from `main`). It's generated weekly by the scraper (see below) and committed there automatically by GitHub Actions. The format is:

```json
{
  "scrapedAt": "2026-06-25T00:00:00Z",
  "byDate": {
    "2026-08-15": [
      {
        "name": "Mickey's Not-So-Scary Halloween Party",
        "park": "Magic Kingdom",
        "requiresTicket": true,
        "priceAdult": 129.00,
        "priceChild": 119.00
      }
    ]
  }
}
```

`getEventsForDate(date)` just does a lookup into `byDate` — instant, no network call needed after the file is loaded.

### `js/planner/planner-data.js`

Pure response processing for `loadPlannerData()`, with no DOM or network access, so it is unit-tested in Node (`tests/planner-data.test.js`) and also loads as a plain browser script before `api.js` (the same pattern as `trip-sort.js`). `processParkSchedules(results, park, schedules, startDate, endDate)` takes one park's month payloads and adds, for each `OPERATING` entry in range, a record to `results[date][parkName]`: hours, the same-date non-`OPERATING` entries as `specialEvents`, and the `llsp` / `llmp` / `llpp` Lightning Lane lists from the entry's `purchases` (see Step 4 under "How the Calendar Works"). Missing fields become `null`/`false`/`'Unknown'` rather than errors.

### The Sheets scripts (`js/sheets/sheets-model.js` ... `js/sheets/sheets-ui.js`)

Handles everything Google: sign-in, finding/creating the spreadsheet, loading/saving trip data, renaming and deleting tabs, and the trip switcher dropdown. It used to be one `sheets.js`; it is classic scripts that share globals (the trips and account UI is `trips-model.js` / `trips-render.js` / `trips-ui.js` / `new-trip.js`, see `docs/dev/redesign.md`) (state such as `currentSheetName` is declared in `sheets-auth.js`), loaded by `index.html` after `trip-sort.js` in this order: `sheets-model.js`, `sheets-auth.js`, `sheets-data.js`, `sheets-trips.js`, `sheets-ui.js`. Nothing runs at load except `sheets-ui.js` registering `initSheetsUI` on `DOMContentLoaded`, so only the call-time order of names matters. The async Google scripts come last and their `onload` calls `gapiLoaded()` / `gisLoaded()` from `sheets-auth.js`.

| File | Owns |
|---|---|
| `js/sheets/sheets-model.js` | Pure, Node-tested (`tests/sheets-model.test.js`): `stateToRows` / `rowsToState` (the key/value sheet format), `staleRowsRange`, `starterState` (New Trip), `sheetsErrorMessage` |
| `js/sheets/sheets-auth.js` | `SCOPES`, `WORKBOOK_NAME`, the shared state `let`s, gapi/GIS bootstrap, `signIn` / `signOut`, silent reconnect and the kept access token, `findOrCreateWorkbook`; the account UI is redrawn through `refreshTripsUi` |
| `js/sheets/sheets-data.js` | `markDirty` / `clearDirty` and the unsaved banner, `saveToSheet`, `loadFromSheet`, `renameCurrentTab` |
| `js/sheets/sheets-trips.js` | Status line, the hidden trip list, `loadSheetTabs`, `populateSheetDropdown`, `deleteCurrentTab` (`createNewTab` and the New Trip sheet are in `new-trip.js`) |
| `js/sheets/sheets-ui.js` | Trip switching (`onTripSelectChange`, the unsaved-changes prompt) and the Delete modal wiring |

The naming and default-tab rules (`tripTabName`, `newTripFormName`, `chooseDefaultTab`) are pure and live in `trip-sort.js`.

To check a change here without a Google account, `node scripts/screenshot.js --dump <dir>` runs the `sheets:*` states against an in-memory fake `gapi`/GIS (`scripts/sheets-fake-page.js`, scenarios in `scripts/sheets-fake.js`); `<state>.calls.json` lists every Google call in order, so a refactor that changes what is sent to Google shows up in `diff -r`. `sheets:load-missing-keys` is an assertion state (exits 1 on failure): `loadFromSheet` applies `{ ...blankAppState(), ...rowsToState(rows) }`, so a tab saved before a key existed loads that key blank instead of keeping the previously open trip's value (which a later Save would write into the tab).

See the [Google Sheets Sync](#how-google-sheets-sync-works) section below for the full breakdown.

### `config.js`

Two lines. Never committed to git.

```javascript
const GOOGLE_CLIENT_ID = '...';
const GOOGLE_API_KEY   = '...';
```

These are loaded by `index.html` as the first `<script>` tag, before `api.js`, the app scripts and the `sheets-*.js` scripts, so the constants are available globally.

---

## How the Calendar Works

### Step 1: You pick dates and click Load

```
Start: 2026-06-28    End: 2026-07-04    [Load]
```

### Step 2: `load()` is called

```javascript
async function load() {
  const start = document.getElementById('start-date').value;  // "2026-06-28"
  const end   = document.getElementById('end-date').value;    // "2026-07-04"
  const data  = await loadPlannerData(start, end);
  renderPlanner(data);
}
```

### Step 3: `loadPlannerData()` figures out which months are needed

A June 28–July 4 trip spans two months (June and July). The function collects unique year+month combos, then fires one API request per park per month — all in parallel using `Promise.all`.

### Step 4: API responses are processed into a nested map

`processParkSchedules()` in `planner-data.js` does this.

```javascript
{
  "2026-06-28": {
    "Magic Kingdom": {
      openTime: "2026-06-28T09:00:00-04:00",
      closeTime: "2026-06-28T23:00:00-04:00",
      specialEvents: [{ description: "Early Entry", openTime: "...08:30..." }],
      llsp: [
        { name: "TRON Lightcycle / Run", available: true, price: "$20.00", priceAmount: 2000 },
        { name: "Seven Dwarfs Mine Train", available: true, price: "$18.00", priceAmount: 1800 },
      ],
      llmp: [{ available: true, price: "$24.00", priceAmount: 2400 }],
      llpp: [],
    },
    "EPCOT": { ... },
    ...
  },
  "2026-06-29": { ... },
  ...
}
```

### Step 5: `renderPlanner(data)` builds the grid

For each active park (Magic Kingdom, EPCOT, Hollywood Studios, Animal Kingdom — togglable via the filter buttons), the function builds several rows of cells, one cell per date:

- **Hours cells** — Shows open/close time. If resort guest and Early Entry exists, shows early time instead. Adds special event badges inline.
- **Events cells** — Shows festival/party badges from `api.js`'s event data. **Skipped entirely if no events exist for this park during the trip.**
- **LL Single Pass cells** — A dropdown (0–N riders) per ride. Changing the dropdown immediately updates the cost total.
- **LL Multi Pass cells** — A checkbox per park per day. Only one park per day can be checked (LLMP only works at one park per day).

The whole thing is assembled as one giant HTML string and set with `innerHTML`. It's fast because there's no virtual DOM or diffing — just string concatenation and one DOM write.

### Step 6: `recalcTotals()` updates the bottom bar

After rendering, all the cost numbers in the sticky bar at the bottom are recalculated from scratch: hotel nights × rate, flights × travelers (or flat total), transport, tickets × paying guests × park days, LL Single rider selections × prices, LLMP checkboxes × traveler count × price.

---

## How the Budget Works

The budget panel has three sections:

### Travel
- **Travelers** — How many people. Affects flights total (if per-person mode), tickets total, and LLMP total.
- **Flights** — Can be entered per person OR as a flat total (toggle buttons). Automatically multiplied by travelers if per-person.
- **Getting around** — a list of items (Mears Connect priced from the guests' ages, Uber / Lyft, rental car, own car, parking, other); parking is suggested from the hotels when a car is in the list. Edited in the phone and desktop budget editors.

### Hotels
You can add multiple hotels (useful if you're splitting your trip between resorts or doing a split stay). Each hotel has:
- Resort name (dropdown with all WDW resorts)
- Check-in date
- Check-out date
- Rate per night

The app calculates nights automatically and shows the subtotal inline. If two hotels have overlapping dates, both are highlighted red and excluded from the total — you need to fix the dates before they count.

Hotel tier (Value / Moderate / Deluxe) is detected automatically from the resort name and affects calendar behavior (Early Entry, Extended Hours). A hotel not on the list (a Disney Springs hotel, Shades of Green, an Airbnb) can be typed in with "Other hotel…"; tick "Gets Early Entry" if it does, and Plan shows Early Entry for those nights (no Extended Hours).

### Tickets
- **Tickets / person / day** — Your average ticket cost (ages 10+). Multiplied by the paying guests and the park days for the total; under 3 are free.
- **Child price** — Ages 3–9 pay their own price when one is set (it appears once Who's going has children), otherwise the adult price.
- **Park days** — Every trip day is a park day unless you switch it off in the Tickets editor; tickets are charged for park days only.
- **Annual Pass** — Check this to zero out the ticket cost (AP holders don't pay per day).

### The cost bar

Clicking any cost category in the sticky bar at the bottom opens the budget panel and scrolls to + highlights that field so you can quickly edit it. (At 1000px and wider the bar is hidden and the budget opens in the desktop budget editor instead, from the budget column or the header Budget button.)

---

## How Google Sheets Sync Works

### The spreadsheet

One Google Sheets workbook named **"Disney Trip Planner"** lives in your Google Drive. Each trip is a separate tab (sheet) inside that workbook. Tab names are automatically generated from dates and hotel name — e.g., `Jun 28 – Jul 4 · Grand Floridian` (no year). The trip dropdown groups trips under year headings (`<optgroup>`) and sorts by each trip's full saved start date (`startDate`, read from every tab on sign-in); tabs with no saved data fall back to the title's month/day in the current year, and names with no parseable date sort last.

### Sign-in flow

The app uses **Google Identity Services (GIS)** — Google's modern OAuth 2.0 library — to handle sign-in. There are two ways you end up signed in:

**First time (or after signing out):**
1. Click "Sign in with Google" (the phone Trips tab) or "Sign in" (the desktop top bar). Signed out there are no trips and no Save: nothing is saved without Google
2. A Google account chooser popup appears
3. You pick your account and approve the permissions
4. The app gets an access token and uses it for all API calls

**Returning user (automatic):**
1. On page load, the app checks `localStorage` for a saved spreadsheet ID and email
2. If the access token from the last visit is still good (kept in `localStorage` for its ~1 hour lifetime), it is reused: no request to Google, so no pop-up prompt on iPhone Safari
3. Otherwise GIS silently exchanges your existing Google session for a new access token (on iPhone Safari this can show a pop-up prompt)
4. Within a second or two, you're reconnected and your last trip loads automatically

This auto-reconnect is why you don't have to sign in every time you refresh the page.

### What gets saved

When you hit Save (or it happens automatically during rename), the entire app state is written to the current sheet tab as two columns:

| key | value |
|-----|-------|
| startDate | 2026-06-28 |
| endDate | 2026-07-04 |
| travelers | 2 |
| hotels | [{"id":1,"resort":"Grand Floridian Resort & Spa",...}] |
| flights | 450 |
| flightsMode | person |
| ... | ... |

Complex values (like the hotels array or the LL rider selections) are stored as JSON strings and parsed back on load.

### Loading a trip

When you select a trip from the dropdown, `loadFromSheet()` reads the sheet tab, parses all the key/value rows back into a state object, and calls `applyAppState()` which restores every field and then re-fetches the park data for those dates.

### Unsaved changes protection

Any time you change a budget field, add/remove a hotel, change dates, or adjust LL selections, `markDirty()` is called. The phone Save bar appears above the tab bar (and the desktop pill says "Unsaved · Save"). If you try to switch to a different trip while there are unsaved changes, the trip does not change and a warning appears first (a bottom sheet on the phone, a banner on desktop):

> **"You have unsaved changes to Jun 28 – Jul 4 · Grand Floridian."** [Save & Switch] [Discard]

### Trip management

- **New Trip** — Opens a sheet (a dialog on desktop). Fill in a name (auto-filled from the dates), start and end dates and who's going (guests 10+, children 3-9). Creates a new tab in the spreadsheet and applies a starter state (dates and guests over a blank trip; add the hotel on the Budget tab). Unsaved changes to the open trip are saved first.
- **Rename** — Trip menu (the ⋯ on the open trip, or the trip switcher on desktop) > Rename. Edit the name; this saves the current state AND renames the sheet tab in one operation.
- **Delete** — Trip menu > Delete. A confirmation appears asking "Are you sure?" before permanently deleting the tab. If it's the last tab, a blank "New Trip" tab is created first (Google Sheets requires at least one sheet).
- **Switch trips** — Tap a trip in the phone Trips tab, or use the trip name in the desktop top bar. Loads the selected trip automatically.

### Auto-selecting the most upcoming trip

When you first sign in or refresh the page, the app automatically selects the "most upcoming" trip — the one whose start date is closest to today (without being in the past). It parses the date from the tab name format (`Jun 28 – Jul 4 · Grand Floridian`) to determine this. If all trips are in the past, it picks the most recent one.

---

## How Special Events Work

Disney holds ticketed after-hours parties (like Mickey's Not-So-Scary Halloween Party) and free multi-week festivals (like the EPCOT Food & Wine Festival) throughout the year. Ticket prices for the parties change date by date.

The app shows these events as colored badges on the calendar:

- 🎟 **Ticketed events** (orange badge) — Require a separate ticket beyond park admission. Price shown inline if available.
- 🎪 **Festivals** (blue/teal badge) — Included with regular park admission.

These events come from `events-data.json`, a file that is automatically updated weekly by a Python scraper.

---

## How the Scraper Works

> **Concert lineups:** Eat to the Beat, Garden Rocks, Disney on Broadway and the Candlelight Processional (narrators; unannounced nights read "Narrator TBA", and it falls back to the plain date range if the narrator list is missing) are read from the `<li>` lineups on the page (`LINEUP_EVENTS` in the scraper) and stored as one entry per night named `<series>: <act>` (e.g. `Eat to the Beat: Hanson`). Next season's lineup is picked up automatically once mousesavers posts it; to add another series, add a `LINEUP_EVENTS` entry.

> **Holidays & seasonal events:** three more scraper lists cover the rest of the page — `DATE_RANGE_EVENTS` (ESPN Events Invitational), `SINGLE_DATE_EVENTS` (Easter, Mardi Gras, Thanksgiving, Mother's Day: "will be <Month D>") and `FIXED_EVENTS` (Independence Day fireworks, Bastille Day, Cinco de Mayo, Christmas Eve/Day, New Year's Eve/Day, Earth Month). Fixed events have no year on the page, so dates are generated for this year and next and the section must still exist (otherwise a workflow warning). Not scraped (month-long clutter): Christmas at MK/AK/HS, Holidays at Disney Springs, Holiday Sleigh Rides. Not scraped (not Disney-sponsored): Gay Days. Not scraped (no date): Chinese New Year, dining packages, Valentine's Day (no events), the Overview sections.

> **Year handling & safety:** each section's year is read from the page text ("In 2027, …" / "The 2026 …"); dates in a list that wrap past December roll into the next year. The scraper exits non-zero if fewer than 8 events are found (page layout changed), so the workflow fails and the `data` branch keeps the last good file. Parsing is covered by `tests/test_scrape_events.py`.

The event tables named above (`PER_DATE_EVENTS`, `DATE_RANGE_EVENTS`, `LINEUP_EVENTS`, `SINGLE_DATE_EVENTS`, `FIXED_EVENTS`, `IGNORED_HEADINGS`) live in `scrape_events_data.py`; `prune_past` and the change report (`diff_events`, `build_report`) live in `scrape_events_report.py`. In `scrape-events.py`, `scrape()` fetches the page, then runs one step per kind of event (`scrape_per_date`, `scrape_date_range`, `scrape_single_date`, `scrape_fixed`, `scrape_lineup`), each adding to an `EventIndex` (the `byDate` lookup plus the per-event list). The workflow still runs `python3 scrape-events.py` from the repo root, which is what lets it import its sibling modules.

`scraper/events/scrape-events.py` is a Python script that reads pricing and date information from [mousesavers.com](https://mousesavers.com) — a well-known Disney fan site that maintains up-to-date event calendars and pricing.

The scraper handles two types of events:

**Per-date events** (price varies by night):
- Mickey's Not-So-Scary Halloween Party
- Mickey's Very Merry Christmas Party
- Disney Jollywood Nights
- Disney H2O Glow After Hours

These events have pricing listed as bullet points like:
> "$126.74 (age 10+), $116.09 (age 3-9) for August 11, 14"

The scraper finds these bullet lists, parses the price and date out of each line, and stores them keyed by date.

**Date-range events** (same info for all dates in the range):
- Walt Disney World Marathon Weekend
- EPCOT International Festival of the Arts
- EPCOT International Flower & Garden Festival
- EPCOT International Food & Wine Festival
- EPCOT International Festival of the Holidays
- Candlelight Processional
- Disney Princess Half Marathon Weekend
- runDisney Springtime Surprise Weekend
- Disney Wine & Dine Half Marathon Weekend
- Puzzlehop Hollywood Studios

These events run continuously from a start date to an end date. The scraper finds the date range in the page text (e.g., "January 17 through February 24") and expands it into every individual date in between.

The output is a single JSON file:
```json
{
  "scrapedAt": "2026-06-25T00:00:00Z",
  "byDate": { "2026-08-15": [...], "2026-08-22": [...] },
  "events": [...]
}
```

---

## How GitHub Actions Keeps Data Fresh

A GitHub Actions workflow runs the scraper automatically every Monday. The workflow:

0. Runs the tests (`python3 -m unittest`); a failure stops the run before anything is published
1. Runs `scraper/events/scrape-events.py` with the mousesavers.com URL
2. Writes `events-data.json` (dates more than 60 days in the past are dropped; the scraper fails instead of writing if it finds fewer than 8 events)
3. Commits just that one JSON file on top of the `data` branch (separate from your code on `main`) with `scraper/publish-data.sh`, which leaves the branch's other file alone and never force-pushes

A second workflow, `scrape-dining.yml` (Mondays 8:30 UTC), checks `data/dining-data.json` against Disney's dining APIs and publishes the checked copy as `dining-data.json` on the same branch; the app loads it on the live site and falls back to the repo copy. Restaurants that need a person go to one open GitHub issue labelled `dining-review`; new restaurants and character lineups to re-verify also arrive as a pull request, and merging it approves and publishes them. Details: [docs/dev/dining-menu-api.md](docs/dev/dining-menu-api.md#publishing). The two workflows share a concurrency group so they never push at the same time.

The app fetches this file directly from GitHub's raw content CDN:
```
https://raw.githubusercontent.com/jc214809/disney-planning/data/events-data.json
```

This means:
- Event data is always up to date (refreshed weekly)
- No server needed — GitHub hosts the data for free
- The `main` branch stays clean with only source code
- If the scrape fails, the previous week's data is still there
- Every run compares the new data with the previously published file and writes a change report to the run's Summary page (new/removed events, dates added/removed, price changes, and page sections the scraper doesn't handle). The comparison is on the parsed events, so reworded page text is never a "change". A GitHub issue ("Events data changed") is opened only when an event we publish is **added or removed**; unhandled page sections are listed for information but never alert on their own (add them to a scraper list or to `IGNORED_HEADINGS`)
- A failed run sends a Pushover notification if the repo secrets `PUSHOVER_APP_TOKEN` and `PUSHOVER_USER_KEY` are set (skipped silently otherwise); GitHub's own failure email still applies
- Both workflows run on `ubuntu-24.04` with Node-24-based actions (`checkout@v7`, `setup-python@v7`, `upload-pages-artifact@v5`, `deploy-pages@v5`); the deploy workflow also runs the tests first (`npm test` locally)

---

## Security Notes

- **`config.js` is gitignored and must never be committed.** It contains your real Google OAuth client ID and API key. If you accidentally commit it, rotate your credentials immediately in the Google Cloud Console.
- The Google API key is restricted to Sheets and Drive APIs only. Even if someone got it, they couldn't use it for anything else.
- The OAuth token lives in memory only — it's never stored in `localStorage`. Only the spreadsheet ID and user email are stored locally (to enable auto-reconnect).
- All data stays in your own Google Drive. A receipt photo (Events & extras, "Scan a receipt") is uploaded there as a temporary Google Doc to read its text, then deleted. Nothing is sent to any third-party server except the themeparks.wiki API (for park schedules) and mousesavers.com (for the scraper).
