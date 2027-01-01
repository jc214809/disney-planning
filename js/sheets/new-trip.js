/**
 * New Trip: one bottom sheet on the phone, a dialog on desktop (`.tr-new` in index.html; reveal, focus and Escape are shared with the
 * Rename dialog in trips-ui.js). Name, start/end dates (validateTripRange) and Who's going steppers (Guests 10+, Children 3-9), one
 * Create button. Create adds the sheet tab and applies the starter state (starterState in sheets-model.js, which carries `guests`),
 * then saves it. Part of the Google Sheets integration (see sheets-auth.js for the flow).
 */

const ntEl = () => document.querySelector('.tr-new');
const ntField = name => ntEl().querySelector(`[data-field="${name}"]`);
const NT_MIN = { ages10plus: 1, ages3to9: 0 }; // at least one guest aged 10+
let ntGuests = { ages10plus: 2, ages3to9: 0 };

function ntDefaultName() {
  return newTripFormName(ntField('start').value, ntField('end').value, []);
}

function syncNtName() {
  const nameEl = ntField('name');
  if (!nameEl.dataset.userEdited) nameEl.value = ntDefaultName();
}

function showNtGuests() {
  for (const who of Object.keys(ntGuests)) ntField(who).textContent = ntGuests[who];
}

// An inline error under the dates (or the failed create), with aria-invalid on the date that is wrong. Empty message clears it.
function ntError(message, badField = '') {
  const el = ntField('error');
  el.textContent = message;
  el.hidden = !message;
  for (const name of ['start', 'end']) {
    if (badField === name) ntField(name).setAttribute('aria-invalid', 'true');
    else ntField(name).removeAttribute('aria-invalid');
  }
}

function onNtDates() {
  syncNtName();
  const check = validateTripRange(ntField('start').value, ntField('end').value);
  ntError(check.ok ? '' : check.message, check.ok ? '' : check.field);
}

function ntStepGuests(who, dir) {
  ntGuests[who] = tripStep(ntGuests[who], dir, NT_MIN[who]); // trips-model.js
  showNtGuests();
}

// Opens the sheet filled from the open trip's dates and party (a good guess for the next trip), with the name left to follow the dates.
function openNewTripModal(opener) {
  if (!ntEl() || !currentSpreadsheetId) return;
  const state = getAppState();
  ntField('start').value = state.startDate || '';
  ntField('end').value = state.endDate || '';
  ntGuests = { ages10plus: Math.max(1, state.guests?.ages10plus || 2), ages3to9: state.guests?.ages3to9 || 0 };
  showNtGuests();
  delete ntField('name').dataset.userEdited;
  ntField('name').value = ntDefaultName();
  ntError('');
  ntEl().querySelector('[data-tr="nt-create"]').disabled = false;
  showTrSheet(ntEl(), opener); // trips-ui.js
}

function closeNewTripModal() {
  hideTrSheet(ntEl()); // trips-ui.js
}

function readNewTripForm() {
  return {
    newName:   ntField('name').value.trim() || ntDefaultName(),
    startDate: ntField('start').value,
    endDate:   ntField('end').value,
    guests:    { ...ntGuests, under3: 0 },
  };
}

function appendTripOption(name) {
  for (const sel of tripSelects()) {
    const opt = document.createElement('option');
    opt.value = name; opt.textContent = name;
    sel.appendChild(opt);
  }
}

// Apply starter state to the app, over a blank trip so nothing (dining, flights, Getting around...) carries over from the open one.
function applyStarterState({ startDate, endDate, guests }) {
  if (typeof applyAppState === 'function') {
    applyAppState({ ...blankAppState(), ...starterState(startDate, endDate, guests) });
  }
}

// The open trip's unsaved changes would be dropped by the new trip's starter state: save them first, and stop if that fails.
async function saveOpenTripFirst() {
  if (!stateDirty || await saveToSheet()) return true;
  ntError('Could not save the open trip first, so nothing was created. Try Save, then create the trip.');
  return false;
}

async function addTripTab(form) {
  await ensureToken();
  await gapi.client.sheets.spreadsheets.batchUpdate({
    spreadsheetId: currentSpreadsheetId,
    resource: { requests: [{ addSheet: { properties: { title: form.newName } } }] },
  });
  appendTripOption(form.newName);
  setTripDates(form.newName, form.startDate, form.endDate);
  resortTripSelects(form.newName);

  currentSheetName = form.newName;
  localStorage.setItem('sheets_tab_name', form.newName);
  applyStarterState(form);
  loadedSheetName = form.newName; // the starter state on screen belongs to the new tab
  showTripName(form.newName);
}

async function createNewTab() {
  if (!currentSpreadsheetId) return;
  const form = readNewTripForm();
  const check = validateTripRange(form.startDate, form.endDate);
  if (!check.ok) { ntError(check.message, check.field); return; }
  const createBtn = ntEl().querySelector('[data-tr="nt-create"]');
  createBtn.disabled = true;
  if (!(await saveOpenTripFirst())) { createBtn.disabled = false; return; }

  setSheetsStatus('Creating trip…');
  try {
    await addTripTab(form);
    closeNewTripModal();
    // Write the starter state now; otherwise the new tab stays empty until a manual
    // Save, and switching away/reloading hits the empty-tab path.
    await saveToSheet();
  } catch (e) {
    const message = 'Create failed: ' + sheetsErrorMessage(e);
    setSheetsStatus(message, true);
    ntError(message);
    createBtn.disabled = false;
  }
}

function wireNewTrip() {
  const sheet = ntEl();
  if (!sheet) return;
  for (const name of ['start', 'end']) {
    ntField(name).addEventListener('input', onNtDates);
    ntField(name).addEventListener('change', onNtDates);
  }
  ntField('name').addEventListener('input', e => { e.target.dataset.userEdited = e.target.value ? 'true' : ''; });
}

wireNewTrip();
