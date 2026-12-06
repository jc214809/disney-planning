# Roadmap

What's planned for the Disney Trip Planner. The app links here from the account menu (desktop) and the Trips tab (phone). Open items are numbered for reference ("do #3"); a number is not a priority.

## Next up

### Bugs

1. **Bug: the add-meal search prices adults only.** "Priced for 2 adults" and each result's estimate (e.g. 'Ohana $138 = 2 × $69) ignore children: `pbAddView` (`js/budget/phone-budget.js`) passes only `budget.guests.ages10plus` and `pbDiningSearch` (`phone-budget-model.js`) does adult price × adults. Estimate adult × ages 10+ plus child price × ages 3–9 (under 3 free; child prices are in `dining-data.json`), label "Priced for 2 adults, 2 children". Phone and desktop share it. Regression test in the model tests.
2. **Desktop park card: hours sit lower than the park name.** `.dk-park-head` lines its items up by text baseline, but the name's baseline comes from the 22px park icon's bottom edge, not the text, so the hours drop a few px. Line them up on the name text (or center the row); check a two-line park name and the short hours form still look right.

### Dining

3. **Desktop reservation card header.** The park · meal · time line wraps beside the restaurant name and pushes the price off the top-right corner. Keep the header to two lines (less scrolling): line 1 is the name (with the character icon) on the left and the price pinned top right; line 2 is park · meal · time with the badges (Reservation, etc.) after it. Badges stay off the name line so long names don't wrap. Then drop the location from the Restaurant dropdown ("Garden Grill Restaurant", not "… — EPCOT"; open restaurant names are unique), and show park · meal · time in the phone edit screen's header so the location still appears there. Desktop: line 1 must fit the longest name + character icon + price; "Story Book Dining at Artist Point with Snow White" needs ~430–445px but the card row has 402px, so widen the budget panel 700px → 760px, and add a screenshot-harness assertion that the longest character restaurant's top row doesn't wrap. Phone can't fit it (the name alone is 385px), so long names wrap there.
4. **Desktop reservations collapsed until you edit them.** Every reservation in the desktop Dining editor is a full form all the time (~8 rows each). Show the compact card instead (the two-line header above plus the party line), like the phone; clicking it or its Edit button expands the form in place, one open at a time. A newly added reservation opens expanded. "Remove reservation" lives only in the open form.
5. **Simpler reservation form with a dining plan (phone and desktop).** Drop "Uses N credits · N left" (the header badge and the credit chips already say it); show only an over-the-limit warning. While paying with a credit: hide Adult/Child price (keep the values for switching back to Cash) and replace the cash math line with "Cash value $N". Set the 2-credit (signature/dinner show) choice from `dining-data.json` `diningPlan.meals` for the meal, showing the checkbox only for restaurants with no plan data. Default "Pay with" to the restaurant's credit type and hide it for `credit: "none"` restaurants (check what it does today).
6. **Find new restaurants.** The weekly dining check only covers restaurants already in `data/dining-data.json`; nothing finds ones Disney adds. Add `scraper/dining/find_new_restaurants.py` (approach in `docs/dev/dining-menu-api.md` "Finding restaurants we don't have"): one themeparks.wiki `children` call, match each `RESTAURANT` entity's facility id against our `disneyId`s, and describe the unmatched ones via the menu API (`searchTerm` = facility id). About 150 are missing today, mostly lounges, kiosks, pool bars and to-go windows, so keep a curated ignore list (like the events scraper's `IGNORED_HEADINGS`) and only report ids not on it or in the data. Run it in `scrape-dining.yml` and put new finds in the review report for a person to add; never write the curated file. API calls per run: 1 list call + 1 menu call per new id.

### Desktop budget editor

7. **Desktop budget editor header: two lines.** Today title, math line, amount and close share one row (`.pb-title-row`, `css/desk-budget.css`), so a long math line (Lightning Lane: "Picked on Plan · Multi Pass $140 · Single Pass $200") wraps in the middle. Line 1: title left, amount pinned right, close button in the corner; line 2: the math line, full width, muted. Annual Pass on Tickets: the amount shows "$0" (always a number), the AP logo moves beside the title as a badge, and the math line reads "Annual Pass · nothing to buy for this trip". Phone can follow if it reads better there.
8. **Bigger Annual Pass logo in the desktop budget rail.** On the Tickets button it's ~15px tall (`.ap-logo` is 1.15em of the rail's 13px amount text) and barely readable. Size it up in the rail only (about 22px, `.db-nav .ap-logo`) so the other places that share `.ap-logo` don't change; check the row height doesn't grow.
9. **Hide Cruise in the desktop budget rail unless the trip has a cruise.** Today it shows greyed out and opens an "Add a cruise to this trip" screen. Settings already has the cruise toggle, so that stays the way to turn it on. If a cruise is turned off while the editor is showing Cruise, move to another item (today it stays on Cruise and shows "Add a cruise"). Check the phone Budget list does the same.

### Budget: new options

