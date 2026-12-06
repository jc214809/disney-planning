/**
 * The trips and account UI, DOM side (step 14, docs/dev/redesign.md "Trips and account"): the phone Trips tab (account card, trips grouped
 * by year, a per-trip menu), the phone Save bar, the desktop trip switcher, save pill and avatar menu, and the Rename dialog. The New Trip
 * sheet is new-trip.js and shares this file's sheet helpers. Markup is static in index.html (no ids) or built by trips-render.js; the rules
 * are pure in trips-model.js.
 *
 * It owns no Google logic. Every button calls the existing flows: signIn / signOut (sheets-auth.js), saveToSheet / renameCurrentTab
 * (sheets-data.js), openDeleteTripModal (sheets-trips.js), onTripSelectChange with its unsaved-changes prompt (sheets-ui.js), and
 * createNewTab (new-trip.js). refreshTripsUi() redraws everything from the shared state (signedIn, currentSheetName, stateDirty, the trip
 * list select) and is called wherever that state changes. Signed out there are no trips, no Save and no New trip: nothing is saved
 * without Google.
 */

const trRendered = new WeakMap(); // element -> the html last put in it, so an unchanged redraw leaves focus and open menus alone
let trSheetOpener = null;
let trSheetOpen = null;

const trQuery = selector => document.querySelector(selector);

// ── State -> view ─────────────────────────────────────────────────────────────
function tripNames() {
  return tripSelects().flatMap(sel => [...sel.options].map(o => o.value)); // the hidden trip list select (sheets-trips.js)
}

function trSavedEmail() {
  try { return localStorage.getItem('sheets_user_email') || ''; } catch (_) { return ''; }
}

function tripsViewState() {
  const account = tripAccountView(accountInfo, trSavedEmail());
  const names = tripNames();
  return {
    phase: tripsPhase({ signedIn, reconnect: reconnectPending }), ready: gapiReady && gisReady, ...account,
    groups: tripGroups(names), current: names.includes(currentSheetName) ? currentSheetName : '', startText: tripStartText,
    loading: signedIn && !currentSpreadsheetId,
  };
}

const trSaveState = () => tripSaveState({ signedIn, hasTrip: Boolean(currentSheetName), dirty: stateDirty, saving: saveInFlight });

// Sets an element's html unless it is already showing it; keeps focus on the same control (matched by data-tr and data-name).
function trSetHtml(el, html) {
  if (!el || trRendered.get(el) === html) return;
  trRendered.set(el, html);
  const held = el.contains(document.activeElement) ? document.activeElement : null;
  const was = held ? { tr: held.dataset.tr, name: held.dataset.name } : null;
  el.innerHTML = html;
  if (was?.tr) [...el.querySelectorAll('[data-tr]')].find(n => n.dataset.tr === was.tr && n.dataset.name === was.name && !n.disabled)?.focus();
}

// ── Draw ──────────────────────────────────────────────────────────────────────
function renderPhoneTrips(view) {
  const root = trQuery('.phone-trips');
  if (!root) return;
  trSetHtml(root.querySelector('[data-slot="account"]'), phoneAccountHtml(view));
  trSetHtml(root.querySelector('[data-slot="trip-list"]'), view.loading ? '<p class="tr-empty">Loading your trips…</p>' : phoneTripListHtml(view));
  root.querySelector('.tr-head [data-tr="new-trip"]').hidden = view.phase !== 'signed-in' || view.loading;
}

// The trip name in the top bar: the switcher when signed in (a menu), the Trip settings button otherwise.
function renderDeskName(view) {
  const btn = trQuery('.dk-bar-name');
  const switcher = view.phase === 'signed-in';
  if (switcher) {
    btn.removeAttribute('data-act');
    btn.dataset.tr = 'trip-switcher';
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-label', 'Switch trip');
    if (!btn.hasAttribute('aria-expanded')) btn.setAttribute('aria-expanded', 'false');
  } else {
    delete btn.dataset.tr;
    btn.dataset.act = 'open-settings';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-label', 'Trip settings');
    btn.removeAttribute('aria-expanded');
  }
  trSetHtml(trQuery('.dk-trips'), switcher ? deskTripMenuHtml(view) : '');
  if (!switcher) trQuery('.dk-trips').hidden = true;
}

