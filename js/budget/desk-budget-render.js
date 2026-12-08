/**
 * HTML for the desktop budget editor's own pieces: the left rail (trip total + one button per budget item) and the
 * Dining editor, laid out for width (a heading row per day, reservations with their fields inline, the add-a-meal search spanning the
 * day). Every other editor is the phone's markup (phone-budget-render.js) with no Back in its header (`head.back === null`; the dialog's own `.db-x` closes it).
 * Pure strings (no DOM), so Node-testable. Colours come only from role variables in css/desk-budget.css. Every top-level name starts
 * with `db`: one global scope.
 */

// Helpers shared with the phone editors: browser globals from phone-budget-render.js, and a require() under Node.
const dbShared = () => (typeof require === 'function'
  ? require('./phone-budget-render.js')
  : { prEsc, prMoney, prAmount, prRestaurantName, prBadges, prApHtml, prChars, prChevronButton, prResLine1Html, prResLine2Html, prEditor, prCard, prField, prMoneyIn, prChip, prOption, prCheckTimesHtml, pbDiningResultsHtml });
const dbEsc = s => dbShared().prEsc(s);
const dbMoney = n => dbShared().prMoney(n);
const dbAmount = r => dbShared().prAmount(r.amount, r.logo);

// ── Rail ──────────────────────────────────────────────────────────────────────
/**
 * v: { total, perPerson, travelers, rows: [{ key, name, amount, logo }], current }. Who's going (`guests`) is the first button, above the budget items. Every figure that changes while an editor is open has a
 * data-rail name, so desk-budget.js can refresh the text without replacing the buttons (focus stays on the one being used).
 */
function dbRailHtml(v) {
  const guests = `${v.travelers} guest${v.travelers === 1 ? '' : 's'}`;
  const rows = v.rows.map(r => `<li><button type="button" class="db-nav" data-act="db-item" data-item="${r.key}"${r.key === v.current ? ' aria-current="true"' : ''}>`
    + `${dbEsc(r.name)}<b data-rail="amt-${r.key}">${dbAmount(r)}</b></button></li>`).join('');
  const who = `<button type="button" class="db-nav db-who" data-act="db-item" data-item="guests"${v.current === 'guests' ? ' aria-current="true"' : ''}>`
    + `Who's going<b data-rail="amt-guests">${guests}</b></button>`;
  return `<div class="db-total"><span class="db-kicker">TRIP TOTAL</span><b data-rail="total">${dbMoney(v.total)}</b>`
    + `<small data-rail="per">${dbMoney(v.perPerson)} per person · ${guests}</small></div>${who}<ul class="db-list">${rows}</ul>`;
}

// ── Dining ────────────────────────────────────────────────────────────────────
// The "Pay with" control, the tabs and the plan tab (dining-plan-render.js). Looked up at call time.
const dbDiningPlan = () => (typeof require === 'function' ? require('./dining-plan-render.js') : { dpResPlanHtml, dpDiningViewHtml });
const dbPlanControl = view => dbDiningPlan().dpResPlanHtml(view);

// The card's toggle: a button at the end of line 2 (the card's header, when open, closes it too). Opens one card; desk-budget.js keeps which.
const dbToggleButton = (r, open) => dbShared().prChevronButton(`${r.name} details`, `data-act="db-res-toggle" data-id="${r.id}" aria-expanded="${open}"`);

/**
 * The header, in both states: line 1 the name (+ mark) and the price slot ("$138", or "8 table credits" while a plan pays), line 2 the toggle at
 * its end. Collapsed, line 2 is the compact one (time · meal · park, guests, Annual Pass, minis); open, the time-first line, the Annual Pass icon
 * and the "Check times" pill.
 */
function dbHeaderHtml(r, open) {
  const { prEsc, prApHtml, prResLine1Html, prResLine2Html, prCheckTimesHtml } = dbShared();
  const toggle = dbToggleButton(r, open);
  const line2 = open ? `<div class="pb-res-l2"><small>${prEsc(r.deskSub ?? r.sub)}</small>${prApHtml(r.ap)}${prCheckTimesHtml(r.id, r.checkTimes)}${toggle}</div>` : prResLine2Html(r, toggle);
  return `<div class="db-res-top">${prResLine1Html(r, false, `res-${r.id}`)}${line2}</div>`;
}

