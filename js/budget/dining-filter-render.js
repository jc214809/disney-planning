/**
 * HTML for the add-a-meal filters (ROADMAP #6 follow-up, option B): the Filters button with its count, the removable pills under the chips,
 * and the Filters view (kind, where, "only show" switches, price, "Show N places"). The phone add sheet and the desktop add panel show the
 * same markup; phone-budget.js / desk-budget.js handle the data-act / data-field attributes. Pure strings (no DOM), so it is Node-testable.
 * Colours come only from role variables (css/phone-budget-items.css). Every top-level name starts with `df`: one global scope.
 */

// Helpers shared with the other Budget editors: browser globals from phone-budget-render.js, and a require() under Node.
const dfShared = () => (typeof require === 'function' ? require('./phone-budget-render.js') : { prEsc, prOption });
const dfEsc = s => dfShared().prEsc(s);
// The filter tables from dining-filter-model.js (a browser global there).
const dfTables = () => (typeof require === 'function' ? require('./dining-filter-model.js') : { DF_KINDS, DF_AREAS, DF_PRICES });

const DF_FILTER_ICON = '<svg class="df-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 4h12M4.5 8h7M7 12h2"/></svg>';

/** The Filters button that opens the Filters view; `count`: how many filters are set (none: no badge). */
function dfButtonHtml(count) {
  const label = count ? `Filters, ${count} set` : 'Filters';
  return `<button type="button" class="pb-chip df-open${count ? ' is-set' : ''}" data-act="filters-open" aria-label="${label}">${DF_FILTER_ICON}Filters`
    + `${count ? `<span class="df-count" aria-hidden="true">${count}</span>` : ''}</button>`;
}

/** The set filters as pills under the chips, each removing its filter, then Clear; '' when none is set. */
function dfPillsHtml(pills) {
  if (!pills.length) return '';
  const one = p => `<button type="button" class="df-pill" data-act="filter-clear" data-value="${dfEsc(p.key)}" aria-label="Remove filter: ${dfEsc(p.label)}">`
    + `${dfEsc(p.label)}<span aria-hidden="true">✕</span></button>`;
  return `<div class="df-pills">${pills.map(one).join('')}<button type="button" class="df-clear" data-act="filter-clear" data-value="all">Clear</button></div>`;
}

const dfChip = (act, value, text, on, extra = '') => `<button type="button" class="pb-chip df-chip" data-act="${act}" data-value="${dfEsc(value)}" aria-pressed="${on}">${dfEsc(text)}${extra}</button>`;
const dfSection = (title, body) => `<section class="df-sec"><h3 class="df-h">${title}</h3>${body}</section>`;
const dfSwitch = (key, label, hint, on) => `<label class="df-switch"><span>${dfEsc(label)}${hint ? `<small>${dfEsc(hint)}</small>` : ''}</span>`
  + `<input type="checkbox" data-field="filter-toggle" data-value="${key}"${on ? ' checked' : ''}></label>`;

function dfWhereHtml(f, resorts) {
  const { DF_AREAS } = dfTables();
  const { prOption } = dfShared();
  const chips = dfChip('filter-area', '', 'Anywhere', !f.area) + DF_AREAS.map(a => dfChip('filter-area', a.id, a.label, f.area === a.id)).join('');
  const picker = f.area === 'resorts'
    ? `<label class="df-resort"><span class="pb-lab">Resort</span><select class="pb-in" data-field="filter-resort">${prOption('', 'Any resort', !f.resort)}${resorts.map(r => prOption(r, r, r === f.resort)).join('')}</select></label>`
    : '';
  return dfSection('Where', `<div class="df-chips">${chips}</div>${picker}`);
}

function dfSwitchesHtml(f, trip) {
  const switches = [dfSwitch('characters', 'Character dining', '', f.characters), dfSwitch('bookable', 'Takes reservations', 'Bookable on Disney’s site', f.bookable)];
  if (trip.plan) switches.push(dfSwitch('planCredit', 'Takes my plan credit', trip.plan.type === 'quick' ? 'Quick-service credits' : 'Table-service or quick-service credits', f.planCredit));
  if (trip.annualPass) switches.push(dfSwitch('ap', 'Annual Pass discount', '', f.ap));
  return dfSection('Only show', `<div class="df-switches">${switches.join('')}</div>`);
}

/**
 * The Filters view. v: { filter (pbState.filter), kindCounts (dfKindCounts), resorts (dfResorts), trip: { plan, annualPass }, shown (how many places
 * match, typed search included) }. Back and "Show N places" return to the results (data-act="filters-close").
 */
function dfFiltersHtml(v) {
  const { DF_KINDS, DF_PRICES } = dfTables();
  const f = v.filter;
  const kinds = DF_KINDS.map(k => dfChip('filter-kind', k.id, k.label, (f.kinds || []).includes(k.id), ` <span class="df-n">${v.kindCounts[k.id] || 0}</span>`)).join('');
  const prices = DF_PRICES.map(p => dfChip('filter-price', p, p, (f.prices || []).includes(p))).join('');
  return '<div class="df-head"><button type="button" class="pb-close df-back" data-act="filters-close" aria-label="Back to the results">‹</button>'
    + '<h2 class="pb-sheet-title df-title" tabindex="-1">Filters</h2><button type="button" class="df-clear" data-act="filter-clear" data-value="all">Clear all</button></div>'
    + '<div class="df-body">'
    + dfSection('Kind of place', `<div class="df-chips">${kinds}</div>`) + dfWhereHtml(f, v.resorts) + dfSwitchesHtml(f, v.trip)
    + dfSection('Price per adult', `<div class="df-chips df-prices">${prices}</div>`)
    + '</div>'
    + `<button type="button" class="df-show" data-act="filters-close">Show ${v.shown} ${v.shown === 1 ? 'place' : 'places'}</button>`;
}

if (typeof module !== 'undefined') {
  module.exports = { dfButtonHtml, dfPillsHtml, dfFiltersHtml };
}
