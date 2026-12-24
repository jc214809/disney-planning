# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Personal WDW trip-planning web app: park hours, Lightning Lane prices, and special events in a calendar grid, plus budget tracking and Google Sheets sync. **README.md is the detailed reference** (file-by-file breakdown, data flows, calendar/budget/Sheets internals) — read the relevant README section before changing a subsystem; do not duplicate it here.

> Maintenance rule: update this file (and the README section) when a file's responsibility, a workflow, or a config requirement changes.

## Run / develop

- No frameworks, no build step: open `index.html` in a browser.
- `config.js` (gitignored) holds `GOOGLE_CLIENT_ID` / `GOOGLE_API_KEY`; copy from `config.example.js`.
- Scraper: `EVENT_URL=<url> python3 scraper/events/scrape-events.py` → writes `events-data.json`. Runs weekly via `.github/workflows/scrape-events.yml`, output published on the `data` branch.
- Dining: `.github/workflows/scrape-dining.yml` runs `check_dining_data.py --out` weekly and publishes `dining-data.json` on the `data` branch (`docs/dev/dining-menu-api.md` "Publishing"). Both workflows publish with `scraper/publish-data.sh` (one file, on top of `origin/data`, never force-push).
- Folders: `scraper/` holds the scripts that pull data for the app (what workflows run), one folder per job: `scraper/events/`, `scraper/dining/`; a new job gets its own folder. `scripts/` is dev tooling only (screenshot harness, icon build). Keep the two apart.
- Deploy: `.github/workflows/deploy.yml` publishes `main` to GitHub Pages on every push; PRs target `main` (the old `develop` beta branch merged in and is retired).

## Topic notes

Read before changing that area.

| Note | Read before |
|---|---|
| `docs/dev/redesign.md` | Changing the redesign UI (themes, colour roles, `css/theme.css`, the phone layout and Plan agenda, the desktop week strip + day detail, price by day, the phone and desktop budget editors, the Trips tab / trips and account UI); has the full file rows and stylesheet list |
| `docs/dev/sheets.md` | Changing Google Sheets sync, trips or saved-trip state (full `js/sheets/` rows) |
| `docs/dev/dining-menu-api.md` | Changing `scraper/dining/*.py`, `scrape-dining.yml`, `scraper/publish-data.sh`, or updating `data/dining-data.json` from Disney (the menu API, real responses, which fields it can update, publishing) |
| `docs/dev/screenshot-harness.md` | Changing `scripts/screenshot*.js`, or running a visual check / before-after dump (states, variants, dump contents, assertion states) |

## File map

