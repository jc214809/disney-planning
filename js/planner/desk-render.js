/**
 * HTML for the desktop Layout 2 (week strip, day detail, budget column), built from the models in desk-model.js and agenda-model.js.
 * Pure strings (no DOM), Node-testable. desk.js puts the result into the page and handles the clicks (data-act attributes below).
 * Colours come only from role variables in css/desk.css, never from here. See docs/dev/redesign.md.
 */

// The shared pieces are browser globals from phone-render.js, and a require() under Node: escaping, money, the event rows and icons, the paid pill.
const deskFns = () => (typeof require === 'function' ? require('./phone-render.js')
  : { escHtml, fmtMoneyText, fmtCentsText, apLogoHtml, paidPillHtml, tripWideHtml, PH_EV_ICONS, PH_CLOCK });
const dkEsc = s => deskFns().escHtml(s);
const dkMoney = n => deskFns().fmtMoneyText(n);
const dkIcon = kind => deskFns().PH_EV_ICONS[kind];

const DESK_ARROW_LEFT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
const DESK_ARROW_RIGHT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

// A day card's lines: events in the accent colour with their icon (paid: ticket, holiday: star), "Cheapest LL day" in green, "+N more" muted; flights with the plane.
const dkCardLine = c => `<span class="dk-cev is-${c.kind}">${dkIcon(c.kind) || ''}${dkEsc(c.name)}</span>`;
const dkCardFlight = text => `<span class="dk-cflight">${dkIcon('plane')}${dkEsc(text)}</span>`;

function dkCardHtml(card) {
  const lines = card.chips.map(dkCardLine).join('') + (card.more ? dkCardLine({ kind: 'more', name: `+${card.more} more` }) : '');
  return `<button type="button" class="dk-card" data-act="select-day" data-date="${dkEsc(card.date)}" aria-pressed="${card.selected}"${card.today ? ' aria-current="date"' : ''}>`
    + `<span class="dk-card-top"><span class="dk-dow">${card.weekday}</span><span class="dk-card-date">${dkEsc(card.label)}</span></span>`
    + `${lines}${(card.flights || []).map(dkCardFlight).join('')}<span class="dk-card-ll dk-ll-${card.ll.tone}">${dkEsc(card.ll.text)}</span></button>`;
}

const dkPageBtn = (dir, label, glyph, disabled) =>
  `<button type="button" class="dk-page" data-act="page" data-dir="${dir}" aria-label="${label}"${disabled ? ' disabled' : ''}>${glyph}</button>`;

/** cards: the visible day cards; paging: null (one strip fits) or { canPrev, canNext }. */
function weekStripHtml(cards, paging) {
  const strip = `<div class="dk-cards">${cards.map(dkCardHtml).join('')}</div>`;
  if (!paging) return strip;
  return `${dkPageBtn(-1, 'Earlier days', DESK_ARROW_LEFT, !paging.canPrev)}${strip}${dkPageBtn(1, 'Later days', DESK_ARROW_RIGHT, !paging.canNext)}`;
}

function dkStepperHtml(item, max) {
  const n = dkEsc(item.name);
  const btn = (delta, label, glyph, disabled) =>
    `<button type="button" data-act="riders" data-key="${dkEsc(item.key)}" data-delta="${delta}" aria-label="${label} riders for ${n}"${disabled ? ' disabled' : ''}>${glyph}</button>`;
  return `<span class="dk-step" role="group" aria-label="Riders for ${n}">${btn(-1, 'Fewer', '−', item.riders <= 0)}`
    + `<output>${item.riders}</output>${btn(1, 'More', '+', item.riders >= max)}</span>`;
}

// The price is a button that opens the price-by-day popover (price-compare.js): plain text in the primary colour with a chevron, like the phone.
// The green "cheapest" price and the hint under the ride
// ("Fri $15 cheapest") come from rideHint (price-model.js): hint = { cheapest, text }.
function dkPriceButton(item, label, text, cls = '') {
  const kind = item.name ? 'ride' : 'multi';
  return `<button type="button" class="dk-price${cls}" data-slot="price-by-day" data-act="compare" data-kind="${kind}" data-park="${dkEsc(item.park)}" data-name="${dkEsc(item.name || '')}"`
    + ` data-date="${dkEsc(item.date)}" aria-haspopup="dialog" aria-label="${dkEsc(label)}">${dkEsc(text)}</button>`;
}

