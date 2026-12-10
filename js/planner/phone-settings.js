/**
 * Phone trip settings sheet and theme picker (viewport under 1000px). See docs/dev/redesign.md.
 * The fields and their behaviour are the shared controller in settings-controller.js (also used by the desktop panel); this file adds
 * what is phone-only: the bottom sheet's backdrop, scroll lock and pull down to close, and the Trips-tab theme picker. The markup is static in index.html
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

// ── Pull down to close ────────────────────────────────────────────────────────
// A touch drag that starts on the grab handle or the header (not the Done button) moves the sheet; let go past SHEET_DRAG.close, or flick
// down, and it closes; otherwise it slides back. The body is left alone, so the form still scrolls. Keyboard and screen readers have Done.
const pstDrag = { y0: 0, dy: 0, lastY: 0, lastT: 0, velocity: 0, on: false, moving: false };
const pstSheet = () => document.querySelector('.phone-sheet');

function pstPlace(dy, dragging) {
  const sheet = pstSheet();
  sheet.style.transition = dragging ? 'none' : '';
  sheet.style.transform = dy ? `translateY(${sheetDragOffset(dy)}px)` : '';
}

function pstDown(e) {
  if (e.pointerType === 'mouse' || e.target.closest('button') || !e.target.closest('.pst-grab, .pst-head')) return;
  Object.assign(pstDrag, { y0: e.clientY, dy: 0, lastY: e.clientY, lastT: e.timeStamp, velocity: 0, on: true, moving: false });
}

function pstMove(e) {
  if (!pstDrag.on) return;
  const dy = e.clientY - pstDrag.y0;
  if (!pstDrag.moving && Math.abs(dy) < SHEET_DRAG.slop) return;
  pstDrag.moving = true;
  if (e.timeStamp > pstDrag.lastT) pstDrag.velocity = (e.clientY - pstDrag.lastY) / (e.timeStamp - pstDrag.lastT);
  Object.assign(pstDrag, { dy, lastY: e.clientY, lastT: e.timeStamp });
  pstPlace(dy, true);
}

function pstUp() {
  if (!pstDrag.on) return;
  const { moving, dy, velocity } = pstDrag;
  pstDrag.on = false;
  if (!moving) return;
  if (sheetDragCloses(dy, velocity)) {
    closeTripSettings();
    pstPlace(0, true); // hidden now: drop the offset without animating, so the next open starts in place
  } else {
    pstPlace(0, false);
  }
}

function wireSheetDrag() {
  const sheet = pstSheet();
  if (!sheet) return;
  sheet.addEventListener('pointerdown', pstDown);
  sheet.addEventListener('pointermove', pstMove);
  sheet.addEventListener('pointerup', pstUp);
  sheet.addEventListener('pointercancel', pstUp);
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
  wireSheetDrag();
}

wirePhoneSettings();
