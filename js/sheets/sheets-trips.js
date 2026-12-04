/**
 * Trip tabs: the dropdowns and trip-name bar, loading the tab list on sign-in, default tab naming,
 * Delete, and the New Trip modal. Part of the Google Sheets integration (see sheets-auth.js for the
 * flow); the pure naming and default-tab rules live in trip-sort.js and sheets-model.js.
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
  const select      = document.getElementById('sheets-tab-select');
  const headerSelect = document.getElementById('header-trip-select');
  if (select)       select.value = defaultTab;
  if (headerSelect) headerSelect.value = defaultTab;
  currentSheetName = defaultTab;
  showTripName(defaultTab);

  setSheetsStatus('Ready.');
  if (currentSheetName) await loadFromSheet();
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function setSheetsStatus(msg, isError = false) {
  const el = document.getElementById('sheets-status');
  if (!el) return;
  el.textContent = msg;
  el.className   = 'sheets-status' + (isError ? ' sheets-status-error' : msg ? ' sheets-status-info' : '');
}

function setSaveLoadEnabled(enabled) {
  ['sheets-save-btn', 'sheets-new-tab-btn'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = !enabled;
  });
}

function hideSheetsControls() {
  for (const id of ['header-trips', 'trip-name-bar', 'trip-name-slot', 'cost-summary-bar']) {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  }
  const controls = document.querySelector('.controls');
  if (controls) controls.hidden = true;
  const budgetPanel = document.getElementById('budget-panel');
  if (budgetPanel) { budgetPanel.hidden = true; budgetPanel.classList.remove('open'); }
  const budgetBackdrop = document.getElementById('budget-backdrop');
  if (budgetBackdrop) budgetBackdrop.classList.remove('open');
  setSaveLoadEnabled(false);

  for (const selId of ['sheets-tab-select', 'header-trip-select']) {
    const sel = document.getElementById(selId);
    if (sel) sel.innerHTML = '';
  }
  setTripNameDisplay('');
}

function setTripNameDisplay(name) {
  const text = document.getElementById('trip-name-text');
  if (text) text.textContent = name || 'New Trip';
}

// Puts a trip's name in the (hidden) rename input, marked as typed so it isn't auto-suggested over, and in the bar
function showTripName(name) {
  const nameInput = document.getElementById('sheets-tab-name');
  if (nameInput) { nameInput.value = name; nameInput.dataset.userEdited = 'true'; }
  setTripNameDisplay(name);
}

// The trip dropdowns that exist: the legacy panel select (hidden) and the header one
function tripSelects() {
  return ['sheets-tab-select', 'header-trip-select'].map(id => document.getElementById(id)).filter(Boolean);
}

function openTripNameEdit() {
  const nameText  = document.getElementById('trip-name-text');
  const editBtn   = document.getElementById('trip-name-edit-btn');
  const deleteBtn = document.getElementById('trip-delete-btn');
  const input     = document.getElementById('sheets-tab-name');
  const renameBtn = document.getElementById('sheets-rename-btn');
  const cancelBtn = document.getElementById('trip-name-cancel-btn');
  if (nameText)  nameText.hidden  = true;
  if (editBtn)   editBtn.hidden   = true;
  if (deleteBtn) deleteBtn.hidden = true;
  if (input) {
    input.hidden = false;
    delete input.dataset.userEdited;
    const suggested = defaultTabName();
    input.value = suggested !== currentSheetName ? suggested : (currentSheetName || '');
    input.focus();
    input.select();
  }
  if (renameBtn) { renameBtn.hidden = false; renameBtn.disabled = (input?.value.trim() === currentSheetName); }
  if (cancelBtn) cancelBtn.hidden = false;
}

function closeTripNameEdit() {
  const nameText  = document.getElementById('trip-name-text');
  const editBtn   = document.getElementById('trip-name-edit-btn');
  const deleteBtn = document.getElementById('trip-delete-btn');
  const input     = document.getElementById('sheets-tab-name');
  const renameBtn = document.getElementById('sheets-rename-btn');
  const cancelBtn = document.getElementById('trip-name-cancel-btn');
  if (nameText)  nameText.hidden  = false;
  if (editBtn)   editBtn.hidden   = false;
  if (deleteBtn) deleteBtn.hidden = false;
  if (input)     input.hidden     = true;
  if (renameBtn) renameBtn.hidden = true;
  if (cancelBtn) cancelBtn.hidden = true;
}

function refreshSheetsTabName() {
  // Only update the input if the edit row is open and the user hasn't manually typed
  const input = document.getElementById('sheets-tab-name');
  if (!input || input.hidden || input.dataset.userEdited === 'true') return;
  const name = defaultTabName();
  input.value = name;
  const renameBtn = document.getElementById('sheets-rename-btn');
  if (renameBtn) renameBtn.disabled = (name === currentSheetName);
}

function defaultTabName() {
  const state = getAppState();
  const resorts = Array.isArray(state.hotels) ? state.hotels.map(h => h.resort).filter(Boolean) : [];
  return tripTabName(state.startDate, state.endDate, resorts);
}

async function loadTripStartDates(names) {
  tripStartDates.clear();
  if (!names.length) return;
  try {
    const res = await gapi.client.sheets.spreadsheets.values.batchGet({
      spreadsheetId: currentSpreadsheetId,
      ranges: names.map(n => `'${n.replace(/'/g, "''")}'!A2:B2`),
    });
    (res.result.valueRanges || []).forEach((vr, idx) => {
      const [k, v] = vr.values?.[0] ?? [];
      if (k === 'startDate' && /^\d{4}-\d{2}-\d{2}$/.test(v)) tripStartDates.set(names[idx], v);
    });
  } catch (e) {
    console.warn('Could not read trip start dates; sorting by title:', e.result?.error?.message || e.message);
  }
}

// Re-sort the trip dropdowns in place after a trip is added or renamed
function resortTripSelects(selected) {
  for (const selId of ['sheets-tab-select', 'header-trip-select']) {
    const sel = document.getElementById(selId);
    if (!sel) continue;
    sel.innerHTML = tripOptionsHtml([...sel.options].map(o => o.value));
    sel.value = selected;
  }
}

function fillTripSelects(sheets) {
  // Header trip selector
  const headerSelect = document.getElementById('header-trip-select');
  if (headerSelect) headerSelect.innerHTML = tripOptionsHtml(sheets);
  const headerTrips = document.getElementById('header-trips');
  if (headerTrips) headerTrips.hidden = false;

  // Legacy panel select (kept for compat, hidden in UI)
  const select = document.getElementById('sheets-tab-select');
  if (select) select.innerHTML = tripOptionsHtml(sheets);
}

// Show controls, trip name bar, and cost bar
function showTripControls() {
  const controls = document.querySelector('.controls');
  if (controls) controls.hidden = false;
  for (const id of ['trip-name-bar', 'trip-name-slot', 'cost-summary-bar', 'budget-panel']) {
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
  setSaveLoadEnabled(true);

  showTripControls();
  syncTripNameInput();
}

// ── Delete tab ────────────────────────────────────────────────────────────────
function openDeleteTripModal() {
  const modal = document.getElementById('delete-trip-modal');
  if (!modal) return;
  document.getElementById('delete-trip-name').textContent = currentSheetName || 'this trip';
  modal.hidden = false;
}

function closeDeleteTripModal() {
  const modal = document.getElementById('delete-trip-modal');
  if (modal) modal.hidden = true;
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

    // Remove from both selects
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

// ── New trip modal ────────────────────────────────────────────────────────────
// Text of the hotel picked in the New Trip form (undefined when the form or its options are missing)
function selectedResortText() {
  const resortEl = document.getElementById('nt-resort');
  return resortEl?.options[resortEl.selectedIndex]?.text;
}

function ntDefaultName() {
  const start  = document.getElementById('nt-start')?.value;
  const end    = document.getElementById('nt-end')?.value;
  const resort = selectedResortText();
  return newTripFormName(start, end, resort && resort !== OFF_SITE_RESORT ? [resort] : []);
}

function syncNtName() {
  const nameEl = document.getElementById('nt-name');
  if (nameEl && !nameEl.dataset.userEdited) nameEl.value = ntDefaultName();
}

function openNewTripModal() {
  const modal = document.getElementById('new-trip-modal');
  if (!modal) return;

  // Populate resort select from app's RESORT_GROUPS
  const resortEl = document.getElementById('nt-resort');
  if (resortEl && typeof resortSelectHtml === 'function') {
    resortEl.innerHTML = resortSelectHtml('');
  }

  // Pre-fill from current app state
  const state = typeof getAppState === 'function' ? getAppState() : {};
  if (state.startDate) document.getElementById('nt-start').value = state.startDate;
  if (state.endDate)   document.getElementById('nt-end').value   = state.endDate;
  if (state.travelers) document.getElementById('nt-travelers').value = state.travelers;

  // Reset name auto-fill
  const nameEl = document.getElementById('nt-name');
  if (nameEl) { nameEl.value = ntDefaultName(); delete nameEl.dataset.userEdited; }

  modal.hidden = false;
  document.getElementById('nt-start')?.focus();
}

function closeNewTripModal() {
  const modal = document.getElementById('new-trip-modal');
  if (modal) modal.hidden = true;
}

function readNewTripForm() {
  return {
    newName:    document.getElementById('nt-name')?.value.trim() || ntDefaultName(),
    startDate:  document.getElementById('nt-start')?.value,
    endDate:    document.getElementById('nt-end')?.value,
    resortName: selectedResortText() || '',
    travelers:  parseInt(document.getElementById('nt-travelers')?.value) || 1,
  };
}

function appendTripOption(name) {
  for (const sel of tripSelects()) {
    const opt = document.createElement('option');
    opt.value = name; opt.textContent = name;
    sel.appendChild(opt);
  }
}

// Apply starter state to the app
function applyStarterState({ startDate, endDate, travelers, resortName }) {
  if (typeof applyAppState === 'function') {
    applyAppState(starterState(startDate, endDate, travelers, resortName));
  }
}

async function createNewTab() {
  if (!currentSpreadsheetId) return;
  const form = readNewTripForm();
  const newName = form.newName;

  closeNewTripModal();
  setSheetsStatus('Creating trip…');

  try {
    await ensureToken();
    await gapi.client.sheets.spreadsheets.batchUpdate({
      spreadsheetId: currentSpreadsheetId,
      resource: { requests: [{ addSheet: { properties: { title: newName } } }] },
    });

    appendTripOption(newName);
    if (form.startDate) tripStartDates.set(newName, form.startDate);
    resortTripSelects(newName);

    currentSheetName = newName;
    localStorage.setItem('sheets_tab_name', newName);

    applyStarterState(form);

    showTripName(newName);
    closeTripNameEdit();
    setSaveLoadEnabled(true);
    // Write the starter state now; otherwise the new tab stays empty until a manual
    // Save, and switching away/reloading hits the empty-tab path.
    await saveToSheet();
  } catch (e) {
    setSheetsStatus('Create failed: ' + sheetsErrorMessage(e), true);
  }
}
