/**
 * HTML for character dining on the Dining cards, built from character-dining-model.js. Pure strings (no DOM), so it is Node-testable.
 * A booked reservation gets one compact row (overlapping faces, the names, a chevron) that opens the full lineup: a <details>, so it works
 * from the keyboard with no script. A search result gets the faces and, when not every meal has characters, the meals. Colours come only
 * from role variables in css/character-dining.css. Every top-level name starts with `cd`: one global scope.
 */

// escHtml is a browser global from phone-render.js, and a require() under Node.
const cdEsc = s => (typeof require === 'function' ? require('../planner/phone-render.js').escHtml : escHtml)(s);

// One face: the emoji image, or the first letter when a character has no image yet.
function cdFaceImg(f, size) {
  if (!f.src) return `<span class="cd-img cd-blank${f.match ? ' is-match' : ''}" aria-hidden="true">${cdEsc(f.name.charAt(0))}</span>`;
  return `<img class="cd-img${f.match ? ' is-match' : ''}" src="${cdEsc(f.src)}" alt="" width="${size}" height="${size}" loading="lazy">`;
}

// The overlapping 26px faces. `label`: the names for assistive tech when no visible names follow (the search row).
const cdMiniHtml = (faces, label) => `<span class="cd-mini"${label ? ` role="img" aria-label="${cdEsc(label)}"` : ' aria-hidden="true"'}>${faces.map(f => cdFaceImg(f, 26)).join('')}</span>`;

const cdFaceHtml = f => `<li class="cd-face"${f.match ? ' data-match="true"' : ''}>${cdFaceImg(f, 44)}<b>${cdEsc(f.name)}</b>${f.costume ? `<small>${cdEsc(f.costume)}</small>` : ''}</li>`;

const cdPanelHtml = view => `<div class="cd-panel"><p class="cd-lead">${cdEsc(view.lead)}</p><ul class="cd-faces">${view.faces.map(cdFaceHtml).join('')}</ul>`
  + `<p class="cd-note">${cdEsc(view.note)}</p></div>`;

/** view: cdReservationView's result ('' for null). The row under a booked reservation's name; tapping it opens the lineup. */
function cdReservationHtml(view) {
  if (!view) return '';
  if (view.none) return `<p class="cd-none">${cdEsc(view.none)}</p>`;
  return `<details class="cd-row"><summary>${cdMiniHtml(view.faces)}<span class="cd-names">${cdEsc(view.names)}</span></summary>${cdPanelHtml(view)}</details>`;
}

/** view: cdReservationView's result. The compact card's faces: the overlapping minis alone (no names, no chevron); tapping them opens the full lineup. '' with no lineup. */
function cdCompactHtml(view) {
  if (!view || view.none) return '';
  return `<details class="cd-compact"><summary aria-label="Characters: ${cdEsc(view.names)}">${cdMiniHtml(view.faces)}</summary>${cdPanelHtml(view)}</details>`;
}

/** view: cdSearchView's result ('' for null). Spans only: it sits inside the result's <button>. */
function cdSearchHtml(view) {
  if (!view) return '';
  return `<span class="cd-line">${cdMiniHtml(view.faces, `Characters: ${view.names}`)}${view.meals ? `<span class="cd-meals">${cdEsc(view.meals)}</span>` : ''}</span>`;
}

if (typeof module !== 'undefined') {
  module.exports = { cdReservationHtml, cdCompactHtml, cdSearchHtml };
}
