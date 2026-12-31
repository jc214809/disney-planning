# Roadmap

What's planned for the Disney Trip Planner. The app links here from the account menu (desktop) and the Trips tab (phone). Open items are numbered for reference ("do #3"); a number is not a priority.

## Next up

### Logos and icons

15. **Lightning Lane logo, one colour per pass.** Sources: `icons/lightning-lane-source.png` (blue-to-green; has stray speckles from background removal) and the flat 90px versions `icons/ll-multi-source.png`, `ll-single-source.png`, `ll-premier-source.png`. Redraw once as a clean `icons/lightning-lane.svg` (three simple shapes, `fill="currentColor"`) so one file serves every colour and stays sharp at 16–20px. Colours: Multi Pass #00BF91 (green), Single Pass #287BD1 (blue), Premier Pass #C6A052 (gold), as theme colour roles (`--c-ll-multi` / `-single` / `-premier` in `css/theme.css`), not hard-coded. **Started:** the roles exist (darkened for text: `#00694f`, `#1f5fa3`, `#735a1f`) and the Lightning Lane editor header shows a tile per pass with the 90px PNGs; swap them for the SVG once it is drawn. Contrast on white: blue 4.3:1 is fine; green 2.4:1 and gold 2.5:1 fall under the 3:1 an icon needs, so pick darker shades per theme (keep the hue) and check them in all three themes. Where: next to the Multi Pass and Premier Pass rows (phone and desktop park cards, price by day), and once as a heading for the Single Pass rides, not on every ride. The budget's Lightning Lane item (desktop rail, phone tile and editor header) covers all passes: use the gradient or the blue. No other budget item has an icon today, so either LL is the only one or every item gets one; mock it first.

### Dining

31. **"No kids' menu" on the dining plan.** With a child on the plan, restaurants with no kids' menu (Casey's Corner, Ronto Roasters and 31 more) say so in Add a meal and on the reservation; a quick-service one also says a child can order an adult meal for a child credit. Built on the branch `feat/kids-menu-badge`; left to do: check it on screen, merge, then run the dining update so the live site gets the data.

## Later

16. Premier Pass in the "price by day" dialog.
17. Rest-day styling on the Plan tab for skipped park days.
19. Remove the hidden legacy page parts (old planner grid, old budget panel, old date controls) that some code and the screenshot checks still read.

## Ideas