function dkSingleHtml(item, max, hint = { cheapest: false, text: '' }) {
  const price = item.price || '—';
  const label = `${item.name}: ${price}${hint.text ? `, ${hint.text}` : ''}. Compare prices by day`;
  return `<div class="dk-ride${item.available ? '' : ' is-sold-out'}"><span class="dk-ride-name">${dkEsc(item.name)}${item.available ? '' : '<small>Sold out</small>'}</span>`
    + `<div class="dk-ride-row">${dkPriceButton(item, label, price, hint.cheapest ? ' is-cheapest' : '')}${dkStepperHtml(item, max)}</div>`
    + `${hint.text ? `<span class="dk-hint">${dkEsc(hint.text)}</span>` : ''}</div>`;
}

// The Multi Pass row: the checkbox and name are one label, the price beside it is the price-by-day button.
function dkMultiHtml(multi, travelers) {
  const price = multi.price ? `${multi.price} × ${travelers}` : '—';
  return `<div class="dk-multi${multi.included ? ' is-on' : ''}${multi.available ? '' : ' is-sold-out'}"><label class="dk-multi-pick">`
    + `<input type="checkbox" data-act="multi" data-key="${dkEsc(multi.key)}" data-date="${dkEsc(multi.date)}"${multi.included ? ' checked' : ''}>`
    + `<span>Multi Pass${multi.available ? '' : ' <small>Sold out</small>'}</span></label>`
    + `${dkPriceButton(multi, `Multi Pass ${multi.price || 'no price'} per guest. Compare prices by day`, price)}</div>`;
}

// The Premier Pass row (only while the trip's Premier switch is on): a pick like the Multi Pass, price x guests.
function dkPremierRow(p, travelers) {
  return `<div class="dk-premier${p.included ? ' is-on' : ''}${p.available ? '' : ' is-sold-out'}"><label class="dk-multi-pick">`
    + `<input type="checkbox" data-act="premier" data-key="${dkEsc(p.key)}" data-date="${dkEsc(p.date)}"${p.included ? ' checked' : ''}>`
    + `<span>Premier Pass${p.available ? '' : ' <small>Sold out</small>'}</span></label><b>${dkEsc(p.price ? `${p.price} × ${travelers}` : '—')}</b></div>`;
}

// The park's hours under its name: a clock and the hours (Early Entry is not called out on desktop; the open time is the one the stay gets).
const dkHoursHtml = hours => `<span class="dk-hours">${deskFns().PH_CLOCK}<span>${dkEsc(hours)}</span></span>`;

// A park column: name (one line) and hours, then its Lightning Lane rows. Its events are on the day's events line, so every column lines up.
function dkParkPanelHtml(park, travelers, hints = {}) {
  const body = park.singles.map(s => dkSingleHtml(s, travelers, hints[s.name])).join('');
  const premier = park.premier.map(pp => dkPremierRow(pp, travelers)).join('') + (park.warning ? `<p class="dk-warn" role="status">${dkEsc(park.warning)}</p>` : '');
  const rows = park.hasLl ? `${body}${premier}${park.multi ? dkMultiHtml(park.multi, travelers) : ''}`
    : '<p class="dk-none">Lightning Lane prices aren\'t available yet. Check back closer to your trip.</p>';
  return `<section class="dk-park${park.picks ? ' has-picks' : ''}" data-park="${park.slug}" aria-label="${dkEsc(park.name)}">`
    + `<div class="dk-park-head"><h3 class="dk-park-name">${park.icon ? `<img class="dk-icon" src="${dkEsc(park.icon)}" alt="">` : '<span class="dk-dot" aria-hidden="true"></span>'}${dkEsc(park.name)}</h3>${dkHoursHtml(park.hours)}</div>`
    + `<div class="dk-park-body"><hr>${rows}</div></section>`;
}

// Where an event is: the park's icon right beside its name, in ink and bold (the rest of the detail stays grey). '' without a park.
const dkPlaceHtml = (park, icon) => (park
  ? `<span class="dk-ti-park">${icon ? `<img class="dk-ti-icon" src="${dkEsc(icon)}" alt="">` : ''}${dkEsc(park)}</span>` : '');

// The grey part of an item: where, a dot, then the detail (either may be missing). '' with neither.
function dkTodaySub(park, icon, detail) {
  const parts = [dkPlaceHtml(park, icon), detail ? dkEsc(detail) : ''].filter(Boolean);
  return parts.length ? `<small>${parts.join('<span class="dk-ti-sep" aria-hidden="true">·</span>')}</small>` : '';
}

// One item on the day's events line: icon, the name in the accent colour, where (park) and a grey detail, and (paid events) the pill.
const dkTodayItem = (kind, name, { park = '', icon = '', detail = '' } = {}, after = '') =>
  `<li class="dk-ti is-${kind}">${dkIcon(kind)}<b>${dkEsc(name)}</b>${dkTodaySub(park, icon, detail)}${after}</li>`;

