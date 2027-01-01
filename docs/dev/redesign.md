# Redesign notes

Read before changing the redesign UI. The redesign shipped to `main`, which is what deploys (see the Deploy line in `CLAUDE.md`).

## Themes

- Three light themes, user-selectable and saved per device in localStorage key `theme`:
  `castle` = Castle Morning (default), `main-street` = Main Street, `park-day` = Park Day.
- `css/theme.css` defines the colour roles as custom properties under `:root, [data-theme="castle"]`,
  `[data-theme="main-street"]` and `[data-theme="park-day"]`. It is linked first in `index.html`, before `css/base.css`.
- Roles (all 17 in every theme, named `--c-<role>` in kebab-case): `bg`, `surface`, `raised`, `border`, `ink`, `muted`,
  `primary`, `on-primary`, `accent`, `accent-soft`, `good`, `good-soft`, `head`, `head-ink`, `sel`, `countdown`, `head-btn` (desktop header button fill: see-through
  head-ink on castle and main-street, solid `#1a5354` on park-day).
  Values are copied from the design canvas palettes. The Park Day palette had no `countdown`; `#fbd38d` (the
  design canvas's fallback for light themes) was chosen by the owner.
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
  The theme picker (phone: Trips tab, see "Settings sheet and theme picker (step 4b)") calls `setTheme`. The desktop one is the Theme submenu of the account (avatar) menu (step 14; it was the top bar's Theme menu in step 5).

## Contrast

`tests/theme.test.js` checks WCAG contrast per theme: 4.5:1 for text pairs (ink on bg/surface/raised/sel, muted on
surface/bg, on-primary on primary, head-ink and countdown on head, good on good-soft/surface, accent on
accent-soft/surface, and head-ink on head-btn on park-day) and 3:1 for primary on surface. Failures are listed in the test's `EXCEPTIONS` with a reason; do not
change palette values just to pass without the owner's say.

## Phone layout (step 4a)

Applies below **1000px** viewport width (tablet uses it too); at 1000px and wider the page is the desktop Layout 2 (step 5, below). Every phone
rule sits inside `@media (max-width: 999px)` (the phone elements are `display: none` outside it), and the phone markup has **no
ids**, so the desktop `--dump` (`.fields.html` lists every id) stays identical.

**Files**
- `index.html`: static `.phone-summary` (summary card), `.phone-agenda` (`<main>`) and `.phone-tabs` (`<nav>` of buttons with
  `aria-current="page"`); `<body data-phone-tab="plan|budget|trips">` is the current tab.
- `css/phone.css` (shell: tab visibility, summary card, tab bar) and `css/phone-agenda.css` (agenda: day strip, park tabs, rows). Role colours only.
- `js/planner/agenda-model.js` (pure): `buildAgenda(data, ctx)`, `phoneStrip`, `defaultParkName` / `keepParkName`, `countdownInfo`, `formatTripRange`. `js/planner/phone-render.js`
  (pure): `agendaHtml` (strip + the selected day), `dayStripHtml`, `parksHtml`, empty states, `escHtml`. `js/planner/phone.js`: DOM side. Tests: `tests/agenda-model.test.js`,
  `tests/phone-render.test.js`. Load order: after `calendar.js`, before `budget-events.js`.
- **Tab bar re-pin (iOS)**: `js/planner/viewport-model.js` (pure: `vnShifted(visualViewport, innerHeight, editing)`, `vnEditing(el)`; `tests/viewport-model.test.js`) and `js/planner/viewport-nudge.js` (DOM, loaded after `phone-unsaved.js`). iOS sometimes leaves its visible area offset from the page, so the fixed `.phone-tabs` floats about 200pt up with the page under it (Joel's iPhone, Home Screen app, Lightning Lane screen, Dec 2026; no keyboard or picker involved, trigger unknown). After a tab switch (`data-phone-tab`), a Budget screen render (`.pb-screen` children), a `focusout` or a `visualViewport` resize / scroll, it checks once a frame and, when shifted and nothing editable has focus, scrolls 1px and back and repaints the bar (logs `viewport-nudge:` to the console). **Not confirmed on a device**: if the bar still floats, the trigger is something else.

**Data in**: `renderPlanner(data)` (and its empty path) calls `renderPhoneAgenda(data)` right after setting `lastPlannerData`, so
the grid and the agenda always come from the same `load()` result (the `loadSeq` stale guard applies to both). `load()` shows the
loading skeleton until the render lands (step 4c). `recalcTotals()` calls `renderPhoneSummary(costs)`, so the summary total is the cost
bar's total. A day's "LL $" uses `llspCost` / `llmpCost` (and `llppCost` while Premier is on) from `budget-costs.js` on that day's slice of the pick maps.

**Summary card on scroll**: the box is sticky with a negative `top` (`--ph-collapsed-h` plus `--ph-bar-gap` less `--ph-summary-h`), so it scrolls up with
the page until only the bar and the space under it show; `updateSummaryCollapse` then turns the card into the one-line bar, pinned to the box's
bottom less the gap (`COLLAPSE_AT` in `phone.js` matches that distance). The content follows the box, so it rests `--ph-bar-gap` under the bar. The Plan tab's
`body` has a `min-height` that lets even a short day scroll that far. `plan:header@phone` asserts all of it.

**Picks out**: the stepper (Single Pass riders) and the Multi Pass box call `setLlspRiders(key, n)` / `setLlmpIncluded(key, date,
on)` in `budget-events.js`, the same functions the desktop grid's `change` handlers now use (update the map, `recalcTotals`,
`markDirty`; ticking a Multi Pass clears the others that day). Keys are the shared ones (`ride|date`, `park|date`). After a
pick the phone calls `renderPlanner(lastPlannerData)`, which rebuilds both the grid and the agenda from the maps; crossing the
breakpoint does the same, so neither layout shows stale picks. Focus is restored to the control that was used.

**Tabs**: Plan = summary + agenda. Itinerary = the trip's timeline ("Itinerary" below). Budget = the phone Budget screens (step 7a, below; before 7a it re-hosted the old dark panel). Trips =
the Trips tab (account, trips by year, Theme; step 14, "Trips and account" below). Plan and Trips get the light page.

**Phone Plan: day strip and park tabs** (December 2026, option B + strip 1 of the mock-ups https://claude.ai/artifact/4PGP9eLtKZqn8CAKor1Acd and
https://claude.ai/artifact/UndhwRkYukJhYd672H4ajo): Plan shows one day at a time, like the desktop's week strip + day detail. Top to bottom: the
"Every day of your trip" events (below), the **day strip** (`.ph-strip`: every trip day as a pill in a sideways-scrolling row, five visible, scroll-snap, so a
swipe moves it; each pill has weekday, date, that day's LL total or "—", and a small drawn star `.ph-sev` (accent colour, beside the weekday: the ★ character fell back to another font and sat oddly in the corner) when the day has a ticketed event or a note; `data-act="day"`;
arrows either side step one day, `data-act="step-day"` `data-dir`, disabled at the ends), then the selected day: heading, flights, events, and the **park tabs**
(`.ph-tiles`: a tile per park with its icon, name (room for two lines, a one-line name centred), the Multi Pass price per guest beside its logo (`.ph-tile-mp`; "Sold out", or "—" with no price) and its hours under that in full on one line of a pill (`.ph-tile-hours`,
small and scaled to the screen so "10:00 AM – 12:00 AM" fits its tile; left out on stale data).
`data-act="park"` `data-date` `data-name`; the per-park LL spend is no longer on the tile, the strip and day heading have the total), and the shown park's panel (`.ph-park`: hours, events, its Single / Multi / Premier rows; a park with no Lightning Lane data that day says "Lightning Lane prices aren't available yet. Check back closer to your trip.", or "couldn't load" after a failed load, `.ph-ll-none`).
State lives in `phone.js`: `phoneSelected` (the day; `keepSelectedDate` / `adjacentDate` from `desk-model.js`, so it starts on today during the trip, else
day 1, and survives picks and reloads while it is a trip day) and `phonePark` (date -> park shown). A day opens on its first park with picks, else the
featured event's park, else the first park (`defaultParkName`); once shown, that park stays (`keepParkName`), so removing its last pick does not switch parks.
The day body has no swipe (it would fight the strip and the steppers). Day and park clicks re-render only the agenda (`rerenderKeepingFocus(agenda, false)`),
picks re-render everything; focus returns to the same control, a disabled arrow hands it to the selected pill. After each render `revealSelectedDay` puts
the strip back where it was and scrolls just enough to show the selected pill. The key-dates banner stays under the summary card. Desktop unchanged.
The screenshot scripts that clicked `toggle-park` or read every `.ph-day` (`screenshot-phone.js`, `-premier.js`, `-phone-budget.js`, `-flights.js`,
`-extras.js`, `-phone-feedback.js`, `-phone-compare.js`) predate this and were not updated (no screenshot runs, by request).

**Agenda rules** (phone; owner-agreed December 2026, mocked on https://claude.ai/artifact/WhkiiUks5VWDZoo5JCKePA): every event has one shape,
`eventRowHtml(kind, name, detail)` in `phone-render.js` (`.ph-ev.is-<kind>`: an icon, the name in bold `--c-accent`, one muted line; on this screen ink is rides, `--c-primary` is prices and taps, `--c-accent` is events, and nothing new gets a fourth text colour), and sits in one of three places:
1. **Every day of your trip**: an event on every day of a 2+ day trip (by name, e.g. the Festival of the Holidays, Marathon Weekend over Jan 6–10) is a
   row above the day strip (`trip`, calendar icon, "EPCOT · Every day of your trip"; `tripWideEvents` in `agenda-model.js`, `tripWideHtml`) and left out
   of each day; an event with an adult price stays on its days, because "Add to budget" is per date.
2. **Above the park tiles** (`dayEventsHtml`, `.ph-evs`): only what matters before picking a park: paid events (`paid`, round ticket badge in
   `--c-primary`, "park · $911.66 for 4 guests" (the party total, `addAmount` / the saved amount once added, over `guestCount`: ages 3+), and a small pill
   beside the name (`paidPillHtml`, `.ph-pill`): "+ Add" adds it, then a green "✓ In budget" opens Events & extras, where Remove is; the paid event's
   park tile gets the sparkle too; `featured` first, then `ticketed`; option 3 on the canvas, chosen as the shortest row) and events at no park
   (`day.notes`, `holiday`, round star badge; e.g. "Christmas Eve"). Nothing there on a day without them.
3. **Inside the park's panel**, between the hours and the rides (`.ph-pevs`): `park.events` from `parkEvents` (`agenda-model.js`): free events at
   that park (`show`, sparkle, name only: free and inside its park, so no muted line; e.g. Candlelight), Extended Evening **only on a night the hotel is Deluxe**
   (`tierOnDate(date) === 'deluxe'`; it is a Deluxe and DVC perk, so other tiers do not see it; "Deluxe & DVC guests · 9:00 PM – 11:00 PM"), and
   the schedule's unnamed "Special Ticketed Event" (`after`, ticket icon, "Special ticketed event" + times), left out when the events file names a
   paid event at that park that day (Disney Jollywood Nights: the same party, already above the tiles with its price). The park's tile gets a sparkle (`.ph-tile-ev`, "has events" in its label), so a day that opens on Magic Kingdom still shows
   that EPCOT has something on.
The strip's star still marks days with paid events or holidays only. Desktop follows the same placement rules with its own layout ("Desktop
day view: events line" below). The old featured card (`.ph-feature`, "TONIGHT" eyebrow), the coloured event and note boxes and the
"Every day of your trip" heading are gone.

**Park panel header (owner feedback)**: the panel leads with the hours, not the park name (the selected tile already says it; the section's
`aria-label` keeps it for screen readers): a clock icon in `--c-primary` (`.ph-clock`), the hours at 16px / 800 (`.ph-hours`, `phHoursHtml` in `phone-render.js`) and "Early Entry"
(`.ph-early`, accent) when `park.earlyEntry` (resort stay and the park has Early Entry that day, so the open time is the early one; not shown on stale hours).
Wraps, never truncates. (`shortHours`, the "9a–9p" form, is gone: the desktop no longer puts the hours beside the name.)

**Hooks for later steps**: (the price chip is now the price-by-day button, step 6 below); the paid-event row's "Add to budget" / "In budget" control is step 10 (below); `.ps-slot[data-slot="save-state"]` shows "Loading..." while the schedule loads (step 4c; there is no saved/unsaved text); the summary
trip button goes to the Trips tab (step 4b turns it into the settings sheet); `setPhoneLoading` (4c) is the loading hook.

**Harness**: `scripts/screenshot-phone.js` states, run with `@phone`: `plan`, `plan:scrolled`, `plan:pick` (asserts a phone pick
reaches `getAppState()`, `markDirty`, the totals and the grid), `tab:budget`, `tab:trips` (4b adds the settings and theme states below). `VIEWPORT_ONLY=1` captures just the
viewport (a full-page capture puts the fixed tab bar mid-page).

## Settings sheet and theme picker (step 4b)

Phone only (under 1000px). Files: `js/planner/settings-model.js` (pure: `validateTripRange`, `steppedTravelers`, `debounce`,
`themeOptionsHtml`; `tests/settings-model.test.js`), `js/planner/settings-controller.js` (shared DOM controller, also used by the desktop panel), `js/planner/phone-settings.js` (sheet backdrop/scroll lock, theme picker), `css/phone-settings.css`, static markup in
`index.html` (`.phone-sheet`, `.phone-sheet-backdrop`, `.phone-theme`; no ids, so the desktop per-id dumps are unchanged).
**Pull down to close** (December 2026): a touch drag that starts on the grab handle (`.pst-grab`, with a finger-sized `::before` target) or the header
(not Done) moves the sheet (`pstDown` / `pstMove` / `pstUp` in `phone-settings.js`); let go past 120px or flick down (0.5 px/ms) and it closes, otherwise it
slides back. The maths is `SHEET_DRAG`, `sheetDragOffset`, `sheetDragCloses` in `settings-model.js` (tested). The body is untouched, so the form still
scrolls; a mouse does not drag; Done, the backdrop and Escape still close it.

**Settings sheet**: the summary card's trip-name button (`.ps-trip`, `aria-haspopup="dialog"`) calls `openTripSettings()`. A bottom
sheet (`role="dialog"`, `aria-modal`) with Done, backdrop tap and Escape to close; focus moves to its title, Tab is trapped, focus
returns to the opener, page scroll is locked, and growing past 1000px closes it. It holds no state: it is filled from the live
state on open and every field writes through the path the old control uses.
- Dates: a valid range is written to `#start-date` / `#end-date`, `onTripDatesChange()` runs (hotel clamping, totals, tab-name
  suggestion, `markDirty`) and `load()` runs after a 400 ms debounce (`RELOAD_DELAY_MS`; two edits inside the delay = one load; the
  `loadSeq` stale guard still applies). An invalid range (`validateTripRange`) shows an inline error, sets `aria-invalid` and
  changes nothing, so nothing loads and `getAppState()` keeps the last valid dates. A load error shows under the dates.
- Who's going (step 9): the sheet has no stepper. Its "Who's going" row shows `pbGuestsText(budget.guests)` ("3 guests") and opens the editor: `opts.openGuests` of the shared controller closes the sheet, then the phone switches to the Budget tab and `pbPush('guests')`; the desktop panel calls `openDeskBudget('guests', opener)`. `setTravelers(n)` (the old panel's input) now changes the ages 10+ count through `setGuests`.
- Park chips: `toggleParkFilter(park)` in `calendar.js` (also the desktop park buttons; mirrors the desktop button class, reloads).
- Premier Pass / Cruise: `setPremierPass(on)` / `setCruiseEnabled(on)` in `calendar.js` (also the desktop checkboxes); the sheet
  also sets those checkboxes. `setPremierPass` and `setCruiseEnabled` call `markDirty` (the park filter toggle does not).
- Trip name: shown only when signed in with an open trip tab (hidden otherwise). Committing a changed name (blur / Enter) puts it in
  `#sheets-tab-name` and calls `renameCurrentTab()` (sheets-data.js: saves first, then renames); on failure the sheet shows the
  Sheets status text and restores the old name; Escape abandons an unsaved rename.

**Theme picker**: `.phone-theme` (the Theme card at the bottom of the Trips tab, inside `.phone-trips`): a radio group of cards (native radios, so arrow keys work) built from `THEMES` by
`themeOptionsHtml`; each swatch carries `data-theme` so it paints with that theme's own roles. Picking calls `setTheme`
(localStorage `theme`).

**Harness** (`@phone`): `settings`, `settings:error`, `settings:dates`, `settings:controls`, `settings:name`, `theme:pick` assert the
above (the dates state counts `load()` calls; the name state stubs `renameCurrentTab`); `tab:trips` shows the picker.

## Desktop Layout 2: week strip + day detail (step 5)

At **1000px and wider** (`@media (min-width: 1000px)`; the new elements are `display: none` below it, so the phone page is untouched and
the `@phone` dump files do not change). Role colours only. Static markup in `index.html` with **no ids** (`.desk-bar`, `.desk`,
`.desk-settings`, `.desk-scrim`), so the per-id desktop dumps list nothing new.

**Files**
- `js/planner/desk-model.js` (pure, `tests/desk-model.test.js`): `keepSelectedDate`, `weekOffsetFor` / `pagedOffset` / `adjacentDate`
  (the strip shows `DESK_WEEK_SIZE` = 5 cards), `deskDayCard`, `deskDayEvents`, `deskSplitName`, `deskDayHeader`, `deskBudgetLines`. Every
  top-level name starts with `desk`/`dk` because the scripts share one global scope.
- `js/planner/desk-render.js` (pure, `tests/desk-render.test.js`): `weekStripHtml`, `dayDetailHtml`, `dayEventsLineHtml`, `deskTripWideHtml`, `budgetColumnHtml`, empty states.
- `js/planner/desk.js` (DOM): top bar, strip, day detail, budget column, clicks. `js/planner/desk-settings.js`: settings panel and Theme
  menu. `css/desk.css`, `css/desk-settings.css` (linked after the phone files). Load order: desk-model, desk-render, desk after `phone.js`
  (they use `agendaContext()`); desk-settings after `phone-settings.js`.

**Data in**: `renderPlanner(data)` (both paths) calls `renderDesktop(data)` next to `renderPhoneAgenda(data)`, so strip, agenda and the
hidden grid come from the same `load()` result. The days are `agendaDays(data)` (`phone.js`: `buildAgenda` with `tripWideEvents` taken out), the phone's model, so a day's LL total,
every price and every event agree with the phone. `recalcTotals()` calls `renderDeskBudget(costs)`: the budget column and the top bar refresh with the
cost bar's numbers. The selected day survives reloads while it is still a trip day, else it is today (if a trip day) or the first day.
A load in flight dims the view (`body:has(#status.loading:not(:empty))`); load errors show in the legacy `#status` line.

**Picks out**: the stepper and Multi Pass box call `setLlspRiders` / `setLlmpIncluded` (as on the phone and the old grid), then
`renderPlanner(lastPlannerData)` rebuilds every layout from the maps; focus returns to the control used (`data-act` + key/date/dir).
Moving between days only re-renders the desktop view. The Single Pass price is `.dk-price[data-slot="price-by-day"]`, the price-by-day button (step 6).

**Budget column**: lines (`deskBudgetLines`): Hotels, Tickets, Flights, Lightning Lane (single + multi), Dining, Getting around, and Cruise
only when switched on. A line is a button (`data-act="budget-line"`, `data-line`) that opens the desktop budget editor on that item (step 7b
below; the Lightning Lane line opens its read-only list; `data-target` is the old panel field it used to open). The "Events & extras" line is the 7th (step 10); "Who's going" has no line (it is the rail's first button).

**Desktop day view: events line (December 2026, mock-ups https://claude.ai/artifact/DgU4AQ5nckiqaw2HFjXcsg, option A)**: the phone's event rules
with a desktop layout. Events on every trip day are one row above the week strip (`.dk-trip-wide`, static in `index.html`, filled with the phone's
`tripWideHtml`; the shared event-row CSS sits outside the phone media query at the top of `css/phone-agenda.css`). Under the day heading, one wrapping
line (`dayEventsLineHtml`, `<ul class="dk-today">`): the flights (plane), then `deskDayEvents(day)`: paid events (ticket icon, "Magic Kingdom · $954.26 for
4 guests", the phone's `paidPillHtml` "+ Add" / "✓ In budget"; "+ Add" moves focus to the new "In budget" pill, which opens Events & extras, where Remove is),
holidays, then each park's `park.events` (free shows, Extended Evening only on Deluxe nights, the unnamed ticketed event). After the name comes where:
the park's icon right against its name (`.dk-ti-park`, 4px gap, bold), then a dot and the detail; the whole event (icon, name, park, detail) is `--c-accent` (owner: one colour per event; the flight stays `--c-primary`, the pill is a button);
`deskDayEvents` returns `park` / `icon` apart from `detail` for that. A name's ": subtitle" moves to the detail (`deskSplitName`: "Candlelight Processional"
/ "EPCOT · Jodi Benson"). Nothing event-related is inside a park
column, so the columns line up (owner: the per-column events area left gaps). A **park column** is its name (`nowrap`, 16px; 15px with a 19px icon when the
column is under 185px, `@container dkpark`, so "Hollywood Studios" stays on one line at 1280px), its hours with the clock (`.dk-hours`; **no Early Entry
label on desktop**, owner: not every day; the open time is still the stay's), then the rides: names 15px / 700 ink, the price plain `--c-primary` text with
a › (green on the ride's cheapest day), the Multi Pass row wraps its price under the label in a narrow column, and the phone's no-prices text. No per-park
Lightning Lane total (owner). Day cards: event names stay (desktop has room) as accent text with the event's icon (`.dk-cev.is-paid` / `is-holiday`),
"Cheapest LL day" green, "+N more" muted, flights with the plane (`.dk-cflight`). Desktop screenshot states that read `.dk-events`, `.dk-chip`,
`.dk-hours-short`, `.dk-flights` or `.dk-in-budget` (`screenshot-desktop.js` `desk:day`, `screenshot-account.js`, `screenshot-flights.js`,
`screenshot-extras.js`) predate this and were not updated (no screenshot runs, by request).

**Top bar (owner feedback round)**: the countdown is `<b>N</b> days to go` (number 38px / weight 800 in `--c-countdown`, label 15px in `--c-head-ink`; built by `renderDeskCount` in `desk.js`). The Premier Pass and Cruise chips are gone (they are switches in Trip settings); the dates and guests chips stay. Each park panel's header is `.dk-park-head`: the name, then the hours under it ("Desktop day view: events line" above; the old hours-beside-the-name header with its "9a–9p" short form is gone).

**Annual Pass logo**: while `budget.annualPass` is on, the Tickets amount is the old cost bar's logo, `<img src="icons/annual-pass.png" class="ap-logo" alt="Annual Pass">` (`apLogoHtml` in `phone-render.js`; `.ap-logo` in `css/base.css`, height 1.15em), on the phone overview tile, the desktop budget column line and the desktop editor rail. The flag travels as `logo` on the budget line (`deskBudgetLines`), the overview row (`pbOverviewRows`) and the rail row (`dbRailRows`); `prAmount(amount, logo)` renders it. The Tickets editor header (phone and desktop) keeps the amount a number ("$0") and shows the logo as a badge beside the title (`.pb-title-badge`, 24px; `logo` on `pbHeader`'s head, rendered by `prHeadHtml`), with the math line "Annual Pass · nothing to buy for this trip" (ROADMAP #7). Harness: `budget:logo` (and `@phone`).

**Settings panel**: the top bar's name / dates / guests buttons (and the empty state's "Pick your dates") open it
(`role="dialog"`, `aria-modal`; focus to its title, Tab trapped, Escape / Done / scrim close and return focus to the opener). Same rules and
writes as the phone sheet: valid range -> `#start-date` / `#end-date`, `onTripDatesChange()`, `load()` after `RELOAD_DELAY_MS`; invalid range
-> inline error, `aria-invalid`, nothing changes; travelers `setTravelers`; chips `toggleParkFilter`; `setPremierPass` / `setCruiseEnabled`;
name (signed in with an open tab only) goes through `renameCurrentTab()`. The fields and behaviour are **one shared controller**,
`js/planner/settings-controller.js` (`createSettingsController({ root, show, hide, afterName })`, used by `phone-settings.js` and
`desk-settings.js`; each layout keeps its own markup with the same `data-field` names and passes only its reveal/hide and summary refresh).
A settings rule change goes in the controller (or `settings-model.js`) once. The Premier/Cruise switches are `css/switch.css`, shared by
`.pst-row` (phone) and `.dst-row` (desktop).

**Theme menu**: since step 14 it is the Theme submenu (`<details class="dk-theme">`) of the account (avatar) menu, not a top-bar button; radios named `desk-theme` (`themeOptionsHtml(themes, current, group)`;
the phone picker keeps `phone-theme`). Picking calls `setTheme` and refreshes both pickers.

**Hidden, not deleted, on desktop**: `#planner` (the old grid is still rendered; the phone layout, the budget panel and the harness read its
controls), `.controls` (date inputs, Load, Premier/Cruise checkboxes: the settings panel writes to them), `#park-toggles`, `#cost-summary-bar`.
`#trip-name-bar` is now only the Sheets status line (step 14; no Save button; it hides itself while the status is empty). The old logo header bar is gone (step 14).
Still old-dark: the Delete Trip modal (the budget panel is no longer shown on desktop, step 7b).

**Hooks for later steps**: (price-by-day popover: done, step 6 below; the budget-line editors: done, step 7b below);
`.dk-slot[data-slot="save-state"]` is the saved/unsaved pill (step 14, "Trips and account"); events "Add to budget" (done, step 10 below: the ticketed-event chips in the day detail).

**Harness** (`scripts/screenshot-desktop.js`, default desktop size, so they are in the default dump; `desk` also as `desk#main-street` and
`desk#park-day`): `desk`, `desk:day`, `desk:week`, `desk:pick` (asserts the pick reaches `getAppState()`, `markDirty`, and that the budget
column, cost bar and phone summary show one total), `desk:line`, `desk:empty`, `desk:settings`, `desk:error`, `desk:dates`, `desk:controls`,
`desk:theme`; `desk:line` asserts a budget line opens the budget editor. The old-grid states `events-sept` / `events-dec` call `load()` directly and wait for the grid `attached` (it is hidden).

## Phone Budget screens (step 7a)

Phone only (under 1000px). Replaces the old dark panel on the Budget tab with the approved design: an overview, and one editor per budget item
pushed over it. `openBudgetPanel` is not used on phone any more; the desktop editor (step 7b, next section) reuses these models, markup and handlers.

**Files**: `js/budget/budget-setters.js` (shared setters), `js/budget/phone-budget-model.js` (pure, `tests/phone-budget-model.test.js`),
`js/budget/phone-budget-render.js` (pure HTML, `tests/phone-budget-render.test.js`), `js/budget/phone-budget.js` (DOM), `css/phone-budget.css` (overview,
editor shell, shared controls), `css/phone-budget-items.css` (per-item pieces, the Dining add sheet); static markup in `index.html` (`.phone-budget`,
`.pb-backdrop`, `.pb-sheet`, no ids). Load order: the three `phone-budget*` files after `desk.js`, `budget-setters.js` right before `budget-events.js`
(all before `app-init.js`, whose first `recalcTotals()` calls `renderPhoneBudget`). Every name in the pure files starts with `pb`/`pr`.

**Same state, same paths**: every editor writes through the setters in `budget-setters.js`, the functions the old panel's listeners now call too
(`setFlights`, `setFlightsMode`, `setTicketPrice`, `setAnnualPass`, `addTransportItem` / `updateTransportItem` / `removeTransportItem`, `setCruiseField`,
`setHotelResort` / `setHotelRate` / `setHotelRateMode` / `setHotelDate`, `setDiningField`, `addDiningFor`, plus the existing `addHotel`, `removeHotel`,
`removeDining`, `setCruiseEnabled`, `selectDiningRestaurant`, `changeDiningMeal`). Each updates `budget`, calls `recalcTotals` and `markDirty`. They do not
touch the old panel's controls; `syncBudgetPanelFromState()` re-mirrors them when the viewport grows to desktop width (the old panel is hidden on phone, so
it would otherwise show stale values). The old rules are kept as they were; turning Annual Pass off clears the ticket price; hotel dates clamp to the trip; overlapping stays are excluded from the total.

**Overview**: the summary card (shown on the overview only), a breakdown bar and one tile per item (Hotels, Tickets, Flights, Lightning Lane, Dining,
Getting around, Cruise only when on). The tiles reuse `deskBudgetLines` (desk-model.js) for name / sub-line / amount, which are `computeCosts` results, so a
tile always equals the cost bar's figure. Item colours are role colours chosen in `css/phone-budget.css` by `data-key`.

**Editors**: header (Back; title, amount; then the one-line math from `pbHeader` under them) then the item's fields. On phone the Back sits in its own bar above the header (`.pb-backbar`, `prBackBar`), sticky at the top of the screen, so a long editor gets back without scrolling up while the title and amount scroll away; the desktop editor (`head.back === null`) has none. Hotels: nights-covered bar (gap / overlap), a card per stay, add a stay.
**A stay is a form or a saved card** (`phone-budget-hotels.js`, styles `.pb-stay*` in `phone-budget-items.css`). The form (resort, dates, per night / whole stay, rate, overlap note, Remove stay) ends with **Done**, enabled once both dates are in order and a typed-in hotel has a name (`pbStayComplete`; the rate can wait). The card is read-only: a nights block, name and stay total ("No rate yet"), dates, nightly rate, an "Early Entry" tag, the overlap warning, and **Edit**, which opens that one stay as the form again (`pbStayCard`). Finished stays in a loaded trip open as cards; an unfinished one is a form and stays one until Done, so filling its last field never swaps it mid-edit. Which stays are open is a `WeakSet` of the stay objects, not saved with the trip. Remove stay is in the form only. The Resort picker ends with "Other hotel…" (`resortSelectHtml(name, custom)`, value `other`; only the phone and desktop editor pass `custom`, the old panel does not): it makes the stay a typed-in hotel (`custom: true`, `setHotelCustom`), shows a "Hotel name" box (`hotel-name`, typed, saved in `resort`, escaped wherever it shows, focus moves to it) and a "Gets Early Entry" box (`hotel-early`, `earlyEntry`). Its tier (`hotelTier`, `budget-costs.js`) is `'early'` when the box is ticked (Early Entry on Plan, no Extended Evening Hours), else none; picking a listed resort again clears both fields (`setHotelResort`). Tickets: Annual Pass switch, a Park days card (one toggle per trip day, step 11), price per guest per day ("per adult" plus a child price once Who's going has ages 3-9). Flights: per person / whole
party, fare, a Seats row that opens Who's going, arrival / departure (through `setFlightTime`, which re-renders Plan so the times show on its first and last day). Lightning Lane: the picks made on Plan by day (priced with
`llspCost` / `llmpCost` on one entry each; every row the same shape, `pbLlItem`: pass logo, what was picked (park or ride), "Multi Pass · 4 riders × $35", amount; the name is 13px semi-bold (bold 700 wraps at 375px) and the row spacing tight (16px logo, 8px gaps, 10px list padding) so "Guardians of the Galaxy: Cosmic Rewind" + "$100" fits on one line from 375px up, `tests/ll-row-fit.test.js`), a link to Plan; read only. Its header shows a tinted tile per pass with a cost (logo, "Multi" over "$140"; `pbLlPasses` + `prPassTiles`; icon `icons/ll-<kind>-source.png`, colour the theme roles `--c-ll-multi` / `-single` / `-premier`, tint = 12% of it over `--c-surface`; equal grid columns that fill the row, so two passes split it in half), or "Nothing picked yet"; no "Picked on Plan" (the Plan button says it). Dining: one group per trip day with "+ Add", compact reservation cards (see "Reservation cards" under Dining plan); "+ Add" opens
the add-a-meal sheet (search, meal chips, Characters, Where, estimate for the party: adult price × ages 10+ plus child price × ages 3–9, under 3 free) and a pick creates the reservation (`addDiningFor`: that day, 6 PM, the
whole party, priced for the chosen meal); Edit opens a reservation screen (restaurant, meal, date and time, adults / children, prices, remove). Getting
around: a list of items (see "Getting around (ROADMAP #11)" below). Cruise: ship, sail date, nights, cabin, port fees,
onboard, total, "Remove cruise from this trip" (`setCruiseEnabled(false)`, also unchecks the settings switch).

**Navigation and focus**: opening an editor focuses its heading; Back (and Escape) returns to the overview and focuses the tile it came from; the reservation
screen's Back goes to Dining and focuses that reservation's Edit button; the add sheet (`role="dialog"`, `aria-modal`, Tab trapped with `trapDialogTab`, page scroll locked) opens with focus on its
"Add a meal" heading, not the search box (a focused box pops the phone keyboard over the results; a tap on the box brings it up), and closes with
Escape / the close button / the backdrop and focuses the "+ Add" that opened it. Escape on the overview goes to Plan, as the old panel's did. Switching to the
Budget tab always starts on the overview.

**Re-rendering**: `renderPhoneBudget(costs)` is called by `recalcTotals`. On the overview it re-renders. On an editor it only refreshes the `[data-live]` pieces
(amount, math, nights bar, notes, subtotals), so a field being typed in keeps its caret. Number fields write on `input` (`PB_TYPED`); selects, dates, switches and
radios write on `change` and the screen re-renders with focus put back on the control (`PB_CHANGED`). Date and date-time fields (`PB_LIVE_CHANGES`: check-in /
check-out, arrive / depart, a reservation's date, an extra's date, the sail date) write on `change` too, but their pickers fire it once per part picked
(hour, minutes, AM/PM) and a re-render replaced the input and closed the picker each time. So while the field has focus a change only refreshes the live
pieces, and the full render runs when focus leaves it (`onDateFocusOut`, wired on the phone screen and the desktop editor); after a tap elsewhere it waits for
that tap's click (`pbAfterClick`), or the click would hit a replaced node. A change that arrives after the field lost focus renders at once
(`tests/budget-date-pickers.test.js`).

**Not built yet (needs new saved state or a later step, so left out, not stubbed)**: (Events & extras: done, step 10), Premier Pass picks and its note (Lightning Lane), the "On your plan" hints (Flights), the day annotations in Dining ("party night",
"Christmas Eve"), and the Edit-in-place of a Lightning Lane pick (picks are made on Plan).

**Harness** (`scripts/screenshot-phone-budget.js`, `@phone`): `pb:overview`, `pb:hotels|tickets|flights|ll|dining|transport|cruise` (open and focused, amount = cost bar),
`pb:transport-other` (Mears on plus an other amount), `pb:dining-edit`, `pb:dining-add`, `pb:nav` (Back / Escape / focus), and `pb:edit-hotels|dining|flights|tickets|transport|cruise|ll` (each edit reaches
`getAppState()`, the editor amount, the summary card and the cost bar; `pb:edit-transport` checks Mears and other transport count together, and that the old desktop panel is mirrored on resize).

## Desktop budget editor (step 7b)

At **1000px and wider**. Clicking a line in the desktop budget column (or the header "Budget" button, or a cost-bar button) opens a right-hand dialog (800px, so the longest name and "8 table credits" share line 1 of a reservation card)
over the day view instead of the old dark `#budget-panel`: a **rail** on the left (trip total, per person, one button per item with its amount, the
open one `aria-current="true"`; Cruise is listed only while the trip has a cruise; trip settings turn it on) and the **item's editor** on the right. The line opens its item;
the header Budget button and the cost bar's total open Hotels; the cost bar's category buttons open their item (`dbItemForTarget`).

**Files**: `js/budget/desk-budget-model.js` (pure, `tests/desk-budget-model.test.js`: `DB_ITEMS`, `dbItemForTarget`, `dbRailRows`, `dbDiningGroups`),
`js/budget/desk-budget-render.js` (pure, `tests/desk-budget-render.test.js`: `dbRailHtml`, `dbReservationHtml`, `dbAddHtml`, `dbDiningHtml`),
`js/budget/desk-budget.js` (DOM: open/close, rail, render, events), `css/desk-budget.css`; static markup in `index.html` (`.db-scrim`, `.desk-budget`, no ids).
Load order: the three files right after `phone-budget.js` (phone-budget.js calls `dbIsOpen` / `dbRender` / `dbRefresh` / `dbClose` / `dbAddOpen` at run
time only). Every name in them starts with `db` / `DB_`.

**One set of editors, two shells**: Hotels, Tickets, Flights, Lightning Lane, Getting around and Cruise are the phone's screens (`PB_SCREENS` in
`phone-budget.js`, the models in `phone-budget-model.js`, the markup in `phone-budget-render.js`) with no copies. While the editor is open `pbHead` adds
`back: null` to the header, which `prHeadHtml` renders as a dialog heading (`h2.pb-title`) with no Back, in two lines like the phone (ROADMAP #7): line 1 title (+ Annual Pass badge), amount pinned right; line 2 the math, or Lightning Lane's pass tiles, full width (`css/desk-budget.css`, `.pb-head > .pb-math`); the
same `data-field` / `data-act` names are handled by the same `PB_TYPED` / `PB_CHANGED` / `PB_CLICKS` tables, so every edit goes through `budget-setters.js`
(the one write path) exactly as on the phone. `pbRender` / `renderPhoneBudget` hand over to `dbRender` / `dbRefresh` while the editor is open (typing
refreshes only the `[data-live]` pieces and the rail's figures, so a field keeps its caret; a discrete edit re-renders the editor and restores focus).
Differences that are the desktop's own: Lightning Lane's "Pick more on Plan" closes the editor and focuses the day heading; Flights' Seats row switches the same editor to Who's going (the rail marks it); Cruise "Remove" (or the settings switch turning the cruise off while it shows) takes Cruise out of the rail and moves the editor to
the first item (`dbShownItem`, `desk-budget-model.js`).

**Dining** is laid out for width (`dbDiningHtml`): a heading row per trip day ("Nothing booked", "+ Add"), each reservation a card with its fields inline
(three rows on a 12-column `.db-grid`: Restaurant alone; Meal + Date and time; Adults + Children (narrow) + Adult price + Child price; DOM order = visual order; the phone's `pbDiningEditHtml` keeps one field per row with the two pairs as `pb-two` 2-column rows, which already fit at 390px: the phone's `data-field` names, so the same handlers write them; there is
no separate Edit screen), a remove button, and the add-a-meal search **spanning the day** under its heading (`dbAddHtml`: search, meal and Characters
chips, Where, results; `+ Add` again or Cancel closes it; a pick calls `addDiningFor` and focuses the new card). Reservations dated outside the trip are
under "Other dates". The day annotations ("Christmas Eve") stay unbuilt, as on the phone.

**Dialog rules**: `role="dialog"`, `aria-modal`; opening focuses the heading; Tab stays inside (`trapDialogTab`, which does not count `select`s as stops);
Escape closes the add panel first, then the editor, and focus returns to the clicked line (found again by `data-line`: the budget column is re-created on every
recalculation) or the header button; the scrim and the Close button close. There is one Close, the dialog's own static `.db-x` in `index.html` (last in the Tab order), pinned to its top-right corner whichever item shows; the editors' headers have none, and their title row keeps 48px clear of it. The rail buttons switch item and keep focus. The panel sits below the top bar
(`desk-budget.js` sets `top` from the bar's position).

**CSS**: the `.pb-*` rules of `css/phone-budget.css` / `phone-budget-items.css` are no longer wrapped in `max-width: 999px` (only the page-level phone rules
are), so the desktop editor shares them; `css/desk-budget.css` (inside `min-width: 1000px`) adds the dialog, rail, wider sizes and the Dining rows.
iOS Safari gives `.pb-in` date / datetime-local inputs an intrinsic minimum width (the reservation "Date and time" box ran past the card): an iOS-only
`@supports (-webkit-touch-callout: none)` block in `css/phone-budget.css` resets it, left-aligns the value and centres it vertically (flex centring, no
margin on `::-webkit-date-and-time-value`, `line-height` from `--pb-in-h`) (the `.pb-in` height; `css/desk-budget.css` sets that variable, not `height`) (`tests/ios-date-inputs.test.js`).

**The old `#budget-panel`** is no longer opened on desktop: the header button, the cost bar and the budget column all go to the editor (`openBudgetFor` in
`budget-events.js`). Its DOM stays, and these still read it: `syncBudgetPanelFromState()` (re-mirrors it when the viewport grows to desktop), the setters'
`renderHotels()` / `renderDining()` / `updateCruiseNote()` lists, `applyAppState` (writes its controls), `sheets-trips.js` (hides it with the trip UI),
`openBudgetPanel` / `closeBudgetPanel` (Escape, `setPhoneTab`), the `#b-*` / `#bs-*` ids behind the cost bar's `data-target`s, and the harness (`budget.html` dump,
`sheets-fake.js`). Nothing renders it on screen except a harness state that forces it open below 1000px.

**Harness** (`scripts/screenshot-desktop-budget.js`, default desktop size; `db:hotels` and `db:dining` also in Park Day): `db:<item>` (dialog semantics,
focus, rail / header / budget column / phone summary / cost bar agree), `db:cruise`, `db:transport-other`, `db:dining-add`, `db:nav` (open / close / focus rules,
Tab trap, Escape order, scrim, Seats), `db:edit-hotels|dining|flights|tickets|transport|cruise|ll` (each edit reaches `getAppState()` and every total). The
legacy `budget*`, `trip-state*` and `budget-interactions` states (now `scripts/screenshot-budget.js`) open the editor on the matching item at desktop width.

## Loading, error and unsaved-changes states (step 4c)

Phone only (under 1000px) except where noted. Files: `js/planner/feedback-model.js` (pure: `rangeKey`, `createScheduleCache`, `resolveSchedule`,
`loadErrorCopy`, `unsavedCopy`, the loading / events / save-failed copy; `tests/feedback-model.test.js`), `js/planner/phone-load.js` (agenda
loading/error state), `js/planner/phone-unsaved.js` (toast and unsaved sheet), `css/phone-feedback.css`, builders `skeletonHtml` / `loadErrorHtml` /
`eventsNoteHtml` in `phone-render.js`, `datesInRange` in `agenda-model.js`, static markup in `index.html` (no ids). Load order: `feedback-model.js`
before `calendar.js` (its top level uses `createScheduleCache`), `phone-load.js` before `phone.js`.

**Loading**: `load()` calls `setPhoneLoading()`, which sets `phoneLoad.status = 'loading'` and re-renders the agenda as a status line plus a skeleton card
for each of the first 3 trip days (and `aria-busy`). The summary card is not behind the skeleton: it shows the name, countdown, dates, guests and the
budget totals from the applied trip (`setPhoneLoading` runs `recalcTotals()` on phone, since `applyAppState` had not totalled yet) and "Loading..." in
`.ps-slot[data-slot="save-state"]`. Lightning Lane totals need prices, so they count as $0 until the schedule lands. The shimmer and pulse are only
animated under `prefers-reduced-motion: no-preference`.

**Schedule failure**: a failed park-month request does not throw (it leaves that month empty), so `loadPlannerData(start, end, outcome)` in `api.js` fills
`outcome = { total, failed }` and `load()` passes it to `resolveSchedule`. Every request answered: the data is cached (in memory, per `start|end`, this page
session only; no persistence) and shown. Any failed: the cached copy of that exact range if there is one (`lastSeen`), else whatever partial data came back;
`phoneLoad.failed` is set either way. The agenda then shows a `role="alert"` banner with Retry (`data-act="retry-load"` runs `load()`); with `lastSeen`,
park rows say "Hours unavailable" and each Single Pass price shows "last seen" under it; with no cache the days say "Park hours unavailable right now."
`lastPlannerData` is the shown data, so the budget keeps pricing the picks from the last-seen prices. A thrown `load()` error (`setPhoneLoadError`) shows the
banner alone. `#status` is now hidden on phone (the banner replaces it) but still filled, because the settings sheet reads it. Desktop: the status line also
reports a failed schedule load ("Couldn't load park hours and prices.", plus "Showing prices from your last load." when the cache was used); before this
step it was silent, and the desktop grid then shows the cached data. Nothing else on desktop changed.

**Events failure**: `loadSpecialEvents()` sets `specialEventsFailed` (api.js). The agenda shows a quiet `role="status"` note above the days with Try again
(`retry-events`: refetch, then `renderPlanner(lastPlannerData)`); the schedule and picks work as normal.

**Save failure**: `saveToSheet()` now resolves `true`/`false`. On failure it also calls `showSaveFailedToast()` (a `role="alert"` toast above the tab bar:
"Couldn't save to Google Sheets / Your changes are still here. Nothing was lost." + Retry, which calls `saveToSheet()` again). The state stays dirty;
`clearDirty()` hides the toast. The toast is `display: none` on desktop. **Sheets status toast**: `setSheetsStatus` (`js/sheets/sheets-trips.js`) still writes the hidden `#sheets-status` (rename errors read it) and also shows finished messages in `.sheets-toast` (`css/sheets.css`, `role="status"`): info auto-hides after 4 s (hover/focus pauses), errors stay until dismissed; progress ("Saving…") is not toasted, and a phone save failure defers to the 4c toast. It stacks above the Save bar like that toast; `trips:toast` asserts it. The add-a-meal Characters chip is the Mickey icon (aria-label/title "Character dining") and the filter row (meals, Characters, Filters) never wraps (`pb:dining-add`, `db:dining-add` assert one line).

**Lounges, snacks and bars; the Filters** (ROADMAP #6, December 2026): `data/dining-data.json` holds every restaurant Disney lists (about 280; most of the ~146 added then are pool bars, kiosks and to-go windows). The add sheet (phone) and add panel (desktop) filter them with a **Filters** button at the end of the chip row (meals, the Characters chip, Filters; the old Where select is gone), mocked up as option B on https://claude.ai/artifact/1QU76L4jBNzmyB9F9NktV3. `js/budget/dining-filter-model.js` (pure: `dfBlank`, `dfKind`, `dfArea`, `dfMatches`, `dfPills`, `dfClear`, the chip toggles) and `dining-filter-render.js` (the button with its count, the pills, the Filters view) are shared by both; `pbDiningMatches` / `pbDiningSearch` (`phone-budget-model.js`) apply them. The fields live in `pbState.filter` beside the search text, meal and Characters (kept until the page reloads, not saved with the trip); `pbState.filtersOpen` swaps the search for the Filters view, whose Back, "Show N places" and Escape return to the results with focus on Filters (`PB_FILTER_ACTS`, `pbFilterField` in `phone-budget.js`, reused by `desk-budget.js`). The view: **Kind of place** (Sit-down, Quick service, Bars & snacks, with counts; the default is the first two, and a typed name finds bars too unless the kinds were changed), **Where** (Anywhere, Parks, Resorts with a Resort picker, Disney Springs, Water parks: `dfArea`), **Only show** switches (Character dining, Takes reservations, Takes my plan credit only with a plan on the trip, Annual Pass discount only with an Annual Pass), **Price per adult** ($–$$$$). Each field away from its default is a removable pill under the chips (Clear removes all) and counts on the Filters button; the line over the results says "N places · Priced for …". `dfKind` "bars" = a Lounge or Snack that takes no reservations (a bookable lounge such as Space 220 Lounge counts as sit-down); the reservation's Restaurant dropdown lists those last, in a "Lounges, snacks & bars" `<optgroup>` (`pbIsMinorStop`, `prRestaurantOptions`).

**Opening your trip (page load, phone and desktop)**: when `sheets_spreadsheet_id` is remembered, the head script in `index.html` sets
`html[data-startup="restoring"]` before first paint, and `.startup-loading` (static markup at the top of `<body>`, `css/startup.css`, `role="status"`) covers
the page so the empty planner and budget don't show while the silent Google sign-in and the trip load run. `endStartupLoading` (`sheets-auth.js`) clears
it when `autoReconnect` finishes (trip loaded, or the saved tab failed to load) and in `showReconnectPrompt` (session expired, reconnect failed); a 15 s
timeout in the head script clears it if Google's scripts never load. Signed out (no remembered workbook) it never shows. Test: `tests/startup-loading.test.js`
(runs the real head script and `sheets-auth.js` in a Node `vm`).

**Unsaved changes on trip switch**: `onTripSelectChange` (sheets-ui.js) reverts the select and calls `promptUnsavedSwitch(value)`, which hands the same two
actions to the phone sheet (`showPhoneUnsavedSheet`) or the desktop banner (`showUnsavedBanner`): save then switch (`saveThenSwitch`), or discard and switch.
"Stay" (also Escape, backdrop, or growing past the breakpoint) just closes the sheet. **Behaviour change on desktop too**: if the save fails, the switch no
longer happens (it used to switch anyway and drop the changes); you stay on the trip, still dirty. The sheet (`role="alertdialog"`, focus on Save and open,
Tab trapped) does not list what changed (the mockup's "2 Lightning Lane picks, dining on Dec 24" needs a saved-vs-current diff the app does not keep), it
says "You changed this trip since the last save."

**Colours**: there is no danger role, so errors use `accent` / `accent-soft`, the toast uses `head` / `head-ink` with a `countdown` button, the discard
button is an accent outline. Skeleton blocks are `border`.

**Harness** (`@phone`, `scripts/screenshot-phone-feedback.js`): `loading` (schedule held pending; `fn.holdsLoad` stops `settleState` waiting for it), `error`,
`error:retry`, `error:last-seen`, `events:error`, `events:retry`, `sheets:save-failed`, `sheets:save-retry`, `sheets:unsaved-sheet`, `sheets:unsaved-save`,
`sheets:unsaved-discard`, `sheets:unsaved-stay`, `sheets:unsaved-save-fails` all assert their outcome (the dump exits non-zero on failure). They are in
`DUMP_VARIANTS` with `@phone`. The `sheets:*` ones are Sheets-fake states (they dump the sheets DOM and call log; run one alone for a screenshot).

## Price by day (step 6)

Both layouts. Tapping any Lightning Lane price (a Single Pass ride's, or a park's Multi Pass) shows that price on **every trip day**, so the cheapest
day is easy to pick. Phone: a bottom sheet from the agenda's price chip. Desktop: a popover beside the day-detail price.

**Files**
- `js/planner/price-model.js` (pure, `tests/price-model.test.js`): `priceByDay(data, subject, ctx)`, `cheapestByRide(data)`, `rideHint(cheap, park, ride, date)`,
  `cheapestLlDay(cheap)`, `pbdMoney`. Names start with `pbd` where they are not exported, because the scripts share one global scope.
- `js/planner/price-render.js` (pure, `tests/price-render.test.js`): `priceCompareHtml(model, travelers)`, the dialog content.
- `js/planner/price-compare.js` (DOM): `openPriceCompare(button)` (called by `phone.js` and `desk.js` on `data-act="compare"`), `closePriceCompare()`.
- `js/planner/dialog-focus.js`: `dialogFocusable` / `trapDialogTab`, the Tab trap now shared with `settings-controller.js` (its behaviour is unchanged).
- `css/price-compare.css` (linked last). Static markup in `index.html`: `.pc-backdrop` and `<section class="pc" role="dialog" aria-modal="true" hidden>`, no ids,
  one element for both layouts (a bottom sheet under 1000px, a popover at 1000px and wider).

**Data in**: the loaded planner `data` (`lastPlannerData`, the same as `renderPlanner` / `buildAgenda`), so the prices are the agenda's and the budget's, including
the last-seen prices after a failed reload (`phoneLoad.lastSeen`: every priced row says "last seen" and a note says where the prices are from). `subject` is
`{ kind: 'ride', park, name }` or `{ kind: 'multi', park }`. `priceByDay` returns one row per trip day (`date`, `short` "Tue 22", `price` / `amount`, `status`
`price` | `none` (park open, no price) | `closed` (the park has no hours that day), `available`, `picked`, the pick `key`), the cheapest day(s), the viewed day,
the bar `width`, a `label` under the day (Viewing / Lowest / Park closed / No price yet / Sold out / the day's holiday), a `banner` ("Cheapest: Fri Dec 25, $15. $2 less
than Tue. That's Christmas Day."), `goDate`, the whole-trip `total` for that ride (riders x price; a Multi Pass is price x travelers for the ticked days) and `lastSeen`.
Rules: "cheapest" only counts days that are priced and not sold out, needs two such days, and a price that is the same every day is "Same price every day", not cheapest.
The holiday text is the day's first free event that is not tied to a park (`pcNoteFor`).

**Picks**: the dialog's rows are the same controls as the agenda: a riders stepper calls `setLlspRiders(rideKey, n)` (capped at the travelers, a day without a price can
only be reduced), a Multi Pass box calls `setLlmpIncluded(parkKey, date, on)` (ticking clears the other parks that day). Then `renderPlanner(lastPlannerData)` rebuilds
every layout and the dialog repaints; focus stays on the control used. Keys are the shared ones (`ride|date`, `park|date`).

**Dialog behaviour**: the price chip / button has `aria-haspopup="dialog"` and an `aria-label` ("Seven Dwarfs: $17. Compare prices by day"); the dialog is named
"<ride> prices by day". Focus moves to the title, Tab is trapped, Escape / Done / the close button / the backdrop close it, and focus returns to the same price
button (found again by its `data-kind` / `data-park` / `data-name` / `data-date`, because a pick re-renders the layouts). Page scroll is locked while open (`body.pc-open`).
Growing or shrinking across 1000px closes it. Desktop: it sits to the right of the price (to the left if it would not fit), arrow level with the price (`data-side`,
`--pc-arrow`), 480px wide, over a light scrim.

**Desktop extras (same model)**: every Single Pass price in the day detail is green when that day is the ride's cheapest, else a hint under the ride says where ("Fri $15
cheapest"; `rideHint`); rides with one price all trip get neither. The week strip card of the one day that is the cheapest for the most rides (strictly more than any
other day, `cheapestLlDay`) gets a "Cheapest LL day" chip (kept out of the card's "+N more" fold). "Go to Fri 25" in the popover (shown when the cheapest day is not the
viewed one) closes it and calls `deskGoToDay(date)` (selects the day on the strip, focus to its heading). The phone has no "Go to": its steppers are the action.

**Phone Single Pass row** (`.ph-lr-single`): the ride name has the whole first line, 15px / 700 in `--c-ink` (`.ph-lr-name`, also Multi and Premier rows) so it outranks the price; the price (left) and riders stepper (right) wrap onto the line below. The price (`.ph-price`, still the price-by-day button) is plain 14px / 700 text in `--c-primary` with a › after it, no box (option 3a on the design canvas, December 2026), so it takes each theme's own primary colour; a "last seen" price drops the › (`css/phone-feedback.css`). The Premier row's price is not a button, so it stays muted `.ph-sub` text.

**Multi Pass row**: the checkbox and the name are one `<label>` (`.ph-lr-pick` / `.dk-multi-pick`) and the price beside it is its own button, because a button cannot sit
inside a label. The phone's price is `.ph-price` (a button styled as coloured text; the "last seen" mark still sits inside it).

**Harness**: phone (`scripts/screenshot-phone-compare.js`, `@phone`): `compare`, `compare:pick`, `compare:keys`, `compare:last-seen`; desktop
(`scripts/screenshot-desktop.js`): `desk:compare`, `desk:compare-pick`, `desk:compare-go`. They assert semantics, focus, the cheapest/viewing rows, picks reaching
`getAppState()` / `markDirty` / the totals, Tab trap, Escape / Done / scrim, and the hints and chip. In `DUMP_VARIANTS` (also `compare@phone#main-street`, `desk:compare#main-street`).

## Flight times on Plan (step 13)

The trip's arrival and departure times (`budget.arriveAt` / `departAt`, edited in the budget panel's Flights section `#b-arrive` / `#b-depart`,
saved as `arriveAt` / `departAt`; no new saved fields) show on the Plan views.

- **Model**: `buildAgenda` gives every day `flights: string[]` (`dayFlights`, `parseFlightTime` in `agenda-model.js`; `agendaContext()` passes
  `arriveAt` / `departAt`). The **first trip day** gets "Lands 10:05 AM", the **last** "Flight home 6:00 PM" (both on a one-day trip). A time on any other
  date, a blank or a malformed value shows nothing. The model never hides parks that day (that is step 11); it only shows the time.
- **Phone**: a `.ph-flight` line under the day heading (a plane icon, `--c-primary` text: the owner kept the colour). **Desktop**: a `.dk-cflight` line (plane) on that day's week-strip card and the first items of the day's
  events line (`.dk-today`, "Desktop day view: events line"). Role colours only.
- **Refresh**: `phone.js` listens for `change` on `document` and re-renders (`renderPlanner(lastPlannerData)`) when `#b-arrive` / `#b-depart` change. It
  is on `document` (not the inputs) so it runs after `budget-events.js` has stored the value; no budget file was touched.
- **Harness**: `flights` / `flights@phone` (`scripts/screenshot-flights.js`) set the inputs, check first/last day only, outside-trip nothing, 12 AM / 12 PM, and cleared.

## Premier Pass picks (step 8)

Premier Pass stays hidden behind the trip's Premier switch (`showPremierPass`, `setPremierPass`). While it is on, every park/day that has a
Premier Pass price gets a **pick** (the first `llpp` price x guests, guests = `budget.travelers`) that counts in the Lightning Lane total.

- **Saved field**: `llppIncluded`, entries `["<park>|<date>", boolean]` exactly like `llmpIncluded` (`llppIncluded` Map in `app-core.js`;
  `getAppState` / `blankAppState` / `applyAppState` rows in `app-state.js`; the sign-out reset in `sheets-auth.js`). A v1 trip gets `[]`
  from the v1 step in `MIGRATIONS` (`stateVersion` stays 2).
- **Cost**: `llppCost` / `llppDayCost` in `budget-costs.js` (shared `pickedPassCost` with `llmpCost`). `computeCosts(budget, days, ll)` takes
  `ll.premier` (the Map) and `ll.showPremier`, returns `llpp` and adds it to `total`. **Premier off keeps the picks saved but excludes them from
  every cost and hides the pick rows** (no data is lost by toggling); turning it on again brings them back. No exclusion between parks (each park/day is its own pick).
  Everything reads `computeCosts`: the cost bar gets an "LL Premier" item (`#cs-llpp`, in `#cs-llpp-wrap`, hidden while Premier is off, shown by `renderCostBar`),
  the phone summary and desktop total are the cost bar's total, and the desktop budget column's Lightning Lane line is `llsp + llmp + llpp`. A day's "LL $" (`dayLlTotal`)
  adds `llppCost` for the day's slice of `ctx.premierIncluded` while `ctx.showPremier`.
- **Picks out**: `setLlppIncluded(key, date, on)` in `budget-events.js` next to `setLlmpIncluded` (update the map, `recalcTotals`, `markDirty`). The phone
  agenda's park row (`data-act="premier"`, `phone.js` `onAgendaChange`), the desktop day detail's park column (`desk.js` `onDeskChange`) and the hidden
  legacy grid (`.llpp-include-check` in `calendar.js`'s `premierCells`, the `#planner` change listener) all call it. `setPremierPass` now also calls `recalcTotals`.
- **Model**: `buildPark` gives each park `premier` (a one-item list `{key, park, date, price, available, included}`, empty while Premier is off or the park has none), the
  chip ("Premier Pass", "Premier Pass + Multi Pass + 2"), `picks` and `warning`. `premierWarning(premier, multi, singles)` (pure, `agenda-model.js`) is the "paying twice" rule:
  a Premier pick plus a Multi Pass pick or any Single Pass rider at the **same park on the same day** gives "Premier Pass already covers this park today. Multi Pass
  [and Single Pass] would be paying twice."; otherwise `''`. Phone shows it as `.ph-warn`, desktop as `.dk-warn` (role colours, `role="status"`).
- **Phone Budget tab**: the Lightning Lane tile and editor header are `costs.llsp + llmp + llpp` (`pbHeader`, `deskBudgetLines`); the editor lists Premier days as their own
  entries ("Premier Pass · Magic Kingdom", `pbLlPicks` via `llppCost`) while Premier is on (`pbPremierPicks()` in `phone-budget.js` is the Map, or an empty one when off), and `pbPickCount` counts them. Harness: `pb:overview`, `pb:edit-ll`.
- **Price-by-day**: Premier is not in the dialog (its price chip is not a button); the Premier row shows its price and guest count only.
- **Harness**: `premier` / `premier@phone` (`scripts/screenshot-premier.js`); the `full` and `pass` saved-trip fixtures carry `llppIncluded` for `state-roundtrip`.

## Saved-trip versions

Trips are key/value rows in a Google Sheet tab. `getAppState()` / `blankAppState()` write `stateVersion: 8` (`STATE_VERSION` in
`js/sheets/sheets-model.js`); a tab without the key is v1. `loadFromSheet` applies
`{ ...blankAppState(), ...migrateState(rowsToState(rows)) }`. `migrateState` (pure, Node-tested) runs the `MIGRATIONS` table: `MIGRATIONS[n]`
upgrades vN to v(N+1), is pure, and a current-version state comes back deep-equal. v1 trips go 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7 -> 8. `applyAppState` has no section for `stateVersion`, so it ignores it.
To add a field, add its default to the v1 step (and to `blankAppState`), then a test, then the UI. Theme is NOT trip state (it is per device).

Fields and the default an older trip gets (each implemented by its own PR; the table lists what is still planned plus what is done):

| Field | Default for an older trip |
|---|---|
| `guests {ages10plus, ages3to9, under3}` | The Mears ages if `mears.enabled` and their sum > 0, else `{ages10plus: travelers, ages3to9: 0, under3: 0}`. **Implemented in step 9 as `MIGRATIONS[2]` (v2 -> v3)**: trips the beta saved as v2 since #23 have no `guests`, so the step runs for them too. `travelers` is still saved (the guest total) so an older app reads the tab; the saved `mears` ages always mirror `guests` |
| `skippedParkDays []` | `[]` (**implemented in step 11**: no migration step and no version bump, because the default is static: a v3 tab without the key loads `blankAppState()`'s `[]` through `loadFromSheet`'s `{ ...blankAppState(), ...migrateState(rows) }`) |
| `ticketChildPerDay` | `0` (**implemented in step 11**, same way: `0` means children pay the adult price) |
| `otherTransport` | `0` if `mears.enabled`, else the old `transport`. **Implemented in step 12 as `MIGRATIONS[3]` (v3 -> v4)**: in v3 the one `transport` amount was Mears' computed price while Mears was on, else a hand-entered amount. v4: Mears' cost is never stored, it is computed (`mearsTotal`, `transportCost` in `budget-costs.js`) from the Mears ages and ways while `mears.enabled`; `computeCosts`' transport line = Mears + `otherTransport`. `transport` is still saved, as that sum, so an older app version reads a sensible total (it ignores `otherTransport`, and with Mears on it re-derives Mears alone, dropping the other amount); `applyAppState` ignores the saved `transport`. **Replaced in v7** by `transportItems` (next row) |
| `transportItems []` (`{id, kind, name, ways, rate, count, amount, unit}`; replaces `mears` and `otherTransport`) | **Implemented as `MIGRATIONS[6]` (v6 -> v7)**: Mears on becomes `{ kind: 'mears', ways }` (one way kept, anything else round trip), an `otherTransport` above 0 becomes `{ kind: 'other', name: 'Other transport', amount }`; `mears` and `otherTransport` are dropped; a state that already has the list keeps it. `transport` is still saved as the Getting around total. `applyAppState` cleans the list with `normalizeTransportItems`; a tab without the key loads `blankAppState()`'s `[]` |
| `llTimes []` (`{date, park, ride, pass: 'multi' \| 'single', time: 'HH:MM'}`, one per date + park + ride) | **Implemented as `MIGRATIONS[7]` (v7 -> v8)**: adds `[]`. Manual Lightning Lane return times from the Itinerary ("Itinerary" below). `applyAppState` always applies it through `lltNormalize` (a trip without the key clears the last trip's times); `stateFingerprint` sorts it, so setting a time again is no change |
| `llppIncluded []` | `[]` (Premier picks; **implemented in step 8**: the v1 step adds it, `blankAppState` has it) |
| `diningPlan` (`null`, or `{type: 'quick' \| 'standard', adults, children, nights, adultPerNight, childPerNight}`; replaces the per-room `diningPlans []`) | `null`. **Implemented as `MIGRATIONS[4]` (v4 -> v5)**: a non-empty `diningPlans` list folds into one plan (adults and children summed and clamped like a saved plan, the largest nights, the first plan's type and prices); a reservation keeps `credit` / `twoCredits` only if its `planId` named one of those plans, every other reservation goes back to cash, `planId` is removed everywhere and the `diningPlans` key is dropped; no list gives `diningPlan: null` (an existing `diningPlan` is kept). `applyAppState` always runs the `diningPlan` section (a tab without the key clears the previous trip's plan) and cleans it with `normalizeDiningPlan` |
| `hotels[].custom`, `hotels[].earlyEntry` (a typed-in "Other hotel…" and its Early Entry box) | `false`, `false`. **Implemented as `MIGRATIONS[5]` (v5 -> v6)**: every stay saved before is a listed resort; a non-object entry is left alone and no `hotels` list is invented. `applyHotels` (`app-state.js`) also defaults both to `false` |
| `extras []` (`{id, kind: 'event' \| 'custom', name, date?, amount}`) | `[]` (**implemented in step 10**, like `skippedParkDays`: no migration step and no version bump, a tab without the key loads `blankAppState()`'s `[]`) |

## Park days and the child ticket price (step 11)

- **State**: `budget.skippedParkDays` (`['YYYY-MM-DD']`, the trip days that are NOT park days; exclusions, so a trip-date change never needs a clean-up: dates outside the trip are ignored
  and come back with the dates) and `budget.ticketChildPerDay` (ages 3-9, per day; `0` = same as the adult price). Both are in `getAppState` / `blankAppState` / `applyAppState`
  (`skippedParkDays` when an array, `ticketChildPerDay` when set). `ticketPerPersonPerDay` stays the adult (ages 10+) price.
- **Cost** (`budget-costs.js`, pure): `parkDayCount(start, end, skipped)`, `toggledParkDays(skipped, date, on)`, `ticketsCost(budget, parkDays)` = park days x (adult price x ages 10+ +
  child price x ages 3-9) (under 3 free; annual pass 0; a state without `guests` is all adults), `ticketsMath(budget, parkDays, money)` (the "$150 × 2 adults × 4 park days + $120 × 1 child × 4"
  line, "guests" and no child part when there are no children). `computeCosts`' `days` argument is now the park-day count; `getParkDays()` (`budget.js`) is what `recalcTotals`, the
  phone editor headers and the desktop budget lines pass (it replaced `getTripDays`, which was removed).
- **Write path** (`budget-setters.js`): `setParkDay(date, on)`, `setChildTicketPrice(value)` (and `setAnnualPass(false)` clears both prices). Plan shows no park-day state (the design has none), so
  a park-day change only recalculates the totals; Lightning Lane picks on a skipped day are kept and still counted (they are separate from tickets).
- **UI**: the Tickets editor (`pbTicketsHtml`, shared by the phone and the desktop editor): the Park days card is a grid of `.pb-day` buttons (`data-act="park-day"`, `aria-pressed`, `pbParkDays`
  model) with "N of M trip days"; the child price field (`data-field="ticket-child-price"`) is shown only while `guests.ages3to9 > 0`. The old `#budget-panel` has no controls for either.
- **Header line** (`pbTicketsMath`): "4 park days · 1 park a day · 2 adults, 1 child" ("Park Hopper" in the middle while it is on; ages 10+ are adults, 3-9 children, under 3 not counted). No
  prices: they are in the boxes below. With an Annual Pass: "Annual Pass · nothing to buy for this trip". The desktop budget column line keeps `ticketsMath`.
- **Park Hopper** (`budget.parkHopper`, saved; default `false`, static, so no migration step): a switch, the first row of the price card (`prHopperRow`, `.pb-hopper`, `data-field="park-hopper"`,
  `setParkHopper`). No add-on box: with it on, the price boxes take Disney's Park Hopper price per person per day (labels and arithmetic unchanged), so it changes only the header line.
  With an Annual Pass it shows on, disabled and "Included with your Annual Pass" (`.is-locked`); the stored value is kept for when the pass is turned off. Don't state how Disney prices
  the hopper anywhere in the UI.
- **Harness**: `parkdays` (desktop) and `parkdays@phone` (`scripts/screenshot-parkdays.js`); the `rich` saved-trip fixture carries both keys with non-default values for `state-roundtrip`.

## Themes (moved from CLAUDE.md)

Three light themes, picked per device (localStorage `theme`): `castle` (default), `main-street`, `park-day`. Colours come from `--c-*` roles in `css/theme.css`; the old stylesheets are not tokenized, new redesign CSS must use only `var(--c-…)` colours. Details: `docs/dev/redesign.md`.

## Redesign file map (full rows)

| File | Owns |
|---|---|
| `js/planner/agenda-model.js` | Pure phone-agenda model: `buildAgenda` (days, parks, picks, LL totals from the planner data and pick maps), `countdownInfo`, date formatting (Node-testable) |
| `js/planner/phone-render.js` | Pure HTML strings for the phone agenda (`agendaHtml`: day strip + selected day with park tabs, empty states) and the event rows / paid pill the desktop reuses; escapes all text (Node-testable) |
| `js/planner/phone.js` | Phone layout DOM side: renders the agenda and summary card, the selected day and park, tab switching, pick clicks, scroll collapse |
| `js/planner/desk-model.js` | Pure desktop model: selected day, week-strip paging, day cards, the day's events line (`deskDayEvents`), budget lines (Node-testable) |
| `js/planner/desk-render.js` | Pure HTML strings for the desktop week strip, day detail and budget column (Node-testable) |
| `js/planner/desk.js` | Desktop Layout 2 DOM side (top bar, strip, day, budget column); picks use `setLlspRiders` / `setLlmpIncluded` |
| `js/planner/settings-controller.js` | Shared settings controller (fields, validation, writes) for the phone sheet and the desktop panel |
| `js/planner/desk-settings.js` | Desktop settings panel scrim and the Theme submenu's radios (fields: `settings-controller.js`) |
| `js/planner/settings-model.js` | Pure rules for the phone settings sheet: date-range validation, traveler stepper limits, `debounce`, theme-card markup (Node-testable) |
| `js/planner/feedback-model.js` | Pure rules and copy for phone loading/error/unsaved states: `createScheduleCache` + `resolveSchedule` (in-memory last-seen prices), `loadErrorCopy`, `unsavedCopy` (Node-testable) |
| `js/planner/phone-load.js` | Plan agenda loading/error state (`phoneLoad`, `setPhoneLoading` / `setPhoneLoadResult` / `setPhoneLoadError`), skeleton, banners, events-note retry |
| `js/planner/phone-unsaved.js` | Phone save-failed toast and unsaved-changes bottom sheet (`showPhoneUnsavedSheet`; opened by `promptUnsavedSwitch` in `sheets-ui.js`) |
| `js/sheets/trips-model.js`, `trips-render.js`, `trips-ui.js`, `new-trip.js` | Trips and account UI (step 14): pure rules (Node-tested), pure markup (Node-tested), DOM side, the New Trip sheet ("Trips and account" below) |
| `js/planner/phone-settings.js` | Phone trip settings sheet (opened from the summary card, pull down to close) and Trips-tab theme picker; writes through the existing setters (`setTravelers`, `toggleParkFilter`, `setPremierPass`, `setCruiseEnabled`, `onTripDatesChange` + `load()`) |
| `js/budget/budget-setters.js` | The budget's shared setters (flights, tickets, Getting around items, cruise, hotels, dining) used by the old panel's listeners and the phone Budget editors; `syncBudgetPanelFromState` |
| `js/budget/phone-budget-model.js` | Pure model for the phone Budget screens: overview rows and bar, editor headers, hotel nights, Lightning Lane picks by day, dining days and search (`pbPickableRestaurants` leaves out `closed` restaurants unless a reservation already uses one; `pbDiningMatches`: the search plus the Filters (`dining-filter-model.js`)), Mears rows (Node-testable) |
| `js/budget/phone-budget-render.js` | Pure HTML strings for the phone Budget overview, each editor and the Dining add sheet (Node-testable) |
| `js/budget/swipe-model.js`, `swipe-delete.js` | Swipe to delete on the phone Dining cards: pure gesture maths (Node-testable) and the DOM side ("Reservation cards") |
| `js/budget/transport-model.js`, `transport-render.js` | Getting around (ROADMAP #11): pure model (cards, header / summary text, parking suggestions, new-item defaults, Disney's parking prices) and pure markup, shared by the phone and desktop editors; Node-tested ("Getting around" below) |
| `js/budget/dining-plan-model.js`, `dining-plan-render.js` | Dining plan: pure model (tabs, credit chips and `dpChipState`, the plan card's view, the Dining header's "meals + plan" line, a reservation's "Pay with" view / badge) and pure markup (tabs, chips, the Dining plan tab, the "Pay with" control); Node-tested ("Dining plan" below) |
| `js/budget/phone-budget.js` | Phone Budget tab DOM side: screens, navigation and focus, the add sheet, typing vs discrete edits, `renderPhoneBudget` (also the handlers and screens the desktop editor reuses) |
| `js/budget/phone-budget-hotels.js` | The Hotels screen's DOM side (phone and desktop): which stays are a form and which a saved card |
| `js/budget/desk-budget-model.js` | Pure model for the desktop budget editor: rail rows (Cruise only while on the trip), the item shown (`dbShownItem`), cost-bar target -> item, dining groups with editable fields (Node-testable) |
| `js/budget/dining-filter-model.js`, `dining-filter-render.js` | Add a meal's Filters (kind, where, switches, price): pure model and markup, shared by the phone sheet and the desktop panel; Node-tested ("Lounges, snacks and bars; the Filters" above) |
| `js/budget/character-dining-model.js`, `character-dining-render.js` | Character faces on the Dining cards: pure model (meal-aware lineup view, search view) and pure markup (the `<details>` face row, the search faces); Node-tested ("Character dining faces" below) |
| `js/budget/desk-budget-render.js` | Pure HTML strings for the desktop editor's own pieces: rail, Dining day rows, inline reservation cards, add-a-meal panel (Node-testable) |
| `js/budget/desk-budget.js` | Desktop budget editor DOM side: open / close / focus, rail, render and live refresh over the phone Budget screens (`docs/dev/redesign.md`, step 7b) |
| `js/planner/price-model.js` | Pure price-by-day rules: `priceByDay` (a ride's or park's Multi Pass price per trip day, cheapest day(s), no-price/closed days, trip total), `cheapestByRide`, `rideHint`, `cheapestLlDay` (Node-testable) |
| `js/planner/price-render.js` | Pure HTML strings for the price-by-day dialog (`priceCompareHtml`); escapes all text (Node-testable) |
| `js/planner/price-compare.js` | Price-by-day dialog DOM side (phone sheet / desktop popover): `openPriceCompare`, `closePriceCompare`; picks use `setLlspRiders` / `setLlmpIncluded` |
| `js/planner/dialog-focus.js` | `dialogFocusable` / `trapDialogTab`: the Tab trap shared by the settings dialogs, price-by-day and Key dates |
| `js/planner/key-dates-model.js`, `key-dates-render.js`, `key-dates.js`, `css/key-dates.css` | Key booking dates: pure windows and text (`keyDates`, `KD_KINDS`, `.ics`), pure markup, DOM side (phone banner, desktop pill, Key dates dialog, editor badge); Node-tested ("Key booking dates" below) |
| `js/planner/itinerary-model.js`, `itinerary-render.js`, `itinerary.js`, `css/itinerary.css` | Itinerary (phone tab, desktop view): pure model (`buildItinerary`), pure markup and Copy text, DOM side (`renderItinerary`, the desktop switch); Node-tested ("Itinerary" below) |
| `js/planner/ll-times-model.js`, `ll-times-render.js`, `ll-times.js` (styles in `css/itinerary.css`) | Return times: pure rules (`llTimes` list, slider range, live-ride parser, `lltCreateAutosave`), the sheet's markup, the sheet's DOM side and the `llTimes` global; Node-tested ("Itinerary" below) |
| `js/planner/leave-by-model.js` (styles in `css/itinerary.css`, `.it-leave`) | Leave-by times on the Itinerary: the Disney transport table (`LB_TRAVEL`, `LB_PARK_TO_PARK`, `LB_RESORT_GROUPS`), hotel name to place (`LB_RESORT_PLACE`), `lbTravel`, `lbAddLeaveTimes`; pure, Node-tested ("Leave-by times" below) |
| `css/theme.css` | `--c-*` colour roles for the three themes (`castle` default, `main-street`, `park-day`); linked first |
| `js/app/theme.js` | `THEMES`, `resolveTheme`, `setTheme` (Node-testable); `index.html`'s head script sets `data-theme` before paint from a copy of this list |
| `tests/theme.test.js` | Themes define the same roles, WCAG contrast of text pairs, head-script list matches `THEMES`, `resolveTheme`/`setTheme` |

## Logo

The old logo header bar went in step 14; the logo is back in the desktop top bar's upper left, before the trip name, in the same row (`.dk-brand` in `css/desk.css`, a divider after it like the countdown's). It is the calendar mark from `icons/logo.svg` (not the wide banner) plus the "Disney / Trip Planner" wordmark; below 1200px the wordmark is hidden and only the mark shows, so the bar stays one row (with it, a typical trip name needs about 1016px). The mark is an inline `<symbol id="app-logo-mark">` in `index.html` (used with `<use href="#app-logo-mark">`) so it follows the theme: its shapes carry `lg-*` classes and `css/logo.css` colours them from the roles (ears, outline and filled days `--c-countdown`, the bolts a lighter mix of it, the body and empty days darker mixes of `--c-head`); `icons/logo.svg` itself keeps its fixed colours. The wordmark is HTML text in Waltograph, loaded from `fonts/waltograph.otf` (extracted from the font `icons/logo.svg` embeds; personal, noncommercial licence). `tests/logo.test.js` checks the symbol has no hardcoded colours, every `lg-*` class uses a theme role, the font file exists and the bar order. Phone: the mark only (no wordmark), as the leading icon inside the trip pill (`.ps-trip`, variant A of four mocked up; `.ps-mark` in `css/phone.css`, 22×17, `aria-hidden` since the button already has its label). A loose mark beside the pill looked like a stray icon, and on Main Street its dark body sank into the maroon header. It stays in the collapsed bar, before the name. Centered was ruled out: it would sit right under the iPhone's Dynamic Island in the collapsed bar. It is its own commit so it can be reverted alone.

## Stylesheets (full row)

| File | Owns |
|---|---|
| `css/*.css` | All styling, linked in `index.html` in cascade order: `theme` (colour-role variables, first), `base` (import, root, header), `budget` (toggle + panel), `hotel` (hotel rows, datetime, cruise fields), `planner` (status, calendar grid, LL, special events), `cost-bar` (cost bar), `sheets` (Sheets status line), `trips` (notices bar, unsaved banner, New Trip / Rename sheets, Delete Trip modal), `dining`, `signin`, `phone` (phone shell, under 1000px), `phone-agenda` (phone Plan agenda), `switch` (settings switches, shared), `switch` (settings switches, shared), `phone-settings` (settings sheet, theme picker), `logo` (the app logo mark's theme colours and the Waltograph wordmark), `desk` (desktop Layout 2, 1000px+), `desk-settings` (desktop settings panel), `phone-feedback` (skeleton, error banners, toast, unsaved sheet), `price-compare` (price-by-day sheet / popover), `key-dates` (Key dates banner, pill, sheet / popover, editor badge), `itinerary` (Itinerary tab and desktop view), `phone-budget` (phone Budget overview, editor shell, shared controls), `phone-budget-items` (per-item editor pieces, Dining add sheet; both files' editor rules are shared with the desktop editor), `dining-plan` (plan cards' credits, the over-used colour, a reservation's plan control), `character-dining` (character faces on the Dining cards, the credits-warning badge), `desk-budget` (desktop budget editor: dialog, rail, Dining rows), `phone-trips` (phone Trips tab, Save bar; also hides the legacy header controls), `desk-account` (desktop trip switcher, save pill, avatar menu), `startup` (the "Opening your trip" screen on page load, phone and desktop) |

## Who's going (step 9)

Trip-level guests by age are the source of truth: `budget.guests = { ages10plus, ages3to9, under3 }`, saved as `guests` (state v3+, see "Saved-trip versions").
`budget.travelers` is derived (the total of the three) and still saved.

- **Counting rules** (`js/budget/budget-costs.js`, pure): `guestTotal`, `normalizeGuests` (whole numbers 0..20, at least one guest aged 10+), `guestsFromTravelers`, `steppedGuests`
  (the limits of one stepper press: the last guest aged 10+ cannot be removed) and `payingGuests(budget)` = ages 10+ plus ages 3-9 (falls back to `travelers` for state without `guests`). **Everyone** counts for seats
  (Flights), the per-person total and headcounts; **under 3 are free**, so tickets, Lightning Lane / Multi / Premier prices and the riders caps use `payingGuests`.
  The mockup says "Under 3: Free: tickets, Lightning Lane, Mears" and does not mention flights, so seats include them (a lap child on a domestic flight is the owner's call).
- **One write path**: `setGuests(partial)` in `budget-setters.js` (normalizes, sets `travelers`, re-renders Plan, `budgetChanged`); `stepGuests(field, dir)`
  is one stepper press. Lowering the party does not clamp riders already picked (as lowering travelers never did).
- **Mears**: a Mears item (Getting around) is priced from `guests` at render time (`transportItemCost`); it stores only `ways`. Its open card shows the ages read only.
- **UI**: phone Budget overview has a "Who's going" row above the bar (`pbOverviewHtml`, `o.guests`), opening the `guests` editor (`PB_SCREENS.guests`, `pbGuestsHtml`: a stepper
  per age with the limits, "Used by" list from `pbGuestUses`); `data-act="guest-step"`. The desktop rail has "Who's going" first (`.db-who`, `data-item="guests"`, outside `DB_ITEMS`);
  `PB_CLICKS.open` calls `dbSelect` while the desktop editor is open. Flights' Seats row and Mears' "Change who's going" link open it. Dining: a new reservation defaults to
  ages 10+ adults and ages 3-9 children; the add-a-meal search prices for the adults. New Trip's "Travelers" field makes that many ages 10+ (`applyAppState` turns a state with
  only `travelers` into guests).
- **Not done**: Events & extras still wait for their saved field. (The child ticket price and park days are done, step 11 below.)
- **Harness**: `pb:edit-guests` (phone) and `db:edit-guests` (desktop) share `scripts/screenshot-guests.js`; `sheets:load-v2-guests` loads two v2 tabs (Mears on with ages; travelers only).

## Trips and account (step 14)

Trips, sign-in and save state in the approved designs 1A (phone Trips tab), 2A (New Trip) and 3A (desktop). **The old logo header bar and the old Sheets
panel are gone.** All Google flows stay in the existing modules (`sheets-auth.js` sign-in / out / reconnect, `sheets-data.js` Save / Load / Rename,
`sheets-trips.js` list / Delete, `sheets-ui.js` switching with the 4c unsaved prompt); the new UI only calls them (`docs/dev/sheets.md`).

**Roadmap link**: the avatar menu has a Roadmap item after Trip settings and the phone Trips tab a `.tr-roadmap` card under Theme, both an `<a target="_blank">` to `ROADMAP.md` on GitHub (`main`). Menu arrow keys cover `a[href]` too (`trMenuItems`); `trips:menu` asserts both.

### App version

The bottom of the phone Trips tab (`.tr-version`) and of the desktop account menu (`.dk-version`) say "Version 127 · Dec 25, 2026" and whether it is the latest. `js/app/version.js`
compares the page's `app-version` meta tag with the site's `version.json` (past the caches) on load, when the app comes back to the front, and on "Check again". A newer one shows
"Version 128 is available" and an Update button, which fetches the fresh page and reloads; it asks first when there are unsaved changes or you are signed out, and waits for a running save. Offline it says
it couldn't check, never "latest". The deploy fills both in with `scripts/stamp-version.js`: the number is `git rev-list --count --first-parent` on `main` (needs `fetch-depth: 0`), the date the
commit's. It also adds `?v=<number>` to every local script and stylesheet link, so a page never runs with another version's cached files. In the repo the tag stays empty: a local
copy says "Development copy". Tests: `tests/version.test.js`.

**Files**: `js/sheets/trips-model.js` (pure: `tripInitials`, `tripsPhase`, `tripSaveState`, `tripSaveBarShown`, `tripStep`), `trips-render.js` (pure strings:
`phoneAccountHtml`, `phoneTripListHtml`, `deskTripMenuHtml`, `deskSaveHtml`, `saveBarHtml`), `trips-ui.js` (DOM side: `refreshTripsUi()` redraws every
piece from the shared state and is called wherever it changes; menus; the Rename dialog; the sheet helpers `showTrSheet` / `hideTrSheet`), `new-trip.js` (the
New Trip sheet), `css/phone-trips.css`, `css/desk-account.css`, the sheet and notices rules in `css/trips.css`. Markup is static in `index.html` (no ids) or built by
`trips-render.js`; clicks are `data-tr="..."` attributes handled by one delegated listener (`TR_ACTIONS`). Tests: `tests/trips-model.test.js`.

**Signed out (owner's rule)**: there are **no local-only trips**. Signed out, the phone Trips tab shows only the "Not signed in - sign in to create and save trips" card,
"Sign in with Google" and the Theme card; the desktop top bar shows a "Sign in" button plus a small person-icon menu button (no "?" circle) so Theme and Trip settings stay reachable;
"+ New trip", Save, Rename, Delete, the Save bar and the save pill are not rendered. `markDirty` already ignores edits when signed out. The planner itself (dates,
prices, picks) stays usable for browsing but nothing says it is saved. Reconnect (a saved workbook id but an expired Google session) is a signed-out view whose button says
"Reconnect . email". The app writes no trip state to localStorage: only `theme`, the reconnect keys `sheets_spreadsheet_id`, `sheets_user_email`, `sheets_tab_name`
and, signed in, the Google token `sheets_access_token` (`docs/dev/sheets.md` "Google token on the device") (`trips:signed-out` asserts only `theme` is stored when signed out).

**Phone Trips tab (1A)**: header "Trips" + "+ New trip"; account card (initials avatar, email, "Google · trips sync to Sheets", Sign out); one flat list grouped by start year
(`tripGroups` in `trip-sort.js`, the same grouping the hidden select used; oldest year first, by Joel's choice), the open trip highlighted (`.is-open`, `aria-current`); the open trip has a ⋯ button (menu
Rename / Delete trip; other trips have none: Rename and Delete act on the open trip, so open it first); tapping a trip goes through `onTripSelectChange`, so unsaved changes get the 4c
sheet first; once the trip has loaded (or when the tapped trip is already open) the phone switches to Plan (`showPlanAfterTripOpen`, sheets-ui.js; a failed load stays on Trips; `tests/trip-open-plan.test.js`). The Theme card (the step 4b picker) is the last block. The trips list is read from the options of the hidden `#header-trip-select`, so every place that already
adds, renames or removes a trip there (`resortTripSelects`, `appendTripOption`, delete) updates the UI through `refreshTripsUi`.

**Trip rows and year headings (phone list and desktop switcher)**: each year heading (`.tr-year`, `.dk-menu-h.dk-year`) is a larger `--c-primary` label (names are ink, dates muted) with a divider above every year but the
first. In a year group each row is a fixed-width date column (`.tr-when` / `.dk-when`, `tripDatesText`: numbered months, "5/22–5/26", "12/29–1/2", no year; empty when the tab has no saved
dates, so names still line up), then the name. The "Other" group (no usable date) has no column. Dates come from `tripStartDates` / `tripEndDates` (`trip-sort.js`), filled by
`setTripDates` on sign-in, save and New Trip, and moved by `renameTripDates` on rename.

**Phone Save bar** (owner change to 1A): a floating bar pinned just above the tab bar on **every phone tab** (`.phone-savebar`, dark `--c-head`): trip name, "Unsaved changes" and
a Save button. Shown only when signed in AND dirty (`tripSaveBarShown`); while a save runs (`saveInFlight`, set by `saveToSheet`) it says "Saving…" with the button disabled; a failed
save leaves it (still dirty). `body.has-savebar` gives the page extra bottom padding so it never covers the last row. **Failure display (chosen)**: the 4c save-failed toast stays and
stacks above the bar (the toast's `bottom` rises by the bar's height while `has-savebar`); the bar keeps its normal Save button as the retry. There is no change count (the app does
not diff), so the text is "Unsaved changes".

**New Trip (2A)**: `.tr-new`, a bottom sheet on the phone and a centred dialog on desktop (same `role="dialog"` markup): trip name (follows the dates until typed over), start / end
(`validateTripRange`; inline error with `aria-invalid`, nothing is created), Who's going steppers (Guests 10+ min 1, Children 3-9; under 3 can be added later in Who's going) and Create.
Prefilled from the open trip's dates and party. Create: saves the open trip first if it has unsaved changes (so the starter state cannot drop them; if that save fails nothing is
created), adds the tab, applies `starterState(startDate, endDate, guests)` (it now carries `guests`, and `travelers` is their total; **no hotel**: the design has no hotel field,
add it on the Budget tab), then saves. A failed create stays in the sheet with the error. Escape / backdrop / Cancel close it; focus returns to the opener.

**Rename**: `.tr-rename` (the same sheet / dialog look): name field, "Your changes are saved first, then the trip is renamed" and one button; it calls `renameCurrentTab()`
(saves first, then renames the tab); a failure (for example a taken name) stays in the dialog with the Sheets status text. **Delete**: the existing in-page `#delete-trip-modal`
(no `confirm()`), now `role="alertdialog"` with focus on Cancel, Escape closing it and focus returning to the opener; it still has the old dark styling.

**Desktop (3A)**: the top bar's trip name is the trip switcher when signed in (a menu button, `aria-expanded`): trips grouped by year, the open trip checked, "+ New trip", "Rename…" and
"Delete…" (two items where the drawing has one "Rename · Delete…"). Signed out it is the Trip settings button as before. Right side: the save pill in `.dk-slot` ("Saved", "Unsaved · Save" which saves on click,
"Saving…"; nothing signed out) and the account button (`.dk-av`: the Google profile photo over the initials, then the first name; signed out only a person icon; its menu: email, Theme submenu, Trip settings, Sign out). The top bar's chips are dates and guests (Premier and Cruise moved to Trip settings only). Menus (`.dk-menu`, z-index 700) draw above the desktop budget editor (650) and its scrim (640); "Trip settings" closes the editor first. Menus
are buttons with `aria-expanded`; Escape closes and returns focus, ArrowUp / ArrowDown move between items, a click outside closes.

**Legacy DOM that remains (hidden, still read by code)**: `#header-trip-select` (the trip list; the UI renders from its options), `#trip-name-slot` with `#trip-name-text` (the name
`desk.js` / `phone.js` read) and `#sheets-tab-name` (the input `renameCurrentTab` reads), `.controls` (start / end dates, Premier, Cruise), `#header-open-budget-btn`, the old `#budget-panel`
and `#cost-summary-bar`, `#park-toggles` and `#planner`. `header` has no visible chrome (css/phone-trips.css). Removed: the logo bar, `#google-auth-area` / the user menu, `#sheets-new-tab-btn`,
`#sheets-save-btn`, the Sheets panel and `#sheets-tab-select`, the trip name edit / delete / rename buttons, the old New Trip modal (and its hotel and travelers fields).

**Harness** (`scripts/screenshot-trips.js`, each at either layout, in the default dump; `@phone` ones are in `DUMP_VARIANTS`): `trips:signed-out`, `trips:list`, `trips:menu`, `trips:switch`,
`trips:new`, `trips:rename`, `trips:delete`, `trips:save`, `trips:savebar` (phone Save bar on Plan / Budget / Trips; at desktop it runs `trips:save`), `trips:savebar-signed-out`, `trips:sign-out`
assert; `trips:switcher-open`, `trips:avatar-open` leave a menu open for screenshots. The `sheets:*` states drive the same UI through shared helpers in `scripts/sheets-fake.js`.

- **Not done**: nothing here; the child ticket price and park days are step 11 and Events & extras step 10 (below).
- **Harness**: `sheets:load-v3-transport` loads two v3 tabs (Mears on, transport 64 -> other 0, cost $64; Mears off, transport 40 -> other 40, cost $40); `pb:edit-guests` (phone) and `db:edit-guests` (desktop) share `scripts/screenshot-guests.js`; `sheets:load-v2-guests` loads two v2 tabs (Mears on with ages; travelers only).

## Events & extras (step 10)

A budget item for paid special events (Mickey's Very Merry Christmas Party, Jollywood Nights) and custom extras (souvenirs, a spa day).

- **State**: `budget.extras = [{ id, kind: 'event' | 'custom', name, date?, amount, items? }]` (`items`: a scanned receipt's `[{ name, qty, amount? }]`), saved as `extras` (`getAppState` / `blankAppState` `[]` / `applyAppState` through `normalizeExtras`, which drops
  bad entries, defaults an unknown kind to `custom`, makes `amount` a number >= 0 and gives every extra a unique id). An **event extra's amount is a snapshot** taken when it is added: adult price x
  guests aged 10+ + child price x ages 3-9 from that day's event data (`eventExtraAmount` in `budget-costs.js`; under 3 are free; an event with no child price charges children the adult price). A later price
  change in the data never touches it (edit the amount, or remove and add again to re-price). The scraped events do carry `priceAdult` and `priceChild`; an event with only a `priceNote` has no
  amount, so it offers no Add button (the editor still lists it).
- **Cost** (pure, `budget-costs.js`): `extrasCost(extras)`, the `extras` line of `computeCosts` and its total (so per person too); `findEventExtra(extras, name, date)` is the duplicate rule (one event
  extra per event name + date); `nextExtraId`, `normalizeExtra`, `normalizeExtras`. The cost bar has an Extras item (`#cs-extras`, `data-target="b-extras"`, which opens the editor on desktop).
- **One write path** (`budget-setters.js`): `addExtra({ kind, name, date, amount })` (an event already there comes back as it is, never twice), `addEventExtra(date, name)` (looks the event up in
  `getEventsForDate` and snapshots the amount), `updateExtra(id, field, value)` (`name` | `date` | `amount`), `removeExtra(id)`. Each marks the trip dirty and recalculates; a change to an **event**
  extra also re-renders Plan (`renderPlanner(lastPlannerData)`), because the event card shows it.
- **Plan** (both layouts): `eventRow` in `agenda-model.js` gives each ticketed event `date`, `addAmount` (null: no button) and `added` (`{ id, amount }` from `ctx.extras`, set by `agendaContext()`).
  Both layouts show `paidPillHtml` (`phone-render.js`) beside the event: "+ Add" adds it, "✓ In budget" opens the Events & extras editor (the phone Budget tab, or the desktop dialog, through
  `openExtrasEditor` in `phone-budget.js`), where **Remove** is (the desktop's old "Add to budget" / Open / Remove chip, `eventBudgetHtml`, is gone). Amounts here and in the editor show cents
  (`fmtCentsText`); the cost figures round to dollars as before. After a click focus moves to the control that replaced the used one (`focusEventControl`). The other ticketed rows of a day on the
  phone agenda have no button (they can be added from the editor's list).
- **Editor** (`pbExtrasHtml`, `PB_SCREENS.extras`, shared by the phone and the desktop dialog; rail / tile `extras`, between Getting around and Cruise, always listed): "ON YOUR DATES · NOT ADDED"
  (`pbExtraSuggestions`: the ticketed events on the trip dates that are not in the budget, each with "Add $X" for the party; one with no price is left out), "EVENTS IN YOUR BUDGET" and "YOUR EXTRAS" cards (name, date (optional for a custom
  extra), amount, Remove), "+ Add your own extra". Typing writes on `input` (`extra-name`, `extra-amount`), the date on `change`. Not built: the mockup's "INCLUDED WITH ADMISSION" list of free events.
- **Scan a receipt** (`receipt-model.js` pure, `receipt-scan.js` DOM + Drive; phone and desktop): the button opens the iPhone's back camera (`capture="environment"`; a file picker on a computer). The photo is
  redrawn as an upright JPEG of at most 2400px (which drops its location data), uploaded to the user's own Drive as a Google Doc (Drive reads the text of an image it converts; the existing `drive.file` scope
  allows it), exported as plain text and the Doc is deleted, also when reading fails. `parseReceipt` finds the shop, date and total (the largest total line, so a tip counts; not subtotals, savings or
  suggested gratuities; label and amount columns that OCR split are paired, only when there is exactly one amount per label with nothing in between; else subtotal + tax = total, cash minus change or a largest amount printed twice, marked not sure). Also not sure: a total line whose amount was not read, amounts that add up to more than the total, two receipts in one photo. US amounts only; refunds and $0 totals count as not found. The result is an ordinary custom extra to check and edit; no photo is kept.
  **Date** (`rcDate`): US order, with a year in any printed form (`2026.12.24`, `Dec24'26`, `24-Dec-26`, stray or missing spaces, a time run onto it), else without one (`12/24`, `Dec 24`; only on a line that also has a time, "date" or a weekday, or nothing else, and only up to
  half a year back). Not found: the message says so. **Shop**: a line with a store number ("8320-Sport Goofy...") or "Loc:" wins over the logo lines; the employee line ("Emp:") is never the shop.
  **Items** (`rcItems`, saved as the extra's `items`; one set of rules for all shops): the lines between the heading and the first subtotal / tax / total. Same name = one row. Prices show only when the items and discounts add up to the subtotal (`rcPricedRows`; names and prices
  that OCR split into columns are paired in order), else names only, without discounts. Discounts whose minus sign was not read (faded paper) are taken off when that makes the sum right. A numbered store's items start at the first 12-digit stock number; a size on its own line ("3XL x1 69.99") gives its price to the item above. Two receipts in one photo: no items. The card's "N items" (a `<details>`) opens the read-only list, discounts last; the cost is always the extra's own amount. All extras share one sheet cell (Google's limit: 50,000
  characters), so `addExtra` leaves the items out past `EXTRAS_MAX_CHARS`.
  No total: the card is added at $0 with focus on the amount. Nothing is added if another trip was opened meanwhile. An expired sign-in is renewed on the tap, before the camera (Safari allows Google's pop-up only
  from a tap). If the delete fails or the upload times out after Drive made the Doc, "Receipt scan (temporary)" can stay in the user's Drive. Handwritten tips are the weak spot of OCR.
  Tests: `tests/receipt-model.test.js` (with real Drive readings, and three real Disney shop receipts read by macOS: Drive returns the label and amount columns in varying order), `tests/receipt-scan.test.js` (the Drive flow, sandboxed). Why Drive: the app has no server to keep an AI key on, and it is free.
- **Harness**: `extras` (desktop) / `extras@phone` assert the whole flow (`scripts/screenshot-extras.js`; it installs its own events fixture); `extras:card`, `extras:added`, `extras:editor` are the screenshots.

## Getting around (ROADMAP #11)

One Getting around line on the Budget (tile, rail, budget column and cost bar unchanged); inside it, a list of items, like Events & extras. Approved mockup:
the top section of the "Getting around editor" artifact (2026-12-07).

- **State**: `budget.transportItems = [{ id, kind, name, ways, rate, count, amount, unit }]`, saved as `transportItems` (v7; `getAppState` also saves `transport`, the
  total, for an older app version). Kinds (`TRANSPORT_KINDS`): `mears` (priced from Who's going x `ways`, never stored as an amount), `rideshare` (price per ride x rides),
  `rental` (per day x days + gas in `amount`), `car` (gas and tolls in `amount`), `parking` (`name`, per `unit` night or day x count), `other` (`name`, `amount`).
  Every kind but Mears costs `rate * count + amount` (`transportItemCost`); `transportCost(budget)` adds them. `normalizeTransportItem(s)` cleans a saved list (unknown kind ->
  `other`, ways 1 or 2, money >= 0, whole count 0..99, unique ids). `budget.mears` and `budget.otherTransport` are gone; so is the old `#budget-panel`'s Transportation section.
- **One write path** (`budget-setters.js`): `addTransportItem(fields)`, `updateTransportItem(id, field, value)` (`name` | `ways` | `unit` | `rate` | `amount` | `count`), `removeTransportItem(id)`.
- **Editor** (`txTransportHtml` in `transport-render.js`, `PB_SCREENS.transport`, shared by the phone and the desktop dialog): a two-line card per item (`tmCards`: name + amount, then its
  math + chevron; the computed total is `cost`, since `amount` is the item's own field). The header or chevron opens it in place, one at a time (`pbState.transportOpen`, `dbNextOpen`), showing
  that kind's fields, Remove and Done. Mears' card has one way / round trip and the ages read only with "Change who's going". Under the cards: "For your car · not added" suggestions, then a
  chip per kind ("+ Mears", ...; a new item opens with focus on its first field; a rental starts at the trip's length, Uber / Lyft at 2 rides), then the free-transport note. Typing writes on
  `input` (`tx-name`, `tx-rate`, `tx-count`, `tx-amount`; the card's title, amount and math are `data-live`); `tx-ways` / `tx-unit` re-render. Header math: `tmHeaderMath` ("2 items"); tile /
  column: `tmSummary` ("Mears Connect + Rental car + 1 more").
- **Parking suggestions** (`tmParkingSuggestions`, only while a rental or own car is in the list): a stay at the Swan, Dolphin or Swan Reserve, $40 a night x its nights; an off-site or
  typed-in stay, its nights with the rate to fill in ("Add" opens it on the rate); Disney resort stays none (self-parking is free). Then theme parks: $35 x the park days not spent at a
  Disney hotel (listed resort with a tier, check-in to check-out day; a typed-in hotel never counts), or "Free" when there are none. A suggestion whose name a parking item already has is left out.
- **Prices** (`transport-model.js`, from Disney's parking page read 2026-12-07): theme park standard $35 / day incl. tax; Disney resort self-parking free; Swan / Dolphin / Swan Reserve $40 /
  night + tax. **Defaults the owner has not confirmed**: Swan and Dolphin guests park free at the theme parks (guides say so); no Annual Pass parking switch (the park suggestion notes "Some
  Annual Passes include parking"); preferred parking and resort valet left out (use Other).
- **Harness**: not updated (no screenshot work for this item). The transport states (`pb:edit-transport`, `db:edit-transport`, `pb:transport-other`, `db:transport-other`, `budget:mears`,
  `sheets:load-v3-transport`, the Mears checks in `scripts/screenshot-guests.js`, the old panel's Mears switch in `screenshot-phone-budget.js`) still drive the removed Mears switch and
  `otherTransport`, so they fail until rewritten for the item list.

## Dining plan

The Disney Dining Plan lives **inside Dining** (there is no separate budget item): it tracks the **cost** and the **credits** for **one plan for the party** (people move between rooms, so it is not per room, and its
party is NOT Who's going: a new plan starts from Who's going, the adults and the children aged 3-9; under 3 are not on a plan). A trip has no plan or one.

- **State**: `budget.diningPlan = null | { type: 'quick' | 'standard', adults, children (ages 3-9), nights, adultPerNight, childPerNight }` (no id, label or hotel link), saved as `diningPlan` (`getAppState` /
  `blankAppState` `null` / `applyAppState` through `normalizeDiningPlan`, always applied; `STATE_VERSION` 5 migrates the old per-room `diningPlans`, see "Saved-trip versions"). **Prices are typed per night**
  (Disney changes them every year): nothing is hard-coded, blank means $0 and the card says "Enter this year's price per night".
- **Credits per person per night** (`DINING_PLAN_CREDITS` in `budget-costs.js`): Quick-Service = 2 quick-service + 1 snack (no table-service); standard = 1 table-service + 1 quick-service + 1 snack.
  The plan buys that x (adults + children) x nights (`diningPlanCredits`). **Adult and child credits are counted apart** (Disney does: children 3-9 order from the kids' menu and their credits never pay
  for an adult; no borrowing between the two): `diningPlanCredits`, `reservationCredits`, `diningPlanUsed` and `diningPlanBalance` take an optional last `age` argument (`'adult'` | `'child'`, `''` = everyone),
  through `planHeads(plan, age)` and `reservationHeads(res, age)` (a reservation's `adults`, or the older `partySize`, and `children`).
- **Reservations** (`budget.dining` entries) get optional `credit: 'table' | 'quick' | 'snack'` and `twoCredits` ("Pay with"; no `planId`; the saved shape is unchanged). **The restaurant's `diningPlan` in
  `data/dining-data.json` decides what counts** (`reservationCredit(res, plan, restaurant)`, `reservationCredits(res, restaurant)`; the aggregates take the `restaurants` list, `computeCosts`'s `ll.restaurants`):
  a restaurant that takes one kind (`credit: 'table' | 'quick'`) always counts as that kind, so a saved `snack`, or `quick` at a table restaurant, counts and shows as the restaurant's own credit (the saved value
  is left as it is); a `credit: 'none'` restaurant counts as cash (no credits used, its cost stays in the meals' cash), the saved value untouched; a restaurant with no `diningPlan` data (or an unknown `credit`)
  keeps the saved kind. A kind the plan doesn't buy (`planHasCredit`: no table credits on the **Quick-Service plan**) counts as cash, the saved value untouched (switching to the standard plan
  brings it back); there the table restaurant's Pay with is hidden (`dpPayMode` mode `none`), the no-data dropdown offers no table credit, and search says "Not on plan". `isPlanPaid` = the trip has a plan + a credit by those rules. A plan-paid reservation uses `reservationCredits` = its party (adults + children) x credits each: **2 for a table credit
  where `diningPlan.meals[<meal>]` is 2**, else 1 (a meal with no count is 1); only a restaurant with **no plan data** falls back to the saved `twoCredits` toggle. Its cash cost leaves the meals' cash
  (`diningCashCost`, `diningCost(dining, plan, restaurants)`): the plan's cost covers it. `diningPlanBalance(plan, dining, restaurants)` gives `{kind, total, used, left}`; **`left` goes negative when
  over-used and shows as "−n left" (a real minus)**.
- **Cost** (pure, `budget-costs.js`): `diningPlanCost` = nights x (adults x adultPerNight + children x childPerNight), `normalizeDiningPlan`. **`computeCosts().dining` = meals' cash + plan cost** (the total is
  unchanged), and it also returns `diningMeals` and `diningPlan` as the two parts for the header line.
- **One write path** (`budget-setters.js`): `addDiningPlan()` (Quick-Service, Who's going adults / children, the trip's nights, no prices), `updateDiningPlan(field, value)` (type | adults | children | nights |
  adultPerNight | childPerNight, clamped by `normalizeDiningPlan`), `stepDiningPlan(field, dir)` (adults | children | nights), `removeDiningPlan()` (**clears `credit` / `twoCredits` on every reservation**: back to cash),
  `setReservationPlan(res, { credit, twoCredits })` (credit `''` = cash; only a table credit keeps `twoCredits`). Each marks the trip dirty and recalculates.
- **Dining editor** (phone `pbDiningHtml`, desktop `dbDiningHtml`; `dining-plan-render.js`): the header's amount is the combined Dining amount and its sub line is "$36 meals + $580 dining plan" (desktop: "... + $580
  plan") while a plan exists, else the usual "N reservations · grouped by day". Under it a **segmented control** (`role="tablist"` "Dining views", two `role="tab"` buttons, Left / Right arrows move, the selected one
  raised): **Reservations** (desktop "Reservations · N") = the day list as before, **Dining plan** = with no plan a hint card and "+ Add a dining plan", with a plan one card (Quick-Service | Standard, steppers for
  Adults, Children (ages 3-9) and Nights, adult and child price inputs (child only while there are children), the price hint, "Plan cost", "Remove plan"). The selected tab is `pbState.diningTab` (default Reservations;
  reset when Dining is opened from the overview / rail, kept across re-renders and the reservation edit screen). Typing a price writes on `input`; the cost, hint and chips are `[data-live]` pieces.
- **Credit chips** (both tabs, only while a plan exists, `role="group"` "Dining plan credits left"): one per credit kind the plan buys or the reservations use (a Quick-Service plan never has a table chip:
  a saved table credit is cash there), a 3-column grid: label, "10 left" (or "−2 left"), "2 of 12 used". **Once a child is on the plan or at a plan-paid meal** (`dpAgeBalances` non-null) each chip instead
  shows a line per age group, "3 adult left" / "2 child left" (`.dp-chip-age`, chip `ages`), the "n of N used" pair moves to the chip's `title` ("Adults: 5 of 8 used · Children: 2 of 4 used"), and the chip
  takes the worse group's state; an adults-only plan keeps the single number. `dpChipState(left, total)` (model, Node-tested): **ok** (above 25% of the total left) `--c-good` on `--c-good-soft`; **low** (left > 0 and at most
  25%) `--c-ink` on `--c-sel` with a `--c-countdown` border; **out** (left <= 0, overdrawn included) `--c-accent` on `--c-accent-soft`. The state is a class (`is-ok` / `is-low` / `is-out`) and the number is in the text.
- **"Pay with"** (phone edit screen, desktop inline card; only while a plan exists; `dpReservationView(res, plan, dining, restaurants)`, `mode`): a restaurant that takes a credit gets one select (`res-pay`) with
  two choices, Cash or its own credit ("Table-service credit" / "Quick-service credit"); a `credit: 'none'` restaurant gets no control; only a restaurant with **no plan data** keeps the full select (Cash /
  Table / Quick / Snack) and the 2-credit checkbox (`res-two`, table only). **Picking a restaurant on a trip with a plan sets Pay with to its credit** (`selectDiningRestaurant` through `setReservationPlan`;
  nothing for a none or no-data restaurant). There is no "Uses N credits" line (the header badge and the credit chips say it): the one live line (`rescr-<id>`) is only the over-the-plan warning ("2 table-service
  credits over the plan", warning colour; by age once the chips split, `dpOverText`: "2 adult and 1 child table-service credits over the plan", naming only a group the reservation has). **While a credit pays** the Adult / Child price inputs are not rendered (the values stay on the reservation, so Cash brings them back) and the card's party line reads
  "Cash value $138" (`pbReservationParty`); the reservation card's price slot shows the credits ("8 table credits" on desktop, "8 credits" on the phone) instead of $0.
- **Harness**: `dining-plan` / `dining-plan@phone` assert the whole flow (`scripts/screenshot-dining-plan.js`); `dining-plan:reservations`, `dining-plan:editor` and `dining-plan:reservation` (also `@phone`) are the
  screenshots; `sheets:load-v2-guests` also loads a v4 tab with two per-room plans and asserts the fold. Pure tests: `tests/dining-plan-costs.test.js`, `tests/dining-plan-model.test.js`, `tests/sheets-model.test.js`.
- **Search badge** (`dpSearchBadge`; data: `diningPlan` in `data/dining-data.json`): while the trip has a plan, add-a-meal results show "2 credits" (the meal searched for, or "2 credits at lunch and dinner") or
  "Not on plan". Reservation cards have no credit warnings any more: the data decides the credit and the count, so nothing can disagree with it.

## Reservation cards

One compact card on the phone list (`prReservationHtml`) and the desktop Dining editor (`dbReservationHtml`, collapsed). Always two rows (`prResLine1Html`, `prResLine2Html`, shared; `css/phone-budget-items.css` `.pb-res-*`):

- **Line 1**: only the name, the Mickey mark, and the price slot pinned right. The last word and the mark share a `white-space: nowrap` span (`prNameHtml`, `.pb-nowrap`), so a wrapped long name never strands, clips or hides the mark; names are never truncated. The price slot is the cash amount, or the credits while a plan pays (`prResAmountText`: desktop "8 table credits" / "2 quick credits", phone "8 credits"; from `pbReservation(...).credits = { n, kind }`, which reads `reservationCredit` / `reservationCredits` so it agrees with the chips). Credits are 13px in `--c-good` (`.pb-res-amt.is-credits`), smaller than a dollar price, so a long name keeps its room; the 800px panel fits "Regal Eagle Smokehouse: Craft Drafts & Barbecue" and "Story Book Dining at Artist Point with Snow White" + mark beside their credits on one line.
- **Line 2**: time, then meal · park, then "N guests" (`pbResGuestsText`: only when the party isn't the whole trip), then the Annual Pass icon, then the character faces as the small overlapping minis (`cdCompactHtml`: a `<details>`; open, it takes the whole row and shows the full lineup under the faces), then the chevron button (`.pb-chev`, `margin-left: auto`, `order: 2`, so it stays at the card's right edge). The minis carry `margin-left: auto` too, so they sit at the right edge with the chevron straight after them (as in the mockup). Phone line 2 is 12px text with 4px gaps and never wraps (`flex-wrap: nowrap`; only open faces wrap, via `:has(.cd-compact[open])`), so the chevron always stays at its end; when the row is short of room the time text wraps inside its own box. At 402px (iPhone 17 Pro) time · meal · Wilderness Lodge, the Annual Pass icon, 4 faces and the chevron share one row.
- **Gone from the compact card**: the Reservation badge, the plan-credits badge, the faces row with names, the party line, the Edit button. (`pbReservation` no longer returns `badges`.)
- **Phone**: the whole card (and its chevron) opens the edit screen as before (`data-act="dining-edit"`; `onBudgetClick` ignores taps inside a `details` so the faces and the Annual Pass note open in place). Line 1 uses the restaurant's optional `shortName` (`data/dining-data.json`, curated, see `docs/dev/dining-menu-api.md`); the full name stays in the edit screen, the open desktop form and on desktop.
- **Swipe to delete (phone)**: a left touch swipe slides the card (`.pb-swipe > .pb-res`, `touch-action: pan-y`) over a Delete button (`.pb-swipe-del`, 88px, `--c-accent` / `--c-on-primary`; `visibility: hidden` until the card is being swiped or open, so it is out of the tab order). Let go past half the button or flick left and it stays open; a tap on Delete removes the reservation (`removeDining`, no confirm step and no undo, so a full swipe alone never deletes); a tap on the open card or anywhere else on the screen closes it; one card open at a time; a re-render closes it. After a delete the list redraws in place (focus goes to that day's "+ Add" with `preventScroll`). Touch and pen only (a mouse click still opens the card); keyboard and screen-reader users keep "Remove reservation" on the edit screen. Files: `js/budget/swipe-model.js` (pure: `swAxis`, `swOffset`, `swSettleOpen`; `tests/swipe-model.test.js`) and `js/budget/swipe-delete.js` (pointer events on the Budget screen, a capture-phase click handler, so `onBudgetClick` never sees Delete or the click that ends a drag). The desktop cards don't swipe.
- **Desktop**: collapsed by default. A click on the header (not on the faces or the Annual Pass note) or on the chevron `<button data-act="db-res-toggle" aria-expanded>` opens the form in place; one card is open at a time; Done or the header closes it; "Remove reservation" lives only in the open form. A newly added reservation opens expanded (`dbPick`). Which card is open is `dbState.open` in `desk-budget.js` (not in the saved trip), decided by the pure `dbNextOpen(open, id, added)` in `desk-budget-model.js`; it resets when the editor opens or another item is chosen. The open card's header is the same two lines with the time-first `deskSub` as line 2; the form (`dbFormHtml`) is the faces row, fields, Pay with, then the party line with Done and Remove.
- **Check times**: a tinted pill (clock icon) at the end of header line 2 (the phone edit screen's park · meal · time line says "Times", `head.times` in `prHeadHtml`; the open desktop card's line 2 says "Check times", before the chevron) links to Disney's booking page with the party and date filled in, `https://disneyworld.disney.go.com/dine-res/restaurant/<slug>/<party>/<YYYY-MM-DD>/` (`pbCheckTimesUrl` in `phone-budget-model.js`, `prCheckTimesHtml` in `phone-budget-render.js`, `.pb-times-pill` in `css/phone-budget-items.css`; 30px tall, a 44px tap height from `::after`). The slug is the last part of the restaurant's `menuUrl` before `/menus/` (matches Disney's `dine-detail` `urlFriendlyId` for all 83 reservable restaurants, checked 2026-12-07); party = adults + children (at least 1). No link (an empty `data-live="times-<id>"` slot, so typing a new date or party updates it) when the restaurant takes no reservations, is `closed`, has no menu link, or the reservation has no date. Signed out, Disney asks for a sign-in first and then keeps the party and date. Times themselves are not fetched: Disney's availability API needs the user's own login. Not on the compact card: on the phone the whole card is one tap target, and its line 2 is already full at 402px.
- **Menu**: a "Menu" pill just before Check times, in the same live slot (`prMenuHtml`), opens the restaurant's `menuUrl` in a new tab (`pbMenuUrl`: hidden for a closed restaurant or without an https link). It needs no date and shows for places that take no reservations.
- Credit mismatch warnings no longer exist (the data decides the credit); the over-the-plan line is inside the Pay with control, which is in the open form only.

## Character dining faces

The handoff's option B: a booked character reservation gets **one compact row** under its name and sub line, phone card (`prReservationHtml`) and desktop card (`dbReservationHtml`) alike: overlapping 26px round faces,
the names (one line, ellipsis), a chevron. It is a `<details>` / `<summary>` (keyboard and screen readers for free, no script); open, it shows "Characters at dinner · <theme>", a grid of 44px faces with the name
and the costume caption (blank where the costume isn't verified: no guessed costumes), and the small print ("Characters aren't guaranteed." / "Rotating lineup: you may not meet everyone.", plus "Costumes change
with the season." for `seasonal`). **Meal-aware**: a meal without characters ('Ohana dinner) shows one muted line instead, "No characters at dinner. Characters are at breakfast only." ('special' is left out of the
words). Add-a-meal results (phone sheet and desktop panel share `pbDiningResultsHtml`) show the faces (`role="img"`, labelled "Characters: ..." since they sit inside the result's button) and the character meals
unless they are at every meal ("breakfast and dinner", "breakfast only"); no names. A booked reservation's row is described in "Reservation cards" (the compact card shows the minis only, `cdCompactHtml`; the open desktop form keeps the row with names, `cdReservationHtml`).

- **Data**: each restaurant's curated `characterDining` (`characters[].emoji` is a file in `icons/characters/`, `costumeMatch`), see `docs/dev/dining-menu-api.md`. A character without an image shows its initial.
- **Rings**: `--c-accent` when the emoji's hat or accessory matches the restaurant's costume (`costumeMatch`), else the theme role `--c-char-ring` (Castle `#9fb3d6`, Main Street a tan, since its accent is blue,
  Park Day a light teal).
- **Annual Pass discount icon**: the Annual Pass logo (`icons/annual-pass.png`, `prApHtml`) on reservation cards and search results, only while the trip's Annual Pass switch is on (`pbApDiscount` gives `ap: { label, terms }` from `annualPassDiscount`; every restaurant in the data is 10%). Hovering (only with a real pointer, `@media (hover: hover)`: iPhone keeps `:hover` after a tap, so the note wouldn't close) shows a note with "Annual Pass: 10% off" and Disney's terms; on a card the icon is a `<details>` summary, so a click or Enter keeps the note open (the note sits inside the summary: a closed `<details>` renders nothing else; on a card it hangs from line 2, not the icon (`.pb-res-l2` is its containing block): full width on the phone, so it can't run off the screen, and narrow at line 2's right edge on the desktop card). A search result is itself a `<button>`, so there it is spans only: hover, plus the label for assistive tech. Display only: the cost math is unchanged. Styles in `css/character-dining.css` (`.pb-ap`).
- **Badges stay on existing lines**: on a search result they fold into the sub line; reservation cards have no badges (see "Reservation cards"). The name's last word and the mark share a `white-space: nowrap` span (`prNameHtml`), so a wrapped long name never strands the mark; names are never truncated. The Restaurant dropdown shows the name only (open names are unique); the phone edit header shows park · meal · time (`pbReservationWhen`).
- **Files**: `js/budget/character-dining-model.js` (pure: `cdReservationView`, `cdSearchView`, `cdMealWords`), `js/budget/character-dining-render.js` (pure: `cdReservationHtml`, `cdSearchHtml`),
  `css/character-dining.css` (faces, row, panel, the `is-warn` badge); the views ride on `pbReservation(...).chars` / `pbDiningSearch(...).chars`. Re-renders on a `change` (meal, Pay with, 2-credit) refresh
  them; an open lineup closes when the editor fully re-renders.
- **Tests**: `tests/character-dining.test.js` (model, markup, the cards, every lineup's icons exist), `tests/dining-plan-model.test.js` (warnings, search badge), `tests/phone-budget-model.test.js` (AP discount), `tests/phone-budget-render.test.js` (AP icon and note).
  Harness: `characters` / `characters@phone` assert the rows, the keyboard, the badges, the warning clearing and the search (`scripts/screenshot-characters.js`); `characters:search` (also `@phone`) is a screenshot.

## Key booking dates

When dining reservations and Lightning Lane open for the trip, worked out from its hotel stays (owner approved the mock-up 2026-12-07). Shown
only once a trip is loaded, and only before it starts (`keyDates` returns `[]` from the first trip day on).

**Rules** (`KD_KINDS` in `js/planner/key-dates-model.js`, one row per kind; a new kind such as final payment is a new row plus its text):
- Dining: an on-site stay books its whole stay, check-in to check-out capped at 10 nights, 60 days before check-in at 6am ET. Off-site days
  book one day at a time, 60 days before each day (one grouped entry with `perDay`; it counts down to its next day still ahead).
- Lightning Lane: an on-site stay books check-in to check-out, capped at 14 days, 7 days before check-in at 7am ET. Off-site days book 3 days
  before the ticket's first day, taken as the trip's first day (so a split stay's off-site days open 3 days before the trip, as in the mock-up).
- On-site = `hotelTier(h, resortTier)` is non-empty: every listed resort (Swan, Dolphin and Swan Reserve included: Disney counts them for the
  60+10 dining window and the 7-day Lightning Lane window) and a typed-in hotel with "Gets Early Entry" ticked. Split stays: each stay gets its
  own window; a day two stays share goes to the earlier check-in; days past a cap and days with no on-site stay fall back to the off-site rule.
- Past dates show "Open now" (no add-to-calendar button).

**Where**
- Phone Plan: `.phone-keydates` (static, between the summary card and the agenda, Plan tab only) holds a one-line banner button with the next
  date ("Dining opens Fri, Mar 19" / "6:00 am · in 102 days · 3 more dates"); tapping it opens the Key dates bottom sheet.
- Desktop: `.dk-kd`, a pill beside the top bar's countdown ("Dining opens Mar 19 · 102 days"; below 1280px the bar is full, so the
  "Dining opens" span, `.dk-kd-kind`, is hidden and the aria-label keeps the whole text); it opens the same dialog as a popover under it.
- The dialog (`.kd`, `role="dialog"`, one markup for both, styled like price-by-day): two-line rows (date block, kind + stay, time · days ·
  countdown) with an add-to-calendar button that downloads a `.ics` (Eastern time with a `VTIMEZONE`, alerts the day before and 15 minutes before (`KD_ALARMS`); off-site dining gets
  one event per day). Focus: title on open, Tab trapped, Escape / Done / backdrop close, focus back to the opener.
- Budget editors: the Dining and Lightning Lane headers (phone and desktop, via `pbHead` -> `head.booking` -> `prHeadHtml`) show a
  "Booking opens …" badge, with later windows (off-site days, a second stay) as smaller chips. Over a plain-text math line the badge comes first on the
  same row ("Booking open now  $0 meals + $0 plan"; `prMathWithBooking`, `.pb-booking-row`, wraps on a narrow screen). In Lightning Lane with one or two pass tiles
  the date is the next tile in that row instead (`kdTileHtml`, `.pb-pass.is-booking`, owner's call): "Opens" / "Dec 17" (a third tile on a
  phone has room for about that; the full sentence is its aria-label); the chips, if any, stay on a line below. With no picks or with all three
  passes (Premier on) it stays the full-width badge.

**Data in**: `renderKeyDates()` runs at the end of `renderPhoneSummary` and `renderDeskBar`, so it follows every `recalcTotals` (hotel or date
change) and load. The three scripts load after `phone-render.js` and before `phone.js` (whose render calls it at load); the listener wiring waits
for `DOMContentLoaded` because it needs `PHONE_QUERY`. Tests: `tests/key-dates-model.test.js`, `tests/key-dates-render.test.js`.

## Itinerary

Every trip day as a timeline of what is planned (option D of the mock-ups https://claude.ai/artifact/RQ2iBkLvz2SaYjHg6pSmPx, owner's pick 2026-12-16: a tab, plus B's timeline).
One card per day: the heading ("Wed, Jan 6"), the day's park(s) or "Arrival" / "Departure" on the first / last day when there is no park, a "Today" pill during the trip;
inside it a row per item: the time (or a muted label: "Check-in", "Check-out") in `--c-primary`, a dot on a line, then the name and one muted line.

**What shows** (`buildItinerary` in `js/planner/itinerary-model.js`, from `buildAgenda`'s days and the planner data, plus the budget):
- Flights: "Flight lands" on the first day, "Flight home" on the last (`arriveAt` / `departAt`; a time on any other day is left out, as on Plan).
- Hotels: check-in (with the nights) and check-out on those days only; sorted at Disney's 3 PM / 11 AM, except that on the fly-in day check-in comes right after "Flight lands", with "Arrive about 10:55 AM · Mears, ~2 hr" under it (`lbHotelArrival`: our own
  estimates by the Getting around kind, Mears 2 hr, rental car 1 hr 30, Uber / Lyft 1 hr 15, the first you have in that order; none for own car).
- The day's main park (`itinMainPark`; owner's rule 2026-12-16: by the Multi Pass picked, never by fixed park order): the park of the day's Multi Pass;
  else of a Premier Pass; else the only park with a plan (picks, a dining reservation whose restaurant `location` is a park, a paid event there); else the park
  of the earliest meal; else none. The app stores no park per day, so this is a guess. The main park's row is at its opening time (the Early Entry time when Plan
  shows Early Entry), "Open 9:00 AM – 10:00 PM". Every other park with a plan is a park hop: no time, "Park hop · open …", just before its first meal or Lightning Lane
  return time there (owner feedback 2026-12-17), else at 1 PM, no Early Entry (a Guardians ride at EPCOT had taken the Early Entry of a Hollywood Studios Multi Pass day). With no main park every park shows
  "Open …" with no time and no Early Entry. The day's label lists the parks in the order you get to them. A park row shows the park's logo before its
  name (`.it-picon`, the Plan's park-tab SVGs, `alt=""`; owner request 2026-12-17).
- Fly-in day (owner feedback 2026-12-16): Early Entry shows only when the flight lands before it starts, and a park already open when you land comes right after
  "Flight lands" with no time.
- Lightning Lane: one untimed row right after the park: Premier, Multi Pass, then the Single Pass rides without a time, in the pass colours
  (`--c-ll-premier` / `-multi` / `-single`), "(2 riders)" when not the whole party. No prices: money stays on Budget. A ride with a saved return time is its own row at
  that time (title in its pass colour, then the pass logo (`icons/ll-multi-source.png` / `ll-single-source.png`, alt text the pass name) and the window
  in full, "2:35 PM – 3:35 PM", on one line (`.it-when`, nowrap; the name above may wrap; owner's pick 2026-12-17, "back …" read as unclear); a Single Pass ride
  not the whole party rides shows "2 riders" under the time; the window is one hour), so the untimed row only lists what has no time; the Multi Pass
  stays on it until one of its rides has a time (owner feedback 2026-12-17; add more rides from a timed row's sheet). Both kinds of row are buttons that open the Return time sheet (below). The untimed row is not tappable while only a Premier
  Pass is picked (nothing to time).
- Dining reservations by time ("Dinner · Polynesian · 4 guests"); a reservation with no time sorts by meal with a blank time.
- Extras with a date: a paid event (kind `event`) at its park's schedule start time (its "Special Ticketed Event" entry), accent dot and name; a custom extra last.
- Left out: free park shows and every-day events (Plan has them), transport (no times).

**Where**
- Phone: a fourth tab, Plan · Itinerary · Budget · Trips (`data-tab="itinerary"`, `.phone-itin`); the heading row is a band in `--c-head` with Copy text.
- Desktop: a "Day by day | Itinerary" switch (`.dk-viewsw`, `aria-pressed`) above the week strip; Itinerary sets `body[data-desk-view="itinerary"]`, which hides the
  every-day events, strip and day detail and shows `.dk-itin` (cards in a grid, `minmax(300px, 1fr)`); the budget column stays. Not saved: a reload opens Day by day.
- Opening it during the trip scrolls today's card to the top (`revealItineraryToday`).
- Copy text (`itineraryText`): the trip name and dates, then each day and its rows as plain text, through `navigator.clipboard`; the status line says "Copied" or
  that the browser blocked it (logged with `console.warn`). Hidden while nothing is planned.

**Return times** (owner's pick, option A + autosave, 2026-12-17): `llTimes` (`js/planner/ll-times.js` owns the global; rules in `ll-times-model.js`, markup in
`ll-times-render.js`). A time whose pick was later removed (Single Pass ride dropped, Multi Pass unticked) stays in the list but is not shown, so picking the ride again
brings it back; it is not pruned (a few small entries cost nothing, and pruning would lose a time on an accidental untick).
- Sheet: one `section.lt` + `.lt-backdrop` in `index.html` (no ids): a bottom sheet under 1000px, a centred dialog at 1000px+; Esc, the close button and the backdrop close
  it, `trapDialogTab` traps Tab, focus goes to the title and returns to the row. Heading "Return time", the day and park; a Ride `<select>` (Single Pass picks with riders
  above 0, then the park's Multi Pass rides when its Multi Pass is picked that day; opened from a timed row it starts on that ride); a big readout ("2:35 PM", "Return until
  3:35 PM"); a native `<input type="range">` (step 5, from the park's opening, Early Entry's when that day shows it, to closing; past midnight stops at 11:55 PM) with
  44px minus / plus buttons and hour labels; Clear time; a status line. No Save button. A ride with no time starts at open + 1 h and is not saved until the slider moves.
- Multi Pass rides: `GET https://api.themeparks.wiki/v1/entity/<parkId>/live`, fetched the first time the sheet opens on a park with its Multi Pass picked (8 s timeout),
  parsed by `lltParseReturnRides` (attractions with a `RETURN_TIME` queue, sorted); a good list is cached for the session, a failure is not (the next open retries).
  A bad response, timeout or empty list is logged with `console.warn` and the sheet asks for a typed "Ride name" instead (an "Another ride…" option when Single Pass rides
  exist). A Multi Pass ride with a saved time stays offered even if it leaves the live list.
- Autosave (`lltCreateAutosave`, timer and save injected, Node-tested): each change (a drag released or a keyboard step, minus / plus, Clear, a typed ride) updates `llTimes`,
  calls `markDirty()` and `renderItinerary()`, then the whole-trip `saveToSheet()` runs 2 s after the last change, and at once when the sheet closes with a save pending.
  A save already in flight (`saveInFlight`) is retried after 1 s, never dropped; signed out, the change stays an unsaved edit like any other. The status line shows Saving…,
  Saved, the failure text or the sign-in hint. The readout updates on every `input` event; state, dirty tracking and the Itinerary redraw happen on `change`.
- Copy text lists a timed ride at its time ("2:35 PM  TRON · Single Pass · 2 riders · 2:35 PM – 3:35 PM", the pass in words). Tests: `tests/ll-times-model.test.js`, `tests/ll-times-render.test.js`,
  and the return-time cases in `tests/itinerary-model.test.js` / `tests/itinerary-render.test.js`.

**Leave-by times** (decided 2026-12-17: Disney transport only in v1; `js/planner/leave-by-model.js`): each timed Lightning Lane return and each dining reservation
with a time gets a third line, "Leave 9:15 AM · Skyliner, ~25 min" (`.it-leave`, `--c-primary`, 12px; Copy text appends it after " · ").
- Aim: a return at its window's start, a reservation 10 minutes early (`LB_EARLY`); rounded down to 5 minutes; none when it would be before midnight.
- From: the hotel slept in the night before (`lbStartPlace`: check-in before the day, check-out that day or later), then each *fixed* row moves you to its place: the main
  park's timed opening row, a timed return, a timed reservation (restaurant `location`), a check-in, a paid event with a start time (on the fly-in day, also a park already open when you land). Untimed rows (a park hop, an
  untimed park, the untimed Lightning Lane row, a meal with no time) do not move you, so a hop ride leaves from the main park. A flight leaves you nowhere known: no
  line until a check-in or a park opening. The park opening itself gets no line (ROADMAP #30).
- Places: the four parks, Disney Springs, and resort places named as the dining data names restaurant locations ("Polynesian", "Swan and Dolphin"); villas share
  their resort's place. Off-site and Lakeshore Lodge (transport not announced) have no place. `tests/leave-by-model.test.js` fails when a picker hotel or a dining
  `location` has no place (water parks and Four Seasons are left out on purpose).
- Legs (`lbTravel`): resort ↔ park or Disney Springs from `LB_TRAVEL` (the usual best mode + door-to-door minutes, either way); park ↔ park from `LB_PARK_TO_PARK`;
  staying in the same place (two stops in one park, dinner at your own hotel) has no line: a leave-by shows only when you change places (owner, 2026-12-17); resort ↔ resort only inside
  `LB_RESORT_GROUPS` (EPCOT-area walk, monorail loop, Skyliner) or `LB_RESORT_PAIRS`; anything else (a park ↔ Disney Springs: Disney runs
  nothing) has no line either. Minutes = ride time (MagicGuides, Mar 2025) + a wait allowance: bus +20, monorail +10, boat +10, Skyliner +5, walk +0. Tune from real trips.
- `buildItinerary` sets `place`, `anchor` and `leaveKind` on its rows and calls `lbAddLeaveTimes` on each sorted day; the row gets `leave: { min, time, mode, mins }`.

**States**: loading ("Loading your itinerary…", `aria-busy`), a failed first load (Try again: `load()`), no trip yet ("Go to Trips" on the phone), no schedule,
nothing planned on any day (one message and "Go to Plan"), a day with nothing ("Nothing planned yet").

**Data in**: `renderItinerary()` (`js/planner/itinerary.js`) paints only the view on screen. `renderPhoneAgenda` (every load and loading state), `recalcTotals` (every
budget edit) and `setPhoneTab` call it, so dining, hotels, flights and extras edited elsewhere are current. The three scripts load after `phone-load.js` and before
`phone.js` (whose first render calls it). Tests: `tests/itinerary-model.test.js`, `tests/itinerary-render.test.js`. Not built yet: tap any other row to open its editor,
print layout, calendar export, a "park for this day" choice.
