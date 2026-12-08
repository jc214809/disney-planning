/**
 * Key booking dates, DOM side: the phone Plan banner (.phone-keydates), the desktop top-bar pill (.dk-kd), the Key dates dialog
 * (.kd: a bottom sheet under 1000px, a popover under the pill at 1000px and wider) and the budget editors' badge (keyDatesBadge,
 * read by pbHead in phone-budget.js). Pure parts: key-dates-model.js (dates and text), key-dates-render.js (HTML).
 * renderKeyDates runs from renderPhoneSummary and renderDeskBar, so it follows every hotel / date change (recalcTotals) and load.
 * Focus: into the title on open, Tab trapped (dialog-focus.js), Escape / Done / backdrop close, focus returns to the opener.
 * See docs/dev/redesign.md "Key booking dates".
 */

const KD_POPOVER_GAP = 10;

let kdOpener = null; // the button the dialog opened from, while open
let kdEntries = [];

const kdEl = () => document.querySelector('.kd');
const kdBackdrop = () => document.querySelector('.kd-backdrop');
const kdTextFns = () => ({ kdCountdown, kdShort, kdDayLabel });

// The trip's dates and stays; a stay is on-site when it has a Disney tier (a listed resort, or a typed-in hotel with Early Entry).
function kdContext() {
  return {
    start: document.getElementById('start-date')?.value || '',
    end: document.getElementById('end-date')?.value || '',
    today: localDate(new Date()),
    hotels: budget.hotels.map(h => ({ name: h.resort, checkIn: h.checkIn, checkOut: h.checkOut, onsite: Boolean(hotelTier(h, resortTier)) })),
  };
}

// Nothing before a trip is loaded (like the countdown): the default dates are not a trip yet.
const kdCurrent = () => (lastPlannerData === null ? [] : keyDates(kdContext()));

/** A budget editor header's booking badge for 'dining' / 'll': { main, chips }, or null when there are no dates (pbHead, phone-budget.js). */
const keyDatesBadge = kind => kdBadge(kdCurrent(), kind);

function renderKeyDates() {
  kdEntries = kdCurrent();
  const banner = document.querySelector('.phone-keydates');
  if (banner) banner.innerHTML = kdBannerHtml(kdBanner(kdEntries));
  renderKdPill(kdPillText(kdEntries));
  if (kdEl() && !kdEl().hidden) {
    if (kdEntries.length) kdPaint();
    else closeKeyDates();
  }
}

// The pill's "Dining opens" part is its own span so narrow windows (css/key-dates.css) can drop it; the label keeps the whole text.
function renderKdPill(text) {
  const pill = document.querySelector('.dk-kd');
  if (!pill) return;
  pill.hidden = !text;
  const at = (text || '').indexOf(' opens ');
  const kind = Object.assign(document.createElement('span'), { className: 'dk-kd-kind', textContent: at < 0 ? '' : text.slice(0, at + 7) });
  pill.querySelector('[data-field="text"]').replaceChildren(kind, at < 0 ? text || '' : text.slice(at + 7));
  pill.setAttribute('aria-label', `Key dates: ${text || ''}`);
}

function kdPaint() {
  kdEl().innerHTML = kdListHtml(kdEntries, kdSourceText(kdEntries), kdTextFns());
}

// Desktop: the popover hangs under the pill, its left edge kept inside the window. Phone: the CSS bottom sheet.
function kdPosition(anchor) {
  const el = kdEl();
  for (const prop of ['left', 'top']) el.style.removeProperty(prop);
  if (phoneMode() || !anchor) return;
  const r = anchor.getBoundingClientRect();
  el.style.left = `${Math.max(16, Math.min(r.left, window.innerWidth - el.offsetWidth - 16))}px`;
  el.style.top = `${r.bottom + KD_POPOVER_GAP}px`;
}

function openKeyDates(opener) {
  const el = kdEl();
  if (!el || !kdEntries.length) return;
  kdOpener = opener || null;
  kdPaint();
  el.hidden = false;
  kdBackdrop().hidden = false;
  document.body.classList.add('kd-open');
  kdPosition(opener);
  el.querySelector('.kd-title').focus();
}

function closeKeyDates() {
  const el = kdEl();
  if (!el || el.hidden) return;
  el.hidden = true;
  kdBackdrop().hidden = true;
  document.body.classList.remove('kd-open');
  const opener = kdOpener;
  kdOpener = null;
  if (opener?.isConnected) opener.focus();
}

// Add to calendar: a .ics download (iOS opens it in Calendar). The stamp is now, in UTC.
function kdDownloadIcs(btn) {
  const entry = kdEntries[Number(btn.dataset.i)];
  if (!entry) return;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const { filename, text } = kdIcs(entry, stamp);
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const KD_CLICKS = { close: closeKeyDates, ics: kdDownloadIcs };

function onKdClick(e) {
  const btn = e.target.closest('[data-act]');
  if (btn && !btn.disabled) KD_CLICKS[btn.dataset.act]?.(btn);
}

function onKdKeydown(e) {
  if (e.key === 'Escape') { closeKeyDates(); e.stopPropagation(); }
  else if (e.key === 'Tab') trapDialogTab(e, kdEl(), kdEl().querySelector('.kd-title'));
}

// The banner is re-rendered, so its click is delegated; the desktop pill is static.
function onKdOpenerClick(e) {
  const btn = e.target.closest('[data-act="key-dates"]');
  if (btn) openKeyDates(btn);
}

function wireKeyDates() {
  const el = kdEl();
  if (!el) return;
  el.addEventListener('click', onKdClick);
  el.addEventListener('keydown', onKdKeydown);
  kdBackdrop().addEventListener('click', closeKeyDates);
  document.querySelector('.phone-keydates')?.addEventListener('click', onKdOpenerClick);
  document.querySelector('.dk-kd')?.addEventListener('click', onKdOpenerClick);
  // Crossing the breakpoint swaps sheet and popover: close it properly so scroll lock and focus are released.
  window.matchMedia(PHONE_QUERY).addEventListener('change', closeKeyDates);
}

// Loaded before phone.js (whose render calls renderKeyDates at load), so the wiring that needs PHONE_QUERY waits for the page.
document.addEventListener('DOMContentLoaded', wireKeyDates);
