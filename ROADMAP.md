# Roadmap

What's planned for the Disney Trip Planner, newest decisions first. The app links here from the account menu (desktop) and the Trips tab (phone).

## Next up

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

- Dining plan inside Dining (Reservations | Dining plan tabs, credit chips), one plan for the party.
- Phone park hours beside the park name.
- Home-screen app icon and name ("Trip Planner").
- Disney Dining Plan cost and credits.
- Escaping user text; a failed load can no longer overwrite a saved trip.