// The avatar button: the photo and first name when signed in, a person icon only when not.
function renderDeskAvatar(acct, view, out) {
  const btn = acct.querySelector('.dk-av');
  btn.classList.toggle('is-out', out);
  btn.setAttribute('aria-label', out ? 'Menu' : `Account${view.name ? `: ${view.name}` : ''}`);
  trSetHtml(btn.querySelector('.dk-av-pic'), out ? '' : trAvatarInner(view));
  acct.querySelector('[data-field="first-name"]').textContent = out ? '' : (view.firstName || view.email);
}

function renderDeskAccount(view) {
  const acct = trQuery('.dk-acct');
  const out = view.phase !== 'signed-in';
  const signIn = acct.querySelector('.dk-signin');
  signIn.hidden = !(out && view.ready);
  signIn.textContent = view.phase === 'reconnect' ? 'Reconnect' : 'Sign in';
  renderDeskAvatar(acct, view, out);
  acct.querySelector('[data-field="email"]').textContent = out ? (view.email ? `Not signed in · ${view.email}` : 'Not signed in') : (view.email || view.name || 'Signed in');
  const menuSignIn = acct.querySelector('.dk-menu [data-tr="sign-in"]');
  menuSignIn.hidden = !(out && view.ready);
  menuSignIn.textContent = trSignInLabel(view);
  acct.querySelector('.dk-menu [data-tr="sign-out"]').hidden = out;
}

function renderSaveBar(save) {
  const bar = trQuery('.phone-savebar');
  const show = tripSaveBarShown(save);
  bar.hidden = !show;
  document.body.classList.toggle('has-savebar', show);
  if (show) trSetHtml(bar, saveBarHtml(save, currentSheetName));
}

function refreshTripsUi() {
  if (!trQuery('.phone-trips')) return;
  const view = tripsViewState();
  const save = trSaveState();
  renderPhoneTrips(view);
  renderDeskName(view);
  renderDeskAccount(view);
  trSetHtml(trQuery('.dk-slot[data-slot="save-state"]'), deskSaveHtml(save));
  renderSaveBar(save);
}

// ── Menus (⋯ per trip, trip switcher, avatar): buttons with aria-expanded; Escape closes and returns focus; a click outside closes ──
const trOpenMenu = () => document.querySelector('.tr-menu:not([hidden]), .dk-menu:not([hidden])');
const trMenuTrigger = menu => menu.previousElementSibling; // every menu follows its button
const trMenuItems = menu => [...menu.querySelectorAll('button:not([hidden]), summary, a[href]')];

function closeTripMenus(restoreFocus = false) {
  for (const menu of document.querySelectorAll('.tr-menu:not([hidden]), .dk-menu:not([hidden])')) {
    menu.hidden = true;
    const btn = trMenuTrigger(menu);
    btn?.setAttribute('aria-expanded', 'false');
    if (restoreFocus) btn?.focus();
  }
}

function toggleTripMenu(btn) {
  const menu = btn.nextElementSibling;
  const opening = menu.hidden;
  closeTripMenus();
  if (!opening) return;
  menu.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  trMenuItems(menu)[0]?.focus();
}

// The button that opened the menu this item is in (focus returns there when a dialog closes), else the item itself.
const trOpener = el => { const menu = el.closest('.tr-menu, .dk-menu'); return menu ? trMenuTrigger(menu) : el; };

