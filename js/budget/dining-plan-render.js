/**
 * HTML for the Dining plan inside the Dining editor: the Reservations | Dining plan tabs, the credit chips, the plan tab (hint card or the one
 * plan card) and the "Pay with" control a reservation shows (phone edit screen and desktop reservation card). Built from the model in
 * dining-plan-model.js. Pure strings (no DOM), so it is Node-testable. phone-budget.js puts the result into the page and handles the clicks
 * (data-act attributes below). Colours come only from role variables in css/dining-plan.css. Every top-level name starts with `dp`: the scripts
 * share one global scope.
 */

// Helpers shared with the other Budget editors: browser globals from phone-budget-render.js, and a require() under Node.
const dpShared = () => (typeof require === 'function'
  ? require('./phone-budget-render.js')
  : { prEsc, prMoney, prCard, prField, prMoneyIn, prOption, prSeg });
const dpEsc = s => dpShared().prEsc(s);

// ── Tabs and chips (both Dining views) ────────────────────────────────────────
/**
 * tabs: dpTabs' result; selected: 'res' | 'plan'; prefix: an id prefix ('pb' phone, 'db' desktop) so the two editors never share ids. The selected
 * tab is the one in the tab order; Left / Right move between them (phone-budget.js). Every tab controls the one panel (dpDiningViewHtml).
 */
function dpTabsHtml(tabs, selected, prefix = 'dp') {
  const buttons = tabs.map(t => `<button type="button" role="tab" class="dp-tab" id="${prefix}-tab-${t.id}" aria-controls="${prefix}-panel" data-act="dining-tab" data-value="${t.id}" aria-selected="${t.id === selected}" tabindex="${t.id === selected ? 0 : -1}">${dpEsc(t.label)}</button>`).join('');
  return `<div class="dp-tabs" role="tablist" aria-label="Dining views">${buttons}</div>`;
}

/**
 * chips: dpCreditChips' result ([] = no plan: nothing shown). The wrapper is live so typing prices or stepping refreshes it in place. A chip
 * with `ages` shows a line per age group ("3 adult left", "2 child left") in the space of the one number and its "n of N used" line, which moves
 * to the tooltip.
 */
function dpChipsHtml(chips) {
  if (!chips.length) return '';
  const items = chips.map(c => `<div class="dp-chip is-${c.state}"${c.ages ? ` title="${dpEsc(dpChipTitle(c.ages))}"` : ''}><span class="dp-chip-lab">${dpEsc(c.label)}</span>${dpChipBody(c)}</div>`).join('');
  return `<div class="dp-chips" role="group" aria-label="Dining plan credits left" data-live="plan-chips">${items}</div>`;
}

const dpChipBody = c => (c.ages
  ? c.ages.map(a => `<span class="dp-chip-age"><b>${a.leftText}</b> ${dpEsc(a.label)} left</span>`).join('')
  : `<b>${c.leftText} left</b><small>${c.used} of ${c.total} used</small>`);

// "Adults: 5 of 8 used · Children: 2 of 4 used".
const dpChipTitle = ages => ages.map(a => `${a.title}: ${a.used} of ${a.total} used`).join(' · ');

/**
 * The whole Dining editor body, phone and desktop: the tabs, the chips, then the selected tab's panel (labelled by its tab).
 * chrome: { tabs, tab, chips }; plan: dpPlanView's result; reservationsHtml: that editor's own day list (only used on the Reservations tab).
 */
function dpDiningViewHtml(chrome, plan, reservationsHtml, prefix) {
  const body = chrome.tab === 'plan' ? dpPlanTabHtml({ plan }) : reservationsHtml;
  return dpTabsHtml(chrome.tabs, chrome.tab, prefix) + dpChipsHtml(chrome.chips)
    + `<div role="tabpanel" class="dp-panel" id="${prefix}-panel" aria-labelledby="${prefix}-tab-${chrome.tab}">${body}</div>`;
}

