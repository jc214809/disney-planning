/**
 * Saving and loading the open trip to its sheet tab: dirty tracking and the unsaved-changes banner,
 * Save, the "rename?" prompt, Load, and Rename (which saves first). Part of the Google Sheets
 * integration (see sheets-auth.js for the flow); the pure parts live in sheets-model.js.
 */

// ── Dirty tracking ────────────────────────────────────────────────────────────
// stateDirty and saveInFlight drive the save indicators (the phone Save bar, the desktop pill): refreshTripsUi redraws them.
let saveInFlight = false;
let editCount = 0; // bumped by every edit; saveToSheet compares it before and after the write (savedAllEdits)

function markDirty() {
  if (!signedIn || !currentSheetName) return;
  editCount++;
  stateDirty = true;
  refreshTripsUi(); // js/sheets/trips-ui.js
}

function clearDirty() {
  stateDirty = false;
  dismissUnsavedBanner();
  hideSaveFailedToast(); // phone: the save-failed toast has nothing left to say
  refreshTripsUi();
}

function dismissUnsavedBanner() {
  const banner = document.getElementById('unsaved-banner');
  if (banner) banner.remove();
}

// Shows an inline confirmation strip. onSave and onDiscard are callbacks.
function showUnsavedBanner(onSave, onDiscard) {
  dismissUnsavedBanner();
  const bar = document.getElementById('trip-name-bar');
  if (!bar) { onDiscard(); return; }

  const banner = document.createElement('div');
  banner.id = 'unsaved-banner';
  banner.className = 'unsaved-banner';
  // The tab title is user text: put it in with textContent, never into markup.
  banner.innerHTML = `
    <span class="unsaved-banner-msg">You have unsaved changes to <strong></strong>.</span>
    <button class="unsaved-btn-save">Save &amp; Switch</button>
    <button class="unsaved-btn-discard">Discard</button>
  `;
  banner.querySelector('strong').textContent = currentSheetName;
  bar.insertAdjacentElement('afterend', banner);

  banner.querySelector('.unsaved-btn-save').addEventListener('click', async () => {
    dismissUnsavedBanner();
    await onSave();
  });
  banner.querySelector('.unsaved-btn-discard').addEventListener('click', () => {
    dismissUnsavedBanner();
    onDiscard();
  });
}

// ── Save ──────────────────────────────────────────────────────────────────────
// Writes the rows to the open tab, then clears whatever the previous (longer) save left below them.
async function writeStateRows(rows) {
  await gapi.client.sheets.spreadsheets.values.update({
    spreadsheetId: currentSpreadsheetId,
    range: sheetRange(currentSheetName, 'A1'),
    valueInputOption: 'RAW',
    resource: { values: rows },
  });
  await gapi.client.sheets.spreadsheets.values.clear({
    spreadsheetId: currentSpreadsheetId,
    range: staleRowsRange(currentSheetName, rows.length),
  });
}

// After a save, offers to rename the tab if the suggested name (dates + hotels) has changed
function offerRenameIfSuggested() {
  const suggested = defaultTabName();
  if (suggested && suggested !== currentSheetName) {
    showRenamePrompt(suggested);
  }
}

// False (with an error toast) when the data on screen is not the open tab's: writing it would overwrite another trip.
function refuseUnlessLoaded() {
  if (canSaveTo(loadedSheetName, currentSheetName)) return true;
  setSheetsStatus(`Not saved: the data on screen is not "${currentSheetName}". Reload the trip, then try again.`, true);
  return false;
}

// Resolves true when the save went through, false when it did not (the state stays dirty, so nothing is lost; callers that
// were about to leave the trip must not).
async function saveToSheet() {
  if (!currentSpreadsheetId || !currentSheetName || saveInFlight) return false;
  if (!refuseUnlessLoaded()) return false;
  setSheetsStatus('Saving…');
  saveInFlight = true;
  refreshTripsUi();

  const state = getAppState();
  const rows  = stateToRows(state);
  const editsAtStart = editCount;

  try {
    await ensureToken();
    await writeStateRows(rows);
    if (savedAllEdits(editsAtStart, editCount)) clearDirty(); // an edit made during the write stays unsaved
    if (state.startDate) tripStartDates.set(currentSheetName, state.startDate);
    resortTripSelects(currentSheetName);
    setSheetsStatus(`Saved to "${currentSheetName}".`);
    offerRenameIfSuggested();
    return true;
  } catch (e) {
    showSaveFailedToast(); // phone only (css/phone-feedback.css); js/planner/phone-unsaved.js; first, so the status toast defers to it
    setSheetsStatus('Save failed: ' + sheetsErrorMessage(e), true);
    return false;
  } finally {
    saveInFlight = false;
    refreshTripsUi();
  }
}

