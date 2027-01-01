/**
 * HTML for the phone Budget screens, built from the model in phone-budget-model.js. Pure strings (no DOM), so it is Node-testable.
 * phone-budget.js puts the result into the page and handles the clicks (data-act attributes below). Colours come only from role
 * variables in css/phone-budget*.css, never from here. Every top-level name starts with `pr` (or `pb`): one global scope.
 */

// escHtml is a browser global from phone-render.js, and a require() under Node.
const prFns = () => (typeof require === 'function' ? require('../planner/phone-render.js') : { escHtml, apLogoHtml });
// The key booking date badge (Dining, Lightning Lane headers): browser globals from key-dates-render.js, a require() under Node.
const prKd = () => (typeof require === 'function' ? require('../planner/key-dates-render.js') : { kdBadgeHtml, kdTileHtml });
// Lightning Lane with one or two pass tiles: the booking date is the next tile in that row (a third tile still fits a phone). With no
// passes (no picks) or all three (Premier on) it is the full-width line under the header instead.
const prKdAsTile = head => Boolean(head.booking && head.passes && head.passes.length > 0 && head.passes.length < 3);
const prKdBadge = head => (head.booking ? prKd().kdBadgeHtml(head.booking, prKdAsTile(head)) : '');
const prEsc = s => prFns().escHtml(s);
const prAmount = (n, logo) => (logo ? prFns().apLogoHtml() : prMoney(n)); // the overview tiles and the desktop rail: the Annual Pass logo stands in for the Tickets amount
const prMoney = n => `$${Math.round(n || 0).toLocaleString('en-US')}`;

// The character-dining mark (icons/character-dining.svg, a Mickey-head silhouette) shown right after a restaurant's name instead of a "Characters" chip.
const PR_CHARACTER_PATHS = '<circle cx="288" cy="318" r="152"/><circle cx="368" cy="100" r="86"/><circle cx="512" cy="282" r="86"/>'
  + '<path d="M146 290H112C92 292 76 306 76 336C80 378 122 408 168 424L214 446Z"/><ellipse cx="73" cy="283" rx="17" ry="29" transform="rotate(-18 73 283)"/>';
const PR_CHARACTER = '<svg class="pb-char" role="img" aria-label="Character dining" viewBox="50 10 560 460" fill="currentColor"><title>Character dining</title>' + PR_CHARACTER_PATHS + '</svg>';
const PR_CHARACTER_CHIP = '<svg class="pb-char pb-char-chip" aria-hidden="true" viewBox="50 10 560 460" fill="currentColor">' + PR_CHARACTER_PATHS + '</svg>'; // the button carries the label
const prRestaurantName = (name, characters) => prEsc(name) + (characters ? PR_CHARACTER : '');

// The character faces on a reservation or a search result (character-dining-render.js). Looked up at call time.
const prChars = () => (typeof require === 'function' ? require('./character-dining-render.js') : { cdReservationHtml, cdCompactHtml, cdSearchHtml });

// A card's badges, then its warnings (a plan-paid reservation whose credits don't match Disney's): one line.
const prBadges = (badges, warnings = []) => badges.map(b => `<span class="pb-badge">${prEsc(b)}</span>`).join('')
  + warnings.map(w => `<span class="pb-badge is-warn">${prEsc(w)}</span>`).join('');

// The Annual Pass icon on a restaurant that gives passholders a discount (ap: pbApDiscount's { label, terms }; '' for null). Hovering shows the
// note; on a card the icon is a <details> summary, so a click (or Enter) keeps it open. `inButton`: a search result is itself a <button>,
// so there it is spans only (hover). The note sits inside the summary: a closed <details> renders nothing else.
function prApHtml(ap, inButton = false) {
  if (!ap) return '';
  const icon = '<img class="pb-ap-icon" src="icons/annual-pass.png" alt="" width="20" height="20">';
  const note = `<span class="pb-ap-note"><b>${prEsc(ap.label)}</b>${ap.terms ? ` ${prEsc(ap.terms)}` : ''}</span>`;
  if (inButton) return `<span class="pb-ap" role="img" aria-label="${prEsc(ap.label)}">${icon}${note}</span>`;
  return `<details class="pb-ap"><summary aria-label="${prEsc(ap.label)}">${icon}${note}</summary></details>`;
}

const PR_BACK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
const PR_CHEVRON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const PR_CLOSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

// A number input value: empty for 0, so the placeholder shows.
const prNum = n => (n ? String(n) : '');

// ── Overview ──────────────────────────────────────────────────────────────────
function prTileHtml(row) {
  return `<button type="button" class="pb-tile" data-act="open" data-item="${row.key}">`
    + `<span class="pb-tile-lab"><span class="pb-sw" data-key="${row.key}"></span>${prEsc(row.name)}</span>`
    + `<b>${prAmount(row.amount, row.logo)}</b><small>${prEsc(row.sub)}</small></button>`;
}

// The Who's going entry above the tiles: opens the guests editor.
const prWhoHtml = text => `<button type="button" class="pb-who" data-act="open" data-item="guests"><span>Who's going</span><b>${prEsc(text)}</b>${PR_CHEVRON}</button>`;

