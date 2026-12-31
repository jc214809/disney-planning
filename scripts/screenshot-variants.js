// Viewport and theme variants for scripts/screenshot.js (dev-only).
//
// A state name may carry suffixes: `<state>[@<viewport>][#<theme>]`, e.g. `full@phone`, `budget@tablet#park-day`.
//   @phone 390x844, @tablet 820x1180, @desktop 1280x900 (the default when there is no suffix)
//   #castle | #main-street | #park-day sets localStorage `theme` before the app loads (what the <head> script reads).
//   A THEME=<name> env var is the default theme for every run; a #theme suffix overrides it. Neither does anything visible until
//   the app reads `theme`.
// Output files keep the full name, with ':' mapped to '-' as before: `full@phone.png`, `sheets-signin@phone.sheets.html`.

const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  desktop: { width: 1280, height: 900 },
};
const THEMES = ['castle', 'main-street', 'park-day'];

// Entries the default --dump runs in addition to every plain state. Keep this small: each is its own Chromium process.
const DUMP_VARIANTS = [
  'full@phone', 'budget@phone', 'trip-state@phone', 'sheets:signin@phone',
  'full#castle', 'full#main-street', 'full#park-day', 'desk#main-street', 'desk#park-day',
  'plan@phone', 'plan:scrolled@phone', 'plan:header@phone', 'plan:hours@phone', 'plan:pick@phone', 'tab:budget@phone', 'tab:trips@phone',
  'settings@phone', 'settings:error@phone', 'settings:dates@phone', 'settings:controls@phone', 'settings:name@phone', 'theme:pick@phone',
  'plan@phone#main-street', 'plan@phone#park-day', 'plan@tablet',
  'loading@phone', 'error@phone', 'error:retry@phone', 'error:last-seen@phone', 'events:error@phone', 'events:retry@phone',
  'trips:signed-out@phone', 'trips:list@phone', 'trips:menu@phone', 'trips:switch@phone', 'trips:new@phone', 'trips:rename@phone', 'trips:delete@phone', 'trips:save@phone',
  'trips:savebar@phone', 'trips:savebar-signed-out@phone', 'trips:sign-out@phone', 'trips:switcher-open@phone', 'trips:new@phone#park-day', 'trips:list@phone#main-street',
  'sheets:save-failed@phone', 'sheets:save-retry@phone', 'sheets:unsaved-sheet@phone', 'sheets:unsaved-save@phone', 'sheets:unsaved-discard@phone',
  'sheets:unsaved-stay@phone', 'sheets:unsaved-save-fails@phone',
  'pb:overview@phone', 'pb:hotels@phone', 'pb:tickets@phone', 'pb:flights@phone', 'pb:ll@phone', 'pb:dining@phone', 'pb:transport@phone', 'pb:transport-other@phone',
  'pb:cruise@phone', 'pb:dining-edit@phone', 'pb:dining-add@phone', 'pb:nav@phone', 'pb:edit-hotels@phone', 'pb:edit-dining@phone', 'pb:edit-flights@phone',
  'pb:edit-tickets@phone', 'pb:edit-transport@phone', 'pb:edit-cruise@phone', 'pb:edit-ll@phone', 'pb:edit-guests@phone', 'pb:overview@phone#main-street', 'pb:overview@phone#park-day',
  'premier@phone', 'parkdays@phone', 'dining-plan@phone', 'dining-plan:reservations@phone', 'dining-plan:editor@phone', 'dining-plan:reservation@phone', 'characters@phone', 'characters:search@phone', 'extras@phone', 'extras:card@phone', 'extras:added@phone', 'extras:editor@phone', 'flights@phone', 'compare@phone', 'compare:pick@phone', 'compare:keys@phone', 'compare:last-seen@phone', 'compare@phone#main-street', 'desk:compare#main-street',
  'account:signed-in@phone', 'account:signed-out@phone', 'account:reconnect@phone', 'settings:parks@phone', 'budget:logo@phone', 'dining:characters@phone',
  'db:hotels#park-day', 'db:dining#park-day',
];

// 'budget@phone#park-day' -> { state: 'budget', viewport: {width, height}, theme: 'park-day' }; throws on an unknown viewport or theme.
function parseName(name) {
  const match = /^([^@#]+)(?:@([^@#]+))?(?:#([^@#]+))?$/.exec(name);
  if (!match) throw new Error(`Bad state name "${name}" (expected <state>[@viewport][#theme])`);
  const [, state, viewportName = 'desktop', suffixTheme] = match;
  const theme = suffixTheme || process.env.THEME || null;
  if (!VIEWPORTS[viewportName]) throw new Error(`Unknown viewport "${viewportName}". Available: ${Object.keys(VIEWPORTS).join(', ')}`);
  if (theme && !THEMES.includes(theme)) throw new Error(`Unknown theme "${theme}". Available: ${THEMES.join(', ')}`);
  return { state, viewport: VIEWPORTS[viewportName], theme };
}

// Base name of the files a dump writes for this entry (no extension).
function fileBase(name) {
  return name.replace(':', '-');
}

// Sets localStorage `theme` before any page script runs.
async function applyTheme(page, theme) {
  if (!theme) return;
  await page.addInitScript((value) => {
    try { localStorage.setItem('theme', value); } catch { /* storage blocked: the app falls back to its default */ }
  }, theme);
}

module.exports = { VIEWPORTS, THEMES, DUMP_VARIANTS, parseName, fileBase, applyTheme };
