/**
 * HTML for the Itinerary's "Return time" sheet (ll-times.js is the DOM side, ll-times-model.js the rules). Pure strings, Node-testable
 * (tests/ll-times-render.test.js). Phone: bottom sheet; desktop: centred dialog (css/itinerary.css). See docs/dev/redesign.md "Itinerary".
 * Parts that change while the slider moves (readout, window, status, Clear) carry `data-field` so the DOM side updates them in place.
 */

const lltEsc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const LLT_STATUS_TEXT = {
  saving: 'Saving…',
  saved: 'Saved',
  failed: "Couldn't save. The change stays as an unsaved edit.",
  offline: 'Not saved to Google Sheets yet. Sign in to save.',
};

// The status line: the autosave's state ('' = none yet), or the hint for a ride with no time.
const lltStatusText = (kind, hasTime) => LLT_STATUS_TEXT[kind] || (hasTime ? '' : 'No time set yet. Move the slider to set one.');

const LLT_TYPED = '__typed__'; // the select's value for "another ride": the typed name is used

function lltOptionHtml(o, i, selected) {
  const label = `${lltEsc(o.name)}${o.pass === 'multi' ? '' : ' (Single Pass)'}`;
  return `<option value="${i}"${i === selected ? ' selected' : ''}>${label}</option>`;
}

function lltRideFieldHtml(view) {
  const opts = view.options.map((o, i) => lltOptionHtml(o, i, view.selected));
  if (view.typed && view.options.length) opts.push(`<option value="${LLT_TYPED}"${view.selected === -1 ? ' selected' : ''}>Another ride…</option>`);
  const select = view.options.length
    ? `<label class="lt-field"><span class="lt-lab">Ride</span><select class="lt-in" data-field="ride">${opts.join('')}</select></label>` : '';
  const typed = view.typed && view.selected === -1
    ? `<label class="lt-field"><span class="lt-lab">Ride name</span><input class="lt-in" type="text" data-field="typed" value="${lltEsc(view.typedName)}" autocomplete="off" spellcheck="false"></label>` : '';
  let note = '';
  if (view.loading) note = '<p class="lt-note">Loading Multi Pass rides…</p>';
  else if (view.typed) note = "<p class=\"lt-note\">Couldn't load the Multi Pass ride list. Type the ride's name instead.</p>";
  return select + typed + note;
}

function lltSliderHtml(view) {
  const { min, max, value } = view.bounds;
  const off = view.canSet === false ? ' disabled' : '';
  const ticks = view.ticks.map(t => `<span style="left:${t.pct}%">${lltEsc(t.text)}</span>`).join('');
  return '<div class="lt-slide">'
    + `<button type="button" class="lt-step" data-act="earlier"${off} aria-label="5 minutes earlier">&minus;</button>`
    + `<div class="lt-track"><input type="range" class="lt-range" data-field="time" aria-label="Return time" min="${min}" max="${max}" step="5" value="${value}"${off} aria-valuetext="${lltEsc(view.readout)}">`
    + `<div class="lt-ticks" aria-hidden="true">${ticks}</div></div>`
    + `<button type="button" class="lt-step" data-act="later"${off} aria-label="5 minutes later">+</button></div>`;
}

/**
 * view: { sub ("Wed, Jan 6 · Magic Kingdom"), options [{ name, pass }], selected (index, -1 = another ride), typed, typedName, loading,
 * bounds { min, max, value }, canSet (false: no ride yet, the slider is off), ticks (lltTicks), readout ("2:35 PM"), until ("3:35 PM"), hasTime, status ('saving' | 'saved' | 'failed' | 'offline' | '') }
 */
function lltSheetHtml(view) {
  return '<div class="lt-grab" aria-hidden="true"></div>'
    + `<div class="lt-head"><div class="lt-titles"><h2 class="lt-title" tabindex="-1">Return time</h2><p class="lt-sub">${lltEsc(view.sub)}</p></div>`
    + '<button type="button" class="lt-x" data-act="close" aria-label="Close">&times;</button></div>'
    + lltRideFieldHtml(view)
    + `<p class="lt-read" data-field="readout">${lltEsc(view.readout)}</p>`
    + `<p class="lt-until" data-field="until">Return until ${lltEsc(view.until)}</p>`
    + lltSliderHtml(view)
    + `<div class="lt-foot"><button type="button" class="lt-clear" data-act="clear"${view.hasTime ? '' : ' disabled'}>Clear time</button>`
    + `<span class="lt-status" data-field="status" role="status">${lltEsc(lltStatusText(view.status, view.hasTime))}</span></div>`;
}

if (typeof module !== 'undefined') {
  module.exports = { lltSheetHtml, lltStatusText, LLT_TYPED };
}