/** o: { rows, bar: [{ key, flex }], barLabel, guests (e.g. "2 guests") }. The trip total and per-person figures are the summary card above it. */
function pbOverviewHtml(o) {
  const bar = o.bar.map(s => `<span class="pb-seg" data-key="${s.key}" style="flex:${s.flex}"></span>`).join('');
  return `<div class="pb-overview">${o.guests ? prWhoHtml(o.guests) : ''}<div class="pb-bar" role="img" aria-label="${prEsc(o.barLabel)}">${bar}</div>`
    + `<div class="pb-tiles">${o.rows.map(prTileHtml).join('')}</div></div>`;
}

// ── Editor shell and shared pieces ────────────────────────────────────────────
// The Lightning Lane header: a tinted tile per pass with a cost (logo, then "Multi" over "$140"), side by side in equal columns that fill
// the row, or the "Nothing picked yet" text. The pass logos are decoration: the tile text names the pass.
function prPassTiles(head) {
  if (!head.passes.length) return prEsc(head.math);
  return head.passes.map(p => `<span class="pb-pass is-${p.kind}"><img src="icons/ll-${p.kind}-source.png" alt="">`
    + `<span class="pb-pass-text"><span class="pb-pass-lab">${prEsc(p.label)}</span><b>${prMoney(p.amount)}</b></span></span>`).join('')
    + (prKdAsTile(head) ? prKd().kdTileHtml(head.booking) : '');
}

/**
 * head: { title, amount, math, logo?, back? }; back: the label of the screen "back" returns to (its button is prBackBar, above the header).
 * `head.back === null` marks the desktop editor (desk-budget.js): an <h2> and no Back (its one Close button is the dialog's own, `.db-x` in index.html). Both are two lines: the
 * title (with the Annual Pass badge while `logo`), the amount pinned right (always a number: "$0" with an Annual Pass); then the math line.
 */
const PR_CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

// "Check times": a pill on a reservation's header line 2 (phone edit screen, open desktop card) to Disney's booking page with the party and
// date filled in (pbCheckTimesUrl), after a "Menu" pill to the restaurant's menu (pbMenuUrl). A live slot (`times-<id>`), so a new
// restaurant, date or party updates it; empty without a link.
const prMenuHtml = url => (url
  ? `<a class="pb-times-pill" href="${prEsc(url)}" target="_blank" rel="noopener" aria-label="Menu on Disney's site (opens a new tab)">Menu</a>` : '');
const prCheckTimesHtml = (id, url, text = 'Check times', menu = '') => `<span class="pb-times" data-live="times-${id}">${prMenuHtml(menu)}${url
  ? `<a class="pb-times-pill" href="${prEsc(url)}" target="_blank" rel="noopener" aria-label="Check times on Disney's booking page (opens a new tab)">${PR_CLOCK}${prEsc(text)}</a>` : ''}</span>`;

// The booking badge and a plain-text math line share one row, badge first ("Booking open now  $0 meals + $0 plan"); under pass tiles the
// badge stays a tile, or its own line when all three passes show.
function prMathWithBooking(head, mathLine) {
  if (!head.booking || head.passes?.length) return mathLine + prKdBadge(head);
  return `<div class="pb-math-row pb-booking-row">${prKdBadge(head)}${mathLine}</div>`;
}

/** head.times ({ id, url, menu }, dining edit only): the "Menu" and "Times" pills at the end of the math line. */
function prHeadHtml(head, back) {
  const amount = head.amount == null ? '' : `<span class="pb-amount" data-live="amount">${prMoney(head.amount)}</span>`; // Who's going has no amount
  const mathLine = `<span class="pb-math${head.passes ? ' pb-passes' : ''}" data-live="math">${head.passes ? prPassTiles(head) : prEsc(head.math)}</span>`;
  const math = head.times ? `<div class="pb-math-row">${mathLine}${prCheckTimesHtml(head.times.id, head.times.url, 'Times', head.times.menu)}</div>` : prMathWithBooking(head, mathLine);
  const badge = head.logo ? `<span class="pb-title-badge">${prFns().apLogoHtml()}</span>` : '';
  const tag = back === null ? 'h2' : 'h1';
  const title = `<${tag} class="pb-title" tabindex="-1">${prEsc(head.title)}</${tag}>${badge}${amount}`;
  return `<header class="pb-head"><div class="pb-title-row">${title}</div>${math}</header>`;
}

// Phone only: Back sits in its own bar above the header, sticky at the top of the screen (css/phone-budget.css), so a long editor (Dining,
// Hotels) gets back without scrolling up; the title and amount scroll away under it. Not on the desktop editor (`head.back === null`).
const prBackBar = back => `<div class="pb-backbar"><button type="button" class="pb-back" data-act="back">${PR_BACK}${prEsc(back)}</button></div>`;

function prEditor(key, head, body, back = 'Budget') {
  const bar = head.back === null ? '' : prBackBar(back);
  return `<div class="pb-editor" data-screen="${key}">${bar}${prHeadHtml(head, head.back === null ? null : back)}<div class="pb-body">${body}</div></div>`;
}

const prCard = (html, extra = '') => `<section class="pb-card${extra}">${html}</section>`;
const prField = (label, control) => `<label class="pb-field"><span class="pb-lab">${prEsc(label)}</span>${control}</label>`;
// A money box's value: whole dollars stay whole ("412"), anything with cents shows both digits ("412.50", not "412.5").
const prMoneyNum = n => (Number(n) ? (Number.isInteger(Number(n)) ? String(Number(n)) : Number(n).toFixed(2)) : '');
const prMoneyIn = (attrs, value, label, step = '0.01') => `<span class="pb-money"><span aria-hidden="true">$</span><input class="pb-in" type="number" inputmode="decimal" min="0" step="${step}" placeholder="0" value="${prMoneyNum(value)}" aria-label="${prEsc(label)}" ${attrs}></span>`;

