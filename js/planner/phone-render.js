/**
 * HTML for the phone Plan agenda, built from the model in agenda-model.js. Pure strings (no DOM), so it is Node-testable.
 * Loaded before phone.js, which puts the result into the page and handles the clicks (data-act attributes below).
 * One day at a time: the day strip, then that day's events and park tabs (docs/dev/redesign.md "Phone Plan: day strip and park tabs").
 */

const escHtml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const PH_ARROW_LEFT = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
const PH_ARROW_RIGHT = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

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

// A Single Pass ride: the name on its own line, the price chip and the riders stepper on the line below (css/phone-agenda.css .ph-lr-single).
// lastSeen: the schedule failed to load and these are the prices from an earlier load, so each says so.
function singleHtml(item, max, lastSeen) {
  const mark = lastSeen && item.price;
  const label = `${item.name}: ${item.price || 'no price'}${mark ? ', last seen' : ''}. Compare prices by day`;
  return `<div class="ph-lr ph-lr-single${item.available ? '' : ' is-sold-out'}">`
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

function parkRowsHtml(park, ctx) {
  return park.singles.map(s => singleHtml(s, ctx.travelers, ctx.lastSeen)).join('')
    + (park.multi ? multiHtml(park.multi, ctx.travelers, ctx.lastSeen) : '')
    + park.premier.map(pp => premierHtml(pp, ctx.travelers)).join('') + warnHtml(park.warning);
}

const PH_CLOCK = '<svg class="ph-clock" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

// The shown park's hours line: a clock, the hours in bold and "Early Entry" when the open time is the resort guests' early start.
// No park name: the selected tile already says it (the section's aria-label keeps it for screen readers).
function phHoursHtml(park, ctx) {
  const hours = ctx.lastSeen ? 'Hours unavailable' : park.hours;
  const early = park.earlyEntry && !ctx.lastSeen ? '<span class="ph-early">Early Entry</span>' : '';
  return `<span class="ph-hours">${PH_CLOCK}<span class="ph-hours-text">${escHtml(hours)}</span>${early}</span>`;
}

// Event and flight icons (stroke drawings in currentColor; aria-hidden, the row's text says it all).
const phIcon = d => `<svg class="ph-ev-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const PH_EV_ICONS = {
  trip: phIcon('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  holiday: phIcon('<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>'),
  paid: phIcon('<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z"/><path d="M14 7v10" stroke-dasharray="2 2"/>'),
  show: phIcon('<path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z"/><path d="M19 16v4M17 18h4"/>'),
  evening: phIcon('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'),
  after: phIcon('<path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z"/><path d="M14 7v10" stroke-dasharray="2 2"/>'),
  plus: phIcon('<path d="M12 5v14M5 12h14"/>'),
  check: phIcon('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  plane: phIcon('<path d="M12 21l1.5-1v-5.5l8 2.5v-2l-8-5V4.5a1.5 1.5 0 0 0-3 0V10l-8 5v2l8-2.5V20z"/>'),
};

// Every event has one shape: an icon for its kind, the name in bold, one muted line (where, when, price). `kind` picks the icon and the
// is-<kind> class (holidays and paid events get a round badge); `after` is extra markup inside the row (the budget control of a paid event).
function eventRowHtml(kind, name, detail, after = '') {
  return `<div class="ph-ev is-${kind}"><span class="ph-ev-ic">${PH_EV_ICONS[kind]}</span><span class="ph-ev-t"><b>${escHtml(name)}</b>`
    + `${detail ? `<small>${escHtml(detail)}</small>` : ''}</span>${after}</div>`;
}

// One park tab: icon, name and that park's Lightning Lane spend ("—" with no picks). data-name is the park, data-date the day.
function parkTileHtml(park, date, on, hasEvents) {
  const ll = park.llTotal > 0 ? fmtMoneyText(park.llTotal) : '';
  return `<button type="button" class="ph-tile${on ? ' is-on' : ''}" data-act="park" data-date="${escHtml(date)}" data-name="${escHtml(park.name)}" aria-pressed="${on}"`
    + ` aria-label="${escHtml(park.name)}${ll ? `, Lightning Lane ${ll}` : ''}${hasEvents ? ', has events' : ''}">`
    + `${hasEvents ? `<span class="ph-tile-ev">${PH_EV_ICONS.show}</span>` : ''}${park.icon ? `<img class="ph-icon" src="${escHtml(park.icon)}" alt="">` : ''}`
    + `<span class="ph-tile-name">${escHtml(park.name)}</span><span class="ph-tile-ll" aria-hidden="true">${ll || '—'}</span></button>`;
}

// The shown park: its hours line first, its events below (shows, Extended Evening on a Deluxe night), then its Lightning Lane rows.
function parkPanelHtml(park, ctx) {
  const evs = park.events || [];
  const events = evs.length ? `<div class="ph-pevs">${evs.map(e => eventRowHtml(e.kind, e.name, e.detail)).join('')}</div>` : '';
  // No Lightning Lane data for the park that day (Disney has not released it yet, or the load failed): say so instead of ending at the hours.
  const none = ctx.failed ? "Lightning Lane prices couldn't load." : "Lightning Lane prices aren't available yet. Check back closer to your trip.";
  const rows = park.hasLl ? `<div class="ph-ll">${parkRowsHtml(park, ctx)}</div>` : `<p class="ph-ll-none">${none}</p>`;
  return `<section class="ph-park" data-park="${park.slug}" aria-label="${escHtml(park.name)}"><div class="ph-ptext">${phHoursHtml(park, ctx)}</div>${events}${rows}</section>`;
}

// Park tabs (one park at a time): the tiles, then the shown park (ctx.park: its name; the first park when it is not one of the day's).
// A tile gets the events sparkle when its park has events in its panel or a paid event (shown above the tiles) that day.
function parksHtml(day, ctx) {
  const shown = day.parks.find(p => p.name === ctx.park) || day.parks[0];
  const paidAt = new Set([day.featured, ...day.ticketed].filter(Boolean).map(ev => ev.park));
  const tiles = day.parks.map(p => parkTileHtml(p, day.date, p === shown, Boolean(p.events?.length) || paidAt.has(p.name))).join('');
  return `<div class="ph-parks"><div class="ph-tiles" role="group" aria-label="Parks">${tiles}</div>`
    + `${parkPanelHtml(shown, ctx)}</div>`;
}

// An amount with cents ("$487.78"): event extras are exact prices x guests, so they are shown to the cent (totals elsewhere round to dollars).
const fmtCentsText = n => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// The desktop ticketed chip's budget control (cls 'dk'; the phone uses paidPillHtml): "Add to budget" (the event has a price), or "In budget · $X"
// with Open (the Events & extras editor) and Remove.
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

// A paid event: ticket badge, name, then the park and what it costs the party ("$911.66 for 4 guests"; Disney's price text while the event
// has no adult price), and a small pill: "+ Add" adds it to the budget, "✓ In budget" opens it in Events & extras (Remove is there).
function paidHtml(ev) {
  const amount = ev.added ? ev.added.amount : ev.addAmount;
  const cost = amount != null ? `${fmtCentsText(amount)} for ${ev.guestCount} guest${ev.guestCount === 1 ? '' : 's'}` : ev.price;
  return eventRowHtml('paid', ev.name, [ev.park, cost].filter(Boolean).join(' · '), paidPillHtml(ev));
}

function paidPillHtml(ev) {
  const at = `data-date="${escHtml(ev.date)}" data-name="${escHtml(ev.name)}"`;
  if (ev.added) {
    return `<button type="button" class="ph-pill is-in" data-act="extra-open" ${at} aria-label="${escHtml(ev.name)} is in your budget, ${fmtCentsText(ev.added.amount)}. Open in Events &amp; extras">`
      + `${PH_EV_ICONS.check}In budget</button>`;
  }
  if (ev.addAmount == null) return '';
  return `<button type="button" class="ph-pill" data-act="extra-add" ${at} aria-label="Add ${escHtml(ev.name)} to budget, ${fmtCentsText(ev.addAmount)}">${PH_EV_ICONS.plus}Add</button>`;
}

const flightHtml = text => `<div class="ph-flight">${PH_EV_ICONS.plane}${escHtml(text)}</div>`;

// Above the park tiles: only what matters before picking a park: paid events (with their budget control) and events at no park (holidays
// like "Christmas Eve"). Free events at one park are in that park's panel; events on every trip day are in tripWideHtml.
function dayEventsHtml(day) {
  const paid = [day.featured, ...day.ticketed].filter(Boolean).map(paidHtml);
  const notes = day.notes.map(n => eventRowHtml('holiday', n.name, n.detail));
  return paid.length || notes.length ? `<div class="ph-evs">${paid.join('')}${notes.join('')}</div>` : '';
}

function dayHtml(day, ctx) {
  const sub = `Day ${day.number}${day.llTotal > 0 ? ` · LL ${fmtMoneyText(day.llTotal)}` : ''}`;
  const parks = day.parks.length
    ? parksHtml(day, ctx)
    : `<p class="ph-none">${ctx.failed ? 'Park hours unavailable right now.' : 'No park hours for this day.'}</p>`;
  return `<section class="ph-day" data-date="${escHtml(day.date)}"><h2 class="ph-dh"><b>${escHtml(day.heading)}</b><span>${escHtml(sub)}</span></h2>`
    + `${(day.flights || []).map(flightHtml).join('')}${dayEventsHtml(day)}${parks}</section>`;
}

// Events on every day of the trip (tripWideEvents), shown once above the day strip: a row each, "EPCOT · Every day of your trip".
function tripWideHtml(events) {
  if (!events.length) return '';
  return `<section class="ph-trip-wide ph-evs" aria-label="Every day of your trip">${events.map(ev =>
    eventRowHtml('trip', ev.name, [ev.park, 'Every day of your trip'].filter(Boolean).join(' · '))).join('')}</section>`;
}

const fmtMoneyText = n => `$${Math.round(n).toLocaleString('en-US')}`;

// The Tickets amount while the Annual Pass is on: the pass logo instead of a dollar figure (the old cost bar did the same).
const apLogoHtml = () => '<img src="icons/annual-pass.png" class="ap-logo" alt="Annual Pass">';

// One day on the strip: weekday, date, the day's Lightning Lane total ("—" with none) and a dot when it has an event.
// The event mark beside a strip pill's weekday: a drawn star (the ★ character falls back to another font and sits oddly).
const PH_STAR = '<svg class="ph-sev" viewBox="0 0 24 24" width="9" height="9" aria-hidden="true"><path fill="currentColor" d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z"/></svg>';

function stripDayHtml(d) {
  const ll = d.ll > 0 ? fmtMoneyText(d.ll) : '';
  const label = `${d.label}${ll ? `, Lightning Lane ${ll}` : ''}${d.event ? ', has an event' : ''}`;
  return `<button type="button" class="ph-sday" data-act="day" data-date="${escHtml(d.date)}" aria-pressed="${d.selected}" aria-label="${escHtml(label)}">`
    + `<span class="ph-sdow" aria-hidden="true">${escHtml(d.dow)}${d.event ? PH_STAR : ''}</span><span class="ph-snum" aria-hidden="true">${escHtml(d.num)}</span>`
    + `<span class="ph-sll${ll ? '' : ' is-zero'}" aria-hidden="true">${ll || '—'}</span></button>`;
}

// The day strip: every trip day in a row that scrolls sideways (five show at a time), with arrows that step one day. strip: phoneStrip() items.
function dayStripHtml(strip) {
  const i = strip.findIndex(d => d.selected);
  const arrow = (dir, label, glyph, disabled) => `<button type="button" class="ph-sarrow" data-act="step-day" data-dir="${dir}" aria-label="${label}"${disabled ? ' disabled' : ''}>${glyph}</button>`;
  return `<nav class="ph-strip" aria-label="Trip days">${arrow(-1, 'Previous day', PH_ARROW_LEFT, i <= 0)}`
    + `<div class="ph-strip-days">${strip.map(stripDayHtml).join('')}</div>${arrow(1, 'Next day', PH_ARROW_RIGHT, i < 0 || i >= strip.length - 1)}</nav>`;
}

/**
 * The phone Plan: the day strip (ctx.strip, when given) and the selected day only.
 * ctx: { travelers, today ('YYYY-MM-DD'), selected (date; the first day when it is not a trip day), park (the shown park's name), strip (phoneStrip items) }
 */
function agendaHtml(days, ctx) {
  const day = days.find(d => d.date === ctx.selected) || days[0];
  if (!day) return '';
  return `${ctx.strip ? dayStripHtml(ctx.strip) : ''}${dayHtml(day, ctx)}`;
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
