/**
 * Phone trip settings sheet and theme picker (viewport under 1000px). See docs/dev/redesign.md.
 * The fields and their behaviour are the shared controller in settings-controller.js (also used by the desktop panel); this file adds
 * what is phone-only: the bottom sheet's backdrop and scroll lock, and the Trips-tab theme picker. The markup is static in index.html
 * with no ids (the desktop page's per-id dumps do not change).
 */

const phoneSettings = createSettingsController({
  root: '.phone-sheet',
  show: () => {
    document.querySelector('.phone-sheet-backdrop').hidden = false;
    document.body.classList.add('phone-sheet-open');
  },
  hide: () => {
    document.querySelector('.phone-sheet-backdrop').hidden = true;
    document.body.classList.remove('phone-sheet-open');
  },
  afterName: () => renderPhoneSummary(),
  openGuests: () => { setPhoneTab('budget'); pbPush('guests'); }, // the Budget tab's Who's going editor
});

const openTripSettings = () => phoneSettings.open();
const closeTripSettings = () => phoneSettings.close();

// ── Theme picker (Trips tab) ──────────────────────────────────────────────────
function renderThemePicker() {
  const box = document.querySelector('.phone-theme-options');
  if (box) box.innerHTML = themeOptionsHtml(THEMES, document.documentElement.dataset.theme);
}

function onThemePick(e) {
  if (e.target.name !== 'phone-theme') return;
  setTheme(e.target.value);
  renderThemePicker();
  document.querySelector(`.phone-theme-options input[value="${e.target.value}"]`)?.focus();
}

// ── Wiring ────────────────────────────────────────────────────────────────────
function wirePhoneSettings() {
  const backdrop = document.querySelector('.phone-sheet-backdrop');
  if (!backdrop) return;
  backdrop.addEventListener('click', closeTripSettings);
  document.querySelector('.phone-theme-options')?.addEventListener('change', onThemePick);
  // Growing past the phone breakpoint hides the sheet with CSS: close it properly so scroll lock and focus are released.
  window.matchMedia(PHONE_QUERY).addEventListener('change', () => { if (!phoneMode()) closeTripSettings(); });
  renderThemePicker();
}

wirePhoneSettings();