21. Live Lightning Lane return times. Blocked: Disney's itinerary API refuses browser requests, so it needs a small server-side fetch.
22. Use the MouseTools library for more park data (`docs/MOUSETOOLS.md`).
23. Save without Google: keep the trip on the device, plus Export / Import as a file. Today saving needs a Google sign-in and Sheets, the biggest hurdle for new users. Effort M; reuses `getAppState` / `applyAppState` / `migrateState`; needs a decision on the signed-out Trips tab.
24. First-run guide: an empty trip walks you through dates → hotel → park days. Effort S; best after #23.
25. Paid vs still owed: deposit and paid-in-full per budget item, a "still owed" total, and the package's final-payment date among the key booking dates. Effort M; new saved field (`STATE_VERSION` bump).
26. Weather on Plan days: high / low and rain chance per trip day (Open-Meteo, free, no key, non-commercial use). Effort S. Decided (2026-12-13, mock-up "Weather on Plan days"): every day shows a sky icon and the high (phone strip pill under the date; desktop day card, high / low on its own line under the date); the open day's heading has the full line ("Storms after 2 PM · 81° / 64° · 60% rain"); grey icon, ink temperatures, no new colour role. Days past the ~16-day forecast show "Typical for late December: 72° / 52°", no icon. Each park's latitude / longitude go in the `PARKS` table in `js/planner/api.js` (from themeparks.wiki `/entity/<id>` `location`; the schedule response has none): Magic Kingdom 28.4160, −81.5812; EPCOT 28.3762, −81.5494; Hollywood Studios 28.3584, −81.5587; Animal Kingdom 28.3554, −81.5901. Cache the forecast on the device for ~3 hours. Open: one forecast for the day (midpoint) or per park (follows the park tab).
27. Itinerary: tap a row to open what it came from (a reservation in Budget, a Lightning Lane pick in Plan). Lightning Lane rows already open the return-time sheet; the other rows are still plain.
28. Itinerary: a print layout, and adding dining reservations to your calendar (the Key dates already have add-to-calendar).
29. Itinerary: a "park for this day" choice, if guessing the park from your Lightning Lane picks and dining is often wrong.
30. Leave-by times, next steps: a leave-by for the park opening; a trip-wide choice of how you get around (own car, rideshare) with driving times; tune the table after a real trip; a leave-by alarm in the calendar export (#28).
32. Printable itinerary: a clean print / save-as-PDF of the plan and reservations, to send to family. Effort S (print stylesheet); a shared link would be L (needs hosting).
33. Split the cost between families: who pays for which room, meals and tickets, and what each family owes. Effort M; builds on Who's going and the hotel stays; pairs with #25.
34. Ride closures on your dates: flag a Lightning Lane pick or park with a ride closed for refurbishment. Effort L; needs a new weekly scraper and source (themeparks.wiki only has today's status).
35. Ticket prices filled in by date, so total cost can be compared across date options. Effort L; needs a ticket-price source, not yet checked.
36. Fix the GitHub Pages deploy flake (about 1 in 3 fail) by splitting build and publish into two jobs. Effort S.
37. Fix the Getting around screenshot checks: the transport states still drive the removed Mears switch and fail (`docs/dev/redesign.md` "Getting around"). Effort S–M.

## Done recently

- App version: the bottom of the Trips tab (phone) and of the account menu (desktop) show the version you are on and whether it is the latest, with an Update button when a newer one is out.
- Scan a receipt copes with faded Disney receipts: discounts whose minus sign can't be read, a price printed on the size line ("3XL"), and a misread "Loc" line.
- Scan a receipt reads more: the date in every printed form (and it says when it can't find one), the shop's name on Disney shop receipts, and what you bought. The card says "3 items"; tap it for the list, with prices when they add up to the subtotal.
- Menu link: an opened dining reservation (phone and desktop) has a "Menu" button that opens the restaurant's menu on Disney's site.
- Scan a receipt: in Events & extras, take a photo of a receipt (or pick one on a computer) and the app reads the shop, date and total and adds it as an extra, saying how much you spent. Your own Google Drive reads the photo, then the copy is deleted; you need to be signed in.
- Itinerary leave-by times: each timed Lightning Lane return and dining reservation says when to leave and how, by Disney transport ("Leave 9:15 AM · Skyliner, ~25 min"), counted from your hotel or the stop before it. Aim: a return at its window's start, a meal 10 minutes early. Times come from our own resort-to-park table (ride time plus a wait allowance per bus, monorail, boat, Skyliner or walk). No line where Disney runs nothing direct (a park to Disney Springs, most resort to resort trips) or when you're off-site. "Copy text" includes them.
- Itinerary return times: tap a Lightning Lane row on the Itinerary (phone and desktop) to set when a ride's return window starts. Pick the ride (your Single Pass picks, or the park's Multi Pass rides from Disney's live data, or type a name if that can't load), drag the time or nudge it 5 minutes, and the ride gets its own row at that time with its one-hour window. Every change saves to your trip by itself a couple of seconds later (when you are signed in). "Copy text" includes the times.
- Itinerary: a new tab on the phone (Plan · Itinerary · Budget · Trips) and a "Day by day | Itinerary" switch on desktop show every trip day as a timeline: flights, hotel check-in and check-out, the day's park and its hours (Early Entry when your hotel gets it), your Lightning Lane picks, dining reservations by time, and paid events and extras in your budget. During the trip it opens on today. "Copy text" puts the whole plan on the clipboard to paste into a message.
- Dining plan credits by age: once a child is on the plan, each credit chip shows adult and child credits left on their own lines ("3 adult left", "2 child left"), as Disney counts them apart; the over-the-plan warning says which group ran out. Adults-only plans look as before.
- Dining and Lightning Lane editors: the "Booking open now" badge and the totals ("$0 meals + $0 plan") share one line.
- Desktop Plan matches the phone: every-day events show once above the day cards; a day's flight and events (holidays, paid events with their + Add / In budget pill, a park's shows and Extended Evening on your Deluxe nights) sit on one line under the day's heading, so the four park columns stay level; each park column is its name (always one line), its hours with a clock, then the rides, with bold ride names and plain-text prices. Day cards show event names with an icon instead of coloured chips.
- Phone Plan shows one day at a time: a strip of trip days at the top (five showing; swipe it or tap the arrows; each day shows its Lightning Lane total and a star for a holiday or paid event), and a tab per park with that park's Lightning Lane spend, so the parks no longer blend together in one card. A day opens on the park you have picks at, else the event's park. The park's hours lead its panel (with Early Entry), ride names are bold and prices are plain text in the theme colour. Events all look alike (icon, name, one line): every-day events once at the top, holidays and paid events above the parks, a park's own shows and Extended Evening (only on your Deluxe nights) inside that park, with a sparkle on its tab. The flight line has a plane.
- Hotel stays: the Per night | Whole stay switch sits to the right of the rate box, one line instead of two.
- Dining plan: a Quick-Service plan never shows a Table service count; a table-service reservation is cash on it (its Pay with hides), and switching back to the standard plan puts its table credit back.
- Every Walt Disney World restaurant is in the dining list (#6): 146 more (lounges, pool bars, kiosks, to-go windows, the Swan and Dolphin restaurants), with Disney's price band, menu link, dining-plan credits and Annual Pass discount where Disney gives them. Add a meal has a **Filters** button (phone and desktop): kind of place (sit-down, quick service, bars & snacks), where (parks, a resort, Disney Springs, water parks), only places that take reservations, take your plan credit or give an Annual Pass discount, and price; each filter you set shows as a pill you can tap to remove. Bars and snacks stay out until you pick them or type a name; the Restaurant dropdown lists them last, in their own group. The weekly dining check now also looks for restaurants Disney adds and lists them in the review issue.
- Desktop budget editor: one close button (×) for the whole editor, pinned to its top-right corner, instead of one in every item's header.
- Phone Dining: swipe a reservation card left to show Delete; tap it to remove the reservation (a full swipe alone never deletes).
- The app logo is back (#14): the theme-coloured calendar mark with the "Disney Trip Planner" wordmark before the trip name in the desktop top bar, and as the trip pill's icon on the phone.
- Lightning Lane editor: the booking date is a third tile beside Multi and Single ("Opens Dec 17"); with Premier on it stays the line below.
- Phone Trip settings: the first and last day are centred in their date boxes.
- Key dates calendar events now remind you the day before as well as 15 minutes before booking opens.
- Key booking dates: the app works out when dining reservations and Lightning Lane open from your hotels (Disney resorts, Swan / Dolphin, or a typed-in hotel with Early Entry: dining 60 days before check-in for the stay, Lightning Lane 7 days before; off-site days: dining 60 days before each day, Lightning Lane 3 days before the trip). Phone: a one-line banner on Plan with the next date opens the full list; desktop: a pill beside the countdown. Each date has an add-to-calendar button, and the Dining and Lightning Lane editors show a "Booking opens …" badge.
- Phone Trip settings: the FIRST DAY / LAST DAY boxes no longer overlap or run off the screen on iPhone.
- Budget editor headers on desktop are two lines, like the phone: the title and amount on top, the math (or Lightning Lane's pass tiles) below at full width, so a long line no longer wraps mid-row (#7). With an Annual Pass, Tickets shows "$0" with the pass logo beside the title and "Annual Pass · nothing to buy for this trip". The Tickets line is shorter: "4 park days · 1 park a day · 2 adults, 1 child" (the prices are in the boxes below).
- A "Check times" button on a reservation (phone edit screen, open desktop card, next to the time) opens Disney's booking page for that restaurant with the party size and date already filled in; tap Next there to see the times (signed out, Disney asks you to sign in first).
- Phone: opening a trip from the Trips tab shows its Plan.
- Phone Plan: a day's event notes ("Christmas Eve") sit above the parks, not after the last one.
- Lightning Lane editor: a tile per pass in the header, and every pick in one format with its pass logo ("Multi Pass · 4 riders × $35"); long ride names stay on one line.
- iPhone fixes: tapping a box no longer zooms the page (in Safari too, not just from the home-screen icon); the Date and time value is centred; the Annual Pass note on a Dining card stays on screen and closes on a second tap.
- Park Hopper switch at the top of the Tickets price card: turn it on and type the Park Hopper price per person per day in the price boxes; the Tickets line then says "Park Hopper". With an Annual Pass it shows on and locked ("Included with your Annual Pass"). Saved with the trip; older trips load with it off.
- Getting around is a list: add Mears, Uber / Lyft, a rental car, your own car, parking or anything else, as many as the trip needs; each card opens in place. With a car in the list, parking shows as a suggestion priced from your hotels and park days (Disney's prices: $35 a day at the parks, $40 a night at the Swan and Dolphin, free at Disney resorts). Saved trips keep their Mears and other amount.
- Type in your own hotel: the Resort picker ends with "Other hotel…", which shows a name box and a "Gets Early Entry" box (Plan shows Early Entry on those nights when ticked). Older saved trips load unchanged.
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
