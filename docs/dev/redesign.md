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
