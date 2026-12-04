# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Personal WDW trip-planning web app: park hours, Lightning Lane prices, and special events in a calendar grid, plus budget tracking and Google Sheets sync. **README.md is the detailed reference** (file-by-file breakdown, data flows, calendar/budget/Sheets internals) — read the relevant README section before changing a subsystem; do not duplicate it here.

> Maintenance rule: update this file (and the README section) when a file's responsibility, a workflow, or a config requirement changes.

## Run / develop

- No frameworks, no build step: open `index.html` in a browser.
- `config.js` (gitignored) holds `GOOGLE_CLIENT_ID` / `GOOGLE_API_KEY`; copy from `config.example.js`.
- Scraper: `EVENT_URL=<url> python3 scraper/scrape-events.py` → writes `events-data.json`. Runs weekly via `.github/workflows/scrape-events.yml`, output published on the `data` branch.
- Deploy: `.github/workflows/deploy.yml` publishes the `develop` branch (the UI-redesign beta) to GitHub Pages; redesign PRs target `develop`, and `main` does not deploy until `develop` merges back.

## Topic notes

Read before changing that area.

| Note | Read before |
|---|---|
| `docs/dev/redesign.md` | Changing the redesign UI (themes, colour roles, `css/theme.css`, the phone layout and Plan agenda, the desktop week strip + day detail) |

## File map

