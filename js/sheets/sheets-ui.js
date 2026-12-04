/**
 * Event wiring for the Google Sheets UI: sign-in/out, Save/Load/Rename, the New Trip and Delete modals,
 * trip switching with the unsaved-changes banner, and the trip-name input. Runs once on DOMContentLoaded.
 * Part of the Google Sheets integration (see sheets-auth.js for the flow).
 */

// addEventListener on an element by id, doing nothing if the page has no such element
function sheetsListen(id, type, handler) {
  document.getElementById(id)?.addEventListener(type, handler);
}

// Switches to another trip tab: selects it everywhere, shows its name, drops the dirty flag and loads it
function doTripSwitch(value) {
  currentSheetName = value;
  localStorage.setItem('sheets_tab_name', value);
  for (const sel of tripSelects()) sel.value = value;
  showTripName(value);
  closeTripNameEdit();
  clearDirty();
  loadFromSheet();
}

// Save the open trip, then switch. A failed save keeps you on the trip with its changes (the old banner switched anyway and lost them).
async function saveThenSwitch(value) {
  if (await saveToSheet()) doTripSwitch(value);
}

// Asks what to do with unsaved changes before opening another trip: the phone bottom sheet, or the desktop banner. Both run the
// same two actions (save then switch, or discard and switch); not choosing either (Stay) leaves the trip as it is.
function promptUnsavedSwitch(value) {
  const onSave = () => saveThenSwitch(value);
  const onDiscard = () => doTripSwitch(value);
  if (phoneMode()) showPhoneUnsavedSheet(currentSheetName, value, onSave, onDiscard); // js/planner/phone-unsaved.js
  else showUnsavedBanner(onSave, onDiscard);
}

function onTripSelectChange(value) {
  if (value === currentSheetName) return;
  if (!stateDirty) {
    doTripSwitch(value);
    return;
  }
  // Revert the select visually while the user decides
  for (const sel of tripSelects()) sel.value = currentSheetName;
  promptUnsavedSwitch(value);
}

function wireSheetsPanel() {
  const toggleBtn = document.getElementById('sheets-toggle-btn');
  const panel     = document.getElementById('sheets-panel');

  toggleBtn?.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    toggleBtn.classList.toggle('active', !panel.hidden);
  });
}

function wireAuthButtons() {
  sheetsListen('google-auth-btn', 'click', () => {
    if (signedIn) {
      toggleUserMenu();
    } else {
      signIn();
    }
  });

  sheetsListen('google-signout-btn', 'click', () => {
    signOut();
  });

  // Close user menu when clicking elsewhere
  document.addEventListener('click', e => {
    if (!e.target.closest('#google-auth-area')) closeUserMenu();
  });
}

function wireTripActions() {
  sheetsListen('sheets-save-btn', 'click', saveToSheet);
  sheetsListen('sheets-load-btn', 'click', loadFromSheet);
  sheetsListen('sheets-rename-btn', 'click', renameCurrentTab);
  sheetsListen('sheets-new-tab-btn', 'click', () => {
    if (!currentSpreadsheetId) return;
    openNewTripModal();
  });
}

function wireNewTripModal() {
  sheetsListen('nt-cancel-btn', 'click', closeNewTripModal);
  sheetsListen('nt-create-btn', 'click', createNewTab);

  // Close modal on backdrop click
  sheetsListen('new-trip-modal', 'click', e => {
    if (e.target === e.currentTarget) closeNewTripModal();
  });

  // Auto-update trip name as modal fields change
  ['nt-start', 'nt-end', 'nt-resort'].forEach(id => sheetsListen(id, 'change', syncNtName));
  sheetsListen('nt-name', 'input', e => {
    e.target.dataset.userEdited = e.target.value ? 'true' : '';
  });
}

function wireTripSwitching() {
  sheetsListen('sheets-tab-select', 'change', e => onTripSelectChange(e.target.value));
  sheetsListen('header-trip-select', 'change', e => onTripSelectChange(e.target.value));
}

function wireTripNameAndDelete() {
  sheetsListen('trip-name-edit-btn', 'click', openTripNameEdit);
  sheetsListen('trip-name-cancel-btn', 'click', closeTripNameEdit);
  sheetsListen('trip-delete-btn', 'click', openDeleteTripModal);
  sheetsListen('dt-cancel-btn', 'click', closeDeleteTripModal);
  sheetsListen('dt-confirm-btn', 'click', deleteCurrentTab);
  sheetsListen('delete-trip-modal', 'click', e => {
    if (e.target === e.currentTarget) closeDeleteTripModal();
  });

  sheetsListen('sheets-tab-name', 'input', e => {
    e.target.dataset.userEdited = 'true';
    const renameBtn = document.getElementById('sheets-rename-btn');
    if (renameBtn) renameBtn.disabled = e.target.value.trim() === currentSheetName;
  });
}

function initSheetsUI() {
  wireSheetsPanel();
  wireAuthButtons();
  wireTripActions();
  wireNewTripModal();
  wireTripSwitching();
  wireTripNameAndDelete();
}

document.addEventListener('DOMContentLoaded', initSheetsUI);
