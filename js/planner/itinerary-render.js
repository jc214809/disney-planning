/**
 * HTML and plain text for the Itinerary (phone tab and desktop view), from buildItinerary (itinerary-model.js). Pure strings, Node-testable
 * (tests/itinerary-render.test.js). itinerary.js puts the HTML in the page and handles the buttons (data-act below). See docs/dev/redesign.md "Itinerary".
 * One card per day; inside it a timeline: the time (or a label like "Check-in") on the left, a dot on a line, then what and where.
 */

const itinEsc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// The Lightning Lane line's parts, each { cls, text }: Premier, Multi Pass, then the Single Pass rides ("TRON · 2 riders" when not the whole party).
function itinLlParts(ll) {
  const parts = [];
  if (ll.premier) parts.push({ cls: 'it-pp', text: 'Premier Pass' });
  if (ll.multi) parts.push({ cls: 'it-mp', text: 'Multi Pass' });
  for (const r of ll.rides) parts.push({ cls: 'it-sp', text: r.riders ? `${r.name} (${r.riders} rider${r.riders === 1 ? '' : 's'})` : r.name });
  return parts;
}

// A timed ride's second line: its pass logo (alt text names the pass) and the return window, kept on one line (css/itinerary.css .it-when).
const ITIN_LL_LOGOS = { multi: ['icons/ll-multi-source.png', 'Multi Pass'], single: ['icons/ll-single-source.png', 'Single Pass'] };

function itinWhenHtml(item) {
  const [src, alt] = ITIN_LL_LOGOS[item.llPass] || ITIN_LL_LOGOS.multi;
  return `<span class="it-when"><img class="it-logo" src="${src}" alt="${alt}" width="16" height="16">${itinEsc(item.llWindow)}</span>`;
}

// A park row's logo before its name (decorative: the name says it); the same files as the Plan's park tabs.
const ITIN_PARK_ICONS = {
  'Magic Kingdom': 'icons/magic-kingdom.svg', 'EPCOT': 'icons/epcot.svg', 'Hollywood Studios': 'icons/hollywood-studios.svg', 'Animal Kingdom': 'icons/animal-kingdom.svg',
};

function itinParkIconHtml(item) {
  const src = item.kind === 'park' ? ITIN_PARK_ICONS[item.title] : '';
  return src ? `<img class="it-picon" src="${src}" alt="" width="20" height="20">` : '';
}

function itinDetailHtml(item) {
  if (item.llWindow) return itinWhenHtml(item);
  if (item.ll) return itinLlParts(item.ll).map(p => `<span class="${p.cls}">${itinEsc(p.text)}</span>`).join(' · ');
  return itinEsc(item.detail);
}

// "Leave 9:15 AM · Skyliner, ~25 min" (leave-by-model.js; a require() under Node, the browser global otherwise).
const itinLeaveText = leave => (typeof require === 'function' ? require('./leave-by-model.js').lbText : lbText)(leave);

// "At the hotel about 10:55 AM · Mears, ~2 hr" on the fly-in day's check-in (leave-by-model.js, the same way).
const itinArrivalText = eta => (typeof require === 'function' ? require('./leave-by-model.js').lbArrivalText : lbArrivalText)(eta);
// A row's travel line: when to leave for it, or when you get to the hotel; '' for neither.
const itinTravelText = item => (item.leave ? itinLeaveText(item.leave) : item.eta ? itinArrivalText(item.eta) : '');

// A Lightning Lane row opens the return-time sheet: its text is a button carrying the day, park and ride (ride '' = the untimed row).
function itinTapAttrs(tap) {
  return `data-act="ll-time" data-date="${itinEsc(tap.date)}" data-park="${itinEsc(tap.park)}" data-ride="${itinEsc(tap.ride)}" data-pass="${itinEsc(tap.pass)}"`;
}

