/**
 * Pure rules for the trips and account UI (phone Trips tab, desktop trip switcher and account menu, save bar, New Trip sheet).
 * No DOM, no gapi: Node-testable (`npm test`). trips-render.js builds the markup from these, trips-ui.js is the DOM side.
 * See docs/dev/redesign.md ("Trips and account").
 */

const TR_GUESTS_MAX = 20; // the budget editor's guest steppers stop at the same number

// Letters for the account avatar: "joel.clark@example.com" -> "JC", "joel@example.com" -> "JO", nothing usable -> "?".
function tripInitials(email) {
  const parts = String(email || '').split('@')[0].split(/[._\-+\s]+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2)).toUpperCase();
}

// The signed-in account as the UI shows it, from Google's userinfo (`info`: { email, name, given_name, picture }, any field may be missing
// or the whole thing null) and the remembered email (`savedEmail`, the sheets_user_email reconnect key) as the fallback until it arrives.
// Returns { email, name, firstName, picture, initials }; `picture` is '' unless it is an https or data:image URL; `initials` come from the
// name, else the email, else '?'.
const tripNameInitials = words => (words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0].slice(0, 2)).toUpperCase();
const tripPictureUrl = url => (/^(https:\/\/|data:image\/)/.test(url || '') ? url : '');

const tripFirstName = (info, words) => String(info?.given_name || words[0] || '').trim();

function tripAccountView(info, savedEmail) {
  const email = String(info?.email || savedEmail || '');
  const name = String(info?.name ?? '').trim();
  const words = name.split(/\s+/).filter(Boolean);
  const initials = words.length ? tripNameInitials(words) : tripInitials(email);
  return { email, name, firstName: tripFirstName(info, words), picture: tripPictureUrl(info?.picture), initials };
}

// What the account area shows: 'signed-in', 'reconnect' (Google session expired but a saved workbook is remembered: one tap to
// come back) or 'signed-out'. A signed-out visitor has no trips at all: nothing is saved without Google.
function tripsPhase({ signedIn, reconnect }) {
  if (signedIn) return 'signed-in';
  return reconnect ? 'reconnect' : 'signed-out';
}

// The save state: 'none' (signed out, or no trip open: nothing to save), 'saved', 'unsaved' or 'saving'.
function tripSaveState({ signedIn, hasTrip, dirty, saving }) {
  if (!signedIn || !hasTrip) return 'none';
  if (saving) return 'saving';
  return dirty ? 'unsaved' : 'saved';
}

// The floating phone Save bar shows only while there is something to save (or a save is running).
const tripSaveBarShown = state => state === 'unsaved' || state === 'saving';

// The New Trip form's stepper: the value after one press (delta +1 / -1), kept inside min..max.
function tripStep(value, delta, min, max = TR_GUESTS_MAX) {
  const base = Number.isFinite(value) ? value : min;
  return Math.min(max, Math.max(min, base + delta));
}

if (typeof module !== 'undefined') {
  module.exports = { TR_GUESTS_MAX, tripInitials, tripAccountView, tripsPhase, tripSaveState, tripSaveBarShown, tripStep };
}
