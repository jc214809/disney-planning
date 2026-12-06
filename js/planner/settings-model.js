/**
 * Pure rules for the phone trip settings sheet (js/planner/phone-settings.js): date-range validation, the traveler
 * stepper's limits, a debounce helper, and the theme picker's markup. Node-testable. See docs/dev/redesign.md.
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

if (typeof module !== 'undefined') {
  module.exports = { TRAVELERS_MIN, TRAVELERS_MAX, RELOAD_DELAY_MS, validateTripRange, steppedTravelers, debounce, themeOptionsHtml };
}
