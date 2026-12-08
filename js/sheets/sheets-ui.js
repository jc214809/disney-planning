/**
 * Trip switching for the Google Sheets UI (with the unsaved-changes prompt) and the Delete Trip modal wiring. Runs once on
 * DOMContentLoaded. Part of the Google Sheets integration (see sheets-auth.js for the flow). The buttons that call into this
 * (sign-in/out, Save, switch, New Trip, Rename, Delete) belong to the trips UI: trips-ui.js.
 */

// addEventListener on an element by id, doing nothing if the page has no such element
function sheetsListen(id, type, handler) {
  document.getElementById(id)?.addEventListener(type, handler);
}

// Points the app (current trip, remembered tab, trip list, name) at `name`; null = no open trip (the saved tab is left for the next visit).
function setOpenTrip(name) {
  currentSheetName = name;
  if (name) localStorage.setItem('sheets_tab_name', name);
  for (const sel of tripSelects()) sel.value = name || '';
  if (name) showTripName(name);
}

// On the phone, a trip opened from the Trips tab shows its Plan (the desktop keeps the trips UI in the top bar, so nothing moves).
function showPlanAfterTripOpen() {
  if (phoneMode() && document.body.dataset.phoneTab === 'trips') setPhoneTab('plan'); // js/planner/phone.js
}

// Switches to another trip tab: selects it in the trip list, shows its name, drops the dirty flag and loads it. If the load fails the
// previous trip's data is still on screen, so everything goes back to that trip (and its dirty state): never point at a tab whose
// data is not what is shown (a later Save would overwrite that tab with the other trip). A failed load stays on the Trips tab.
async function doTripSwitch(value) {
  const previous = currentSheetName;
  const wasDirty = stateDirty;
  const wasSaved = savedFingerprint;
  setOpenTrip(value);
  clearDirty();
  if (await loadFromSheet()) {
    showPlanAfterTripOpen();
    return;
  }
  setOpenTrip(previous);
  stateDirty = wasDirty;
  savedFingerprint = wasSaved; // the previous trip's edits are still compared with its last load/save
  refreshTripsUi();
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

// Opens trip `value` (the trips UI calls this for a tap on a trip): straight away when nothing is unsaved, else after asking. Tapping the
// trip that is already open just shows its Plan on the phone.
function onTripSelectChange(value) {
  if (value === currentSheetName) {
    showPlanAfterTripOpen();
    return;
  }
  if (!stateDirty) {
    doTripSwitch(value);
    return;
  }
  promptUnsavedSwitch(value);
}

function wireDeleteModal() {
  sheetsListen('dt-cancel-btn', 'click', closeDeleteTripModal);
  sheetsListen('dt-confirm-btn', 'click', deleteCurrentTab);
  sheetsListen('delete-trip-modal', 'click', e => {
    if (e.target === e.currentTarget) closeDeleteTripModal();
  });
  sheetsListen('delete-trip-modal', 'keydown', e => {
    if (e.key === 'Escape') { closeDeleteTripModal(); e.stopPropagation(); }
  });
}

document.addEventListener('DOMContentLoaded', wireDeleteModal);