function showRenamePrompt(suggested) {
  // Remove any existing prompt
  document.getElementById('rename-prompt')?.remove();

  const bar = document.createElement('div');
  bar.id = 'rename-prompt';
  bar.className = 'rename-prompt';
  bar.innerHTML = `
    <span class="rename-prompt-msg">Rename sheet to <strong></strong>?</span>
    <button class="rename-prompt-yes">Rename</button>
    <button class="rename-prompt-no">Keep current</button>
  `;

  bar.querySelector('strong').textContent = `"${suggested}"`;
  bar.querySelector('.rename-prompt-yes').addEventListener('click', async () => {
    bar.remove();
    const input = document.getElementById('sheets-tab-name');
    if (input) { input.value = suggested; input.dataset.userEdited = 'false'; }
    await renameCurrentTab();
  });
  bar.querySelector('.rename-prompt-no').addEventListener('click', () => bar.remove());

  // Insert below the trip-name-bar
  const nameBar = document.getElementById('trip-name-bar');
  if (nameBar) nameBar.insertAdjacentElement('afterend', bar);
}

// ── Load ──────────────────────────────────────────────────────────────────────
// Loading an empty tab: don't leave the previous trip's values on screen, a later Save would write them into this tab
function startBlankTrip(name) {
  loadedSheetName = null; // until the apply finishes
  applyAppState(blankAppState());
  loadedSheetName = name;
  clearDirty();
  setSheetsStatus(`"${currentSheetName}" has no saved data yet — started a blank trip. Set dates/hotels and Save.`, true);
}

// Resolves true when the open tab's data is now on screen, false when it is not (a failed load leaves the previous trip's data untouched:
// the caller must point the app back at that trip, see doTripSwitch).
async function loadFromSheet() {
  if (!currentSpreadsheetId || !currentSheetName) return false;
  const name = currentSheetName;
  setSheetsStatus('Loading…');

  try {
    await ensureToken();
    const res = await gapi.client.sheets.spreadsheets.values.get({
      spreadsheetId: currentSpreadsheetId,
      range: sheetRange(currentSheetName, 'A1:B1000'),
    });
    const rows = res.result.values || [];
    if (rows.length < 2) {
      startBlankTrip(name);
      return true;
    }

    // Old (v1) tabs are upgraded first. Blank defaults underneath, so a key the tab was saved without doesn't keep the previous trip's value
    loadedSheetName = null; // until the apply finishes: a half-applied state must not be saveable
    applyAppState({ ...blankAppState(), ...migrateState(rowsToState(rows)) });
    loadedSheetName = name;
    clearDirty();
    setSheetsStatus(`Loaded "${name}".`);
    return true;
  } catch (e) {
    setSheetsStatus('Load failed: ' + sheetsErrorMessage(e), true);
    return false;
  }
}

// ── Rename tab + save ─────────────────────────────────────────────────────────
// The sheet's tab properties ({ sheetId, title, ... } per tab), for finding the open tab's id
async function fetchSheetProperties() {
  const meta = await gapi.client.sheets.spreadsheets.get({
    spreadsheetId: currentSpreadsheetId,
    fields: 'sheets/properties',
  });
  return meta.result.sheets;
}

function findOpenTab(tabs) {
  return tabs.find(s => s.properties.title === currentSheetName);
}

// Renames the open tab in the sheet and in the dropdowns and start-date cache. False if the tab is gone.
async function renameSheetTab(newName) {
  setSheetsStatus('Renaming…');
  const sheet = findOpenTab(await fetchSheetProperties());
  if (!sheet) { setSheetsStatus('Tab not found.', true); return false; }

  await gapi.client.sheets.spreadsheets.batchUpdate({
    spreadsheetId: currentSpreadsheetId,
    resource: { requests: [{ updateSheetProperties: {
      properties: { sheetId: sheet.properties.sheetId, title: newName },
      fields: 'title',
    }}]},
  });

  for (const sel of tripSelects()) {
    const opt = [...sel.options].find(o => o.value === currentSheetName);
    if (opt) { opt.value = newName; opt.textContent = newName; }
  }
  if (tripStartDates.has(currentSheetName)) {
    tripStartDates.set(newName, tripStartDates.get(currentSheetName));
    tripStartDates.delete(currentSheetName);
  }
  resortTripSelects(newName);
  return true;
}

async function renameCurrentTab() {
  const newName = document.getElementById('sheets-tab-name')?.value.trim();
  if (!newName || !currentSpreadsheetId || !currentSheetName) return;

  if (!refuseUnlessLoaded()) return;
  setSheetsStatus('Saving…');
  try {
    await ensureToken();

    // 1. Save current app state into the (still-old-named) tab
    await writeStateRows(stateToRows(getAppState()));

    // 2. Rename the tab (skip if name unchanged)
    if (newName !== currentSheetName && !(await renameSheetTab(newName))) return;

    currentSheetName = newName;
    loadedSheetName = newName; // the data on screen was just saved into this very tab
    localStorage.setItem('sheets_tab_name', newName);
    setTripNameDisplay(newName);
    clearDirty();
    setSheetsStatus(`Saved & renamed to "${newName}".`);
  } catch (e) {
    setSheetsStatus('Failed: ' + sheetsErrorMessage(e), true);
  }
}
