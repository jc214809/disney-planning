# Sheets notes

Read before changing Google Sheets sync, trips or saved-trip state.

## Sheets file map (full rows)

| File | Owns |
|---|---|
| `js/sheets/sheets-model.js` | Pure Sheets rules: state <-> sheet rows, starter state, error text, `STATE_VERSION` + `migrateState` (saved-trip versions: `docs/dev/redesign.md`; `skippedParkDays` and `ticketChildPerDay` (step 11) and `extras` (step 10, `[{id, kind, name, date?, amount}]`, cleaned on load by `normalizeExtras`) need no step: their defaults are static, so a tab without them loads the `blankAppState()` values; the v1 step adds `llppIncluded: []`, the v2 step adds `guests`: Mears ages when Mears is on, else every traveler as ages 10+; the v3 step adds `otherTransport`: 0 when Mears was on (the old `transport` was Mears' price), else the old `transport`; `STATE_VERSION` is 4) (Node-tested) |
| `js/sheets/sheets-auth.js` | Google OAuth (gapi + GIS) sign-in/out, reconnect, workbook lookup, shared Sheets state (`signedIn`, `accountInfo`, `reconnectPending`); redraws the account UI through `refreshTripsUi` |
| `js/sheets/sheets-data.js` | Dirty flag (`markDirty` / `clearDirty`, `saveInFlight`) + unsaved banner, Save, Load, Rename (saves first); every dirty / saving change calls `refreshTripsUi` |
| `js/sheets/sheets-trips.js` | The hidden trip list (`#header-trip-select`, read by the trips UI), tab list on sign-in, name display, Delete (in-page confirm) |
| `js/sheets/sheets-ui.js` | Trip switching (`onTripSelectChange`, the 4c unsaved prompt, `doTripSwitch`) and the Delete modal wiring (runs on `DOMContentLoaded`) |
| `js/sheets/trips-model.js`, `trips-render.js`, `trips-ui.js`, `new-trip.js` | The trips and account UI (step 14, `docs/dev/redesign.md` "Trips and account"): it only calls the flows above; `new-trip.js` is the New Trip sheet (`createNewTab`, `starterState` with `guests`) |

## Trip start dates (dropdown year grouping)

`loadTripStartDates` (`sheets-trips.js`) reads `A1:B5` of every tab in the one existing `values.batchGet` (one range per tab, no extra calls) and `startDateFromRows` (`trip-sort.js`, pure) finds the `startDate` row **by key**. Never read a fixed row for it: `getAppState` writes `stateVersion` first (since #23), so `startDate` is not row 2, and the first keys may change again. Tabs without a usable `startDate` fall back to the month/day in the title. Regression: `tests/trip-sort.test.js` and the `sheets:signin-start-dates-versioned` harness state.

## Trips UI and the Sheets flows (step 14)

The buttons (sign in / out, Save, Rename, Delete, New Trip, trip tap) live in `trips-ui.js` / `new-trip.js` and call `signIn`, `signOut`, `saveToSheet`, `renameCurrentTab`, `openDeleteTripModal` + `deleteCurrentTab`,
`createNewTab` and `onTripSelectChange` unchanged; do not add Google logic there. State the UI reads: `signedIn`, `reconnectPending`, `accountInfo`, `currentSheetName`, `currentSpreadsheetId`, `stateDirty`,
`saveInFlight` and the options of `#header-trip-select`; the account (`accountInfo`: Google userinfo `{ email, name, given_name, picture }`) is read by `loadUserProfile` after both an interactive sign-in and the automatic reconnect on load, and `tripAccountView` (`trips-model.js`) merges it with the remembered `sheets_user_email` until it arrives. The userinfo scope is `userinfo.profile` only, so Google returns no `email` (the avatar then comes from the name and the email shows only from the stored key); adding `userinfo.email` to `SCOPES` would fix that but asks existing users to consent again; a change to any of them must end in `refreshTripsUi()` (the setters above already do). **Signed out there are no trips and no Save** (the owner's rule, no
local-only trips). `saveToSheet` returns false while a save is already running. **New Trip** saves the open trip first when it has unsaved changes (the starter state would otherwise replace them without a
prompt, as it used to) and aborts, staying in the sheet, if that save fails; it validates the dates with `validateTripRange`, saves `guests` (`starterState(start, end, guests)`; `travelers` is their total) and no
hotel. localStorage keys are unchanged (`sheets_spreadsheet_id`, `sheets_user_email`, `sheets_tab_name`, the reconnect keys; `theme`); nothing else about a trip is stored on the device.
- Always build A1 ranges with `sheetRange(name, a1)` (`sheets-model.js`): it doubles a straight apostrophe (`Foster's` -> `'Foster''s'!A1`; a curly ’ is left alone). Never interpolate a tab name into a range by hand. Harness: `sheets:*-apostrophe`.
- **Invariant: never save data to a tab it was not loaded from.** `loadedSheetName` (`sheets-auth.js`) is the tab whose data is on screen; it is set only after a successful load (`loadFromSheet`, also the blank-tab path), create (`addTripTab`) or rename, and cleared while a load is half-applied and on sign-out. `saveToSheet` and `renameCurrentTab` (so also save-before-switch, save-before-new-trip, save-before-rename) refuse with a "Not saved" error toast unless `canSaveTo(loadedSheetName, currentSheetName)` (`sheets-model.js`). `loadFromSheet` resolves true/false and a failed load must leave the screen untouched: `doTripSwitch` (`sheets-ui.js`) then restores `currentSheetName`, `sheets_tab_name`, the trip list, the name and the dirty flag to the previous trip (`setOpenTrip`); on page-load reconnect a saved tab that fails to load is not left open (`currentSheetName` null, so nothing is saveable until a trip is opened). Origin: a failed load of "Foster's Birthday" left the app pointing at it with another trip's data, and Save overwrote it. Harness: `sheets:switch-load-fails-save`, `sheets:save-mismatch-refused`, `sheets:reconnect-tab-load-fails`.