function prSeg(label, options, current, act, attrs = '') {
  const buttons = options.map(([value, text]) => `<button type="button" data-act="${act}" data-value="${value}" ${attrs} aria-pressed="${String(value) === String(current)}">${prEsc(text)}</button>`).join('');
  return `<div class="pb-seg-ctl" role="group" aria-label="${prEsc(label)}">${buttons}</div>`;
}

const prSwitchRow = (title, sub, attrs, checked) => `<label class="pb-row pb-card"><span class="pb-row-text"><b>${prEsc(title)}</b><small>${prEsc(sub)}</small></span>`
  + `<input type="checkbox" role="switch" ${attrs}${checked ? ' checked' : ''}></label>`;

// ── Hotels ────────────────────────────────────────────────────────────────────
function prNightsHtml(cov) {
  const bars = cov.nights.map(n => `<span class="pb-night"><span class="pb-night-lab">${prEsc(n.label)}</span><span class="pb-night-bar" data-count="${Math.min(n.count, 2)}"></span></span>`).join('');
  return `<div class="pb-row-head"><span class="pb-lab">Nights</span><span class="pb-status" data-tone="${cov.tone}">${prEsc(cov.text)}</span></div>`
    + `<div class="pb-nights">${bars}</div><span class="pb-hint">A gap shows as an empty night; two stays on one night turn red.</span>`;
}

function prHotelNotes(h) {
  return (h.overlap ? '<div class="pb-note is-warn" role="alert">This stay overlaps another, so its nights are not counted twice.</div>' : '')
    + (h.tier ? `<div class="pb-note">${h.custom ? '' : 'Disney resort: '}Early Entry shows on Plan</div>` : '');
}

// "Other hotel…": the typed name and the Early Entry box (Early Entry is otherwise known from the Disney resort list).
function prCustomHotelHtml(h, id) {
  if (!h.custom) return '';
  return prField('Hotel name', `<input class="pb-in" type="text" data-field="hotel-name" ${id} value="${prEsc(h.name)}" maxlength="80" autocomplete="off" placeholder="e.g. Four Seasons">`)
    + `<label class="pb-check"><input type="checkbox" data-field="hotel-early" ${id}${h.earlyEntry ? ' checked' : ''}> Gets Early Entry</label>`;
}

// A saved stay, read-only: the nights block, then name and total, the dates, and the rate with its Early Entry tag and Edit.
function prStayCardHtml(h) {
  const c = h.card;
  const total = c.total ? `<b class="pb-stay-total">${prEsc(c.total)}</b>` : '<span class="pb-stay-total is-none">No rate yet</span>';
  const warn = h.overlap ? '<div class="pb-note is-warn" role="alert">This stay overlaps another, so its nights are not counted twice.</div>' : '';
  return prCard(`<div class="pb-stay"><div class="pb-stay-nights"><b>${c.nights}</b><span>${c.nights === 1 ? 'night' : 'nights'}</span></div>`
    + `<div class="pb-stay-text"><div class="pb-stay-line"><b class="pb-stay-name">${prEsc(c.name)}</b>${total}</div>`
    + `<span class="pb-stay-sub">${prEsc(c.dates)}</span>`
    + `<div class="pb-stay-line">${c.rate ? `<span class="pb-stay-sub">${prEsc(c.rate)}</span>` : ''}${h.tier ? '<span class="pb-stay-tag">Early Entry</span>' : ''}`
    + `<button type="button" class="pb-stay-edit" data-act="hotel-edit" data-id="${h.id}" aria-label="Edit ${prEsc(c.name)}">Edit</button></div></div></div>${warn}`);
}

function prHotelHtml(h) {
  if (h.card) return prStayCardHtml(h);
  const id = `data-id="${h.id}"`;
  const dates = `<div class="pb-two">${prField('Check-in', `<input class="pb-in" type="date" data-field="checkin" ${id} value="${prEsc(h.checkIn)}" min="${prEsc(h.min)}" max="${prEsc(h.max)}">`)}`
    + `${prField('Check-out', `<input class="pb-in" type="date" data-field="checkout" ${id} value="${prEsc(h.checkOut)}" min="${prEsc(h.min)}" max="${prEsc(h.max)}">`)}</div>`;
  return prCard(prField('Resort', `<select class="pb-in" data-field="resort" ${id}>${h.resortOptionsHtml}</select>`) + prCustomHotelHtml(h, id) + dates
    + `<div class="pb-rate">${prMoneyIn(`data-field="rate" ${id}`, h.rateValue, h.rateMode === 'total' ? 'Rate for the whole stay' : 'Rate per night')}`
    + `${prSeg('Rate is', [['night', 'Per night'], ['total', 'Whole stay']], h.rateMode, 'hotel-mode', id)}</div>`
    + `<div data-live="note-${h.id}">${prHotelNotes(h)}</div>`
    + `<div class="pb-stay-actions"><button type="button" class="pb-danger" data-act="hotel-remove" ${id}>Remove stay</button>`
    + `<span data-live="done-${h.id}"><button type="button" class="pb-stay-done" data-act="hotel-done" ${id}${h.complete ? '' : ' disabled'}>Done</button></span></div>`);
}

