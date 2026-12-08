/**
 * Key booking dates: HTML strings (pure, Node-testable). The model is key-dates-model.js, the DOM side key-dates.js.
 * Phone Plan banner, the Key dates list (phone bottom sheet / desktop popover, one markup), the budget editors' badge.
 * Redesign CSS (css/key-dates.css), role colours only. Top-level names start with `kd` (shared global scope).
 */

// escHtml is a browser global from phone-render.js, and a require() under Node.
const kdEsc = s => (typeof require === 'function' ? require('./phone-render.js') : { escHtml }).escHtml(s);

const KD_CAL_ICON = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
const KD_ADD_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M12 13v6M9 16h6"/></svg>';
const KD_CHEVRON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const KD_CLOSE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const KD_MONTH_UPPER = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** Phone Plan: one-line banner under the summary card (a button that opens the list); '' when there is nothing to show. */
function kdBannerHtml(banner) {
  if (!banner) return '';
  return `<button type="button" class="kd-banner" data-act="key-dates" aria-haspopup="dialog">${KD_CAL_ICON}`
    + `<span class="kd-banner-text"><b>${kdEsc(banner.title)}</b><small>${kdEsc(banner.sub)}</small></span>${KD_CHEVRON}</button>`;
}

// A row's second line: "Fri 6:00 am · May 18–21 · 102 days"; per day: "One day at a time: May 22 → Mar 23, May 23 → Mar 24 · 106 days".
function kdRowDetail(e, fns) {
  const count = fns.kdCountdown(e.daysAway);
  if (e.open) return `${e.coverText} · ${count}`;
  if (e.perDay) return `One day at a time: ${e.perDay.map(p => `${fns.kdShort(p.day)} → ${fns.kdShort(p.opens)}`).join(', ')} · ${count}`;
  return `${fns.kdDayLabel(e.date).slice(0, 3)} ${e.time} · ${e.coverText} · ${count}`;
}

function kdRowHtml(e, i, fns) {
  const [, m, d] = e.date.split('-');
  const date = `<span class="kd-date" aria-hidden="true"><small>${KD_MONTH_UPPER[Number(m) - 1]}</small><b>${Number(d)}</b></span>`;
  const label = `${e.label} ${e.open ? 'open now' : `opens ${fns.kdDayLabel(e.date)}`}`;
  const add = e.open ? '' : `<button type="button" class="kd-add" data-act="ics" data-i="${i}" aria-label="Add to calendar: ${kdEsc(label)}">${KD_ADD_ICON}</button>`;
  return `<li class="kd-row${e.open ? ' is-open' : ''}">${date}<span class="kd-text"><span class="kd-line"><b class="kd-tag kd-${e.kind}">${kdEsc(e.label)}</b> ${kdEsc(e.scopeText)}`
    + `</span><small>${kdEsc(kdRowDetail(e, fns))}</small></span>${add}</li>`;
}

/** The Key dates dialog's contents (phone sheet / desktop popover). fns = the model's text helpers (browser globals or require()). */
function kdListHtml(entries, source, fns) {
  return '<div class="kd-grab" aria-hidden="true"></div>'
    + `<div class="kd-head"><span class="kd-titles"><h2 class="kd-title" tabindex="-1">Key dates</h2><span class="kd-source">${kdEsc(source)}</span></span>`
    + `<button type="button" class="kd-x" data-act="close" aria-label="Close">${KD_CLOSE}</button></div>`
    + `<ol class="kd-rows">${entries.map((e, i) => kdRowHtml(e, i, fns)).join('')}</ol>`
    + '<div class="kd-foot"><p class="kd-note">Times are Eastern. Disney can change these windows; check My Disney Experience close to the date.</p>'
    + '<button type="button" class="kd-done" data-act="close">Done</button></div>';
}

/**
 * A budget editor header's booking line (Dining, Lightning Lane): the badge and smaller chips for later windows; '' for none.
 * chipsOnly: the badge itself is a tile beside the pass tiles (kdTileHtml), so the line holds only the chips ('' when there are none).
 */
function kdBadgeHtml(badge, chipsOnly = false) {
  if (!badge || (chipsOnly && !badge.chips.length)) return '';
  const chips = badge.chips.map(c => `<span class="kd-chip">${kdEsc(c)}</span>`).join('');
  return `<div class="kd-badges">${chipsOnly ? '' : `<span class="kd-badge">${KD_CAL_ICON}${kdEsc(badge.main)}</span>`}${chips}</div>`;
}

/** The booking date as a tile in the Lightning Lane header's pass row (same markup as a pass tile); the label carries the full text. */
function kdTileHtml(badge) {
  return `<span class="pb-pass is-booking" role="group" aria-label="${kdEsc(badge.main)}">${KD_CAL_ICON}`
    + `<span class="pb-pass-text" aria-hidden="true"><span class="pb-pass-lab">${kdEsc(badge.tile.label)}</span><b>${kdEsc(badge.tile.value)}</b></span></span>`;
}

if (typeof module !== 'undefined') {
  module.exports = { kdBannerHtml, kdListHtml, kdBadgeHtml, kdTileHtml };
}