// ── The Dining plan tab ───────────────────────────────────────────────────────
// "Adults  [−] 2 [+]": a stepper for one party count or the nights.
function dpStepperHtml(v, field, label, max, word = label.toLowerCase()) {
  const value = v[field];
  const step = (dir, glyph, more, on) => `<button type="button" data-act="plan-step" data-field="${field}" data-dir="${dir}" aria-label="${more} ${word}"${on ? '' : ' disabled'}>${glyph}</button>`;
  return `<div class="pb-rr"><span><b>${label}</b></span><span class="pb-step">${step(-1, '−', 'Fewer', value > 0)}<output>${value}</output>${step(1, '+', 'More', value < max)}</span></div>`;
}

const dpPriceHint = v => (v.priceHint ? "Enter this year's price per night" : '');

function dpPlanCardHtml(v) {
  const { prCard, prField, prMoneyIn, prSeg, prMoney } = dpShared();
  const party = `<div class="pb-rrs">${dpStepperHtml(v, 'adults', 'Adults', v.peopleMax)}${dpStepperHtml(v, 'children', 'Children (ages 3–9)', v.peopleMax, 'children')}`
    + `${dpStepperHtml(v, 'nights', 'Nights', v.nightsMax)}</div>`;
  const adult = prField('Adult price per night', prMoneyIn('data-field="plan-adult-price"', v.adultPerNight, 'Adult price per night', '0.01'));
  const child = prField('Child price per night', prMoneyIn('data-field="plan-child-price"', v.childPerNight, 'Child price per night', '0.01'));
  const prices = `<div class="pb-two">${adult}${v.children > 0 ? child : ''}</div><span class="pb-hint" data-live="plan-hint">${dpEsc(dpPriceHint(v))}</span>`;
  return prCard(prSeg('Plan type', v.types, v.type, 'plan-type') + party + prices
    + `<div class="pb-total-row"><span>Plan cost</span><b data-live="plan-cost">${prMoney(v.cost)}</b></div>`
    + '<button type="button" class="pb-danger" data-act="plan-remove">Remove plan</button>', ' pb-plan');
}

/** The plan tab's body: v: { plan: dpPlanView's result (null = no plan) }. */
function dpPlanTabHtml(v) {
  if (v.plan) return dpPlanCardHtml(v.plan);
  return dpShared().prCard('<p class="pb-hint">Track the Disney Dining Plan\'s cost and credits for your party. Enter this year\'s prices; they change every year.</p>')
    + '<button type="button" class="pb-add" data-act="plan-add">+ Add a dining plan</button>';
}

// ── "Pay with" on a reservation ───────────────────────────────────────────────
/**
 * view: dpReservationView's result (null while the trip has no plan: nothing is shown). A restaurant that takes no credits shows no control; one
 * with its own credit offers Cash or that credit; one with no plan data keeps the full dropdown and the 2-credit box. The line under it
 * is the over-the-plan warning and the "No kids' menu" note (empty otherwise), a live piece so typing the party refreshes it.
 */
function dpResPlanHtml(view) {
  if (!view || view.mode === 'none') return '';
  const { prField, prOption } = dpShared();
  const id = `data-id="${view.id}"`;
  const pay = prField('Pay with', `<select class="pb-in" data-field="res-pay" ${id}>${view.options.map(([k, text]) => prOption(k, text, k === view.credit)).join('')}</select>`);
  const two = view.showTwo ? `<label class="pb-check"><input type="checkbox" data-field="res-two" ${id}${view.twoCredits ? ' checked' : ''}> Signature or dinner show: 2 credits each</label>` : '';
  const line = `<p class="pb-hint" data-live="rescr-${view.id}">${view.over ? `<span class="pb-over">${dpEsc(view.over)}</span>` : ''}${view.over && view.kidsNote ? '<br>' : ''}${dpEsc(view.kidsNote || '')}</p>`;
  return `<div class="pb-plan-pay">${pay}${two}${line}</div>`;
}

if (typeof module !== 'undefined') {
  module.exports = { dpTabsHtml, dpChipsHtml, dpDiningViewHtml, dpPlanTabHtml, dpResPlanHtml };
}
