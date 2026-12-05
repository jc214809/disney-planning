# Sheets notes

Read before changing Google Sheets sync, trips or saved-trip state.

## Sheets file map (full rows)

| File | Owns |
|---|---|
| `js/sheets/sheets-model.js` | Pure Sheets rules: state <-> sheet rows, starter state, error text, `STATE_VERSION` + `migrateState` (saved-trip versions: `docs/dev/redesign.md`; `skippedParkDays` and `ticketChildPerDay` (step 11) and `extras` (step 10, `[{id, kind, name, date?, amount}]`, cleaned on load by `normalizeExtras`) need no step: their defaults are static, so a tab without them loads the `blankAppState()` values; the v1 step adds `llppIncluded: []`, the v2 step adds `guests`: Mears ages when Mears is on, else every traveler as ages 10+; the v3 step adds `otherTransport`: 0 when Mears was on (the old `transport` was Mears' price), else the old `transport`; `STATE_VERSION` is 4) (Node-tested) |
| `js/sheets/sheets-auth.js` | Google OAuth (gapi + GIS) sign-in/out, reconnect, workbook lookup, shared Sheets state |
| `js/sheets/sheets-data.js` | Dirty flag + unsaved banner, Save, Load, Rename (saves first) |
| `js/sheets/sheets-trips.js` | Trip dropdowns and name bar, tab list on sign-in, Delete, New Trip modal |
| `js/sheets/sheets-ui.js` | Sheets event wiring (runs on `DOMContentLoaded`), trip switching |

## Trip start dates (dropdown year grouping)

`loadTripStartDates` (`sheets-trips.js`) reads `A1:B5` of every tab in the one existing `values.batchGet` (one range per tab, no extra calls) and `startDateFromRows` (`trip-sort.js`, pure) finds the `startDate` row **by key**. Never read a fixed row for it: `getAppState` writes `stateVersion` first (since #23), so `startDate` is not row 2, and the first keys may change again. Tabs without a usable `startDate` fall back to the month/day in the title. Regression: `tests/trip-sort.test.js` and the `sheets:signin-start-dates-versioned` harness state.
