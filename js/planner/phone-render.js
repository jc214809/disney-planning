/**
 * HTML for the phone Plan agenda, built from the model in agenda-model.js. Pure strings (no DOM), so it is Node-testable.
 * Loaded before phone.js, which puts the result into the page and handles the clicks (data-act attributes below).
 * Park colours are role colours (css/phone.css maps each data-park slug), never literals.
 */

const escHtml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const CHEVRON = '<svg class="ph-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

// "9:00 AM" -> "9a", "7:30 PM" -> "7:30p" ('' when it is not a clock time).
function shortTime(t) {
  const m = /^\s*(\d{1,2}):(\d{2})\s*([AP])M\s*$/i.exec(String(t || ''));
  return m ? `${Number(m[1])}${m[2] === '00' ? '' : `:${m[2]}`}${m[3].toLowerCase()}` : '';
}

// The narrow-column form of a park's hours: "9a–9p", "7:30a–11p" (12p noon, 12a midnight). '' when either time is missing or not a clock time
// (closed, "Hours unavailable"), so the caller keeps the full text. Shared with desk-render.js.
function shortHours(open, close) {
  const a = shortTime(open);
  const b = shortTime(close);
  return a && b ? `${a}–${b}` : '';
}

function stepperHtml(item, max) {
  const n = escHtml(item.name);
  const btn = (delta, label, glyph, disabled) =>
    `<button type="button" data-act="riders" data-key="${escHtml(item.key)}" data-delta="${delta}" aria-label="${label} riders for ${n}"${disabled ? ' disabled' : ''}>${glyph}</button>`;
  return `<span class="ph-step" role="group" aria-label="Riders for ${n}">${btn(-1, 'Fewer', '−', item.riders <= 0)}`
    + `<output>${item.riders}</output>${btn(1, 'More', '+', item.riders >= max)}</span>`;
}

// The price chip is a button that opens the price-by-day sheet (price-compare.js). An item with a name is a ride; without one, the park's Multi Pass.
function priceButtonHtml(item, label, text, extra = '') {
  const kind = item.name ? 'ride' : 'multi';
  return `<button type="button" class="ph-price" data-act="compare" data-kind="${kind}" data-park="${escHtml(item.park)}" data-name="${escHtml(item.name || '')}" data-date="${escHtml(item.date)}"`
    + ` aria-haspopup="dialog" aria-label="${escHtml(label)}">${escHtml(text)}${extra}</button>`;
}

// A Single Pass ride.
// lastSeen: the schedule failed to load and these are the prices from an earlier load, so each says so.
function singleHtml(item, max, lastSeen) {
  const mark = lastSeen && item.price;
  const label = `${item.name}: ${item.price || 'no price'}${mark ? ', last seen' : ''}. Compare prices by day`;
  return `<div class="ph-lr${item.available ? '' : ' is-sold-out'}">`
    + `<span class="ph-lr-name">${escHtml(item.name)}${item.available ? '' : '<small>Sold out</small>'}</span>`
    + `${priceButtonHtml(item, label, item.price || '—', mark ? '<small>last seen</small>' : '')}${stepperHtml(item, max)}</div>`;
}

// The Multi Pass row: the checkbox and name are one label, the price beside it is the price-by-day button.
function multiHtml(multi, travelers, lastSeen) {
  const price = multi.price ? `${multi.price} × ${travelers}` : '—';
  const mark = lastSeen && multi.price;
  return `<div class="ph-lr${multi.available ? '' : ' is-sold-out'}"><label class="ph-lr-pick">`
    + `<input type="checkbox" data-act="multi" data-key="${escHtml(multi.key)}" data-date="${escHtml(multi.date)}"${multi.included ? ' checked' : ''}>`
    + `<span class="ph-lr-name">Multi Pass${multi.available ? '' : '<small>Sold out</small>'}</span></label>`
    + `${priceButtonHtml(multi, `Multi Pass ${multi.price || 'no price'} per guest${mark ? ', last seen' : ''}. Compare prices by day`, price, mark ? '<small>last seen</small>' : '')}</div>`;
}

// The Premier Pass row (only while the trip's Premier switch is on): a pick like the Multi Pass, price x guests.
function premierHtml(p, travelers) {
  return `<div class="ph-lr${p.available ? '' : ' is-sold-out'}"><label class="ph-lr-pick">`
    + `<input type="checkbox" data-act="premier" data-key="${escHtml(p.key)}" data-date="${escHtml(p.date)}"${p.included ? ' checked' : ''}>`
    + `<span class="ph-lr-name">Premier Pass${p.available ? '' : '<small>Sold out</small>'}</span></label>`
    + `<span class="ph-sub">${escHtml(p.price ? `${p.price} × ${travelers}` : '—')}</span></div>`;
}

const warnHtml = text => (text ? `<p class="ph-warn" role="status">${escHtml(text)}</p>` : '');

