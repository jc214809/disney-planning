/**
 * HTML for the Getting around editor (ROADMAP #11), shared by the phone Budget tab and the desktop budget editor: a two-line card per item
 * that opens in place (one at a time), the parking a car brings as "not added" suggestions, and a chip per kind to add one. Built from
 * transport-model.js; phone-budget.js handles the data-act / data-field names below. Pure strings (no DOM), so Node-testable. Colours come
 * only from role variables in css/phone-budget-items.css. Every top-level name starts with `tx`: one global scope.
 */

// Helpers shared with the other editors: browser globals from phone-budget-render.js, and a require() under Node.
const txShared = () => (typeof require === 'function'
  ? require('./phone-budget-render.js')
  : { prEsc, prMoney, prEditor, prCard, prField, prMoneyIn, prSeg, prChevronButton, PR_CHEVRON });
const txEsc = s => txShared().prEsc(s);
const txKinds = () => (typeof require === 'function' ? require('./transport-model.js') : { TM_KINDS }).TM_KINDS;

const txNum = (attrs, value, label) => `<input class="pb-in" type="number" inputmode="numeric" min="0" max="99" step="1" placeholder="0" value="${value || ''}" aria-label="${txEsc(label)}" ${attrs}>`;
const txText = (attrs, value, placeholder) => `<input class="pb-in" type="text" maxlength="80" autocomplete="off" placeholder="${txEsc(placeholder)}" value="${txEsc(value)}" ${attrs}>`;

// The Mears ages are Who's going: shown, not edited here.
function txMearsRows(rows) {
  const { prMoney, PR_CHEVRON } = txShared();
  const row = r => `<div class="pb-rr"><span>${txEsc(r.label)}<small>${r.price ? `${prMoney(r.price)} / way` : 'free'}</small></span><output class="pb-count">${r.count}</output><b>${prMoney(r.perWay)}</b></div>`;
  return `<div class="pb-rrs">${rows.map(row).join('')}</div>`
    + `<button type="button" class="pb-link-row" data-act="open" data-item="guests"><span>Change who's going</span>${PR_CHEVRON}</button>`;
}

// Each kind's fields; `id` is the data-id attribute, `v` the editor view (for the Mears rows).
const TX_FORMS = {
  mears: (t, id, v) => txShared().prSeg('Trips', [[1, 'One way'], [2, 'Round trip']], t.ways, 'tx-ways', id) + txMearsRows(v.mearsRows),
  rideshare: (t, id) => {
    const { prField, prMoneyIn } = txShared();
    return `<div class="pb-two">${prField('Price per ride', prMoneyIn(`data-field="tx-rate" ${id}`, t.rate, 'Price per ride'))}${prField('Rides', txNum(`data-field="tx-count" ${id}`, t.count, 'Rides'))}</div>`;
  },
  rental: (t, id) => {
    const { prField, prMoneyIn } = txShared();
    return `<div class="tx-three">${prField('Per day', prMoneyIn(`data-field="tx-rate" ${id}`, t.rate, 'Rental price per day'))}${prField('Days', txNum(`data-field="tx-count" ${id}`, t.count, 'Rental days'))}`
      + `${prField('Gas', prMoneyIn(`data-field="tx-amount" ${id}`, t.amount, 'Gas'))}</div>`;
  },
  car: (t, id) => txShared().prField('Gas and tolls', txShared().prMoneyIn(`data-field="tx-amount" ${id}`, t.amount, 'Gas and tolls')),
  parking: (t, id) => {
    const { prField, prMoneyIn, prSeg } = txShared();
    const per = t.unit === 'night' ? 'night' : 'day';
    return prField('Where', txText(`data-field="tx-name" ${id}`, t.name, 'Hotel or theme parks'))
      + prSeg('Priced', [['night', 'Per night'], ['day', 'Per day']], per, 'tx-unit', id)
      + `<div class="pb-two">${prField(`Price per ${per}`, prMoneyIn(`data-field="tx-rate" ${id}`, t.rate, `Parking price per ${per}`))}`
      + `${prField(per === 'night' ? 'Nights' : 'Days', txNum(`data-field="tx-count" ${id}`, t.count, per === 'night' ? 'Parking nights' : 'Parking days'))}</div>`;
  },
  other: (t, id) => {
    const { prField, prMoneyIn } = txShared();
    return `<div class="pb-two">${prField('Name', txText(`data-field="tx-name" ${id}`, t.name, 'Taxi, tips'))}${prField('Amount', prMoneyIn(`data-field="tx-amount" ${id}`, t.amount, `Amount for ${t.name || 'this item'}`))}</div>`;
  },
};

