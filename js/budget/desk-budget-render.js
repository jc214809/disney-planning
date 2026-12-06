/**
 * HTML for the desktop budget editor's own pieces: the left rail (trip total + one button per budget item) and the
 * Dining editor, laid out for width (a heading row per day, reservations with their fields inline, the add-a-meal search spanning the
 * day). Every other editor is the phone's markup (phone-budget-render.js) with a Close button in its header (`head.back === null`).
 * Pure strings (no DOM), so Node-testable. Colours come only from role variables in css/desk-budget.css. Every top-level name starts
 * with `db`: one global scope.
 */

// Helpers shared with the phone editors: browser globals from phone-budget-render.js, and a require() under Node.
const dbShared = () => (typeof require === 'function'
  ? require('./phone-budget-render.js')
  : { prEsc, prMoney, prAmount, prRestaurantName, prBadges, prApHtml, prChars, prEditor, prCard, prField, prMoneyIn, prChip, prOption, pbDiningResultsHtml });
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

/**
 * The name for line 1 of a card: with the character mark, its last word and the mark sit in one nowrap span, so a long name that wraps
 * never leaves the mark alone on a line. The name is never cut short.
 */
function dbNameHtml(name, characters) {
  if (!characters) return dbEsc(name);
  const cut = name.lastIndexOf(' ') + 1;
  return `${dbEsc(name.slice(0, cut))}<span class="db-nowrap">${dbEsc(name.slice(cut))}${dbShared().prRestaurantName('', true)}</span>`;
}

/** r: a reservation from dbDiningGroups (display fields + `edit`); restaurants: [{ id, name, location }]; meals: ['Breakfast', ...]. */
function dbReservationHtml(r, restaurants, meals) {
  const { prField, prMoneyIn, prOption } = dbShared();
  const id = `data-id="${r.id}"`;
  const e = r.edit;
  const num = (label, field, value) => prField(label, `<input class="pb-in" type="number" inputmode="numeric" min="0" max="20" step="1" data-field="${field}" ${id} value="${value}">`);
  const restaurant = prField('Restaurant', `<select class="pb-in" data-field="restaurant" ${id}>${prOption('', '— Select restaurant —', !e.restaurantId)}`
    + `${restaurants.map(x => prOption(x.id, x.name, x.id === e.restaurantId)).join('')}</select>`);
  const meal = prField('Meal', `<select class="pb-in" data-field="meal" ${id}>${meals.map(m => prOption(m, m, m === e.meal)).join('')}</select>`);
  const when = prField('Date and time', `<input class="pb-in" type="datetime-local" data-field="date" ${id} value="${dbEsc(e.date)}">`);
  const adult = prField('Adult price', prMoneyIn(`data-field="cost" ${id}`, e.cost, 'Adult price'));
  const child = prField('Child price', prMoneyIn(`data-field="child-cost" ${id}`, e.childCost, 'Child price'));
  const { prBadges, prApHtml, prChars } = dbShared();
  // Line 1: name, mark, price pinned right. Line 2: time · meal · park, then the badges.
  return `<section class="db-res"><div class="db-res-top"><div class="db-res-l1"><b class="db-res-name">${dbNameHtml(r.name, r.characters)}</b>`
    + `<b class="db-res-amt" data-live="res-${r.id}">${dbMoney(r.amount)}</b></div>`
    + `<div class="db-res-l2"><small>${dbEsc(r.deskSub ?? r.sub)}</small>${prBadges(r.badges, r.warnings)}${prApHtml(r.ap)}</div></div>${prChars().cdReservationHtml(r.chars)}`
    + `<div class="db-grid">${restaurant}${meal}${when}${num('Adults', 'adults', e.adults)}${num('Children', 'children', e.children)}${r.plan?.paying ? '' : adult + child}</div>`
    + dbPlanControl(r.plan)
    + `<div class="db-res-foot"><span data-live="party-${r.id}">${dbEsc(r.party)}</span><button type="button" class="pb-danger" data-act="dining-remove" ${id}>Remove reservation</button></div></section>`;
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
  module.exports = { dbRailHtml, dbNameHtml, dbReservationHtml, dbAddHtml, dbDiningHtml };
}