/** The open form: the character lineup, every field, the "Pay with" control, then the party line with Done and Remove. */
function dbFormHtml(r, restaurants, meals) {
  const { prField, prMoneyIn, prOption, prChars } = dbShared();
  const id = `data-id="${r.id}"`;
  const e = r.edit;
  const num = (label, field, value) => prField(label, `<input class="pb-in" type="number" inputmode="numeric" min="0" max="20" step="1" data-field="${field}" ${id} value="${value}">`);
  const restaurant = prField('Restaurant', `<select class="pb-in" data-field="restaurant" ${id}>${prOption('', '— Select restaurant —', !e.restaurantId)}`
    + `${restaurants.map(x => prOption(x.id, x.name, x.id === e.restaurantId)).join('')}</select>`);
  const meal = prField('Meal', `<select class="pb-in" data-field="meal" ${id}>${meals.map(m => prOption(m, m, m === e.meal)).join('')}</select>`);
  const when = prField('Date and time', `<input class="pb-in" type="datetime-local" data-field="date" ${id} value="${dbEsc(e.date)}">`);
  const adult = prField('Adult price', prMoneyIn(`data-field="cost" ${id}`, e.cost, 'Adult price'));
  const child = prField('Child price', prMoneyIn(`data-field="child-cost" ${id}`, e.childCost, 'Child price'));
  return prChars().cdReservationHtml(r.chars)
    + `<div class="db-grid">${restaurant}${meal}${when}${num('Adults', 'adults', e.adults)}${num('Children', 'children', e.children)}${r.plan?.paying ? '' : adult + child}</div>`
    + dbPlanControl(r.plan)
    + `<div class="db-res-foot"><span data-live="party-${r.id}">${dbEsc(r.party)}</span><button type="button" class="db-done" data-act="db-res-toggle" ${id}>Done</button>`
    + `<button type="button" class="pb-danger" data-act="dining-remove" ${id}>Remove reservation</button></div>`;
}

/**
 * r: a reservation from dbDiningGroups (display fields + `edit`); restaurants: [{ id, name, location }]; meals: ['Breakfast', ...]; `open`: this
 * card is the open one (dbNextOpen). Collapsed it is the compact two-line card; open it is that header with the form under it.
 */
function dbReservationHtml(r, restaurants, meals, open = false) {
  return `<section class="db-res${open ? ' is-open' : ''}">${dbHeaderHtml(r, open)}${open ? dbFormHtml(r, restaurants, meals) : ''}</section>`;
}

/** v: { heading, filter: { query, meal, characters, where }, meals, locations, adults, results, loaded, count } (the phone add sheet's view). */
function dbAddHtml(v) {
  const { prChip, prOption, pbDiningResultsHtml } = dbShared();
  const f = v.filter;
  const chips = v.meals.map(m => prChip('add-meal', m, m, f.meal === m)).join('') + prChip('add-chars', 'characters', 'Character dining', f.characters, true);
  const where = `<select class="pb-chip pb-where" data-field="add-where" aria-label="Where">${prOption('', 'Anywhere', !f.where)}${v.locations.map(l => prOption(l, l, l === f.where)).join('')}</select>`;
  return `<section class="db-add" aria-label="Add a meal on ${dbEsc(v.heading)}">`
    + `<div class="db-add-top"><input type="search" class="pb-in" data-field="add-query" placeholder="Search ${v.count} restaurants" aria-label="Search restaurants" value="${dbEsc(f.query)}">`
    + `<button type="button" class="db-add-close" data-act="add-close">Cancel</button></div>`
    + `<div class="pb-chips">${chips}${where}</div>`
    + `<div class="pb-priced"><span>Priced for ${dbEsc(v.party)}</span><span>Estimate before tax and tip</span></div>`
    + `<div class="pb-results" data-live="results">${pbDiningResultsHtml(v.results, v.loaded)}</div></section>`;
}

function dbDayHtml(day, adding) {
  const add = `<button type="button" class="db-day-add" data-act="dining-add" data-date="${day.date}" aria-expanded="${adding.open && adding.date === day.date}" aria-label="Add a meal on ${dbEsc(day.heading)}">+ Add</button>`;
  const note = day.items.length ? '' : '<span class="db-day-note">Nothing booked</span>';
  const panel = adding.open && adding.date === day.date ? adding.html : '';
  return `<div class="db-day"><div class="db-day-head"><b>${dbEsc(day.heading)}</b>${note}${add}</div>${panel}${day.items.join('')}</div>`;
}

/**
 * v: { head, chrome ({ tabs, tab: 'res' | 'plan', chips }), plan (dpPlanView), days: [{ date, heading, items: [html] }], other: [html], adding: { open, date, html } }.
 * The reservations and the open add panel come in as markup (dbReservationHtml, dbAddHtml), so this only lays out the days.
 */
function dbDiningHtml(v) {
  const other = v.other.length ? `<div class="db-day"><div class="db-day-head"><b>Other dates</b></div>${v.other.join('')}</div>` : '';
  const days = `<div class="db-days">${v.days.map(d => dbDayHtml(d, v.adding)).join('')}${other}</div>`;
  return dbShared().prEditor('dining', v.head, dbDiningPlan().dpDiningViewHtml(v.chrome, v.plan, days, 'db'));
}

if (typeof module !== 'undefined') {
  module.exports = { dbRailHtml, dbReservationHtml, dbAddHtml, dbDiningHtml };
}