function itinRowHtml(item) {
  const isLabel = item.time && !/\d/.test(item.time);
  const detail = itinDetailHtml(item);
  const nameCls = item.llPass ? ` ${item.llPass === 'multi' ? 'it-mp' : 'it-sp'}` : '';
  const travel = itinTravelText(item);
  const leave = travel ? `<span class="it-leave">${itinEsc(travel)}</span>` : '';
  const what = `<span class="it-name${nameCls}">${itinParkIconHtml(item)}${itinEsc(item.title)}</span>${detail ? `<span class="it-detail">${detail}</span>` : ''}${leave}`;
  const body = item.llTap
    ? `<button type="button" class="it-what it-tap" ${itinTapAttrs(item.llTap)}>${what}</button>`
    : `<span class="it-what">${what}</span>`;
  const riders = item.llRiders ? `<small class="it-riders">${item.llRiders} rider${item.llRiders === 1 ? '' : 's'}</small>` : '';
  return `<li class="it-row is-${item.kind}"><span class="it-time${isLabel ? ' is-label' : ''}">${itinEsc(item.time)}${riders}</span>`
    + `<span class="it-dot" aria-hidden="true"></span>${body}</li>`;
}

function itinDayHtml(day) {
  const label = day.label ? `<span class="it-dl">${itinEsc(day.label)}</span>` : '';
  const today = day.today ? '<span class="it-today">Today</span>' : '';
  const body = day.items.length ? `<ol class="it-list">${day.items.map(itinRowHtml).join('')}</ol>` : '<p class="it-none">Nothing planned yet</p>';
  return `<section class="it-day${day.today ? ' is-today' : ''}" data-date="${itinEsc(day.date)}" aria-label="${itinEsc(day.heading)}">`
    + `<h3 class="it-dh"><span class="it-dt">${itinEsc(day.heading)}</span>${label}${today}</h3>${body}</section>`;
}

// The heading row: "Itinerary", the trip's dates and length, and Copy text (only when something is planned).
function itinHeadHtml(range, count, canCopy) {
  const meta = [range, count ? `${count} day${count === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
  const copy = canCopy ? '<button type="button" class="it-copy" data-act="copy-itin">Copy text</button>' : '';
  return `<div class="it-head"><div class="it-titles"><h2 class="it-title">Itinerary</h2>${meta ? `<p class="it-range">${itinEsc(meta)}</p>` : ''}</div>`
    + `${copy}<span class="it-status" role="status"></span></div>`;
}

const ITIN_EMPTY = 'Nothing planned yet. Flights, hotels, Lightning Lane picks, dining reservations and paid events show up here as you add them.';

// The whole view. model: buildItinerary's result. opts: { range ("Jan 6 – 9") }.
function itineraryHtml(model, opts = {}) {
  const head = itinHeadHtml(opts.range || '', model.days.length, !model.empty);
  if (model.empty) {
    return `${head}<div class="it-empty"><p>${ITIN_EMPTY}</p><button type="button" class="it-btn" data-act="itin-plan">Go to Plan</button></div>`;
  }
  return `${head}<div class="it-days">${model.days.map(itinDayHtml).join('')}</div>`;
}

// A message in place of the days (loading, nothing loaded, failed). action: { act, text } for one button, or null.
function itineraryNoteHtml(text, action = null) {
  const btn = action ? `<button type="button" class="it-btn" data-act="${itinEsc(action.act)}">${itinEsc(action.text)}</button>` : '';
  return `${itinHeadHtml('', 0, false)}<div class="it-empty"><p>${itinEsc(text)}</p>${btn}</div>`;
}

// Plain text for Copy text: the trip name and dates, then each day and its rows, for pasting into a message.
function itineraryText(model, opts = {}) {
  const head = [opts.name, opts.range].filter(Boolean).join(' · ');
  const days = model.days.map(day => {
    const title = [day.heading, day.label].filter(Boolean).join(' · ');
    const rows = day.items.map(item => {
      const detail = item.ll ? itinLlParts(item.ll).map(p => p.text).join(', ') : item.detail;
      const what = [[item.title, detail].filter(Boolean).join(item.ll ? ': ' : ' · '), itinTravelText(item)].filter(Boolean).join(' · ');
      return item.time ? `${item.time}  ${what}` : what;
    });
    return [title, ...(rows.length ? rows : ['Nothing planned yet'])].join('\n');
  });
  return [head, ...days].filter(Boolean).join('\n\n');
}

if (typeof module !== 'undefined') {
  module.exports = { itineraryHtml, itineraryNoteHtml, itineraryText, itinLlParts };
}