| File | Owns |
|---|---|
| `js/app/app-constants.js` | Resort, ship and park-icon tables |
| `js/app/app-core.js` | Dining data, shared state (`budget`, LL maps), small helpers |
| `js/budget/budget-costs.js` | Pure cost arithmetic (`computeCosts`, one function per cost line, hotel/dining helpers), Node-testable |
| `js/budget/budget.js` | Hotel/dining rows, `recalcTotals` (writes `computeCosts`'s result into the cost bar) |
| `js/planner/calendar.js` | `renderPlanner`, `load`, park/Premier/cruise toggles |
| `js/budget/budget-events.js` | Budget panel and its input listeners (they call the shared setters) |
| `js/budget/budget-setters.js` | Shared budget setters (old panel + phone Budget editors write through these) |
| `js/budget/phone-budget-model.js`, `phone-budget-render.js`, `phone-budget.js` | Phone Budget tab: model, HTML strings, DOM side (`docs/dev/redesign.md`) |
| `js/budget/swipe-model.js`, `swipe-delete.js` | Swipe to delete on the phone Dining cards: gesture maths, DOM side |
| `js/budget/desk-budget-model.js`, `desk-budget-render.js`, `desk-budget.js` | Desktop budget editor (1000px+): rail, Dining day rows, DOM side over the phone Budget screens; the old `#budget-panel` is no longer shown (`docs/dev/redesign.md`, step 7b) |
| `js/budget/dining-plan-model.js`, `dining-plan-render.js` | Dining plan (one plan for the party, inside Dining): pure model + markup (Reservations / Dining plan tabs, credit chips, the plan card, a reservation's "Pay with" control); the cost / credit rules are in `budget-costs.js` (`docs/dev/redesign.md` "Dining plan") |
| `js/budget/transport-model.js`, `transport-render.js` | Getting around: a list of items (Mears, Uber / Lyft, rental, own car, parking, other) in one budget line, parking suggestions from the stays and park days, Disney's parking prices; pure, shared by the phone and desktop editors (`docs/dev/redesign.md` "Getting around") |
| `js/budget/character-dining-model.js`, `character-dining-render.js`, `css/character-dining.css` | Character faces on the Dining cards, plus the AP discount badge and dining-plan credit warnings (`docs/dev/redesign.md` "Character dining faces") |
| `js/budget/dining-filter-model.js`, `dining-filter-render.js` | Add a meal's Filters, phone + desktop |
| `js/budget/receipt-model.js`, `receipt-scan.js` | Scan a receipt: text -> total, camera + Drive OCR |
| `js/app/app-state.js` | `getAppState` / `blankAppState` / `applyAppState` (a table of one small apply function per state section) |
| `js/app/app-init.js` | Initial dates and first render |
| `js/planner/api.js` | Disney API fetches + special-events JSON (raw.githubusercontent `data` branch) |
| `js/sheets/sheets-*.js` | Sheets: pure model (`STATE_VERSION` + `migrateState`), OAuth, Save/Load/Rename, the hidden trip list, switching (`docs/dev/sheets.md`) |
| `js/sheets/trips-model.js`, `trips-render.js`, `trips-ui.js`, `new-trip.js` | Trips and account UI: phone Trips tab and Save bar, desktop trip switcher / save pill / avatar menu, New Trip sheet, Rename; calls the Sheets flows, owns no Google logic (`docs/dev/redesign.md` "Trips and account") |
| `scraper/events/scrape-events.py` | mousesavers.com special-event scraper: HTML/date parsing, one `scrape_*` step per event kind, `main` |
| `scraper/events/scrape_events_data.py` | Scraper's static tables (`PER_DATE_EVENTS`, `DATE_RANGE_EVENTS`, `LINEUP_EVENTS`, `SINGLE_DATE_EVENTS`, `FIXED_EVENTS`, `IGNORED_HEADINGS`, `MONTH_NUMS`); add events here |
| `scraper/events/scrape_events_report.py` | Scraper's `prune_past`, `diff_events`, `build_report` (the change report) |
| `scraper/dining/publish_dining.py`, `scraper/publish-data.sh`, `.github/workflows/scrape-dining.yml` | Publishing dining data: `--out` guardrails, dates against the last published file, review report; the shared one-file `data`-branch commit (`docs/dev/dining-menu-api.md` "Publishing") |
| `scraper/dining/find_new_restaurants.py` | Restaurants Disney has that we lack; `--add` appends them (`docs/dev/dining-menu-api.md`) |
| `scraper/dining/check_dining_urls.py` | Checks the menu links in `data/dining-data.json` against Disney's menu API (`docs/dev/dining-menu-api.md` "Running the checks"). `python3 scraper/dining/check_dining_urls.py`; exits 1 on broken/guess/error |
| `scraper/dining/check_dining_data.py`, `disney_menu.py`, `disney_details.py`, `character_names.json` | Compares `data/dining-data.json` with Disney's menu API and restaurant details endpoint (read by `disney_menu.py` / `disney_details.py`), by `disneyId` (which fields: the note's "What we can update" table; name/location/cuisine/type follow Disney via each restaurant's `disney` block). `--apply` writes and stamps `lastUpdated`; `--url <name>` prints raw-response links. Curated character lineups are flagged, never written (`docs/dev/dining-menu-api.md`) |
| `js/planner/planner-data.js` | Pure themeparks.wiki schedule-response processing (`processParkSchedules`), Node-testable; loaded before `api.js` |
| `js/planner/agenda-model.js`, `phone-render.js`, `phone.js` | Phone agenda: model, HTML strings, DOM side |
| `js/planner/itinerary*.js` | Itinerary, `ll-times-*.js` return times, `leave-by-model.js`: model, HTML, DOM (`docs/dev/redesign.md`) |
| `js/planner/desk-model.js`, `desk-render.js`, `desk.js` | Desktop Layout 2: model, HTML strings, DOM side |
| `js/planner/price-model.js`, `price-render.js`, `price-compare.js`, `dialog-focus.js` | Price by day: model, HTML strings, dialog DOM side, shared Tab trap |
| `js/planner/key-dates-model.js`, `key-dates-render.js`, `key-dates.js` | Key booking dates (dining / LL windows from the hotels): rules table, HTML, DOM (`docs/dev/redesign.md`) |
| `js/planner/settings-controller.js`, `desk-settings.js`, `settings-model.js`, `phone-settings.js` | Settings (phone sheet, desktop panel), theme picker |
| `js/planner/feedback-model.js`, `phone-load.js`, `phone-unsaved.js` | Phone loading/error/unsaved states |
| `js/sheets/trip-sort.js` | Pure trip-tab naming/dating, default-tab choice and year-grouped dropdown ordering (Node-testable) |
| `data/dining-data.json` | Dining dropdown data, fetched by `app-core.js`; `"closed": true` keeps a restaurant for saved reservations but hides it from the pickers and search (`pbPickableRestaurants`, `filteredDiningData`) and the link checker |
| `icons/characters/`, `tests/character-icons.test.js` | Character faces (128px Emoji Blitz heads) for `characterDining.characters[].emoji`; the test fails on a missing or unused file. The full 622-image set in `assets/emoji-blitz/` stays out of git (`.git/info/exclude`) |
| `docs/MOUSETOOLS.md` | Reference for the MouseTools Python library (future use) |
| `css/theme.css`, `js/app/theme.js`, `tests/theme.test.js` | Themes: `--c-*` colour roles, `THEMES`, `resolveTheme`, `setTheme` |
| `css/logo.css`, `fonts/waltograph.otf`, `tests/logo.test.js` | App logo: the inline `#app-logo-mark` symbol in `index.html` takes theme colours; desktop top bar before the trip name, phone summary card inside the trip pill (`docs/dev/redesign.md` "Logo") |
| `css/*.css` | All styling, linked in `index.html` in cascade order (`theme` first); per-file list in `docs/dev/redesign.md` |
| `pyproject.toml`, `eslint.config.mjs` | Ruff and ESLint config (tool settings only) |
| `tests/stylesheets.test.js` | Every tracked `css/*.css` is linked exactly once in `index.html`; every linked stylesheet exists |
| `tests/file-length.test.js` | 600-line source-file cap (the allowlist is empty) |
| `css/startup.css`, `tests/startup-loading.test.js` | "Opening your trip" screen on page load: the head script in `index.html` shows it when a workbook is remembered (15 s timeout), `endStartupLoading` (`sheets-auth.js`) hides it (`docs/dev/redesign.md` step 4c) |
| `manifest.webmanifest`, `scripts/build-app-icons.js`, `tests/app-icon.test.js` | Home-screen name and icon: the head tags in `index.html` (the viewport's `maximum-scale=1.0` stops tap-to-zoom on inputs everywhere); the PNGs in `icons/` are rendered from `icons/icon-512.svg` by the script (rerun it after changing the SVG) |
| `scripts/screenshot*.js`, `scripts/phone-common.js` | Playwright UI-state screenshots and `--dump` (`docs/dev/screenshot-harness.md`) |
| `.github/workflows/checks.yml` | CI: `npm ci`, `npm test`, `npm run lint` on PRs and pushes to `main` |
| `ROADMAP.md` | What's planned (next / later / ideas / done); linked from the desktop avatar menu and the phone Trips tab (GitHub `main` copy). Update it when a roadmap item ships or is decided |
| `docs/CODE-HEALTH-PLAN.md` | The lint/structure plan, baseline and phase 2 work list |

## Gotchas

- The `js/app/`, `js/budget/` and `js/planner/calendar.js` files are classic scripts sharing globals, loaded in the order listed in `index.html` (constants, core, budget-costs, budget, feedback-model, calendar, agenda-model, phone-render, key-dates-model/-render, key-dates, settings-model, phone-load, itinerary-model/-render, itinerary, phone, desk-model, desk-render, desk, phone-budget-model, phone-budget-render, dining-plan-model/-render, character-dining-model/-render, dining-filter-model/-render, receipt-model/-scan, phone-budget, swipe-model/-delete, budget-setters, budget-events, app-state, app-init; theme, settings-controller, phone-settings, desk-settings and phone-unsaved load later). Their top-level statements run at load in that order; a new top-level statement must only use names from files before it (or from `api.js`). Cross-file names are declared per file in `eslint.config.mjs`. All local scripts (including `js/sheets/`) share one global scope: a top-level `const`/`let`/`class` reusing another script's top-level name stops that whole file from loading (Node tests can't see it; `tests/script-globals.test.js` checks), so give file-local helpers a file prefix.
- The app fetches `events-data.json` from the `data` branch on raw.githubusercontent.com — local scraper output is NOT picked up until the workflow (or a manual push) updates that branch.
- Dining data: the live site loads the published `data`-branch `dining-data.json` (falls back to the repo copy); `localhost`/`file://` loads the repo's `data/dining-data.json` first. Edit the repo copy (the curated source); the workflow never writes it, and a repo edit reaches the live site at the next dining run. Never force-push the `data` branch: it holds both files.
- Tests: `npm test` (Node tests for the pure `*-model.js` / `*-render.js` / `planner-data.js` / `budget-costs.js` / `trip-sort.js` files + Python unittests for the scraper); the scrape and deploy workflows run them. Front-end changes: open `index.html` and check the browser console; the `blank-trip`, `state-roundtrip`, `sheets:load-missing-keys`, `stale-load` and `trips:*` screenshot states assert behaviour (`docs/dev/screenshot-harness.md`). Scraper changes: also run it against the live page and diff the JSON (macOS python.org builds can fail SSL verification locally — fetch via curl and patch `fetch_html`).
- The scraper takes each section's year from the page text (`section_year`), not from today's date; it exits non-zero if fewer than `MIN_EVENTS` events are found, so the workflow fails (and the `data` branch keeps the last good file) when the page layout changes.
- Stylesheets are separate `<link>`s in `index.html` in cascade order. A new CSS file needs a `<link>` (`tests/stylesheets.test.js` checks), and moving rules between files can change the cascade; the `@import` for Inter must stay first in `css/base.css`.
- `.gitignore` ignores `*.png` (exceptions: `icons/characters/*.png`, `icons/ll-*.png`): a new PNG icon needs its own `!` line (or `git add -f`), or it works locally and is missing on the live site; `tests/icon-files.test.js` checks every `icons/…` path the app uses is tracked.
- `config.js` must never be committed; only `config.example.js` is tracked.

## Lint and structure checks

`npm install` once, then `npm run lint` (ESLint, `ruff check`, `ruff format --check`; ruff runs via `uvx ruff@0.17.5`, so `uv` must be installed) and `npm test`; `npm run coverage` runs both suites with coverage (writes gitignored `lcov.info`, `coverage.xml`); CI (`checks.yml`) runs it plus `npm run lint` and uploads to Codecov. Ruff formats Python with single quotes at 140 columns; JS has no formatter. Complexity > 10, > 50 statements, > 7 params, JS nesting > 4 and Python > 12 branches fail the lint. Existing offenders carry an inline `# noqa: C901` / `// eslint-disable-next-line complexity`; **remove a function's suppression when you touch it and fix it; never add a structural suppression to new code**. Plain `<script>` globals shared across files (e.g. `markDirty`, `getAppState`) are declared in `eslint.config.mjs`; add a name there when a new cross-file global appears. Source files (`.js`, `.py`, `.css`, not `tests/`) are capped at 600 lines; `tests/file-length.test.js` has an empty allowlist and it must stay empty (split a file instead of adding it). Plan and baseline: `docs/CODE-HEALTH-PLAN.md`.

## Front-end verification

Read `docs/dev/screenshot-harness.md` before a visual check or dump. Local server on port 8765 (`python3 -m http.server 8765`; Google OAuth is registered to that origin). `node scripts/screenshot.js <state> [outfile]`; `--dump <dir>` before and after a no-visual-change edit, then `diff -r`.
