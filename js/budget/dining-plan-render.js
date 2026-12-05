/**
 * HTML for the Dining plan: the editor (one card per plan) and the "Pay with dining plan" control a reservation shows (phone Dining editor and
 * desktop reservation card). Built from the model in dining-plan-model.js. Pure strings (no DOM), so it is Node-testable. phone-budget.js puts the
 * result into the page and handles the clicks (data-act attributes below). Colours come only from role variables in css/dining-plan.css.
 * Every top-level name starts with `dp`: the scripts share one global scope.
 */

// Helpers shared with the other Budget editors: browser globals from phone-budget-render.js, and a require() under Node.
const dpShared = () => (typeof require === 'function'
  ? require('./phone-budget-render.js')
  : { prEsc, prMoney, prEditor, prCard, prField, prMoneyIn, prOption, prSeg });
const dpEsc = s => dpShared().prEsc(s);
const dpNum = n => (n ? String(n) : ''); // a number input value: empty for 0, so the placeholder shows

// ── Editor ────────────────────────────────────────────────────────────────────
// "Adults  [−] 2 [+]": a stepper for one party count of a plan.
function dpStepperHtml(c, field, label) {
  const value = c[field];
  const step = (dir, glyph, word, on) => `<button type="button" data-act="plan-step" data-id="${c.id}" data-field="${field}" data-dir="${dir}" aria-label="${word} ${label.toLowerCase()} on ${dpEsc(c.name)}"${on ? '' : ' disabled'}>${glyph}</button>`;
  return `<div class="pb-rr"><span><b>${label}</b></span><span class="pb-step">${step(-1, '−', 'Fewer', value > 0)}<output>${value}</output>${step(1, '+', 'More', value < c.peopleMax)}</span></div>`;
}

// The credits summary rows: "Table service · 8 used of 12 · 4 left" (negative and in the warning colour when overdrawn).
function dpCreditsHtml(c) {
  if (!c.credits.length) return '<p class="pb-hint">Set the guests and nights to see the credits.</p>';
  return `<div class="pb-rrs">${c.credits.map(r => `<div class="pb-rr pb-credit${r.over ? ' is-over' : ''}"><span>${r.label}<small>${r.used} used of ${r.total}</small></span><b>${r.leftText} left</b></div>`).join('')}</div>`;
}

const dpPriceHint = c => (c.priceHint ? "Enter this year's price per night" : '');

function dpPlanCardHtml(c) {
  const { prCard, prField, prMoneyIn, prOption, prSeg, prMoney } = dpShared();
  const id = `data-id="${c.id}"`;
  const label = prField('Room or hotel', `<input class="pb-in" type="text" maxlength="60" placeholder="${dpEsc(c.name)}" data-field="plan-label" ${id} value="${dpEsc(c.label)}">`);
  const stay = prField('Hotel stay (sets the nights)', `<select class="pb-in" data-field="plan-hotel" ${id}>${prOption('', 'Not linked', c.hotelId === '')}`
    + `${c.hotelOptions.map(o => prOption(o.id, o.text, o.id === c.hotelId)).join('')}</select>`);
  const party = `<div class="pb-rrs">${dpStepperHtml(c, 'adults', 'Adults')}${dpStepperHtml(c, 'children', 'Children (ages 3–9)')}</div>`;
  const nights = prField('Nights', `<input class="pb-in" type="number" inputmode="numeric" min="0" max="60" step="1" placeholder="0" data-field="plan-nights" ${id} value="${dpNum(c.nights)}">`);
  const adult = prField('Adult price per night', prMoneyIn(`data-field="plan-adult-price" ${id}`, c.adultPerNight, 'Adult price per night', '0.01'));
  const child = prField('Child price per night', prMoneyIn(`data-field="plan-child-price" ${id}`, c.childPerNight, 'Child price per night', '0.01'));
  const prices = `<div class="pb-two">${adult}${c.children > 0 ? child : ''}</div><span class="pb-hint" data-live="plan-hint-${c.id}">${dpEsc(dpPriceHint(c))}</span>`;
  return prCard(label + stay + prSeg('Plan type', c.types, c.type, 'plan-type', id) + party + nights + prices
    + `<div class="pb-total-row"><span>Plan cost</span><b data-live="plan-cost-${c.id}">${prMoney(c.cost)}</b></div>`
    + `<div class="pb-credits" data-live="plan-credits-${c.id}">${dpCreditsHtml(c)}</div>`
    + `<button type="button" class="pb-danger" data-act="plan-remove" ${id} aria-label="Remove dining plan ${dpEsc(c.name)}">Remove plan</button>`, ' pb-plan');
}

/** v: { head, plans: dpPlanCards' result }. One plan per room. */
function pbDiningPlanHtml(v) {
  const { prEditor, prCard } = dpShared();
  const intro = v.plans.length ? '' : prCard('<p class="pb-hint">One plan per room: each has its own guests, nights and price per night, so you can mix people between rooms. '
    + 'Enter this year\'s prices; they change every year. Then pick a plan on a reservation in Dining to spend its credits.</p>');
  return prEditor('diningPlan', v.head, `${intro}${v.plans.map(dpPlanCardHtml).join('')}<button type="button" class="pb-add" data-act="plan-add">+ Add a dining plan</button>`);
}

// ── "Pay with dining plan" on a reservation ───────────────────────────────────
const dpCreditLine = view => (view.over ? `<span class="pb-over">${dpEsc(view.summary)}</span>` : dpEsc(view.summary));

/** view: dpReservationView's result (null while the trip has no plan: nothing is shown). */
function dpResPlanHtml(view) {
  if (!view) return '';
  const { prField, prOption } = dpShared();
  const id = `data-id="${view.id}"`;
  const plan = prField('Dining plan', `<select class="pb-in" data-field="res-plan" ${id}>${prOption('', 'Pay cash', !view.planId)}`
    + `${view.options.map(o => prOption(o.id, o.name, o.id === view.planId)).join('')}</select>`);
  const kinds = [['table', 'Table-service credit'], ['quick', 'Quick-service credit'], ['snack', 'Snack credit']];
  const credit = view.planId ? prField('Credit used', `<select class="pb-in" data-field="res-credit" ${id}>${kinds.map(([k, text]) => prOption(k, text, k === view.credit)).join('')}</select>`) : '';
  const two = view.showTwo ? `<label class="pb-check"><input type="checkbox" data-field="res-two" ${id}${view.twoCredits ? ' checked' : ''}> Signature or dinner show: 2 credits each</label>` : '';
  const line = `<p class="pb-hint" data-live="rescr-${view.id}">${view.planId ? dpCreditLine(view) : ''}</p>`;
  return `<div class="pb-plan-pay">${plan}${credit}${two}${line}</div>`;
}

if (typeof module !== 'undefined') {
  module.exports = { pbDiningPlanHtml, dpResPlanHtml };
}
