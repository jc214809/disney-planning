/**
 * Desktop trip settings panel (viewport 1000px and wider) and the theme menu. See docs/dev/redesign.md.
 * The fields and their behaviour are the shared controller in settings-controller.js (also used by the phone sheet); this file adds what
 * is desktop-only: the scrim, the top bar refresh and the Theme menu. Markup is static in index.html with no ids.
 */

const deskSettings = createSettingsController({
  root: '.desk-settings',
  show: () => { deskEl('.desk-scrim').hidden = false; },
  hide: () => { deskEl('.desk-scrim').hidden = true; renderDeskBar(); },
  afterName: () => renderDeskBar(),
  openGuests: opener => openDeskBudget('guests', opener), // the budget editor's Who's going
});

const openDeskSettings = opener => deskSettings.open(opener);
const closeDeskSettings = () => deskSettings.close();

// ── Theme menu (top bar) ──────────────────────────────────────────────────────
function renderDeskThemes() {
  const box = deskEl('.dk-theme-options');
  if (box) box.innerHTML = themeOptionsHtml(THEMES, document.documentElement.dataset.theme, 'desk-theme');
}

function onDeskThemePick(e) {
  if (e.target.name !== 'desk-theme') return;
  setTheme(e.target.value);
  renderDeskThemes();
  renderThemePicker(); // the phone picker (Trips tab) shows the same saved theme
  deskEl(`.dk-theme-options input[value="${e.target.value}"]`)?.focus();
}

// ── Wiring ────────────────────────────────────────────────────────────────────
function wireDeskSettings() {
  const scrim = deskEl('.desk-scrim');
  if (!scrim) return;
  scrim.addEventListener('click', closeDeskSettings);
  deskEl('.dk-theme-options')?.addEventListener('change', onDeskThemePick);
  // Shrinking to the phone layout hides the panel with CSS: close it properly so focus is released.
  window.matchMedia(PHONE_QUERY).addEventListener('change', () => { if (phoneMode()) closeDeskSettings(); });
  renderDeskThemes();
}

wireDeskSettings();
