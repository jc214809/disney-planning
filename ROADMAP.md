# Roadmap

What's planned for the Disney Trip Planner, newest decisions first. The app links here from the account menu (desktop) and the Trips tab (phone).

## Next up

- **Dining plan inside the Dining tab.** Fold the separate "Dining plan" budget line into Dining (meals + plan in one total), with the plan open from a summary card at the top of Dining. Four layouts are mocked up; one to pick.
- **Dining plan for the party, not per room.** A plan is just the type (Quick-Service or Standard), adults, children 3–9, nights and the per-night prices. Room and hotel fields go away. Trips saved with more than one plan fold into one.
- **Bring back the logo.** It was dropped with the old header bar in the redesign. Placement to pick: desktop top bar, phone Trips tab, or both.

## Later

- Premier Pass in the "price by day" dialog.
- Rest-day styling on the Plan tab for skipped park days.
- An edit made while a save is still in flight can be marked as saved. Fix the race.
- Remove the hidden legacy page parts (old planner grid, old budget panel, old date controls) that some code and the screenshot checks still read.
- Merge the redesign (`develop`) into `main`.

## Ideas

- Live Lightning Lane return times. Blocked: Disney's itinerary API refuses browser requests, so it needs a small server-side fetch.
- Use the MouseTools library for more park data (`docs/MOUSETOOLS.md`).

## Done recently

- Phone park hours beside the park name.
- Home-screen app icon and name ("Trip Planner").
- Disney Dining Plan cost and credits.
- Escaping user text; a failed load can no longer overwrite a saved trip.
