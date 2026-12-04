# Code health: plan

Status: phase 1 (guardrails) merged; phase 2 (2a-2e) merged, plus the stale-load fix (#11). Follow-up: `deterministic-dump` makes `--dump` byte-identical run to run (see below) and removes the last JS `complexity` suppression.

The tests check behavior (Node tests for `trip-sort.js`, unittests for the scraper), but
nothing checks shape: no linter, no complexity limit, no file-size limit. So `app.js`
reached 1,421 lines and `applyAppState` a cyclomatic complexity of 62. This plan adds the
checks first, with today's offenders recorded as a baseline (a "ratchet": nothing new may
get worse, and each fix removes its baseline entry), then works the baseline down one PR
at a time. It follows the same plan in Peloton-LED (`docs/CODE-HEALTH-PLAN.md`), adapted
to a no-build, plain-`<script>` front end.

Built to be run by Sonnet agents, one PR each, with a lead session (Opus) that starts
them, reviews each diff, reruns the checks and opens the PRs.

## Measured baseline (2026-12-02, ruff 0.17.5 `--isolated`, ESLint 9.39.1)

| Check | Hits |
|---|---|
| Python `C901` / `PLR0912` / `PLR0915` | 1 / 1 / 1, all `scrape` in `scrape-events.py` (complexity 38, 35 branches, 103 statements) |
| Python `E`, `F`, `W`, `B` without `E501`, `B905` | 7 (`E701` x3, `E731`, `E402` x4 in the test's `sys.path` setup) |
| Python `ruff format --check` | 2 of 2 files would change |
| JS `complexity` > 10 | 17 |
| JS `max-statements` > 50 | 2 (`recalcTotals` 54, `applyAppState` 99) |
| JS `max-depth` > 4 | 1 (`app.js:1200`) |
| JS `max-params` > 7 | 0 |
| Source files over 600 lines | `style.css` 2512, `app.js` 1421, `sheets.js` 952, `scrape-events.py` 681 |

### After phase 1 (suppressions in the code; each fix removes one)

| Rule | Suppressions |
|---|---|
| Python `C901` / `PLR0912` / `PLR0915` | 1 / 1 / 1, one `# noqa` on `scrape` |
| Python `PLR0913` (max-args) | 0 |
| JS `complexity` | 16 (`api.js` 1, `app.js` 7, `sheets.js` 7, `scripts/screenshot.js` 1; the dead `noteText` removed from the hotels arrow in `app.js` took it under 10, so 16 not 17) |
| JS `max-statements` | 2 (`recalcTotals`, `applyAppState`) |
| JS `max-depth` | 1 (`app.js`) |
| JS `max-params` | 0 |
| Files over 600 lines (allowlist in `tests/file-length.test.js`) | `style.css` 2512, `app.js` 1423, `sheets.js` 959, `scrape-events.py` 827 (grew from 681 because `ruff format` expands the one-line dict tables) |

Worst functions: `applyAppState` (app.js, 62), the response-processing arrow in
`loadPlannerData` (api.js, 38), `scrape` (scrape-events.py, 38), `recalcTotals`
(app.js, 30), the arrows at app.js:926 (28), :344 in `renderDining` (26) and :862 (22),
`createNewTab` (sheets.js, 22), `initSheetsUI` (sheets.js, 21), `renameCurrentTab`
(sheets.js, 18).

## Decisions made

- **Ratchet with inline suppressions, not per-file ignores.** Python: `# noqa: C901`
  (etc.), with `RUF100` failing on an unused one. JS: `// eslint-disable-next-line
  complexity` (etc.), with `linterOptions.reportUnusedDisableDirectives = "error"`
  failing on an unused one. The debt is visible where it lives and can only shrink.
- **Thresholds, the same in both languages:** complexity 10, 12 branches (Python only),
  50 statements, 7 arguments, and for JS nesting depth 4.
- **Python gets the full set in phase 1:** `E501` at 140, `I`, `UP` and `ruff format`
  with `quote-style = "single"`. There are two Python files and no open branches, so
  nothing conflicts; the format commit goes in `.git-blame-ignore-revs`.
- **No JS formatter.** `app.js` aligns its constant tables by column, which Prettier
  would undo, and it would rewrite most of the front end. See "Later, Joel's call".
- **ESLint is a dev dependency only,** like Playwright. The app still has no build step,
  and nothing it serves changes.
- **Max file length 600 lines for `.js`, `.py` and `.css` source, tests exempt.**
  Enforced by a Node test with an allowlist that holds today's offenders at their
  current length (a file may shrink but not grow).
- **Codecov is informational until phase 2.** CI uploads JS (`lcov.info`, flag `js`) and Python
  (`coverage.xml`, flag `python`) coverage, but `codecov.yml` sets project and patch statuses to
  `informational`, because `app.js`, `sheets.js` and `api.js` have no tests yet and a gate would block
  every PR. Revisit once phase 2 adds tests.
- **No import-layer contracts.** The front end is plain globals across `<script>` tags,
  so there are no imports to check. Script order in `index.html` is the dependency
  order; a split must keep each name defined before its first top-level use.

## Rules for every agent

Paste this block into every brief.

- Read `CLAUDE.md`, the README section for the area you touch, and this plan before
  changing anything.
- Work in your own git worktree on the branch named in your brief, cut from
  `origin/main`. Commit there; do not push, open a PR, or touch other branches.
- **No behavior change** unless the brief says so. Refactors move and split code; they
  don't fix or improve it on the way. If you find a bug, note it in your report and
  leave it.
- Never commit `config.js`, `events-data.json`, `node_modules/`, screenshots, or any
  saved third-party page or API response (keep those in your scratch directory). Never
  `git add -A` or `git commit -a`; add files by name.
- Before reporting done, all of these must pass, and you paste their output in your
  report:
  ```bash
  npm test
  npm run lint          # once phase 1 has merged
  ```
  Never weaken, skip or delete a test to make it pass. If a check fails and you can't
  fix it, stop and report it; don't describe it as pre-existing.
- **The page must render identically.** Any PR touching `app.js`, `api.js`, `sheets.js`,
  `index.html` or `style.css` runs `node scripts/screenshot.js --dump <dir>` (added in
  phase 1: every state's screenshot plus the HTML of the planner, budget and events
  areas) before and after, with the local server on port 8765, and the dumps must match
  byte for byte (`diff -r`). Serve a fixed events file (`EVENTS_JSON=...`) so the data
  branch can't change under you. If a state needs network data that varies, say so and
  compare what you can.
- Update in the same commit: the README section for the area, the `CLAUDE.md` file map
  if a file moves or a new one appears (and `index.html`'s script tags), and this plan's
  status line for your step.
- Your report has: the branch, a one-paragraph summary, files changed, the check
  output, anything you noticed but didn't change, and a draft PR description.

## Lead's checklist (per agent PR)

1. Read the whole diff. For a refactor, confirm it moves code and nothing else.
2. Rerun `npm test`, `npm run lint` and the dump comparison yourself.
3. Push and open the PR into `main` only when Joel says so. Merging to `main` deploys.
4. After merging, remove the agent's worktree and branch.

## Phase 1: guardrails (one agent, must merge first)

Branch `code-health-guardrails`.

> 1. `pyproject.toml`, tool config only: `[tool.ruff]` `target-version = "py311"`,
>    `line-length = 140`, `extend-exclude` for `node_modules`. `[tool.ruff.lint]`
>    `select = ["E", "F", "W", "B", "I", "UP", "C901", "PLR0912", "PLR0913",
>    "PLR0915", "RUF100"]`, `ignore = ["B905"]`; `max-complexity = 10`, `max-args = 7`;
>    `[tool.ruff.format] quote-style = "single"`. Comment each choice with a pointer to
>    this plan. Fix the non-structural hits without changing behavior (the test's
>    `E402`s come from its `sys.path` setup: `noqa` them with a reason if there's no
>    clean fix). `ruff check --add-noqa` for the structural rules only.
> 2. `ruff format` and `ruff check --fix` in their own commit, then add that commit's
>    hash to `.git-blame-ignore-revs` in a following commit.
> 3. `eslint.config.mjs` (flat config) with `@eslint/js` recommended, browser globals
>    for the app files and Node globals for `scripts/` and `tests/`, the cross-file
>    globals the scripts share (declared, not turned off), `sourceType: "script"` for the
>    app files, and `complexity: 10`, `max-statements: 50`, `max-params: 7`,
>    `max-depth: 4`, `reportUnusedDisableDirectives: "error"`. Fix non-structural hits
>    (unused variables that really are unused, etc.) without behavior change; a function
>    only called from an `onclick` in `index.html` is used, so declare or exempt it, don't
>    delete it. Add `// eslint-disable-next-line <rule>` for each structural hit. Pin
>    `eslint` and `@eslint/js` and `globals` exactly in `devDependencies`.
> 4. `package.json` scripts: `lint` runs `eslint .` and `ruff check .` and
>    `ruff format --check .` (ruff via `uvx ruff@0.17.5` or `pipx`, whichever CI and a
>    Mac both have; say which and why). Keep `npm test` as is plus the new test.
> 5. `tests/file-length.test.js` (Node test runner): every tracked `.js`, `.py`, `.css`
>    file outside `tests/` is at most 600 lines, except an allowlist `{path: max}` at
>    today's lengths; it also fails when an allowlisted file is shorter than its cap,
>    telling you to lower it. Use `git ls-files`, independent of the working directory.
> 6. `scripts/screenshot.js --dump <dir>`: run every state, save each screenshot and
>    the `outerHTML` of the planner grid, budget panel and events rows to `<dir>`, so
>    refactors can `diff -r` two dumps. Keep the existing usage working. Document it in
>    `CLAUDE.md`'s Front-end verification section.
> 7. CI: `.github/workflows/checks.yml` on `pull_request` and `push` to `main`, Python
>    3.11 and Node from the existing workflows, `npm ci`, `npm test`, `npm run lint`.
>    Pin `ubuntu-24.04` and the same action versions the other workflows use.
> 8. Docs: a "Lint and structure checks" paragraph in `CLAUDE.md` (the commands, the
>    ratchet rule "remove a function's suppression when you touch it; never add a
>    structural suppression to new code", the 600-line rule). Add this plan at
>    `docs/CODE-HEALTH-PLAN.md`, with the baseline row "after phase 1" holding the
>    suppression counts per rule, and the status line updated.

## Phase 2: work the baseline down (after phase 1 merges, at most three at once)

Every item ends with its target functions' suppressions removed, its files under 600
lines or the cap lowered to the new length, and the dump comparison identical.

**2a. `scrape` in `scrape-events.py`** (complexity 38, 103 statements; file 681 lines;
branch `split-scrape`)
> First pin today's output: save the live page once to your scratch directory (curl;
> don't commit it), run the scraper against it before and after, and diff the JSON. Add
> unit tests for any branch `tests/test_scrape_events.py` doesn't cover. Then break
> `scrape` into named steps (find sections, parse a section, parse an event, finish) and
> move helpers so the file is under 600 lines if that's natural. Update the README's
> scraper section and the `MIN_EVENTS` / `section_year` notes if they move.

*Done (branch `split-scrape`):* `scrape` is now a short driver over `scrape_per_date`, `scrape_date_range`,
`scrape_single_date`, `scrape_fixed` and `scrape_lineup` (an `EventIndex` collects `byDate` and the event
list), with its `noqa` removed. The event tables moved to `scrape_events_data.py` and `prune_past` / the
change report to `scrape_events_report.py`, so `scrape-events.py` is 568 lines and left the file-length
allowlist. Before the split, `tests/test_scrape_events.py` gained `Scrape` tests covering every branch of
`scrape` (`scrape-events.py` coverage 53% to 87%; the two new modules are at 100%). Output against a saved copy of the live page, JSON, report
and stderr, is identical before and after (apart from `scrapedAt`). `MIN_EVENTS` and `section_year` did not move.

**2b. `loadPlannerData`'s processing in `api.js`** (complexity 38; branch
`planner-data-module`)
> Extract the response-to-map processing into a pure, Node-testable module the way
> `trip-sort.js` is (works as a browser global and under `require`). Before changing it,
> write tests against small hand-made response fixtures covering each branch (park hours,
> Lightning Lane prices, special events, missing fields), recording today's output. Add
> the script tag before `api.js`.

*Done (branch `planner-data-module`):* the processing moved byte-for-byte into
`planner-data.js` (`processParkSchedules`), 10 tests in `tests/planner-data.test.js` written
against that verbatim move, then split into named helpers (all under complexity 10) and the
`complexity` suppression in `api.js` removed (JS suppressions 16 to 15). Tests pass unchanged.

**2c. Split `app.js` into files** (1,421 lines; branch `split-app-js`)
> Pure move, by area: resort/ship/transport constants, dining, budget, calendar/planner,
> app state. Each file under 600 lines, loaded in an order where every name exists
> before its first top-level use. No function bodies change. Then lower or remove the
> allowlist cap.
>
> **Done (branch `split-app-js`):** `app.js` is now seven files, cut at section boundaries in
> original order so `cat` of them in script-tag order equals the old file apart from six blank
> separator lines: `app-constants.js` 66, `app-core.js` 130, `budget.js` 344, `calendar.js` 256,
> `budget-events.js` 432, `app-state.js` 177, `app-init.js` 12. The allowlist entry is gone.
> For 2d, the old `app.js` functions now live in `budget.js` (`recalcTotals`, `renderDining`),
> `app-state.js` (`applyAppState`) and `budget-events.js` (the listener arrows).

**2d. `app.js` complexity** (after 2c merges; branch `app-complexity`)
> `applyAppState` (62): one function per state section, dispatched from a table.
> `recalcTotals` (30): one function per cost line. The `renderDining` and planner
> arrows: named helpers. Add a Node test for any part that becomes pure. Dump identical,
> including a state loaded from a saved-trip fixture through `applyAppState`.
> Check whether back-to-back applyAppState calls let a stale async planner load overwrite the newer trip's planner and budget totals (seen in the blank-trip dump, 2026-12-02); if so, report it as a bug, don't fix it in the refactor.
>
> **Done (branch `app-complexity`):** all eight app-file suppressions are gone (JS `complexity` 15 to 8 here, and to 1 with 2e's
> `sheets.js` work: only `blank-trip` in `scripts/screenshot.js` remains; `max-statements` 2 to 0; `max-depth` 1 to 0). `applyAppState` is a loop over the
> `APP_STATE_SECTIONS` table (one small apply function per section, original order kept). `recalcTotals` now calls `computeCosts`
> in a new pure file `budget-costs.js` (one function per cost line, plus `nightsBetween`, `overlappingHotelIds`,
> `hotelEffectiveRate`, `diningMealPrice`, `diningSubtotal`, moved from `budget.js`), covered by `tests/budget-costs.test.js`; `budget.js`
> only renders. `renderDining` builds a row from `dining*Field` helpers, the hotel/dining/planner listeners call named handlers, and
> `hotelTierOnDate` uses `hotelCoversDate`/`highestTier`. `scripts/screenshot.js` gained `trip-state`, `trip-state:pass`,
> `budget-interactions` (scripted input on the listeners) and the `state-roundtrip` assertion, and the dump now also writes `.cost.html`
> and `.fields.html`; every state's dump is identical before and after, and identical to `origin/main`. The stale-load race was real
> (`load()` had no staleness check); it was reported, not fixed here, and is now fixed in branch `stale-load-race`: `load()` takes a
> `loadSeq` number and drops a result (render, status and error) that is no longer the latest, pinned by the `stale-load` assertion state.

**2e. `sheets.js`** (952 lines; `createNewTab` 22, `initSheetsUI` 21,
`renameCurrentTab` 18, four more at 12–13; branch `split-sheets`)
> First add a screenshot state that stubs `gapi`/`google` with a fake spreadsheet, so
> save, load, rename, delete and new-tab flows can be compared before and after. Then
> split auth from tab management (under 600 lines each) and break the long functions
> into steps.
>
> **Done (branch `split-sheets`):** `scripts/sheets-fake-page.js` and `scripts/sheets-fake.js` add 41
> `sheets:*` dump states (sign-in, silent reconnect, save, load, switch with the unsaved banner, rename,
> delete, new trip, and their error and collision paths) against an in-memory `gapi`/GIS; each dumps the sheets
> DOM and `<state>.calls.json` (every Google call in order, the spreadsheet's final contents). `sheets.js`
> is now `sheets-model.js` 48, `sheets-auth.js` 261, `sheets-data.js` 217, `sheets-trips.js` 374 and
> `sheets-ui.js` 126, and left the file-length allowlist. The pure parts have Node tests
> (`tests/sheets-model.test.js`; `tripTabName`, `newTripFormName` and `chooseDefaultTab` in `trip-sort.js`).
> `createNewTab`, `initSheetsUI`, `renameCurrentTab`, `populateSheetDropdown`, `saveToSheet`,
> `loadFromSheet` and `deleteCurrentTab` are broken into named steps and all seven `complexity`
> suppressions in `sheets.js` are gone (none left in the `sheets-*.js` files; the 7 are removed from the JS `complexity` count, leaving the app files and `scripts/screenshot.js`). The dumps, including the call
> logs, are identical before and after.

**2f. Deterministic `--dump`** (branch `deterministic-dump`)
> **Done:** three full dumps of the same code and the same `EVENTS_JSON` are byte-identical, screenshots included. All causes were in
> the harness, none in the app: (1) the planner loaded live themeparks.wiki hours and Lightning Lane prices, which change between
> runs (`events-dec` differed on this alone); (2) `python3 -m http.server` (listen backlog 5) resets about 1 in 13 page loads while
> Chromium fetches the ~20 scripts, so a page sometimes came up missing a script: no initial dates, no sheets wiring, a stuck
> `#google-auth-btn`, the "× 1 traveler × 7 days" note missing, and the planner empty after `applyAppState` in `blank-trip` and
> `state-roundtrip` (measured: 6 of 80 bare loads failed with `ERR_CONNECTION_RESET`); (3) capture waited fixed sleeps (500 ms, 300 ms)
> instead of for the dining data, events JSON, Inter font weights and the planner load a state starts (`applyAppState` starts one that
> nothing awaited); (4) animations and transitions could be mid-flight; (5) text anti-aliasing in the budget panel differed by a few colour
> levels depending on which pages the same Chromium process had already rendered (a one-state dump was stable 12 of 12 times; a
> four-state dump gave two renderings of `budget.png`); (6) Google's real scripts loaded from the network.
> Now `scripts/screenshot.js` answers the schedule API from `scheduleFixture` and stubs Google's scripts; reopens a page whose
> own-origin request failed (up to 5 times); waits for `diningData`, `specialEventsReady`, the five Inter weights (and `gapiReady`/`gisReady`
> for `sheets:*`) on open and for the `Loading` status to clear after each state; injects CSS that disables animations and transitions;
> launches a fresh Chromium per state (retries too) with flags that pin text rendering (no hinting, LCD text, subpixel glyph positioning, Skia runtime opts or partial raster; the fix for 5); and writes a screenshot only once two consecutive captures are identical.
> `blank-trip` and `state-roundtrip` left `DUMP_RESULT_ONLY` and dump the page like any state; only `stale-load` stays result-only. The
> `blank-trip` check is a table (`BLANK_TRIP_EXPECTED`), which removes the last JS `complexity` suppression (JS `complexity` 1 to 0;
> none left anywhere). The planner content now comes from the fixture, so a dump differs from one taken before this change; app
> output is unchanged.

Start with 2a, 2b and 2c. 2d after 2c; 2e any time a slot is free.

## Later, Joel's call

- **`style.css`** (2,512 lines): done. Split byte-for-byte into `css/base.css` (170),
  `budget.css` (207), `hotel.css` (582), `planner.css` (522), `cost-bar.css` (218),
  `sheets.css` (255), `trips.css` (289), `dining.css` (187) and `signin.css` (82), linked in
  that order from `index.html`; the file-length allowlist is now empty and
  `tests/stylesheets.test.js` guards the links.
- **A JS formatter** (Prettier or `eslint-stylistic`), which would undo the aligned
  constant tables.
- **Type checking:** `// @ts-check` plus a `jsconfig.json`, checked with `tsc --noEmit`
  in CI, starting with `trip-sort.js` and the 2b module.
- **Move files into folders:** done (branch `move-into-folders`, `git mv` only). The JS moved to
  `js/app/`, `js/budget/`, `js/planner/` and `js/sheets/`, the scraper to `scraper/`,
  `dining-data.json` to `data/` and `MOUSETOOLS.md` to `docs/`; `index.html`, `config.js`,
  `css/` and `icons/` stayed. The scraper still runs from the repo root and writes
  `events-data.json` there, so the workflows only changed the scrape command. The
  `--dump` output is identical before and after.