/**
 * v: { head, coverage, hotels: [{ id, checkIn, checkOut, min, max, rateMode, rateValue, overlap, tier ('' none, 'early', or a Disney tier),
 * custom (a typed-in hotel), name (its typed name), earlyEntry, resortOptionsHtml, complete (Done is enabled), card (pbStayCard's
 * object while the stay shows as a read-only card, else null) }] }.
 */
function pbHotelsHtml(v) {
  const body = prCard(`<div data-live="nights">${prNightsHtml(v.coverage)}</div>`, ' pb-tight')
    + v.hotels.map(prHotelHtml).join('')
    + '<button type="button" class="pb-add" data-act="hotel-add">+ Add another stay</button>';
  return prEditor('hotels', v.head, body);
}

// ── Tickets and flights ───────────────────────────────────────────────────────
function prParkDayHtml(d) {
  return `<button type="button" class="pb-day" data-act="park-day" data-date="${prEsc(d.date)}" aria-pressed="${d.on}" aria-label="${prEsc(d.label)}">${prEsc(d.weekday)}<b>${d.number}</b></button>`;
}

// The park-day toggles: one button per trip day, pressed = a park day. `parkDays` is pbParkDays' result.
function prParkDaysHtml(parkDays) {
  const grid = parkDays.days.length ? `<div class="pb-days">${parkDays.days.map(prParkDayHtml).join('')}</div>` : '<p class="pb-hint">Pick the trip dates to choose park days.</p>';
  return `<div class="pb-row-head"><span class="pb-lab">Park days</span><span class="pb-status" data-live="park-days">${prEsc(parkDays.text)}</span></div>${grid}`
    + '<span class="pb-hint">Tap a day off for travel or pool days. Tickets are charged for the park days only.</span>';
}

// The price card's first row: the Park Hopper switch. With an Annual Pass it shows on and locked (greyed with the price boxes).
function prHopperRow(parkHopper, annualPass) {
  const sub = annualPass ? 'Included with your Annual Pass' : 'Visit more than one park a day';
  return `<label class="pb-row pb-hopper${annualPass ? ' is-locked' : ''}"><span class="pb-row-text"><b>Park Hopper</b><small>${prEsc(sub)}</small></span>`
    + `<input type="checkbox" role="switch" data-field="park-hopper"${parkHopper || annualPass ? ' checked' : ''}${annualPass ? ' disabled' : ''}></label>`;
}

/**
 * v: { head, annualPass, parkHopper, price, childPrice, hasChildren, parkDays } (parkDays: pbParkDays' result). With Park Hopper on, the
 * boxes take Disney's Park Hopper price per person per day: the labels and the arithmetic stay the same.
 */
function pbTicketsHtml(v) {
  const off = v.annualPass ? ' disabled' : '';
  const adult = prField(v.hasChildren ? 'Price per adult per day · ages 10+' : 'Price per guest per day', prMoneyIn(`data-field="ticket-price"${off}`, v.price, 'Price per guest per day'));
  const child = v.hasChildren
    ? prField('Price per child per day · ages 3–9', prMoneyIn(`data-field="ticket-child-price"${off}`, v.childPrice, 'Price per child per day'))
      + '<span class="pb-hint">Leave at $0 to charge children the adult price. Under 3 is free.</span>'
    : '<span class="pb-hint">A child price (ages 3–9) appears here once Who\'s going has kids. Under 3 is free.</span>';
  return prEditor('tickets', v.head, prSwitchRow('Annual Pass', 'Tickets cost $0 for this trip', 'data-field="annual-pass"', v.annualPass)
    + prCard(prParkDaysHtml(v.parkDays)) + prCard(prHopperRow(v.parkHopper, v.annualPass) + adult + child));
}

/** v: { head, mode, fare, travelers, arriveAt, departAt }. */
function pbFlightsHtml(v) {
  const fare = prCard(prSeg('Price is', [['person', 'Per person'], ['total', 'Whole party']], v.mode, 'flights-mode')
    + prField(v.mode === 'total' ? 'Fare for the whole party' : 'Fare per person', prMoneyIn('data-field="fare"', v.fare, 'Fare'))
    + `<button type="button" class="pb-link-row" data-act="open" data-item="guests"><span>Seats</span><span class="pb-link-val" data-live="seats">${v.travelers} · from Who's going</span>${PR_CHEVRON}</button>`);
  const times = prCard(prField('Land in Orlando', `<input class="pb-in" type="datetime-local" data-field="arrive" value="${prEsc(v.arriveAt)}">`)
    + prField('Take off for home', `<input class="pb-in" type="datetime-local" data-field="depart" value="${prEsc(v.departAt)}">`));
  return prEditor('flights', v.head, fare + times);
}

// ── Lightning Lane ────────────────────────────────────────────────────────────
// A pick: the pass logo (same icons as the header pills), what was picked, "Multi Pass · 4 riders × $35", the amount.
const prLlLogo = kind => (kind ? `<img class="pb-li-logo" src="icons/ll-${prEsc(kind)}-source.png" alt="">` : '');
const prLlItem = (i, first) => `<div class="pb-li${first ? ' is-first' : ''}">${prLlLogo(i.kind)}<span>${prEsc(i.title)}<small>${prEsc(i.detail)}</small></span><b>${prMoney(i.amount)}</b></div>`;

