/**
 * Trip tabs: the (hidden) trip list the trips UI renders from, loading the tab list on sign-in, default tab naming,
 * and Delete. Part of the Google Sheets integration (see sheets-auth.js for the flow); the pure naming and default-tab
 * rules live in trip-sort.js and sheets-model.js; New Trip is new-trip.js; the trips and account UI is trips-ui.js.
 */

function pickDefaultTab(sheets) {
  // Try to use the saved tab first, otherwise the most upcoming trip by saved start date (title as fallback)
  const savedTab = localStorage.getItem('sheets_tab_name');
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return chooseDefaultTab(sheets, savedTab, now);
}

async function loadSheetTabs() {
  const res = await gapi.client.sheets.spreadsheets.get({
    spreadsheetId: currentSpreadsheetId,
    fields: 'sheets/properties/title',
  });
  const sheets = res.result.sheets.map(s => s.properties.title);
  await loadTripStartDates(sheets);
  populateSheetDropdown(sheets);

  const defaultTab = pickDefaultTab(sheets);
  for (const sel of tripSelects()) sel.value = defaultTab;
  currentSheetName = defaultTab;
  showTripName(defaultTab);

  setSheetsStatus('Ready.');
  // A saved tab that fails to load must not stay open: the screen shows no trip's data, so nothing may be saved to it
  if (currentSheetName && !(await loadFromSheet())) {
    currentSheetName = null;
    for (const sel of tripSelects()) sel.value = '';
    refreshTripsUi();
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
// The status text stays in #sheets-status (hidden; rename errors and the harness read it). Finished messages also show as a toast:
// info ones slide in and hide themselves after SHEETS_TOAST_MS (hover or focus pauses it), errors stay until dismissed. Progress
// text ("Saving…") and routine sign-in notes only update the hidden line.
const SHEETS_TOAST_MS = 4000;
const QUIET_STATUS = /…$|^(Ready\.|Found existing workbook\.|Created new workbook\.)$/;
let sheetsToastTimer = null;

function setSheetsStatus(msg, isError = false) {
  const el = document.getElementById('sheets-status');
  if (el) {
    el.textContent = msg;
    el.className   = 'sheets-status' + (isError ? ' sheets-status-error' : msg ? ' sheets-status-info' : '');
  }
  routeSheetsToast(msg, isError);
}

// What the toast does with a status message: 'show', or 'hide' (nothing to say, or the 4c phone toast already says it).
function routeSheetsToast(msg, isError) {
  const failedToast = document.querySelector('.phone-toast');
  const phoneToastSaysIt = isError && msg.startsWith('Save failed') && failedToast && !failedToast.hidden && phoneMode();
  if (!msg || phoneToastSaysIt) { hideSheetsToast(); return; }
  if (isError || !QUIET_STATUS.test(msg)) { showSheetsToast(msg, isError); return; }
  if (!document.querySelector('.sheets-toast.is-error')) hideSheetsToast(); // "Saving…" replaces a shown "Saved"
}

function showSheetsToast(msg, isError) {
  const toast = document.querySelector('.sheets-toast');
  if (!toast) return;
  toast.querySelector('.st-text').textContent = msg;
  toast.classList.toggle('is-error', isError);
  toast.hidden = false;
  armSheetsToast();
}

function armSheetsToast() {
  clearTimeout(sheetsToastTimer);
  const toast = document.querySelector('.sheets-toast');
  if (!toast || toast.classList.contains('is-error') || toast.hidden) return;
  sheetsToastTimer = setTimeout(hideSheetsToast, SHEETS_TOAST_MS);
}

function hideSheetsToast() {
  clearTimeout(sheetsToastTimer);
  const toast = document.querySelector('.sheets-toast');
  if (toast) toast.hidden = true;
}

document.addEventListener('DOMContentLoaded', () => {
  const toast = document.querySelector('.sheets-toast');
  if (!toast) return;
  toast.querySelector('.st-close').addEventListener('click', hideSheetsToast);
  for (const ev of ['mouseenter', 'focusin']) toast.addEventListener(ev, () => clearTimeout(sheetsToastTimer));
  for (const ev of ['mouseleave', 'focusout']) toast.addEventListener(ev, armSheetsToast);
});

function hideSheetsControls() {
  const costBar = document.getElementById('cost-summary-bar');
  if (costBar) costBar.hidden = true;
  const controls = document.querySelector('.controls');
  if (controls) controls.hidden = true;
  const budgetPanel = document.getElementById('budget-panel');
  if (budgetPanel) { budgetPanel.hidden = true; budgetPanel.classList.remove('open'); }
  const budgetBackdrop = document.getElementById('budget-backdrop');
  if (budgetBackdrop) budgetBackdrop.classList.remove('open');

  for (const sel of tripSelects()) sel.innerHTML = '';
  setTripNameDisplay('');
  refreshTripsUi(); // js/sheets/trips-ui.js: no trips in the UI
}

function setTripNameDisplay(name) {
  const text = document.getElementById('trip-name-text');
  if (text) text.textContent = name || 'New Trip';
  refreshTripsUi();
}

// Puts a trip's name in the (hidden) rename input, marked as typed so it isn't auto-suggested over, and in the bar
function showTripName(name) {
  const nameInput = document.getElementById('sheets-tab-name');
  if (nameInput) { nameInput.value = name; nameInput.dataset.userEdited = 'true'; }
  setTripNameDisplay(name);
}

// The trip list select (hidden: the trips UI renders from its options) as an array, so callers loop the same way as before
function tripSelects() {
  return [document.getElementById('header-trip-select')].filter(Boolean);
}

function refreshSheetsTabName() {
  // Only update the input if it is shown (it is hidden now: renaming happens in the Rename dialog, trips-ui.js) and the user hasn't typed
  const input = document.getElementById('sheets-tab-name');
  if (!input || input.hidden || input.dataset.userEdited === 'true') return;
  input.value = defaultTabName();
}

function defaultTabName() {
  const state = getAppState();
  const resorts = Array.isArray(state.hotels) ? state.hotels.map(h => h.resort).filter(Boolean) : [];
  return tripTabName(state.startDate, state.endDate, resorts);
}

async function loadTripStartDates(names) {
  tripStartDates.clear();
  tripEndDates.clear();
  if (!names.length) return;
  try {
    const res = await gapi.client.sheets.spreadsheets.values.batchGet({
      spreadsheetId: currentSpreadsheetId,
      ranges: names.map(n => sheetRange(n, `A1:B${START_DATE_ROWS}`)),
    });
    (res.result.valueRanges || []).forEach((vr, idx) => {
      setTripDates(names[idx], startDateFromRows(vr.values), endDateFromRows(vr.values));
    });
  } catch (e) {
    console.warn('Could not read trip start dates; sorting by title:', e.result?.error?.message || e.message);
  }
}

// Re-sort the trip list in place after a trip is added or renamed
function resortTripSelects(selected) {
  for (const sel of tripSelects()) {
    sel.innerHTML = tripOptionsHtml([...sel.options].map(o => o.value));
    sel.value = selected;
  }
  refreshTripsUi();
}

function fillTripSelects(sheets) {
  for (const sel of tripSelects()) sel.innerHTML = tripOptionsHtml(sheets);
}

// Show the date controls and the cost bar (hidden legacy elements the planner code still reads)
function showTripControls() {
  const controls = document.querySelector('.controls');
  if (controls) controls.hidden = false;
  for (const id of ['cost-summary-bar', 'budget-panel']) {
    const el = document.getElementById(id);
    if (el) el.hidden = false;
  }
}

function syncTripNameInput() {
  const nameInput = document.getElementById('sheets-tab-name');
  const displayName = (nameInput && nameInput.dataset.userEdited !== 'true') ? defaultTabName() : (currentSheetName || 'New Trip');
  if (nameInput && nameInput.dataset.userEdited !== 'true') nameInput.value = displayName;
  setTripNameDisplay(currentSheetName || displayName);
}

function populateSheetDropdown(sheets) {
  const sorted = sortSheetNames(sheets);
  fillTripSelects(sheets);

  currentSheetName = sorted[0];

  showTripControls();
  syncTripNameInput();
}

// ── Delete tab ────────────────────────────────────────────────────────────────
let deleteOpener = null;

// The in-page confirmation (no confirm()): focus starts on Cancel, Escape and a tap outside cancel, focus returns to what opened it.
function openDeleteTripModal(opener) {
  const modal = document.getElementById('delete-trip-modal');
  if (!modal) return;
  document.getElementById('delete-trip-name').textContent = currentSheetName || 'this trip';
  deleteOpener = opener || document.activeElement;
  modal.hidden = false;
  document.getElementById('dt-cancel-btn')?.focus();
}

function closeDeleteTripModal() {
  const modal = document.getElementById('delete-trip-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  if (deleteOpener?.isConnected && deleteOpener.offsetParent !== null) deleteOpener.focus();
  deleteOpener = null;
}

// Google Sheets needs at least one tab left, so deleting the last one adds a blank "New Trip" first
async function removeSheet(sheet, tabCount) {
  if (tabCount === 1) {
    await gapi.client.sheets.spreadsheets.batchUpdate({
      spreadsheetId: currentSpreadsheetId,
      resource: { requests: [{ addSheet: { properties: { title: 'New Trip' } } }] },
    });
  }

  await gapi.client.sheets.spreadsheets.batchUpdate({
    spreadsheetId: currentSpreadsheetId,
    resource: { requests: [{ deleteSheet: { sheetId: sheet.properties.sheetId } }] },
  });
}

async function deleteCurrentTab() {
  if (!currentSpreadsheetId || !currentSheetName) return;
  closeDeleteTripModal();
  setSheetsStatus('Deleting…');

  try {
    await ensureToken();

    // Get the sheet id
    const tabs = await fetchSheetProperties();
    const sheet = findOpenTab(tabs);
    if (!sheet) { setSheetsStatus('Tab not found.', true); return; }

    await removeSheet(sheet, tabs.length);

    // Remove it from the trip list
    for (const sel of tripSelects()) {
      const opt = [...sel.options].find(o => o.value === currentSheetName);
      if (opt) opt.remove();
    }

    clearDirty();
    localStorage.removeItem('sheets_tab_name');

    // Reload tab list to pick a new default
    await loadSheetTabs();
    setSheetsStatus('Trip deleted.');
  } catch (e) {
    setSheetsStatus('Delete failed: ' + sheetsErrorMessage(e), true);
  }
}