/** One item: line 1 the name and amount, line 2 its math and the toggle (the whole header toggles). Open, its fields follow, then Remove and Done. */
function txCardHtml(t, v) {
  const { prMoney, prChevronButton } = txShared();
  const id = `data-id="${t.id}"`;
  const top = `<div class="tx-top" data-act="tx-toggle" ${id}><div class="pb-res-l1"><b class="pb-res-name" data-live="tx-title-${t.id}">${txEsc(t.title)}</b><b class="pb-res-amt" data-live="tx-amt-${t.id}">${prMoney(t.cost)}</b></div>`
    + `<div class="pb-res-l2"><small data-live="tx-math-${t.id}">${txEsc(t.math)}</small>${prChevronButton(`${t.title} details`, `data-act="tx-toggle" ${id} aria-expanded="${t.open}"`)}</div></div>`;
  if (!t.open) return `<section class="pb-card pb-res tx-card">${top}</section>`;
  const form = (TX_FORMS[t.kind] || TX_FORMS.other)(t, id, v);
  return `<section class="pb-card pb-res tx-card is-open">${top}${form}<div class="tx-foot">`
    + `<button type="button" class="pb-danger" data-act="tx-remove" ${id} aria-label="Remove ${txEsc(t.title)}">Remove</button>`
    + `<button type="button" class="tx-done" data-act="tx-toggle" ${id}>Done</button></div></section>`;
}

// A parking suggestion: its math, and "Add $X" (or "Add" while the rate is unknown); a free one only says so.
function txSuggestionHtml(x) {
  const { prMoney } = txShared();
  const add = x.free ? '<span class="pb-badge">Free</span>'
    : `<button type="button" class="pb-add-ev" data-act="tx-suggest" data-name="${txEsc(x.name)}">${x.amount == null ? 'Add' : `Add ${prMoney(x.amount)}`}</button>`;
  return `<section class="pb-card tx-sug"><span class="tx-sug-text"><b>${txEsc(x.title)}</b><small>${txEsc(x.math)}</small>${x.note ? `<small>${txEsc(x.note)}</small>` : ''}</span>${add}</section>`;
}

/** v: { head, cards (tmCards), mearsRows (pbMearsRows of Who's going), suggestions (tmParkingSuggestions) }. */
function txTransportHtml(v) {
  const cards = v.cards.length ? v.cards.map(t => txCardHtml(t, v)).join('') : '<p class="pb-empty-card">Nothing added yet. Add Mears, a rideshare, a car or anything else below.</p>';
  const sug = v.suggestions.length ? `<span class="pb-lab pb-pad pb-caps">For your car · not added</span>${v.suggestions.map(txSuggestionHtml).join('')}` : '';
  const chips = txKinds().map(k => `<button type="button" class="pb-chip" data-act="tx-add" data-value="${k.kind}">+ ${txEsc(k.chip)}</button>`).join('');
  const add = `<span class="pb-lab pb-pad pb-caps">Add a way to get around</span><div class="tx-kinds" role="group" aria-label="Add a way to get around">${chips}</div>`;
  const note = '<p class="pb-hint pb-pad">Disney buses, the Skyliner and the monorail are free from Disney resorts, and so is self-parking there.</p>';
  return txShared().prEditor('transport', v.head, cards + sug + add + note);
}

if (typeof module !== 'undefined') {
  module.exports = { txTransportHtml, txCardHtml, txSuggestionHtml };
}