function prLlDay(day) {
  return `<h2 class="pb-dh">${prEsc(day.heading)}<span>${prMoney(day.total)}</span></h2>`
    + prCard(day.items.map((item, i) => prLlItem(item, i === 0)).join(''), ' pb-list');
}

/** v: { head, groups: { loaded, days, idle } }. The picks are made on Plan; this lists them. */
function pbLlHtml(v) {
  const g = v.groups;
  let body = g.days.map(prLlDay).join('');
  if (!g.loaded) body = '<p class="pb-empty-card">Lightning Lane prices load with your trip dates. Open Plan to load them.</p>';
  else if (!g.days.length) body = '<p class="pb-empty-card">No Lightning Lane picks yet.</p>';
  if (g.loaded && g.days.length && g.idle) body += `<h2 class="pb-dh is-quiet">${prEsc(g.idle)}<span>$0</span></h2>`;
  return prEditor('ll', v.head, `${body}<button type="button" class="pb-plan-link" data-act="go-plan">Pick more on Plan</button>`);
}

// ── Dining ────────────────────────────────────────────────────────────────────
/** A restaurant name for line 1 of a card. With the character mark, the last word and the mark sit in one nowrap span: a long name that wraps never leaves the mark alone on a line, and the name is never cut short. */
function prNameHtml(name, characters) {
  if (!characters) return prEsc(name);
  const cut = name.lastIndexOf(' ') + 1;
  return `${prEsc(name.slice(0, cut))}<span class="pb-nowrap">${prEsc(name.slice(cut))}${PR_CHARACTER}</span>`;
}

// The price slot: the dollars, or the credits a plan-paid reservation uses ("8 table credits"; `short` (the phone): "8 credits").
function prResAmountText(r, short) {
  if (!r.credits) return prMoney(r.amount);
  const { n, kind } = r.credits;
  return `${n} ${short ? '' : `${kind} `}credit${n === 1 ? '' : 's'}`;
}

// The button at the end of line 2 that opens the form (`attrs`: its data-act, data-id and aria-expanded). A tap on the card does the same.
const prChevronButton = (label, attrs) => `<button type="button" class="pb-chev" ${attrs} aria-label="${prEsc(label)}">${PR_CHEVRON}</button>`;

/** Line 1 of a card: the name (+ mark) and the price slot. `short`: the phone's compact card (shortName, "8 credits"). `live`: the amount's data-live key. */
function prResLine1Html(r, short, live = '') {
  const name = short && r.shortName ? r.shortName : r.name;
  return `<div class="pb-res-l1"><b class="pb-res-name">${prNameHtml(name, r.characters)}</b><b class="pb-res-amt${r.credits ? ' is-credits' : ''}"${live ? ` data-live="${live}"` : ''}>${prEsc(prResAmountText(r, short))}</b></div>`;
}

/** Line 2 of a compact card: time · meal · park · guests (only when the party isn't the whole trip), the Annual Pass icon, the minis, then the chevron. */
function prResLine2Html(r, chevron) {
  const when = [r.time, r.mealPark, r.guests].filter(Boolean).join(' · ');
  return `<div class="pb-res-l2"><small>${prEsc(when)}</small>${prApHtml(r.ap)}${prChars().cdCompactHtml(r.chars)}${chevron}</div>`;
}

// The phone's compact card: always two rows; a tap anywhere on it (or its chevron) opens the edit screen. A left swipe uncovers the Delete
// button behind it (swipe-delete.js; hidden, so out of the tab order, until the card is swiped open).
function prReservationHtml(r) {
  const open = `data-act="dining-edit" data-id="${r.id}"`;
  const card = `<section class="pb-card pb-res" ${open}>${prResLine1Html(r, true)}${prResLine2Html(r, prChevronButton(`Edit ${r.name}`, open))}</section>`;
  return `<div class="pb-swipe">${card}<button type="button" class="pb-swipe-del" data-id="${r.id}" aria-label="Delete ${prEsc(r.name)}">Delete</button></div>`;
}

function prDiningDay(day) {
  const add = `<button type="button" class="pb-day-add" data-act="dining-add" data-date="${day.date}" aria-label="Add a meal on ${prEsc(day.heading)}">+ Add</button>`;
  const items = day.items.length ? day.items.map(prReservationHtml).join('') : '<p class="pb-empty">Nothing booked</p>';
  return `<h2 class="pb-dh">${prEsc(day.heading)}${add}</h2>${items}`;
}

// The Reservations | Dining plan tabs, the credit chips and the Dining plan tab (dining-plan-render.js). Looked up at call time: that file also needs this one.
const prDiningView = (...args) => (typeof require === 'function' ? require('./dining-plan-render.js').dpDiningViewHtml : dpDiningViewHtml)(...args);

/** v: { head, chrome: { tabs, tab: 'res' | 'plan', chips } (dining-plan-model.js), plan (dpPlanView, null = no plan), groups: { days, other } }. */
function pbDiningHtml(v) {
  const other = v.groups.other.length ? `<h2 class="pb-dh">Other dates</h2>${v.groups.other.map(prReservationHtml).join('')}` : '';
  return prEditor('dining', v.head, prDiningView(v.chrome, v.plan, v.groups.days.map(prDiningDay).join('') + other, 'pb'));
}

