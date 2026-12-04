/**
 * Phone trip settings sheet and theme picker (viewport under 1000px). See docs/dev/redesign.md.
 * The sheet holds no state of its own: every field reads the existing controls/state when it opens and writes through the same
 * functions the old controls use (onTripDatesChange + load(), setTravelers, toggleParkFilter, setPremierPass, setCruiseEnabled,
 * and the Rename flow in sheets-data.js), so getAppState(), dirty-marking and the totals behave as before. The markup is static in
 * index.html with no ids (the desktop page's per-id dumps do not change). Pure rules: settings-model.js.
 */

const sheetEl = () => document.querySelector('.phone-sheet');
const sheetField = name => sheetEl().querySelector(`[data-field="${name}"]`);

let sheetOpener = null;

// ── Fill the fields from the live state ───────────────────────────────────────
function syncSheetDates() {
  sheetField('start').value = document.getElementById('start-date').value;
  sheetField('end').value = document.getElementById('end-date').value;
  showDateError({ ok: true });
}

function syncSheetName() {
  const row = sheetField('name-row');
  row.hidden = !(signedIn && currentSheetName);
  sheetField('name').value = currentSheetName || '';
  showSheetNote('name-error', '');
}

function syncSheetToggles() {
  sheetField('travelers').textContent = String(budget.travelers);
  sheetField('premier').checked = showPremierPass;
  sheetField('cruise').checked = budget.cruise.enabled;
  for (const chip of sheetEl().querySelectorAll('.pk')) chip.setAttribute('aria-pressed', String(activeParkFilters.has(chip.dataset.park)));
}

function syncSheet() {
  syncSheetName();
  syncSheetDates();
  syncSheetToggles();
}

function showSheetNote(field, message) {
  const el = sheetField(field);
  el.textContent = message;
  el.hidden = !message;
}

function showDateError(result) {
  showSheetNote('date-error', result.ok ? '' : result.message);
  for (const name of ['start', 'end']) {
    const bad = !result.ok && result.field === name;
    if (bad) sheetField(name).setAttribute('aria-invalid', 'true');
    else sheetField(name).removeAttribute('aria-invalid');
  }
}

// ── Open / close ──────────────────────────────────────────────────────────────
function focusableInSheet() {
  return [...sheetEl().querySelectorAll('button, input, [tabindex="0"]')].filter(el => !el.disabled && el.offsetParent !== null);
}

function openTripSettings() {
  const sheet = sheetEl();
  if (!sheet || !sheet.hidden) return;
  sheetOpener = document.activeElement;
  syncSheet();
  sheet.hidden = false;
  document.querySelector('.phone-sheet-backdrop').hidden = false;
  document.body.classList.add('phone-sheet-open');
  sheetField('title').focus();
}

function closeTripSettings() {
  const sheet = sheetEl();
  if (!sheet || sheet.hidden) return;
  sheet.hidden = true;
  document.querySelector('.phone-sheet-backdrop').hidden = true;
  document.body.classList.remove('phone-sheet-open');
  sheetOpener?.focus?.();
  sheetOpener = null;
}

function onSheetKeydown(e) {
  if (e.key === 'Escape') {
    sheetField('name').value = currentSheetName || ''; // Escape abandons an unsaved rename
    closeTripSettings();
    e.stopPropagation();
  } else if (e.key === 'Tab') {
    const items = focusableInSheet();
    const first = items[0], last = items[items.length - 1];
    const here = document.activeElement;
    if (e.shiftKey && (here === first || here === sheetField('title'))) { last.focus(); e.preventDefault(); }
    else if (!e.shiftKey && here === last) { first.focus(); e.preventDefault(); }
  }
}

// ── Fields ────────────────────────────────────────────────────────────────────
// A valid range is written to the old date inputs, goes through onTripDatesChange (hotel clamping, totals, dirty) and reloads the
// planner after a pause, so typing a date does not fire several loads. An invalid range shows the error and changes nothing.
const reloadPlanner = debounce(async () => {
  showSheetNote('load-note', 'Reloading hours and prices…');
  await load();
  const status = document.getElementById('status');
  showSheetNote('load-note', status.classList.contains('error') ? status.textContent : '');
  sheetField('load-note').classList.toggle('is-error', status.classList.contains('error'));
}, RELOAD_DELAY_MS);

function onSheetDates() {
  const start = sheetField('start').value, end = sheetField('end').value;
  const result = validateTripRange(start, end);
  showDateError(result);
  if (!result.ok) return;
  const startInput = document.getElementById('start-date'), endInput = document.getElementById('end-date');
  if (start === startInput.value && end === endInput.value) return;
  startInput.value = start;
  endInput.value = end;
  onTripDatesChange();
  reloadPlanner();
}

function onSheetTravelers(delta) {
  const next = steppedTravelers(budget.travelers, delta);
  if (next === budget.travelers) return;
  document.getElementById('b-travelers').value = String(next);
  setTravelers(next);
  syncSheetToggles();
}

// Renaming a saved trip is the Rename flow: it saves the open trip first, then renames the tab (sheets-data.js).
async function onSheetName() {
  const name = sheetField('name').value.trim();
  if (!name || name === currentSheetName) { sheetField('name').value = currentSheetName || ''; return; }
  document.getElementById('sheets-tab-name').value = name;
  await renameCurrentTab();
  renderPhoneSummary();
  if (currentSheetName === name) { showSheetNote('name-error', ''); return; }
  showSheetNote('name-error', document.getElementById('sheets-status')?.textContent || 'Could not rename the trip');
  sheetField('name').value = currentSheetName || '';
}

function onSheetClick(e) {
  const chip = e.target.closest('.pk');
  if (chip) { toggleParkFilter(chip.dataset.park); syncSheetToggles(); return; }
  const step = e.target.closest('[data-step]');
  if (step) onSheetTravelers(Number(step.dataset.step));
  if (e.target.closest('[data-act="close"]')) closeTripSettings();
}

function onSheetChange(e) {
  if (e.target === sheetField('premier')) {
    document.getElementById('toggle-premier').checked = e.target.checked;
    setPremierPass(e.target.checked);
  } else if (e.target === sheetField('cruise')) {
    document.getElementById('toggle-cruise').checked = e.target.checked;
    setCruiseEnabled(e.target.checked);
  } else if (e.target === sheetField('name')) onSheetName();
}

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
  const sheet = sheetEl();
  if (!sheet) return;
  sheet.addEventListener('click', onSheetClick);
  sheet.addEventListener('change', onSheetChange);
  sheet.addEventListener('keydown', onSheetKeydown);
  for (const name of ['start', 'end']) {
    sheetField(name).addEventListener('input', onSheetDates);
    sheetField(name).addEventListener('change', onSheetDates);
  }
  document.querySelector('.phone-sheet-backdrop').addEventListener('click', closeTripSettings);
  document.querySelector('.phone-theme-options')?.addEventListener('change', onThemePick);
  // Growing past the phone breakpoint hides the sheet with CSS: close it properly so scroll lock and focus are released.
  window.matchMedia(PHONE_QUERY).addEventListener('change', () => { if (!phoneMode()) closeTripSettings(); });
  renderThemePicker();
}

wirePhoneSettings();