function onMenuKeydown(e) {
  const menu = trOpenMenu();
  if (!menu) return false;
  if (e.key === 'Escape') { closeTripMenus(true); e.stopPropagation(); return true; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return false;
  const items = trMenuItems(menu);
  const at = items.indexOf(document.activeElement);
  items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
  e.preventDefault();
  return true;
}

// ── Sheets and dialogs (New Trip, Rename): backdrop, scroll lock, focus in and back, Escape, Tab trap ──
const trBackdrop = () => trQuery('.tr-backdrop');

function showTrSheet(sheet, opener) {
  closeTripMenus();
  trSheetOpener = opener || document.activeElement;
  trSheetOpen = sheet;
  sheet.hidden = false;
  trBackdrop().hidden = false;
  document.body.classList.add('phone-sheet-open'); // phone: no page scroll behind the sheet
  sheet.querySelector('[data-field="title"]').focus();
}

function hideTrSheet(sheet) {
  if (!sheet || sheet.hidden) return;
  sheet.hidden = true;
  trBackdrop().hidden = true;
  document.body.classList.remove('phone-sheet-open');
  const back = trSheetOpener;
  trSheetOpener = null;
  trSheetOpen = null;
  if (back?.isConnected && back.offsetParent !== null) back.focus();
}

function onSheetKeydown(e) {
  const sheet = e.currentTarget;
  if (e.key === 'Escape') { hideTrSheet(sheet); e.stopPropagation(); return; }
  if (e.key === 'Tab') { trapDialogTab(e, sheet, sheet.querySelector('[data-field="title"]')); return; } // dialog-focus.js
  if (e.key === 'Enter' && e.target.matches('input[type="text"]')) {
    e.preventDefault();
    sheet.querySelector('.tr-primary').click();
  }
}

// ── Rename ────────────────────────────────────────────────────────────────────
const rnEl = () => trQuery('.tr-rename');
const rnField = name => rnEl().querySelector(`[data-field="${name}"]`);

function rnError(message) {
  rnField('error').textContent = message;
  rnField('error').hidden = !message;
}

function openRename(opener) {
  if (!signedIn || !currentSheetName) return;
  rnField('name').value = currentSheetName;
  rnError('');
  showTrSheet(rnEl(), opener);
}

// Saves the open trip first, then renames the tab (renameCurrentTab, sheets-data.js); a failure stays in the dialog with the status text.
async function submitRename() {
  const name = rnField('name').value.trim();
  if (!name) { rnError('Enter a trip name'); return; }
  if (name === currentSheetName) { hideTrSheet(rnEl()); return; }
  const btn = rnEl().querySelector('[data-tr="rename-ok"]');
  btn.disabled = true;
  document.getElementById('sheets-tab-name').value = name;
  await renameCurrentTab();
  btn.disabled = false;
  if (currentSheetName !== name) { rnError(document.getElementById('sheets-status')?.textContent || 'Could not rename the trip'); return; }
  renderPhoneSummary();
  renderDeskBar();
  hideTrSheet(rnEl());
}

// ── Clicks ────────────────────────────────────────────────────────────────────
const TR_ACTIONS = {
  'sign-in': () => { closeTripMenus(); signIn(); },
  'sign-out': () => { closeTripMenus(); signOut(); },
  'trip-menu': toggleTripMenu,
  'trip-switcher': toggleTripMenu,
  'account-menu': toggleTripMenu,
  'open-trip': el => { closeTripMenus(); onTripSelectChange(el.dataset.name); },
  'new-trip': el => openNewTripModal(trOpener(el)), // new-trip.js
  rename: el => openRename(trOpener(el)),
  delete: el => { const opener = trOpener(el); closeTripMenus(); openDeleteTripModal(opener); },
  save: () => saveToSheet(),
  settings: el => { const opener = trOpener(el); closeTripMenus(); if (dbIsOpen()) dbHide(); openDeskSettings(opener); }, // the budget editor closes first (desk-budget.js)
  'nt-cancel': () => closeNewTripModal(),
  'nt-step': el => ntStepGuests(el.dataset.who, Number(el.dataset.dir)),
  'nt-create': () => createNewTab(),
  'rename-cancel': () => hideTrSheet(rnEl()),
  'rename-ok': () => submitRename(),
};

function onTripsClick(e) {
  if (!e.target.closest('.tr-menu, .dk-menu, [data-tr="trip-menu"], [data-tr="trip-switcher"], [data-tr="account-menu"]')) closeTripMenus();
  const el = e.target.closest('[data-tr]');
  if (el && !el.disabled) TR_ACTIONS[el.dataset.tr]?.(el);
}

// A profile photo that fails to load is removed: the initials under it show instead.
function onAvatarError(e) {
  if (e.target.matches?.('img.tr-av-img')) e.target.remove();
}

function wireTripsUi() {
  document.addEventListener('error', onAvatarError, true);
  document.addEventListener('click', onTripsClick);
  document.addEventListener('keydown', onMenuKeydown, true);
  for (const sheet of document.querySelectorAll('.tr-sheet')) sheet.addEventListener('keydown', onSheetKeydown);
  trBackdrop()?.addEventListener('click', () => hideTrSheet(trSheetOpen));
  refreshTripsUi();
}

wireTripsUi();