const prOption = (value, text, selected) => `<option value="${prEsc(value)}"${selected ? ' selected' : ''}>${prEsc(text)}</option>`;

// The "Pay with dining plan" control (dining-plan-render.js; '' while the trip has no plan). Looked up at call time: that file also needs this one.
const prPlanControl = view => (typeof require === 'function' ? require('./dining-plan-render.js').dpResPlanHtml : dpResPlanHtml)(view);

/** v: { head, res: reservation, restaurants: [{ id, name, location }], meals, notes, plan (dpReservationView, null without plans) }: one reservation's fields. */
function pbDiningEditHtml(v) {
  const r = v.res;
  const id = `data-id="${r.id}"`;
  const restaurant = prField('Restaurant', `<select class="pb-in" data-field="restaurant" ${id}>${prOption('', '— Select restaurant —', !r.restaurantId)}`
    + `${prRestaurantOptions(v.restaurants, r.restaurantId)}</select>`);
  const meal = prField('Meal', `<select class="pb-in" data-field="meal" ${id}>${v.meals.map(m => prOption(m, m, m === r.meal)).join('')}</select>`);
  const when = prField('Date and time', `<input class="pb-in" type="datetime-local" data-field="date" ${id} value="${prEsc(r.date)}" min="${prEsc(v.min)}" max="${prEsc(v.max)}">`);
  const num = (label, field, value) => prField(label, `<input class="pb-in" type="number" inputmode="numeric" min="0" max="20" step="1" data-field="${field}" ${id} value="${value}">`);
  const party = `<div class="pb-two">${num('Adults', 'adults', r.adults ?? '')}${num('Children', 'children', r.children || 0)}</div>`;
  const cost = (label, field, value) => prField(label, prMoneyIn(`data-field="${field}" ${id}`, value, label));
  // The prices stay on the reservation while a credit pays (back on Cash they are as they were); only the inputs go.
  const prices = v.plan?.paying ? '' : `<div class="pb-two">${cost('Adult price', 'cost', r.costPerPerson)}${cost('Child price', 'child-cost', r.childCostPerPerson)}</div>`;
  const total = `<div class="pb-total-row"><span>Total</span><b data-live="subtotal">${prMoney(v.subtotal)}</b></div><p class="pb-hint" data-live="party">${prEsc(v.party)}</p>`;
  const note = v.note ? `<p class="pb-hint">${prEsc(v.note)}</p>` : '';
  return prEditor('dining-edit', v.head, prCard(restaurant + meal + when + party + prices + prPlanControl(v.plan) + total + note
    + `<button type="button" class="pb-danger" data-act="dining-remove" ${id}>Remove reservation</button>`), 'Dining');
}

// `icon`: the Mickey mark instead of the text, which then becomes the aria-label and title.
const prChip = (act, value, text, on, icon = false) => `<button type="button" class="pb-chip" data-act="${act}" data-value="${prEsc(value)}" aria-pressed="${on}"${icon ? ` aria-label="${prEsc(text)}" title="${prEsc(text)}"` : ''}>${icon ? PR_CHARACTER_CHIP : prEsc(text)}</button>`;

// A search result: name, then the sub line with its badges folded in (no extra row), then the character faces when it has a lineup.
function prResultHtml(r) {
  return `<button type="button" class="pb-pick" data-act="dining-pick" data-id="${prEsc(r.id)}"><span><b>${prRestaurantName(r.name, r.characters)}</b>`
    + `<small>${prEsc(r.sub)}${prBadges(r.badges || [])}${prApHtml(r.ap, true)}</small>${prChars().cdSearchHtml(r.chars)}</span><b class="pb-pick-amt">${prMoney(r.estimate)}</b></button>`;
}

/** The add sheet's result list (replaced in place as the search changes). */
function pbDiningResultsHtml(results, loaded) {
  if (!loaded) return '<p class="pb-empty-card">The restaurant list could not be loaded.</p>';
  return results.length ? results.map(prResultHtml).join('') : '<p class="pb-empty-card">No restaurants match. Try fewer filters.</p>';
}

// The Filters button, pills and view (dining-filter-render.js): browser globals there, a require() under Node.
const prFilters = () => (typeof require === 'function' ? require('./dining-filter-render.js') : { dfButtonHtml, dfPillsHtml, dfFiltersHtml });

/** The Filters view (dining-filter-render.js), for the desktop add panel too. */
const prFiltersHtml = v => prFilters().dfFiltersHtml(v);

/** "12 places · Priced for 2 adults" over the results; replaced in place with them as the search is typed. */
const prPricedHtml = (shown, party) => `<span data-live="shown">${shown} ${shown === 1 ? 'place' : 'places'} · Priced for ${prEsc(party)}</span><span>Before tax and tip</span>`;

/** The search controls under the search box: meal chips, the Characters chip and the Filters button, then the set filters' pills. */
function prAddFiltersHtml(v) {
  const f = v.filter;
  const chips = v.meals.map(m => prChip('add-meal', m, m, f.meal === m)).join('') + prChip('add-chars', 'characters', 'Character dining', f.characters, true);
  return `<div class="pb-chips">${chips}${prFilters().dfButtonHtml(v.pills.length)}</div>${prFilters().dfPillsHtml(v.pills)}`;
}

const prMinor = r => (typeof require === 'function' ? require('./phone-budget-model.js').pbIsMinorStop : pbIsMinorStop)(r);

