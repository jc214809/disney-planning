# Roadmap

What's planned for the Disney Trip Planner. The app links here from the account menu (desktop) and the Trips tab (phone). Open items are numbered for reference ("do #3"); a number is not a priority.

## Next up

### Dining

6. **Find new restaurants.** The weekly dining check only covers restaurants already in `data/dining-data.json`; nothing finds ones Disney adds. Add `scraper/dining/find_new_restaurants.py` (approach in `docs/dev/dining-menu-api.md` "Finding restaurants we don't have"): one themeparks.wiki `children` call, match each `RESTAURANT` entity's facility id against our `disneyId`s, and describe the unmatched ones via the menu API (`searchTerm` = facility id). About 150 are missing today, mostly lounges, kiosks, pool bars and to-go windows, so keep a curated ignore list (like the events scraper's `IGNORED_HEADINGS`) and only report ids not on it or in the data. Run it in `scrape-dining.yml` and put new finds in the review report for a person to add; never write the curated file. API calls per run: 1 list call + 1 menu call per new id.

### Desktop budget editor

7. **Desktop budget editor header: two lines.** Today title, math line, amount and close share one row (`.pb-title-row`, `css/desk-budget.css`), so a long math line (Lightning Lane: "Picked on Plan · Multi Pass $140 · Single Pass $200") wraps in the middle. Line 1: title left, amount pinned right, close button in the corner; line 2: the math line, full width, muted. Annual Pass on Tickets: the amount shows "$0" (always a number), the AP logo moves beside the title as a badge, and the math line reads "Annual Pass · nothing to buy for this trip". Phone can follow if it reads better there.

### Budget: new options

10. **Type in your own hotel.** The Resort picker only offers the built-in Disney list (`RESORT_GROUPS`, `js/app/app-constants.js`) plus "Off-site / Day Guest", so a Disney Springs hotel, Four Seasons, Shades of Green, a Universal hotel or an Airbnb can't be named. Add "Other hotel…" at the bottom: a name field plus a "Gets Early Entry" checkbox (some non-Disney hotels do; today Early Entry is inferred from the Disney tier), with rate per night / whole stay as now. Saved-trip change: new hotel fields need `STATE_VERSION` + `migrateState` defaults (`docs/dev/sheets.md`) and the `sheets:load-missing-keys` check; escape the typed name everywhere it shows. Phone and desktop share the Hotels editor.
11. **More ways to get around (Transport).** Today: Mears Connect plus one "other" amount. Split it into (1) airport transfer, pick one: Mears Connect (as now), Uber/Lyft (cost per ride × one way / round trip), rental car (daily rate × trip days + gas), own car (no transfer); and (2) getting around: Disney buses / Skyliner / monorail (free note), hotel parking when there's a car (per night by the hotel's Disney tier × nights), theme park parking for off-site guests only (daily fee × park days; Disney resort guests park free). Keep the "other" amount for one-offs. Rates are editable defaults; look up Disney's current parking prices when building, don't guess. Saved-trip change: `STATE_VERSION` + `migrateState` defaults, existing Mears/other values carry over.

### Logos and icons

14. **Bring back the logo.** It was dropped with the old header bar in the redesign. Desktop: a small mark (`icons/logo.svg`, not the wide banner) in the top bar's upper left, before the trip name, with no new row. Phone: not decided. Before building, mock up the phone top with the logo on the left and with it centered, side by side on one page, and pick from that (keep it to no extra row if possible; the fallback is a small header on the Trips tab).
15. **Lightning Lane logo, one colour per pass.** Sources: `icons/lightning-lane-source.png` (blue-to-green; has stray speckles from background removal) and the flat 90px versions `icons/ll-multi-source.png`, `ll-single-source.png`, `ll-premier-source.png`. Redraw once as a clean `icons/lightning-lane.svg` (three simple shapes, `fill="currentColor"`) so one file serves every colour and stays sharp at 16–20px. Colours: Multi Pass #00BF91 (green), Single Pass #287BD1 (blue), Premier Pass #C6A052 (gold), as theme colour roles (`--c-ll-multi` / `-single` / `-premier` in `css/theme.css`), not hard-coded. **Started:** the roles exist (darkened for text: `#00694f`, `#1f5fa3`, `#735a1f`) and the Lightning Lane editor header shows a pill per pass with the 90px PNGs; swap them for the SVG once it is drawn. Contrast on white: blue 4.3:1 is fine; green 2.4:1 and gold 2.5:1 fall under the 3:1 an icon needs, so pick darker shades per theme (keep the hue) and check them in all three themes. Where: next to the Multi Pass and Premier Pass rows (phone and desktop park cards, price by day), and once as a heading for the Single Pass rides, not on every ride. The budget's Lightning Lane item (desktop rail, phone tile and editor header) covers all passes: use the gradient or the blue. No other budget item has an icon today, so either LL is the only one or every item gets one; mock it first.

## Later

16. Premier Pass in the "price by day" dialog.
17. Rest-day styling on the Plan tab for skipped park days.
19. Remove the hidden legacy page parts (old planner grid, old budget panel, old date controls) that some code and the screenshot checks still read.

## Ideas

21. Live Lightning Lane return times. Blocked: Disney's itinerary API refuses browser requests, so it needs a small server-side fetch.
22. Use the MouseTools library for more park data (`docs/MOUSETOOLS.md`).

## Done recently

- Money boxes keep cents: $412.50 stays "412.50" (it showed "412.5"), whole dollars stay whole, and cents no longer mark the box invalid (every budget money box, phone and desktop).
- Reopening the app on iPhone no longer asks to allow a pop-up while the Google sign-in from the last visit is still good (about an hour): the app keeps that sign-in on the device and reuses it.
- Compact reservation cards: two lines on the phone list and the collapsed desktop card (name, mark, price; then time, meal · park, guests, Annual Pass, character minis, chevron), plan credits in the price slot, the form opens in place on desktop (one at a time, Done to close), and a `shortName` for long restaurant names on the phone.
- Simpler reservation form with a dining plan: Pay with is Cash or the restaurant's own credit (set when you pick it, hidden for restaurants that take none), 2 credits come from Disney's data, prices hide while a credit pays ("Cash value $N"), and only an over-the-plan warning remains.
- "Opening your trip…" screen on page load: while a remembered trip signs back in to Google and loads, the page shows a loading screen instead of an empty planner and budget (phone and desktop).
- Trip dropdown and phone Trips list: a divider and a primary-colour label per year, a numbered date column ("5/22–5/26") before each name; years stay oldest first (Joel's call).
- Add-meal search prices children too ("Priced for 2 adults, 1 child"; #69).
- An edit made while a save is in flight stays unsaved (#68).
- Cruise shows in the desktop budget rail only when the trip has one (#70).
- No rename offer after Save; rename from the trip menu (#71).
- Desktop park hours line up with the park name; bigger Annual Pass logo in the budget rail (#72).
- The redesign (`develop`) merged into `main` (#60, #64); the live site now publishes from `main`.
- Desktop reservation card header: two lines (name, mark, price; then time · meal · park and badges), budget panel 760px, no park in the Restaurant dropdown, park · meal · time in the phone edit header.
- Dining plan inside Dining (Reservations | Dining plan tabs, credit chips), one plan for the party.
- Phone park hours beside the park name.
- Home-screen app icon and name ("Trip Planner").
- Disney Dining Plan cost and credits.
- Escaping user text; a failed load can no longer overwrite a saved trip.
