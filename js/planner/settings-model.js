/**
 * Pure rules for the phone trip settings sheet (js/planner/phone-settings.js): date-range validation, the traveler
 * stepper's limits, a debounce helper, the theme picker's markup and the pull-down-to-close maths. Node-testable. See docs/dev/redesign.md.
 */

const TRAVELERS_MIN = 1;
const TRAVELERS_MAX = 20; // the budget panel's #b-travelers input has the same max
const RELOAD_DELAY_MS = 400;

const isValidIsoDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));

// { ok: true } when load() could run on these dates; otherwise { ok: false, field: 'start' | 'end', message } for an inline error.
function validateTripRange(start, end) {
  if (!isValidIsoDay(start)) return { ok: false, field: 'start', message: 'Pick a first day' };
  if (!isValidIsoDay(end)) return { ok: false, field: 'end', message: 'Pick a last day' };
  if (end < start) return { ok: false, field: 'end', message: 'Last day is before first day' };
  return { ok: true };
}

// The traveler count one stepper press (delta +1 / -1) leads to, kept inside the allowed range.
function steppedTravelers(current, delta) {
  const base = Number.isFinite(current) ? current : TRAVELERS_MIN;
  return Math.min(TRAVELERS_MAX, Math.max(TRAVELERS_MIN, base + delta));
}

// Calls fn once, `ms` after the last call; the returned function has .cancel(). Arguments of the last call are passed on.
function debounce(fn, ms) {
  let timer = null;
  const debounced = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; fn(...args); }, ms);
  };
  debounced.cancel = () => { clearTimeout(timer); timer = null; };
  return debounced;
}

const escAttrText = text => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// Radio cards for the theme picker. `themes` is THEMES ({ slug: label }); each card's swatch carries data-theme so the theme's
// own colour roles (css/theme.css) paint it whatever theme is active. `group` is the radios' name: the phone picker and the desktop
// menu are both in the page, so each needs its own group.
function themeOptionsHtml(themes, current, group = 'phone-theme') {
  return Object.entries(themes).map(([slug, label]) => `
    <label class="pt-card${slug === current ? ' is-current' : ''}">
      <input type="radio" name="${escAttrText(group)}" value="${escAttrText(slug)}"${slug === current ? ' checked' : ''}>
      <span class="pt-swatch" data-theme="${escAttrText(slug)}" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="pt-name">${escAttrText(label)}</span>
    </label>`).join('');
}

// ── Pull down to close (the sheet's grab handle and header) ──
// slop: px a finger moves before it counts as a drag; close: px down that closes on let-go; flick: px/ms down that closes whatever the distance.
const SHEET_DRAG = { slop: 8, close: 120, flick: 0.5 };

// How far the sheet follows a drag of dy px (positive = down): all the way down, a quarter of the way up (it cannot leave the top).
const sheetDragOffset = dy => (dy >= 0 ? dy : dy / 4);

// Whether letting go closes the sheet: a downward flick, or pulled past SHEET_DRAG.close. An upward flick always keeps it open.
function sheetDragCloses(dy, velocity = 0) {
  if (velocity <= -SHEET_DRAG.flick) return false;
  return velocity >= SHEET_DRAG.flick || dy >= SHEET_DRAG.close;
}

if (typeof module !== 'undefined') {
  module.exports = { TRAVELERS_MIN, TRAVELERS_MAX, RELOAD_DELAY_MS, validateTripRange, steppedTravelers, debounce, themeOptionsHtml, SHEET_DRAG, sheetDragOffset, sheetDragCloses };
}