/** The restaurant dropdown's options: the restaurants, then the lounges, snacks and bars (pbIsMinorStop) in their own group. */
function prRestaurantOptions(restaurants, selected) {
  const opt = x => prOption(x.id, x.name, x.id === selected);
  const minor = restaurants.filter(prMinor);
  const group = minor.length ? `<optgroup label="Lounges, snacks &amp; bars">${minor.map(opt).join('')}</optgroup>` : '';
  return restaurants.filter(x => !prMinor(x)).map(opt).join('') + group;
}

/**
 * v: { heading, filter (pbState.filter), meals, party, results, loaded, count, shown, pills (dfPills), filtersOpen, filters (dfFiltersHtml's view) }.
 * With the Filters view open the sheet shows it instead of the search.
 */
function pbDiningAddHtml(v) {
  const f = v.filter;
  if (v.filtersOpen) return `<div class="pb-sheet-grab" aria-hidden="true"></div>${prFiltersHtml(v.filters)}`;
  return `<div class="pb-sheet-grab" aria-hidden="true"></div>`
    + `<div class="pb-sheet-head"><span><span class="pb-kicker">${prEsc(v.heading)}</span><h2 class="pb-sheet-title" tabindex="-1">Add a meal</h2></span>`
    + `<button type="button" class="pb-close" data-act="add-close" aria-label="Close">${PR_CLOSE}</button></div>`
    + `<label class="pb-search"><input type="search" data-field="add-query" placeholder="Search ${v.count} restaurants" aria-label="Search restaurants" value="${prEsc(f.query)}"></label>`
    + prAddFiltersHtml(v)
    + `<div class="pb-priced">${prPricedHtml(v.shown, v.party)}</div>`
    + `<div class="pb-results" data-live="results">${pbDiningResultsHtml(v.results, v.loaded)}</div>`;
}

// ── Events & extras ───────────────────────────────────────────────────────────
// fmtCentsText is a browser global from phone-render.js, and a require() under Node.
const prCents = n => (typeof require === 'function' ? require('../planner/phone-render.js').fmtCentsText : fmtCentsText)(n);

// A ticketed event on the trip dates that is not in the budget: its prices and "Add $X" (the amount to snapshot).
function prSuggestionHtml(x, party) {
  const add = `<button type="button" class="pb-add-ev" data-act="extra-suggest" data-date="${prEsc(x.date)}" data-name="${prEsc(x.name)}">Add ${prCents(x.amount)}</button>`;
  return `<section class="pb-card pb-ev"><span class="pb-ev-top"><span class="pb-ev-kicker">${prEsc(x.kicker)}</span><b>${prEsc(x.name)}</b><small>${prEsc(x.price)}</small></span>`
    + `<div class="pb-ev-foot"><span>${prEsc(party)}</span>${add}</div></section>`;
}

// What was on a scanned receipt: "3 items" opens the list. Discounts (negative) are listed last and not counted.
function prReceiptItemsHtml(items) {
  if (!items?.length) return '';
  const count = items.filter(i => !(i.amount < 0)).reduce((sum, i) => sum + i.qty, 0);
  const price = n => `<b>${n < 0 ? '−' : ''}${prCents(Math.abs(n))}</b>`;
  const discountsLast = [...items.filter(i => !(i.amount < 0)), ...items.filter(i => i.amount < 0)];
  const rows = discountsLast.map(i => `<li><span>${i.qty > 1 && !(i.amount < 0) ? `${i.qty} × ` : ''}${prEsc(i.name)}</span>${i.amount == null ? '' : price(i.amount)}</li>`).join('');
  const note = items.some(i => i.amount != null) ? '' : '<small>Prices are left out: they could not be matched to the subtotal.</small>';
  return `<details class="pb-items"><summary>${count} ${count === 1 ? 'item' : 'items'}</summary><ul>${rows}</ul>${note}</details>`;
}

// One saved extra: name, date (optional for a custom extra), amount (a snapshot for an event: edit it if the price changed) and Remove.
function prExtraCardHtml(x) {
  const id = `data-id="${x.id}"`;
  const isEvent = x.kind === 'event';
  const name = prField(isEvent ? 'Event' : 'Name', `<input class="pb-in" type="text" maxlength="80" placeholder="Souvenirs, spa, tour" data-field="extra-name" ${id} value="${prEsc(x.name)}">`);
  const date = prField(isEvent ? 'Date' : 'Date (optional)', `<input class="pb-in" type="date" data-field="extra-date" ${id} value="${prEsc(x.date || '')}">`);
  const amount = prField('Amount', prMoneyIn(`data-field="extra-amount" ${id}`, x.amount, `Amount for ${x.name || 'this extra'}`, '0.01'));
  return prCard(`${isEvent ? '<span class="pb-badge">Ticketed event · price when added</span>' : ''}${name}<div class="pb-two">${date}${amount}</div>${prReceiptItemsHtml(x.items)}`
    + `<button type="button" class="pb-danger" data-act="extra-remove" ${id} aria-label="Remove ${prEsc(x.name || 'extra')}">Remove</button>`);
}

const prExtraSection = (label, items) => (items.length ? `<span class="pb-lab pb-pad pb-caps">${prEsc(label)}</span>${items.join('')}` : '');

