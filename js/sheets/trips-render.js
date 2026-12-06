/**
 * HTML for the trips and account UI, built from a view object (see trips-ui.js `tripsViewState`): the phone Trips tab's account card
 * and trip list, the desktop trip switcher menu, the desktop save pill and the phone Save bar. Pure strings (no DOM), Node-testable.
 * trips-ui.js puts the result into the page and handles the clicks (data-tr attributes below). Colours come only from role variables
 * in css/phone-trips.css and css/desk-account.css. See docs/dev/redesign.md ("Trips and account").
 *
 * view = { phase: 'signed-in' | 'reconnect' | 'signed-out', ready: both Google scripts loaded, email, name, firstName, picture, initials (tripAccountView),
 *          groups: { years: [{ year, names }], undated: [name] } (tripGroups), current: open trip name, datesText(name): its dates, no year (tripDatesText) }
 *
 * Trip rows in a year group lead with a fixed-width date column (empty when the trip has no saved dates, so names line up);
 * the undated "Other" group has no column.
 */

// escHtml is a browser global from phone-render.js, and a require() under Node.
const trEsc = s => (typeof require === 'function' ? require('../planner/phone-render.js').escHtml(s) : escHtml(s));

const TR_GOOGLE_G = '<svg class="tr-g" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>';
const TR_DOTS = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';

// The label of the sign-in button: "Sign in with Google", or "Reconnect · email" when the session expired.
const trSignInLabel = view => (view.phase === 'reconnect' ? `Reconnect${view.email ? ` · ${view.email}` : ''}` : 'Sign in with Google');

// The avatar's contents: the initials, with the Google profile photo laid over them (trips-ui.js removes a photo that fails to load).
const trAvatarInner = view => `${trEsc(view.initials)}${view.picture ? `<img class="tr-av-img" src="${trEsc(view.picture)}" alt="" referrerpolicy="no-referrer">` : ''}`;

// ── Phone Trips tab ───────────────────────────────────────────────────────────
// Signed in: the account card. Signed out: only the "not signed in" card and the Google button (no trips, nothing implied saved).
function phoneAccountHtml(view) {
  if (view.phase === 'signed-in') {
    return `<div class="tr-card tr-account"><span class="tr-av" aria-hidden="true">${trAvatarInner(view)}</span>`
      + `<span class="tr-acct-text"><b>${trEsc(view.name || view.email || 'Signed in')}</b>${view.name && view.email ? `<small>${trEsc(view.email)}</small>` : ''}`
      + '<small>Google · trips sync to Sheets</small></span>'
      + '<button type="button" class="tr-btn tr-ghost" data-tr="sign-out">Sign out</button></div>';
  }
  return '<div class="tr-card tr-out"><span class="tr-av tr-av-out" aria-hidden="true">?</span>'
    + '<span class="tr-acct-text"><b>Not signed in</b><small>Sign in to create and save trips</small></span></div>'
    + `<button type="button" class="tr-google" data-tr="sign-in"${view.ready ? '' : ' hidden'}>${TR_GOOGLE_G}<span>${trEsc(trSignInLabel(view))}</span></button>`;
}

// The date column: present (maybe empty) in year groups, absent in "Other".
const trWhen = (cls, name, view, dated) => (dated ? `<small class="${cls}">${trEsc(view.datesText(name))}</small>` : '');

function trTripRowHtml(name, view, dated) {
  const open = name === view.current;
  const label = trEsc(name);
  const more = open
    ? `<button type="button" class="tr-more" data-tr="trip-menu" aria-haspopup="menu" aria-expanded="false" aria-label="Actions for ${label}">${TR_DOTS}</button>`
      + '<div class="tr-menu" role="menu" hidden><button type="button" role="menuitem" data-tr="rename">Rename</button>'
      + '<button type="button" role="menuitem" class="tr-danger" data-tr="delete">Delete trip</button></div>'
    : '';
  return `<div class="tr-trip${open ? ' is-open' : ''}"><button type="button" class="tr-trip-main" data-tr="open-trip" data-name="${label}"${open ? ' aria-current="true"' : ''}>`
    + `${trWhen('tr-when', name, view, dated)}<b>${label}</b></button>${more}</div>`;
}

// One flat list grouped by start year (a heading per year, the open trip highlighted); empty when signed out.
function phoneTripListHtml(view) {
  if (view.phase !== 'signed-in') return '';
  const { years, undated } = view.groups;
  if (!years.length && !undated.length) return '<p class="tr-empty">No trips yet. Use + New trip to start one.</p>';
  const group = (label, names, dated) => `<h3 class="tr-year">${trEsc(label)}</h3>${names.map(n => trTripRowHtml(n, view, dated)).join('')}`;
  return years.map(g => group(g.year, g.names, true)).join('') + (undated.length ? group('Other', undated, false) : '');
}

// ── Desktop trip switcher (the top bar's trip name opens it) ──────────────────
function deskItemHtml(name, view, dated) {
  const open = name === view.current;
  return `<button type="button" role="menuitemradio" aria-checked="${open}" class="dk-item${open ? ' is-open' : ''}" data-tr="open-trip" data-name="${trEsc(name)}">`
    + `${trWhen('dk-when', name, view, dated)}<span class="dk-name">${trEsc(name)}</span></button>`;
}

function deskTripMenuHtml(view) {
  const { years, undated } = view.groups;
  const group = (label, names, dated) => `<p class="dk-menu-h dk-year">${trEsc(label)}</p>${names.map(n => deskItemHtml(n, view, dated)).join('')}`;
  const list = years.map(g => group(g.year, g.names, true)).join('') + (undated.length ? group('Other', undated, false) : '');
  const manage = view.current
    ? '<button type="button" role="menuitem" class="dk-item" data-tr="rename">Rename…</button>'
      + '<button type="button" role="menuitem" class="dk-item dk-danger" data-tr="delete">Delete…</button>'
    : '';
  return `${list || '<p class="dk-menu-note">No trips yet.</p>'}<hr><button type="button" role="menuitem" class="dk-item dk-primary" data-tr="new-trip">+ New trip</button>${manage}`;
}

// ── Save state ────────────────────────────────────────────────────────────────
// The desktop top bar's save-state pill: "Saved", "Unsaved · Save" (saves on click) or "Saving…"; nothing when signed out.
function deskSaveHtml(state) {
  if (state === 'saved') return '<span class="dk-pill is-saved">Saved</span>';
  if (state === 'unsaved') return '<button type="button" class="dk-pill is-unsaved" data-tr="save">Unsaved · Save</button>';
  if (state === 'saving') return '<span class="dk-pill is-saving" role="status">Saving…</span>';
  return '';
}

// The phone Save bar's contents (pinned above the tab bar while there is something to save).
function saveBarHtml(state, tripName) {
  const saving = state === 'saving';
  return `<span class="psb-text"><b class="psb-name">${trEsc(tripName || 'Your trip')}</b><small class="psb-sub" role="status">${saving ? 'Saving…' : 'Unsaved changes'}</small></span>`
    + `<button type="button" class="psb-btn" data-tr="save"${saving ? ' disabled' : ''}>${saving ? 'Saving…' : 'Save'}</button>`;
}

if (typeof module !== 'undefined') {
  module.exports = { trAvatarInner, phoneAccountHtml, phoneTripListHtml, deskTripMenuHtml, deskSaveHtml, saveBarHtml, trSignInLabel };
}