| File | Owns |
|---|---|
| `js/app/app-constants.js` | Resort, ship and park-icon tables |
| `js/app/app-core.js` | Dining data, shared state (`budget`, LL maps), small helpers |
| `js/budget/budget-costs.js` | Pure cost arithmetic (`computeCosts`, one function per cost line, hotel/dining helpers), Node-testable |
| `js/budget/budget.js` | Hotel/dining rows, `recalcTotals` (writes `computeCosts`'s result into the cost bar) |
| `js/planner/calendar.js` | `renderPlanner`, `load`, park/Premier/cruise toggles |
| `js/budget/budget-events.js` | Budget panel and all budget input listeners |
| `js/app/app-state.js` | `getAppState` / `blankAppState` / `applyAppState` (a table of one small apply function per state section) |
| `js/app/app-init.js` | Initial dates and first render |
| `js/planner/api.js` | Disney API fetches + special-events JSON (raw.githubusercontent `data` branch) |
| `js/sheets/sheets-model.js` | Pure Sheets rules: state <-> sheet rows, starter state, error text, `STATE_VERSION` + `migrateState` (saved-trip versions: `docs/dev/redesign.md`) (Node-tested) |
| `js/sheets/sheets-auth.js` | Google OAuth (gapi + GIS) sign-in/out, reconnect, workbook lookup, shared Sheets state |
| `js/sheets/sheets-data.js` | Dirty flag + unsaved banner, Save, Load, Rename (saves first) |
| `js/sheets/sheets-trips.js` | Trip dropdowns and name bar, tab list on sign-in, Delete, New Trip modal |
| `js/sheets/sheets-ui.js` | Sheets event wiring (runs on `DOMContentLoaded`), trip switching |
| `scraper/scrape-events.py` | mousesavers.com special-event scraper: HTML/date parsing, one `scrape_*` step per event kind, `main` |
| `scraper/scrape_events_data.py` | Scraper's static tables (`PER_DATE_EVENTS`, `DATE_RANGE_EVENTS`, `LINEUP_EVENTS`, `SINGLE_DATE_EVENTS`, `FIXED_EVENTS`, `IGNORED_HEADINGS`, `MONTH_NUMS`); add events here |
| `scraper/scrape_events_report.py` | Scraper's `prune_past`, `diff_events`, `build_report` (the change report) |
| `js/planner/planner-data.js` | Pure themeparks.wiki schedule-response processing (`processParkSchedules`), Node-testable; loaded before `api.js` |
| `js/planner/agenda-model.js` | Pure phone-agenda model: `buildAgenda` (days, parks, picks, LL totals from the planner data and pick maps), `countdownInfo`, date formatting (Node-testable) |
| `js/planner/phone-render.js` | Pure HTML strings for the phone agenda (`agendaHtml`, empty states); escapes all text (Node-testable) |
| `js/planner/phone.js` | Phone layout DOM side: renders the agenda and summary card, tab switching, pick clicks, scroll collapse |
| `js/planner/desk-model.js` | Pure desktop model: selected day, week-strip paging, day cards, park chips, budget lines (Node-testable) |
| `js/planner/desk-render.js` | Pure HTML strings for the desktop week strip, day detail and budget column (Node-testable) |
| `js/planner/desk.js` | Desktop Layout 2 DOM side (top bar, strip, day, budget column); picks use `setLlspRiders` / `setLlmpIncluded` |
| `js/planner/settings-controller.js` | Shared settings controller (fields, validation, writes) for the phone sheet and the desktop panel |
| `js/planner/desk-settings.js` | Desktop settings panel scrim and Theme menu (fields: `settings-controller.js`) |
| `js/planner/settings-model.js` | Pure rules for the phone settings sheet: date-range validation, traveler stepper limits, `debounce`, theme-card markup (Node-testable) |
| `js/planner/feedback-model.js` | Pure rules and copy for phone loading/error/unsaved states: `createScheduleCache` + `resolveSchedule` (in-memory last-seen prices), `loadErrorCopy`, `unsavedCopy` (Node-testable) |
| `js/planner/phone-load.js` | Plan agenda loading/error state (`phoneLoad`, `setPhoneLoading` / `setPhoneLoadResult` / `setPhoneLoadError`), skeleton, banners, events-note retry |
| `js/planner/phone-unsaved.js` | Phone save-failed toast and unsaved-changes bottom sheet (`showPhoneUnsavedSheet`; opened by `promptUnsavedSwitch` in `sheets-ui.js`) |
| `js/planner/phone-settings.js` | Phone trip settings sheet (opened from the summary card) and Trips-tab theme picker; writes through the existing setters (`setTravelers`, `toggleParkFilter`, `setPremierPass`, `setCruiseEnabled`, `onTripDatesChange` + `load()`) |
| `js/sheets/trip-sort.js` | Pure trip-tab naming/dating, default-tab choice and year-grouped dropdown ordering (Node-testable) |
| `data/dining-data.json` | Dining dropdown data, fetched by `app-core.js` |
| `docs/MOUSETOOLS.md` | Reference for the MouseTools Python library (future use) |
| `css/theme.css` | `--c-*` colour roles for the three themes (`castle` default, `main-street`, `park-day`); linked first |
| `js/app/theme.js` | `THEMES`, `resolveTheme`, `setTheme` (Node-testable); `index.html`'s head script sets `data-theme` before paint from a copy of this list |
| `tests/theme.test.js` | Themes define the same roles, WCAG contrast of text pairs, head-script list matches `THEMES`, `resolveTheme`/`setTheme` |
| `css/*.css` | All styling, linked in `index.html` in cascade order: `theme` (colour-role variables, first), `base` (import, root, header), `budget` (toggle + panel), `hotel` (hotel rows, datetime, cruise fields), `planner` (status, calendar grid, LL, special events), `cost-bar` (cost bar, header top row), `sheets` (Sheets panel, unsaved/rename banners), `trips` (trip selector/name bar, New Trip modal), `dining`, `signin`, `phone` (phone shell, under 1000px), `phone-agenda` (phone Plan agenda), `switch` (settings switches, shared), `switch` (settings switches, shared), `phone-settings` (settings sheet, theme picker), `desk` (desktop Layout 2, 1000px+), `desk-settings` (desktop settings panel), `phone-feedback` (skeleton, error banners, toast, unsaved sheet) |
| `pyproject.toml`, `eslint.config.mjs` | Ruff and ESLint config (tool settings only) |
| `tests/stylesheets.test.js` | Every tracked `css/*.css` is linked exactly once in `index.html`; every linked stylesheet exists |
| `tests/file-length.test.js` | 600-line source-file cap (the allowlist is empty) |
| `scripts/screenshot.js` | Playwright UI-state screenshots and `--dump` (see Front-end verification) |
| `scripts/screenshot-desktop.js` | Desktop Layout 2 states (`desk`, `desk:day\|week\|pick\|line\|empty\|settings\|error\|dates\|controls\|theme`); run at the default desktop size |
| `scripts/screenshot-phone.js` | Phone states (`plan`, `plan:scrolled`, `plan:pick`, `tab:budget`, `tab:trips`, `settings*`, `theme:pick`); run with `@phone` |
| `scripts/screenshot-phone-feedback.js`, `scripts/phone-common.js` | Phone 4c states (`loading`, `error*`, `events:*`, `sheets:save-*`, `sheets:unsaved-*`) and the shared trip fixture / `report` |
| `scripts/screenshot-variants.js` | Harness `@viewport` / `#theme` suffix parsing, `THEME`, `DUMP_VARIANTS` (extra default-dump entries) |
| `.github/workflows/checks.yml` | CI: `npm ci`, `npm test`, `npm run lint` on PRs and pushes to `main` |
| `docs/CODE-HEALTH-PLAN.md` | The lint/structure plan, baseline and phase 2 work list |

## Gotchas

- The `js/app/`, `js/budget/` and `js/planner/calendar.js` files are classic scripts sharing globals, loaded in the order listed in `index.html` (constants, core, budget-costs, budget, feedback-model, calendar, agenda-model, phone-render, settings-model, phone-load, phone, desk-model, desk-render, desk, budget-events, app-state, app-init; theme, settings-controller, phone-settings, desk-settings and phone-unsaved load later). Their top-level statements run at load in that order; a new top-level statement must only use names from files before it (or from `api.js`). Cross-file names are declared per file in `eslint.config.mjs`.
- The app fetches `events-data.json` from the `data` branch on raw.githubusercontent.com — local scraper output is NOT picked up until the workflow (or a manual push) updates that branch.
- Tests: `npm test` (Node tests for `trip-sort.js`, `planner-data.js`, `budget-costs.js`, `agenda-model.js`, `phone-render.js`, `settings-model.js`, `feedback-model.js`, `desk-model.js` and `desk-render.js` + Python unittests for the scraper); the scrape and deploy workflows run them. `node scripts/screenshot.js blank-trip` asserts an empty tab resets the planner; `state-roundtrip` asserts `getAppState` -> `applyAppState` -> `getAppState` is lossless; `sheets:load-missing-keys` asserts a saved tab missing keys loads them as blank defaults, not the previously open trip's values (`loadFromSheet` applies `{ ...blankAppState(), ...rowsToState(rows) }`); `stale-load` asserts an older, slower `load()` cannot overwrite a newer one (`load()` drops a result whose `loadSeq` number is no longer the latest). Front-end changes: open `index.html` and check the browser console. Scraper changes: also run it against the live page and diff the JSON (macOS python.org builds can fail SSL verification locally — fetch via curl and patch `fetch_html`).
- The scraper takes each section's year from the page text (`section_year`), not from today's date; it exits non-zero if fewer than `MIN_EVENTS` events are found, so the workflow fails (and the `data` branch keeps the last good file) when the page layout changes.
- Stylesheets are separate `<link>`s in `index.html` in cascade order. A new CSS file needs a `<link>` (`tests/stylesheets.test.js` checks), and moving rules between files can change the cascade; the `@import` for Inter must stay first in `css/base.css`.
- `config.js` must never be committed; only `config.example.js` is tracked.

## Themes

Three light themes, picked per device (localStorage `theme`): `castle` (default), `main-street`, `park-day`. Colours come from `--c-*` roles in `css/theme.css`; the old stylesheets are not tokenized, new redesign CSS must use only `var(--c-…)` colours. Details: `docs/dev/redesign.md`.

## Lint and structure checks

`npm install` once, then `npm run lint` (ESLint, `ruff check`, `ruff format --check`; ruff runs via `uvx ruff@0.17.5`, so `uv` must be installed) and `npm test`; `npm run coverage` runs both suites with coverage (writes gitignored `lcov.info`, `coverage.xml`); CI (`checks.yml`) runs it plus `npm run lint` and uploads to Codecov. Ruff formats Python with single quotes at 140 columns; JS has no formatter. Complexity > 10, > 50 statements, > 7 params, JS nesting > 4 and Python > 12 branches fail the lint. Existing offenders carry an inline `# noqa: C901` / `// eslint-disable-next-line complexity`; **remove a function's suppression when you touch it and fix it; never add a structural suppression to new code**. Plain `<script>` globals shared across files (e.g. `markDirty`, `getAppState`) are declared in `eslint.config.mjs`; add a name there when a new cross-file global appears. Source files (`.js`, `.py`, `.css`, not `tests/`) are capped at 600 lines; `tests/file-length.test.js` has an empty allowlist and it must stay empty (split a file instead of adding it). Plan and baseline: `docs/CODE-HEALTH-PLAN.md`.

## Front-end verification

`scripts/screenshot.js` (Playwright, dev-only — `npm install` once) drives common UI states headlessly and saves a screenshot, so visual checks don't require re-deriving DOM quirks (e.g. the budget panel needs both `hidden = false` and `.open`) each session.

- Requires the local server on port 8765 (`python3 -m http.server 8765` — Google OAuth is registered to that origin, [[Local dev port is always 8765]]).
- `node scripts/screenshot.js <state> [outfile]` — states: `full`, `budget`, `budget:cruise`, `budget:mears`, `trip-state` / `trip-state:pass` (a saved-trip fixture applied through `applyAppState`), `budget-interactions` (scripted input on the budget listeners), `events-sept`, `events-dec` (the events-* states load a date range and print the Notes/Events rows; `EVENTS_JSON=<file>` serves a local events file, `BASE_URL=<url>` checks the deployed site). Add new states to the `STATES` map in the script as new panels/toggles need covering.
- `<state>[@viewport][#theme]` names a variant of any state: `@phone` (390x844), `@tablet` (820x1180) or `@desktop` (1280x900, the default), and `#castle` / `#main-street` / `#park-day` (sets localStorage `theme` before the app loads; `THEME=<name>` is the default for every run and a `#theme` suffix overrides it; no visible effect until the app reads `theme`). Works for single runs (`node scripts/screenshot.js full@phone out.png`) and `DUMP_ONLY` (`DUMP_ONLY=budget@tablet#park-day`); output files keep the full name (`full@phone.png`, `sheets-signin@phone.calls.json`; `:` still becomes `-`). The default dump also runs `full@phone`, `budget@phone`, `trip-state@phone`, `sheets:signin@phone` and `full#castle` / `full#main-street` / `full#park-day` (about 7 extra states, ~15 s); the table is `DUMP_VARIANTS` in `scripts/screenshot-variants.js`, which also holds the viewport/theme parsing.
- `node scripts/screenshot.js --dump <dir>` (`DUMP_ONLY=a,b` limits it to those states) runs every state on a fresh page with the clock fixed to 2026-12-02 and writes each screenshot plus `<state>.planner.html`, `.budget.html`, `.events.html`, `.cost.html` (the cost bar) and `.fields.html` (values/checked/hidden state of controls, which outerHTML misses) (`stale-load` writes only `<state>.result.txt`, and a failed assertion state (`blank-trip`, `state-roundtrip`, `stale-load`, `sheets:load-missing-keys`) makes the dump exit non-zero; the `sheets:*` states run against a fake `gapi`/GIS in `scripts/sheets-fake*.js` and write `<state>.sheets.html` and `<state>.calls.json`, the ordered log of every Google call plus the fake spreadsheet's final contents). The dump is deterministic: the harness answers themeparks.wiki from a built-in fixture (`scheduleFixture`), stubs Google's scripts, runs each state in its own Chromium process (text anti-aliasing depended on earlier pages), reopens a page that lost a script to a `http.server` connection reset, waits for dining data, events, fonts and any planner load before capturing, and turns animations off, so only app changes (and a different `EVENTS_JSON`) alter it. Any change to the app scripts, `api.js`, the `sheets-*.js` files, `index.html` or `css/*.css` that should not alter the page: dump before and after (same `EVENTS_JSON=<file>`) and `diff -r` the two directories.
