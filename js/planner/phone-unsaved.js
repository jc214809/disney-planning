/**
 * Phone save-failed toast and unsaved-changes sheet (viewport under 1000px; step 4c, docs/dev/redesign.md).
 * Both are views over logic that lives in the Sheets files: the toast is shown by saveToSheet() when a save fails (the state stays
 * dirty) and its Retry calls saveToSheet() again; the sheet is the phone version of the desktop unsaved-changes banner and is
 * opened by promptUnsavedSwitch() in sheets-ui.js with the same Save / Discard callbacks the banner gets ("Stay" just closes it).
 * Static markup in index.html with no ids; copy from feedback-model.js.
 */

const toastEl = () => document.querySelector('.phone-toast');
const unsavedEl = () => document.querySelector('.phone-unsaved');
const unsavedBackdropEl = () => document.querySelector('.phone-unsaved-backdrop');

// ── Save-failed toast ─────────────────────────────────────────────────────────
function showSaveFailedToast() {
  const toast = toastEl();
  if (!toast) return;
  toast.querySelector('.pto-title').textContent = SAVE_FAILED_COPY.title;
  toast.querySelector('.pto-body').textContent = SAVE_FAILED_COPY.body;
  toast.hidden = false;
}

function hideSaveFailedToast() {
  const toast = toastEl();
  if (toast) toast.hidden = true;
}

// ── Unsaved-changes sheet ─────────────────────────────────────────────────────
let unsavedChoice = null;   // { onSave, onDiscard } for the open sheet
let unsavedOpener = null;

const unsavedField = name => unsavedEl().querySelector(`[data-field="${name}"]`);
const unsavedButton = act => unsavedEl().querySelector(`[data-act="${act}"]`);

// Opens the sheet for a switch from trip `current` to trip `target`. onSave runs on "Save and open", onDiscard on "Discard changes
// and open"; "Stay" (and Escape, and a tap outside) just closes it, leaving the trip and its unsaved changes as they are.
function showPhoneUnsavedSheet(current, target, onSave, onDiscard) {
  const sheet = unsavedEl();
  if (!sheet) { onDiscard(); return; }
  const copy = unsavedCopy(current, target);
  unsavedField('title').textContent = copy.title;
  unsavedField('before').textContent = copy.before;
  unsavedField('target').textContent = copy.target;
  unsavedButton('save').textContent = copy.save;
  unsavedButton('discard').textContent = copy.discard;
  unsavedButton('stay').textContent = copy.stay;
  unsavedChoice = { onSave, onDiscard };
  unsavedOpener = document.activeElement;
  sheet.hidden = false;
  unsavedBackdropEl().hidden = false;
  document.body.classList.add('phone-sheet-open');
  unsavedButton('save').focus();
}

function closePhoneUnsavedSheet() {
  const sheet = unsavedEl();
  if (!sheet || sheet.hidden) return;
  sheet.hidden = true;
  unsavedBackdropEl().hidden = true;
  document.body.classList.remove('phone-sheet-open');
  unsavedOpener?.focus?.();
  unsavedOpener = null;
}

function onUnsavedClick(e) {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  const choice = unsavedChoice;
  unsavedChoice = null;
  closePhoneUnsavedSheet();
  if (act === 'save') choice.onSave();
  if (act === 'discard') choice.onDiscard();
}

function onUnsavedKeydown(e) {
  if (e.key === 'Escape') {
    unsavedChoice = null;
    closePhoneUnsavedSheet();
    e.stopPropagation();
  } else if (e.key === 'Tab') {
    const items = [...unsavedEl().querySelectorAll('button')];
    const edge = e.shiftKey ? items[0] : items[items.length - 1];
    if (document.activeElement === edge) { (e.shiftKey ? items[items.length - 1] : items[0]).focus(); e.preventDefault(); }
  }
}

function wirePhoneUnsaved() {
  const sheet = unsavedEl();
  if (!sheet) return;
  sheet.addEventListener('click', onUnsavedClick);
  sheet.addEventListener('keydown', onUnsavedKeydown);
  unsavedBackdropEl().addEventListener('click', () => { unsavedChoice = null; closePhoneUnsavedSheet(); });
  toastEl().querySelector('.pto-btn').addEventListener('click', () => { hideSaveFailedToast(); saveToSheet(); });
  // Growing past the phone breakpoint hides the sheet with CSS: close it properly (as "Stay") so the scroll lock is released.
  window.matchMedia(PHONE_QUERY).addEventListener('change', () => { if (!phoneMode()) { unsavedChoice = null; closePhoneUnsavedSheet(); } });
}

wirePhoneUnsaved();