function parkBodyHtml(park, ctx) {
  const rows = park.singles.map(s => singleHtml(s, ctx.travelers, ctx.lastSeen)).join('')
    + (park.multi ? multiHtml(park.multi, ctx.travelers, ctx.lastSeen) : '')
    + park.premier.map(pp => premierHtml(pp, ctx.travelers)).join('') + warnHtml(park.warning);
  return `<div class="ph-ll"${ctx.isOpen(park) ? '' : ' hidden'}>${rows}</div>`;
}

// A park's hours beside its name: the full text plus, when both times parse, the short form ("9a–9p") that the container query in
// css/phone-agenda.css swaps in when the row is narrow (a picks chip beside it). The full text stays for screen readers; the short form is aria-hidden.
function phHoursHtml(hours) {
  const [open, close] = String(hours || '').split(' – ');
  const short = shortHours(open, close);
  if (!short) return `<span class="ph-hours">${escHtml(hours)}</span>`;
  return `<span class="ph-hours"><span class="ph-hours-full">${escHtml(hours)}</span><span class="ph-hours-short" aria-hidden="true">${escHtml(short)}</span></span>`;
}

// One park: its name with the hours beside it, its notes on the line below, and (when it has Lightning Lane data) a row that expands to the picks.
function parkHtml(park, ctx) {
  const notes = park.notes.length ? `<span class="ph-ph">${park.notes.map(escHtml).join(' · ')}</span>` : '';
  const top = `<span class="ph-ptop"><span class="ph-pn">${escHtml(park.name)}</span>${phHoursHtml(ctx.lastSeen ? 'Hours unavailable' : park.hours)}</span>`;
  const text = `${park.icon ? `<img class="ph-icon" src="${escHtml(park.icon)}" alt="">` : '<span class="ph-dot"></span>'}<span class="ph-ptext">${top}${notes}</span>`;
  if (!park.hasLl) return `<section class="ph-park" data-park="${park.slug}"><div class="ph-prow">${text}</div></section>`;
  const chip = park.chip ? `<span class="ph-chip">${escHtml(park.chip)}</span>` : '';
  const open = ctx.isOpen(park);
  return `<section class="ph-park" data-park="${park.slug}">`
    + `<button type="button" class="ph-prow" data-act="toggle-park" data-pkey="${escHtml(ctx.parkKey(park))}" aria-expanded="${open}">${text}${chip}${CHEVRON}</button>`
    + `${parkBodyHtml(park, ctx)}</section>`;
}

// An amount with cents ("$487.78"): event extras are exact prices x guests, so they are shown to the cent (totals elsewhere round to dollars).
const fmtCentsText = n => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// The featured card's budget control: "Add to budget" (the event has a price), or "In budget · $X" with Open (the Events & extras editor) and Remove.
// Every control carries the event's date and name, so a click finds the event again whichever layout drew it.
function eventBudgetHtml(ev, cls = 'ph') {
  const at = `data-date="${escHtml(ev.date)}" data-name="${escHtml(ev.name)}"`;
  if (ev.added) {
    return `<span class="${cls}-feature-act"><span class="${cls}-in-budget">In budget · ${fmtCentsText(ev.added.amount)}</span><span class="${cls}-feature-btns">`
      + `<button type="button" data-act="extra-open" ${at} aria-label="Open ${escHtml(ev.name)} in Events &amp; extras">Open</button>`
      + `<button type="button" data-act="extra-remove" data-id="${ev.added.id}" ${at} aria-label="Remove ${escHtml(ev.name)} from budget">Remove</button></span></span>`;
  }
  if (ev.addAmount == null) return '';
  return `<span class="${cls}-feature-act"><button type="button" class="${cls}-add" data-act="extra-add" ${at} aria-label="Add ${escHtml(ev.name)} to budget, ${fmtCentsText(ev.addAmount)}">`
    + `Add to budget<b>${fmtCentsText(ev.addAmount)}</b></button></span>`;
}

function featuredHtml(ev, isToday) {
  const where = ev.park ? ` · ${escHtml(ev.park.toUpperCase())}` : '';
  return `<section class="ph-feature" aria-label="Featured event"><span class="ph-feature-text">`
    + `<span class="ph-eyebrow">${isToday ? 'TONIGHT' : 'EVENT'}${where}</span><span class="ph-feature-name">${escHtml(ev.name)}</span>`
    + `${ev.price ? `<span class="ph-feature-price">${escHtml(ev.price)}</span>` : ''}</span>${eventBudgetHtml(ev)}</section>`;
}

function ticketedHtml(ev) {
  const where = ev.park ? ` · ${escHtml(ev.park)}` : '';
  return `<div class="ph-event"><span>${escHtml(ev.name)}${where}</span>${ev.price ? `<span class="ph-event-price">${escHtml(ev.price)}</span>` : ''}</div>`;
}

const flightHtml = text => `<div class="ph-flight">${escHtml(text)}</div>`;

