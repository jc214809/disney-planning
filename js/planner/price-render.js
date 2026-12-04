/**
 * HTML for the price-by-day dialog (phone bottom sheet, desktop popover), built from priceByDay (price-model.js). Pure strings, Node-testable.
 * price-compare.js puts it in the dialog and handles the clicks (data-act attributes below). Colours come from role variables in
 * css/price-compare.css only. See docs/dev/redesign.md.
 */

// escHtml is a browser global from phone-render.js, and a require() under Node.
const pcEsc = s => (typeof require === 'function' ? require('./phone-render.js') : { escHtml }).escHtml(s);
const pcMoney = n => (typeof require === 'function' ? require('./price-model.js') : { pbdMoney }).pbdMoney(n);

const PC_CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';
const PC_INFO = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';
const PC_CLOSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

// The riders stepper (Single Pass) or the Multi Pass box for one day. A day without a price can only be cleared, not picked.
function pcControlHtml(row, subject, travelers) {
  const day = pcEsc(row.short);
  if (subject.kind === 'multi') {
    const off = row.status !== 'price' && !row.picked;
    return `<input type="checkbox" class="pc-box" data-act="multi" data-key="${pcEsc(row.key)}" data-date="${pcEsc(row.date)}" aria-label="Multi Pass on ${day}"`
      + `${row.picked ? ' checked' : ''}${off ? ' disabled' : ''}>`;
  }
  const btn = (delta, label, glyph, disabled) =>
    `<button type="button" data-act="riders" data-key="${pcEsc(row.key)}" data-delta="${delta}" aria-label="${label} riders on ${day}"${disabled ? ' disabled' : ''}>${glyph}</button>`;
  return `<span class="pc-step" role="group" aria-label="Riders on ${day}">${btn(-1, 'Fewer', '−', row.picked <= 0)}<output>${row.picked}</output>`
    + `${btn(1, 'More', '+', row.status !== 'price' || row.picked >= travelers)}</span>`;
}

function pcRowHtml(row, model, travelers) {
  const cls = ['pc-row', row.viewing ? 'is-viewing' : '', row.cheapest ? 'is-cheapest' : '', row.status === 'price' ? '' : 'is-empty', row.available ? '' : 'is-sold-out']
    .filter(Boolean).join(' ');
  const bar = row.width === null ? '<span class="pc-bar" aria-hidden="true"></span>' : `<span class="pc-bar" aria-hidden="true" style="width:${row.width}%"></span>`;
  const seen = model.lastSeen && row.status === 'price' ? '<small>last seen</small>' : '';
  return `<li class="${cls}" data-date="${pcEsc(row.date)}"><span class="pc-day"><b>${pcEsc(row.short)}</b>${row.label ? `<small>${pcEsc(row.label)}</small>` : ''}</span>`
    + `${bar}<span class="pc-price">${row.price ? pcEsc(row.price) : '—'}${seen}</span><span class="pc-ctl">${pcControlHtml(row, model.subject, travelers)}</span></li>`;
}

/**
 * The dialog's content from priceByDay's result. travelers caps the riders stepper. The "Go to <day>" link is only offered when another day
 * is the cheapest (desktop only: css/price-compare.css hides it on the phone, where the rows' steppers are the action).
 */
function priceCompareHtml(model, travelers) {
  const isMulti = model.subject.kind === 'multi';
  const banner = `<div class="pc-banner pc-${model.banner.tone}">${model.banner.tone === 'good' ? PC_CHECK : PC_INFO}<span>${pcEsc(model.banner.text)}</span></div>`;
  const seen = model.lastSeen ? '<p class="pc-seen" role="status">These are the prices from your last successful load.</p>' : '';
  const go = model.goDate ? `<button type="button" class="pc-go" data-act="goto" data-date="${pcEsc(model.goDate)}">Go to ${pcEsc(model.rows.find(r => r.date === model.goDate).short)}</button>` : '';
  return `<span class="pc-grab" aria-hidden="true"></span>`
    + `<div class="pc-head"><span class="pc-titles"><span class="pc-eyebrow">${pcEsc(model.eyebrow)}</span><h2 class="pc-title" tabindex="-1" data-field="title">${pcEsc(model.title)}</h2></span>`
    + `<button type="button" class="pc-x" data-act="close" aria-label="Close">${PC_CLOSE}</button></div>`
    + `${banner}${seen}<div class="pc-cols" aria-hidden="true"><span>DAY</span><span>PRICE</span><span></span><span>${isMulti ? 'INCLUDE' : 'RIDERS'}</span></div>`
    + `<ol class="pc-rows">${model.rows.map(r => pcRowHtml(r, model, travelers)).join('')}</ol>`
    + `<div class="pc-foot"><span class="pc-total"><span>${isMulti ? 'Multi Pass' : 'This ride'}, whole trip</span><b>${pcMoney(model.total)}</b></span>${go}`
    + '<button type="button" class="pc-done" data-act="close">Done</button></div>';
}

if (typeof module !== 'undefined') {
  module.exports = { priceCompareHtml };
}
