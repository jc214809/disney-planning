/**
 * The price-by-day dialog (step 6): tapping a Lightning Lane price (phone agenda chip, desktop day-detail price) shows that ride's -- or
 * that park's Multi Pass -- price on every trip day. One dialog element for both layouts (static in index.html, no ids): css/price-compare.css
 * makes it a bottom sheet under 1000px and a popover next to the price at 1000px and wider. See docs/dev/redesign.md.
 * The model is price-model.js (from the loaded planner data), the strings price-render.js. Picks made here go through setLlspRiders /
 * setLlmpIncluded like every other control, then renderPlanner(lastPlannerData) rebuilds both layouts and the dialog is repainted.
 * Focus: into the title on open, Tab trapped (dialog-focus.js), Escape / Done / backdrop close, focus returns to the price button.
 */

const PC_POPOVER_WIDTH = 480;
const PC_GAP = 14; // between the price and the popover
const PC_MARGIN = 16; // minimum distance from the viewport edge

let pcState = null; // { subject, viewing, opener } while open; opener = the dataset of the button it opened from

const pcEl = () => document.querySelector('.pc');
const pcBackdrop = () => document.querySelector('.pc-backdrop');

// The holiday / note shown under a day in the table: the first free event that is not tied to a park panel.
const pcNoteFor = date => getEventsForDate(date).find(ev => !ev.requiresTicket && !AGENDA_PARKS.includes(ev.park))?.name || '';

function pcModel() {
  return priceByDay(lastPlannerData, pcState.subject, {
    travelers: payingGuests(budget), riders: llspRiders, included: llmpIncluded, viewing: pcState.viewing, noteFor: pcNoteFor, lastSeen: phoneLoad.lastSeen,
  });
}

function pcPaint() {
  const model = pcModel();
  const el = pcEl();
  el.innerHTML = priceCompareHtml(model, payingGuests(budget));
  el.setAttribute('aria-label', `${model.title} prices by day`);
}

// The visible price button the dialog was opened from (the pick that follows re-renders the layouts, so find it again by its data).
function pcOpenerButton() {
  const o = pcState.opener;
  return [...document.querySelectorAll('[data-act="compare"]')]
    .find(b => b.offsetParent !== null && b.dataset.kind === o.kind && b.dataset.park === o.park && b.dataset.name === o.name && b.dataset.date === o.date);
}

// Desktop: the popover sits beside the price (right when it fits, else left), its arrow level with the price. Phone: the CSS bottom sheet.
function pcPosition(anchor) {
  const el = pcEl();
  for (const prop of ['left', 'top', '--pc-arrow']) el.style.removeProperty(prop);
  if (phoneMode() || !anchor) return;
  const r = anchor.getBoundingClientRect();
  const fitsRight = r.right + PC_GAP + PC_POPOVER_WIDTH + PC_MARGIN <= window.innerWidth;
  const top = Math.max(PC_MARGIN, Math.min(r.top - 40, window.innerHeight - el.offsetHeight - PC_MARGIN));
  el.dataset.side = fitsRight ? 'right' : 'left';
  el.style.left = `${Math.max(PC_MARGIN, fitsRight ? r.right + PC_GAP : r.left - PC_GAP - PC_POPOVER_WIDTH)}px`;
  el.style.top = `${top}px`;
  el.style.setProperty('--pc-arrow', `${Math.max(12, Math.min(r.top + r.height / 2 - top - 8, el.offsetHeight - 36))}px`);
}

function openPriceCompare(btn) {
  const el = pcEl();
  if (!el || !lastPlannerData) return;
  const d = btn.dataset;
  pcState = { subject: { kind: d.kind, park: d.park, name: d.name }, viewing: d.date, opener: { kind: d.kind, park: d.park, name: d.name, date: d.date } };
  pcPaint();
  el.hidden = false;
  pcBackdrop().hidden = false;
  document.body.classList.add('pc-open');
  pcPosition(btn);
  el.querySelector('.pc-title').focus();
}

function closePriceCompare() {
  const el = pcEl();
  if (!el || el.hidden || !pcState) return;
  const opener = pcOpenerButton();
  el.hidden = true;
  pcBackdrop().hidden = true;
  document.body.classList.remove('pc-open');
  pcState = null;
  opener?.focus();
}

// After a pick: rebuild every layout from the maps, repaint the dialog and put focus back on the control that was used.
function pcAfterPick(control) {
  const was = { act: control.dataset.act, key: control.dataset.key, delta: control.dataset.delta };
  renderPlanner(lastPlannerData);
  pcPaint();
  const same = [...pcEl().querySelectorAll(`[data-act="${was.act}"]`)].filter(el => el.dataset.key === was.key && !el.disabled);
  (same.find(el => el.dataset.delta === was.delta) || same[0] || pcEl().querySelector('.pc-title')).focus();
}

function pcRiders(btn) {
  const next = (llspRiders.get(btn.dataset.key) ?? 0) + Number(btn.dataset.delta);
  setLlspRiders(btn.dataset.key, Math.min(payingGuests(budget), Math.max(0, next)));
  pcAfterPick(btn);
}

// "Go to Fri 25": close and show that day (desktop: select it on the week strip).
function pcGoTo(btn) {
  closePriceCompare();
  deskGoToDay(btn.dataset.date);
}

const PC_CLICKS = { close: closePriceCompare, riders: pcRiders, goto: pcGoTo };

function onPcClick(e) {
  const btn = e.target.closest('[data-act]');
  if (btn && !btn.disabled) PC_CLICKS[btn.dataset.act]?.(btn);
}

function onPcChange(e) {
  const box = e.target.closest('[data-act="multi"]');
  if (!box) return;
  setLlmpIncluded(box.dataset.key, box.dataset.date, box.checked);
  pcAfterPick(box);
}

function onPcKeydown(e) {
  if (e.key === 'Escape') { closePriceCompare(); e.stopPropagation(); }
  else if (e.key === 'Tab') trapDialogTab(e, pcEl(), pcEl().querySelector('.pc-title'));
}

function wirePriceCompare() {
  const el = pcEl();
  if (!el) return;
  el.addEventListener('click', onPcClick);
  el.addEventListener('change', onPcChange);
  el.addEventListener('keydown', onPcKeydown);
  pcBackdrop().addEventListener('click', closePriceCompare);
  // Crossing the breakpoint swaps sheet and popover: close it properly so scroll lock and focus are released.
  window.matchMedia(PHONE_QUERY).addEventListener('change', closePriceCompare);
}

wirePriceCompare();