10. **Type in your own hotel.** The Resort picker only offers the built-in Disney list (`RESORT_GROUPS`, `js/app/app-constants.js`) plus "Off-site / Day Guest", so a Disney Springs hotel, Four Seasons, Shades of Green, a Universal hotel or an Airbnb can't be named. Add "Other hotel…" at the bottom: a name field plus a "Gets Early Entry" checkbox (some non-Disney hotels do; today Early Entry is inferred from the Disney tier), with rate per night / whole stay as now. Saved-trip change: new hotel fields need `STATE_VERSION` + `migrateState` defaults (`docs/dev/sheets.md`) and the `sheets:load-missing-keys` check; escape the typed name everywhere it shows. Phone and desktop share the Hotels editor.
11. **More ways to get around (Transport).** Today: Mears Connect plus one "other" amount. Split it into (1) airport transfer, pick one: Mears Connect (as now), Uber/Lyft (cost per ride × one way / round trip), rental car (daily rate × trip days + gas), own car (no transfer); and (2) getting around: Disney buses / Skyliner / monorail (free note), hotel parking when there's a car (per night by the hotel's Disney tier × nights), theme park parking for off-site guests only (daily fee × park days; Disney resort guests park free). Keep the "other" amount for one-offs. Rates are editable defaults; look up Disney's current parking prices when building, don't guess. Saved-trip change: `STATE_VERSION` + `migrateState` defaults, existing Mears/other values carry over.

### Trips and saving

12. **Stop offering to rename the trip after Save.** Trips are now named for what they're for (e.g. "Foster's Birthday"), not by dates and hotel, so the "Rename sheet to \"Dec 24 – Dec 29 · All-Star Sports\"? Rename / Keep current" bar is noise. Remove `offerRenameIfSuggested` / `showRenamePrompt` (`js/sheets/sheets-data.js`), the `.rename-prompt*` rules shared with the unsaved banner in `css/trips.css` (keep the banner's), and the `sheets:rename-prompt-yes|no` harness states; update `docs/dev/sheets.md`. Rename from the trip menu stays. Check whether New Trip still pre-fills a date/hotel name and decide if that goes too.
13. **Trip dropdown: clearer years, dates on the left.** Year headings (`.dk-menu-h`, today 11px muted text) get a divider line above each year and a bolder label, so past years read as separate blocks. Each trip row becomes a fixed-width date column on the left, then the name: "May 22–26  Foster's Birthday" (month once when it doesn't change, "Dec 29 – Jan 2" when it does; no year, the heading has it). Needs the end date as well as the start (`tripStartDates` in `js/sheets/trip-sort.js` only reads `startDate` from each tab's top rows; check `endDate` is in those rows). Same row layout on the phone Trips tab (`trTripRowHtml`). Open question, ask Joel when this is picked up (don't decide it): list the newest/upcoming year first? (Today the oldest year is first.)

### Logos and icons

14. **Bring back the logo.** It was dropped with the old header bar in the redesign. Desktop: a small mark (`icons/logo.svg`, not the wide banner) in the top bar's upper left, before the trip name, with no new row. Phone: not decided. Before building, mock up the phone top with the logo on the left and with it centered, side by side on one page, and pick from that (keep it to no extra row if possible; the fallback is a small header on the Trips tab).
15. **Lightning Lane logo, one colour per pass.** Sources: `icons/lightning-lane-source.png` (blue-to-green; has stray speckles from background removal) and the flat 90px versions `icons/ll-multi-source.png`, `ll-single-source.png`, `ll-premier-source.png`. Redraw once as a clean `icons/lightning-lane.svg` (three simple shapes, `fill="currentColor"`) so one file serves every colour and stays sharp at 16–20px. Colours: Multi Pass #00BF91 (green), Single Pass #287BD1 (blue), Premier Pass #C6A052 (gold), as theme colour roles (`--c-ll-multi` / `-single` / `-premier` in `css/theme.css`), not hard-coded. Contrast on white: blue 4.3:1 is fine; green 2.4:1 and gold 2.5:1 fall under the 3:1 an icon needs, so pick darker shades per theme (keep the hue) and check them in all three themes. Where: next to the Multi Pass and Premier Pass rows (phone and desktop park cards, price by day), and once as a heading for the Single Pass rides, not on every ride. The budget's Lightning Lane item (desktop rail, phone tile and editor header) covers all passes: use the gradient or the blue. No other budget item has an icon today, so either LL is the only one or every item gets one; mock it first.

## Later

16. Premier Pass in the "price by day" dialog.
17. Rest-day styling on the Plan tab for skipped park days.
18. An edit made while a save is still in flight can be marked as saved. Fix the race.
19. Remove the hidden legacy page parts (old planner grid, old budget panel, old date controls) that some code and the screenshot checks still read.

## Ideas

21. Live Lightning Lane return times. Blocked: Disney's itinerary API refuses browser requests, so it needs a small server-side fetch.
22. Use the MouseTools library for more park data (`docs/MOUSETOOLS.md`).

## Done recently

- The redesign (`develop`) merged into `main` (#60, #64); the live site now publishes from `main`.
- Dining plan inside Dining (Reservations | Dining plan tabs, credit chips), one plan for the party.
- Phone park hours beside the park name.
- Home-screen app icon and name ("Trip Planner").
- Disney Dining Plan cost and credits.
- Escaping user text; a failed load can no longer overwrite a saved trip.