// "Scan a receipt" (receipt-scan.js) and what it last said: { text, error }. The status is refreshed in place, so it is a live region.
const PR_CAMERA = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
const prReceiptHtml = receipt => `<button type="button" class="pb-add pb-scan" data-act="receipt-scan">${PR_CAMERA}Scan a receipt</button>`
  + `<div role="status" data-live="receipt">${receipt?.text ? `<p class="pb-scan-msg${receipt.error ? ' is-error' : ''}">${prEsc(receipt.text)}</p>` : ''}</div>`
  + '<span class="pb-hint pb-pad">Take a photo and the total and items are added as an extra. Your own Google Drive reads the photo, then the copy is deleted.</span>';

/** v: { head, party ("2 adults"), suggestions (pbExtraSuggestions), groups: { events, custom } (pbExtraGroups), receipt (rcView) }. */
function pbExtrasHtml(v) {
  const body = prExtraSection('ON YOUR DATES · NOT ADDED', v.suggestions.map(x => prSuggestionHtml(x, v.party)))
    + prExtraSection('EVENTS IN YOUR BUDGET', v.groups.events.map(prExtraCardHtml))
    + prExtraSection('YOUR EXTRAS', v.groups.custom.map(prExtraCardHtml));
  const empty = body ? '' : '<p class="pb-empty-card">No ticketed events fall on your dates yet. Add a dessert party, a tour or souvenirs below.</p>';
  return prEditor('extras', v.head, `${empty}${body}${prReceiptHtml(v.receipt)}<button type="button" class="pb-add" data-act="extra-add-custom">+ Add your own extra</button>`
    + '<span class="pb-hint pb-pad">For a dessert party, tour or souvenirs: a name and an amount.</span>');
}

// ── Who's going ───────────────────────────────────────────────────────────────
function prGuestRow(row) {
  const step = (dir, glyph, label, on) => `<button type="button" data-act="guest-step" data-field="${row.field}" data-dir="${dir}" aria-label="${label} ${prEsc(row.label)}"${on ? '' : ' disabled'}>${glyph}</button>`;
  return `<div class="pb-rr"><span><b>${prEsc(row.label)}</b><small>${prEsc(row.sub)}</small></span>`
    + `<span class="pb-step">${step(-1, '−', 'Fewer', row.canLess)}<output>${row.count}</output>${step(1, '+', 'More', row.canMore)}</span></div>`;
}

/** v: { head, rows (pbGuestRows), uses (pbGuestUses) }. Set once for the trip; every cost that counts people reads it. */
function pbGuestsHtml(v) {
  const party = prCard(`<div class="pb-rrs" data-live="guests">${v.rows.map(prGuestRow).join('')}</div>`);
  const uses = `<h2 class="pb-dh">Used by</h2>${prCard(`<div class="pb-rrs" data-live="uses">${v.uses.map(([label, value]) => `<div class="pb-rr pb-use"><span>${prEsc(label)}</span><b>${prEsc(value)}</b></div>`).join('')}</div>`)}`;
  return prEditor('guests', v.head, party + uses);
}

// ── Cruise ────────────────────────────────────────────────────────────────────
/** v: { head, c: budget.cruise, shipOptionsHtml }. */
function pbCruiseHtml(v) {
  const c = v.c;
  const ship = prCard(prField('Ship', `<select class="pb-in" data-field="cruise-ship">${v.shipOptionsHtml}</select>`)
    + `<div class="pb-two pb-sail">${prField('Sail date', `<input class="pb-in" type="date" data-field="cruise-sail" value="${prEsc(c.sailDate)}">`)}`
    + `${prField('Nights', `<input class="pb-in" type="number" inputmode="numeric" min="1" max="30" step="1" placeholder="0" data-field="cruise-nights" value="${prNum(c.nights)}">`)}</div>`);
  const money = (label, field, value) => `<div class="pb-mr"><span class="pb-mr-lab">${prEsc(label)}</span>${prMoneyIn(`data-field="${field}"`, value, label)}</div>`;
  const costs = prCard(money('Cabin', 'cruise-cabin', c.cabinCost) + money('Port fees & taxes', 'cruise-fees', c.portFees) + money('Onboard spending', 'cruise-onboard', c.onboard)
    + `<div class="pb-mr is-total"><span>Cruise total</span><b data-live="cruise-total">${prMoney(v.head.amount)}</b></div>`, ' pb-list');
  return prEditor('cruise', v.head, `${ship}${costs}<button type="button" class="pb-danger" data-act="cruise-remove">Remove cruise from this trip</button>`);
}

if (typeof module !== 'undefined') {
  module.exports = {
    pbOverviewHtml, pbHotelsHtml, pbTicketsHtml, pbFlightsHtml, pbLlHtml, pbDiningHtml, pbDiningEditHtml, pbDiningAddHtml,
    pbDiningResultsHtml, pbCruiseHtml, pbGuestsHtml, pbExtrasHtml,
    // the pieces the desktop editor's own markup (desk-budget-render.js) is built from
    prEsc, prMoney, prAmount, prRestaurantName, prBadges, prApHtml, prChars, prNameHtml, prResAmountText, prReservationHtml, prChevronButton, prResLine1Html, prResLine2Html, prEditor, prCard, prField, prCheckTimesHtml, prMoneyIn, prChip, prOption, prRestaurantOptions, prAddFiltersHtml, prPricedHtml, prFiltersHtml, prSeg, PR_CLOSE, PR_CHEVRON,
  };
}
