# Redesign notes

Read before changing the redesign UI. The redesign is built on the `develop` branch (see the Deploy line in `CLAUDE.md`).

## Themes

- Three light themes, user-selectable and saved per device in localStorage key `theme`:
  `castle` = Castle Morning (default), `main-street` = Main Street, `park-day` = Park Day.
- `css/theme.css` defines the colour roles as custom properties under `:root, [data-theme="castle"]`,
  `[data-theme="main-street"]` and `[data-theme="park-day"]`. It is linked first in `index.html`, before `css/base.css`.
- Roles (all 16 in every theme, named `--c-<role>` in kebab-case): `bg`, `surface`, `raised`, `border`, `ink`, `muted`,
  `primary`, `on-primary`, `accent`, `accent-soft`, `good`, `good-soft`, `head`, `head-ink`, `sel`, `countdown`.
  Values are copied from the design canvas palettes. The Park Day palette had no `countdown`; `#fbd38d` is the
  design canvas's own fallback for light themes.
- **The old CSS is not tokenized** (it has hundreds of hardcoded colours and stays as is). **New redesign CSS must use
  only `var(--c-…)` colours**, no hex/rgb literals.
- Adding a role means adding it to all three themes (`tests/theme.test.js` checks the role sets match).
  Adding a theme means: a `[data-theme="..."]` block, an entry in `THEMES` (`js/app/theme.js`) and the same name in the
  head script's list in `index.html`.

## Applying a theme

- A tiny inline `<script>` in `index.html`'s `<head>` (before the stylesheets) reads localStorage `theme` in a try/catch
  and sets `document.documentElement.dataset.theme`; a missing or unknown value becomes `castle`. It is inline so the
  theme is set before first paint without a blocking request. Its theme list is a copy of `THEMES` in `js/app/theme.js`;
  `tests/theme.test.js` fails if they drift.
- `js/app/theme.js` (classic script, also `require`-able) exports `THEMES`, `DEFAULT_THEME`, `resolveTheme(value)` and
  `setTheme(name)` (applies the attribute and saves to localStorage; storage failures are logged, the theme still applies).
  The theme picker UI (in the Trips tab / account menu) calls `setTheme`.

## Contrast

`tests/theme.test.js` checks WCAG contrast per theme: 4.5:1 for text pairs (ink on bg/surface/raised/sel, muted on
surface/bg, on-primary on primary, head-ink and countdown on head, good on good-soft/surface, accent on
accent-soft/surface) and 3:1 for primary on surface. Failures are listed in the test's `EXCEPTIONS` with a reason; do not
change palette values just to pass without the owner's say.

## Phone layout (step 4a)

Applies below **1000px** viewport width (tablet uses it too); at 1000px and wider the desktop page is unchanged. Every phone
rule sits inside `@media (max-width: 999px)` (the phone elements are `display: none` outside it), and the phone markup has **no
ids**, so the desktop `--dump` (`.fields.html` lists every id) stays identical.

**Files**
- `index.html`: static `.phone-summary` (summary card), `.phone-agenda` (`<main>`) and `.phone-tabs` (`<nav>` of buttons with
  `aria-current="page"`); `<body data-phone-tab="plan|budget|trips">` is the current tab.
- `css/phone.css` (shell: tab visibility, summary card, tab bar) and `css/phone-agenda.css` (agenda). Role colours only; each
  park dot is a role colour (`data-park` slug: mk primary, epcot good, hs accent, ak head).
- `js/planner/agenda-model.js` (pure): `buildAgenda(data, ctx)`, `countdownInfo`, `formatTripRange`. `js/planner/phone-render.js`
  (pure): `agendaHtml`, empty states, `escHtml`. `js/planner/phone.js`: DOM side. Tests: `tests/agenda-model.test.js`,
  `tests/phone-render.test.js`. Load order: after `calendar.js`, before `budget-events.js`.

**Data in**: `renderPlanner(data)` (and its empty path) calls `renderPhoneAgenda(data)` right after setting `lastPlannerData`, so
the grid and the agenda always come from the same `load()` result (the `loadSeq` stale guard applies to both). `load()` marks the
agenda busy (dimmed) until the render lands. `recalcTotals()` calls `renderPhoneSummary(costs)`, so the summary total is the cost
bar's total. A day's "LL $" uses `llspCost` / `llmpCost` from `budget-costs.js` on that day's slice of the pick maps.

**Picks out**: the stepper (Single Pass riders) and the Multi Pass box call `setLlspRiders(key, n)` / `setLlmpIncluded(key, date,
on)` in `budget-events.js`, the same functions the desktop grid's `change` handlers now use (update the map, `recalcTotals`,
`markDirty`; ticking a Multi Pass clears the others that day). Keys are the shared ones (`ride|date`, `park|date`). After a
pick the phone calls `renderPlanner(lastPlannerData)`, which rebuilds both the grid and the agenda from the maps; crossing the
breakpoint does the same, so neither layout shows stale picks. Focus is restored to the control that was used.

**Tabs**: Plan = summary + agenda. Budget = `openBudgetPanel()` (the existing panel, full width above the page, below the tab bar;
its close button / Escape go back to Plan). Trips = the existing header, trip name, date controls and Sheets bar, shown by CSS.
The Budget and Trips screens keep the old dark styling until steps 7 and 4b restyle them, so only Plan gets the light page.

**Agenda rules**: each day has the featured paid event (first `requiresTicket` event of the day) as a card, other ticketed events
as rows, park-specific free events in that park's sub-line, and non-park free events (holidays) as note rows. A park row expands
to its picks when it has any, or is the trip's first park with LL data, until the user toggles it.

**Hooks for later steps**: the price chip is plain text (step 6 makes it open the price-by-day sheet); the featured card has no
"Add to budget" button (step 10); `.ps-slot[data-slot="save-state"]` is the saved/unsaved indicator (step 4c); the summary
trip button goes to the Trips tab (step 4b turns it into the settings sheet); `setPhoneAgendaBusy` is the loading hook.

**Harness**: `scripts/screenshot-phone.js` states, run with `@phone`: `plan`, `plan:scrolled`, `plan:pick` (asserts a phone pick
reaches `getAppState()`, `markDirty`, the totals and the grid), `tab:budget`, `tab:trips`. `VIEWPORT_ONLY=1` captures just the
viewport (a full-page capture puts the fixed tab bar mid-page).