const noteHtml = n => `<div class="ph-note">${escHtml(n.name)}${n.detail ? ` · ${escHtml(n.detail)}` : ''}</div>`;

function dayHtml(day, ctx) {
  const sub = `Day ${day.number}${day.llTotal > 0 ? ` · LL ${fmtMoneyText(day.llTotal)}` : ''}`;
  const parks = day.parks.length
    ? `<div class="ph-parks">${day.parks.map(p => parkHtml(p, ctx)).join('')}</div>`
    : `<p class="ph-none">${ctx.failed ? 'Park hours unavailable right now.' : 'No park hours for this day.'}</p>`;
  return `<section class="ph-day" data-date="${escHtml(day.date)}"><h2 class="ph-dh"><b>${escHtml(day.heading)}</b><span>${escHtml(sub)}</span></h2>`
    + `${(day.flights || []).map(flightHtml).join('')}${day.featured ? featuredHtml(day.featured, day.date === ctx.today) : ''}${day.ticketed.map(ticketedHtml).join('')}`
    + `${day.notes.map(noteHtml).join('')}${parks}</section>`; // every event (featured, ticketed, notes like "Christmas Eve") sits above the parks
}

// Events on every day of the trip (tripWideEvents), shown once above the first day: name and park only.
function tripWideHtml(events) {
  if (!events.length) return '';
  return '<section class="ph-trip-wide" aria-label="Every day of your trip"><h2 class="ph-dh"><b>Every day of your trip</b></h2>'
    + `${events.map(ev => ticketedHtml(ev)).join('')}</section>`;
}

const fmtMoneyText = n => `$${Math.round(n).toLocaleString('en-US')}`;

// The Tickets amount while the Annual Pass is on: the pass logo instead of a dollar figure (the old cost bar did the same).
const apLogoHtml = () => '<img src="icons/annual-pass.png" class="ap-logo" alt="Annual Pass">';

/**
 * ctx: { travelers, today ('YYYY-MM-DD'), isOpen(park) -> bool, parkKey(park) -> string }
 */
function agendaHtml(days, ctx) {
  return days.map(d => dayHtml(d, { ...ctx, isOpen: p => ctx.isOpen(d, p), parkKey: p => `${d.date}|${p.name}` })).join('');
}

// Shown when no trip is loaded yet (signed out, or before the first load).
function emptyAgendaHtml() {
  return '<div class="ph-empty"><h2>No trip loaded yet</h2>'
    + '<p>Sign in and open a trip on the Trips tab to see park hours, Lightning Lane prices and events day by day.</p>'
    + '<button type="button" class="ph-empty-btn" data-act="goto-trips">Go to Trips</button></div>';
}

// Shown when a load found no days at all.
function noDataHtml() {
  return '<div class="ph-empty"><h2>No data found</h2><p>No park data came back for these dates. Try different dates on the Trips tab.</p></div>';
}

// ── Loading and error states (step 4c). Copy comes from feedback-model.js. ────
const ALERT_ICON = '<svg class="ph-alert-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/></svg>';
const INFO_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';

// The schedule failed: what happened, that picks are safe, and Retry. copy = { title, body }.
function loadErrorHtml(copy) {
  return `<section class="ph-alert" role="alert">${ALERT_ICON}<span class="ph-alert-text"><b>${escHtml(copy.title)}</b><span>${escHtml(copy.body)}</span></span>`
    + '<button type="button" class="ph-alert-btn" data-act="retry-load">Retry</button></section>';
}

// A quiet one-line note (the special-events JSON failed; everything else works) with a Try again link.
function eventsNoteHtml(text) {
  return `<div class="ph-quiet" role="status">${INFO_ICON}<span>${escHtml(text)} <button type="button" class="ph-link" data-act="retry-events">Try again</button></span></div>`;
}

// While the schedule loads: a status line and a skeleton card per day heading (the saved trip's name, dates and totals stay in the summary card).
function skeletonHtml(headings, copy) {
  const bar = (w, h) => `<span class="ph-sk" style="width:${w};height:${h}px"></span>`;
  const days = headings.map(h => `<h2 class="ph-dh"><b>${escHtml(h)}</b>${bar('70px', 12)}</h2>`
    + `<div class="ph-sk-card" aria-hidden="true">${bar('50%', 14)}${bar('80%', 12)}${bar('60%', 12)}</div>`).join('');
  return `<div class="ph-loading" role="status"><span class="ph-pulse" aria-hidden="true"></span>${escHtml(copy.banner)}</div>${days}<p class="ph-foot">${escHtml(copy.foot)}</p>`;
}

if (typeof module !== 'undefined') {
  module.exports = { escHtml, fmtCentsText, eventBudgetHtml, agendaHtml, tripWideHtml, emptyAgendaHtml, noDataHtml, fmtMoneyText, apLogoHtml, loadErrorHtml, eventsNoteHtml, skeletonHtml, shortHours };
}