// A paid event: its park, "$954.26 for 4 guests" (Disney's price text while it has no adult price) and the "+ Add" / "In budget" pill.
function dkPaidItem(e) {
  const ev = e.event;
  const amount = ev.added ? ev.added.amount : ev.addAmount;
  const cost = amount != null ? `${deskFns().fmtCentsText(amount)} for ${ev.guestCount} guest${ev.guestCount === 1 ? '' : 's'}` : ev.price;
  return dkTodayItem('paid', ev.name, { park: e.park, icon: e.icon, detail: cost }, deskFns().paidPillHtml(ev));
}

/** The line under the day heading: flights, then deskDayEvents (desk-model.js). '' when the day has neither. */
function dayEventsLineHtml(flights, events) {
  const items = [...flights.map(f => `<li class="dk-ti is-flight">${dkIcon('plane')}<b>${dkEsc(f)}</b></li>`),
    ...events.map(e => (e.kind === 'paid' ? dkPaidItem(e) : dkTodayItem(e.kind, e.name, e)))];
  return items.length ? `<ul class="dk-today" aria-label="Today">${items.join('')}</ul>` : '';
}

// Events on every day of the trip, once above the week strip (the phone's row).
const deskTripWideHtml = events => deskFns().tripWideHtml(events);

/**
 * view: { header: { heading, sub }, flights: string[], events (deskDayEvents), parks: [{ park, hints: ride name -> rideHint result }], travelers, canPrevDay, canNextDay }
 */
function dayDetailHtml(view) {
  const navBtn = (dir, label, glyph, disabled) =>
    `<button type="button" class="dk-nav" data-act="day" data-dir="${dir}" aria-label="${label}"${disabled ? ' disabled' : ''}>${glyph}</button>`;
  const parks = view.parks.length
    ? `<div class="dk-parks">${view.parks.map(p => dkParkPanelHtml(p.park, view.travelers, p.hints)).join('')}</div>`
    : '<p class="dk-none">No park hours for this day.</p>';
  return `<div class="dk-day-head"><h2 class="dk-h1" data-field="day-heading" tabindex="-1">${dkEsc(view.header.heading)}</h2><span class="dk-sub">${dkEsc(view.header.sub)}</span>`
    + `<span class="dk-navs">${navBtn(-1, 'Previous day', DESK_ARROW_LEFT, !view.canPrevDay)}${navBtn(1, 'Next day', DESK_ARROW_RIGHT, !view.canNextDay)}</span></div>`
    + `${dayEventsLineHtml(view.flights || [], view.events || [])}${parks}`;
}

/**
 * view: { total, perPerson, travelers, lines: [{ key, name, sub, amount, target }] }. Each line opens the desktop budget editor on its item
 * (`data-line`, js/budget/desk-budget.js); `data-target` is the old budget-panel field it used to open.
 */
function budgetColumnHtml(view) {
  const lines = view.lines.map(l => `<button type="button" class="dk-line" data-act="budget-line" data-line="${l.key}" data-target="${dkEsc(l.target)}">`
    + `<span class="dk-line-text"><span>${dkEsc(l.name)}</span><small>${dkEsc(l.sub)}</small></span><b>${l.logo ? deskFns().apLogoHtml() : dkMoney(l.amount)}</b></button>`).join('');
  return `<div class="dk-total-row"><span class="dk-kicker">BUDGET</span><span class="dk-total">${dkMoney(view.total)}</span></div>`
    + `<span class="dk-per">${dkMoney(view.perPerson)} per person · ${view.travelers} guest${view.travelers === 1 ? '' : 's'}</span>`
    + `<div class="dk-lines">${lines}</div>`;
}

// Shown when no trip is loaded yet (signed out, or before the first load).
function deskEmptyHtml() {
  return '<div class="dk-empty"><h2>No trip loaded yet</h2>'
    + '<p>Pick your dates to see park hours, Lightning Lane prices and events day by day, or sign in to open a saved trip.</p>'
    + '<button type="button" class="dk-empty-btn" data-act="open-settings">Pick your dates</button></div>';
}

// Shown when a load found no days at all.
function deskNoDataHtml() {
  return '<div class="dk-empty"><h2>No data found</h2><p>No park data came back for these dates. Try different dates in Trip settings.</p>'
    + '<button type="button" class="dk-empty-btn" data-act="open-settings">Change dates</button></div>';
}

if (typeof module !== 'undefined') {
  module.exports = { weekStripHtml, dayDetailHtml, dayEventsLineHtml, deskTripWideHtml, budgetColumnHtml, deskEmptyHtml, deskNoDataHtml, dkCardHtml };
}
