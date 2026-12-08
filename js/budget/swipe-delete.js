/**
 * Swipe to delete on the phone Dining cards (the DOM side; the maths is swipe-model.js). A card (`.pb-swipe > .pb-res`, phone-budget-render.js)
 * follows a left touch swipe over its Delete button and settles open or closed. One card is open at a time; a tap on the open card, or
 * anywhere else, closes it; a tap on Delete removes the reservation. Touch and pen only: a mouse click still opens the card, and keyboard
 * and screen-reader users have "Remove reservation" on the edit screen (the hidden button is out of the tab order until its card is open).
 */

const swDrag = { card: null, x0: 0, y0: 0, start: 0, width: 0, axis: '', offset: 0, lastX: 0, lastT: 0, velocity: 0 };
let swOpenCard = null;
let swSkipClick = false; // a drag just ended: its click must not open the card

const swWrap = card => card.parentElement;

function swPlace(card, offset, dragging) {
  card.style.transform = offset ? `translateX(${offset}px)` : '';
  swWrap(card).classList.toggle('is-swiping', dragging);
}

function swSet(card, open) {
  swPlace(card, open ? -swWrap(card).querySelector('.pb-swipe-del').offsetWidth : 0, false);
  swWrap(card).classList.toggle('is-open', open);
  swOpenCard = open ? card : null;
}

function swClose() {
  if (swOpenCard?.isConnected) swSet(swOpenCard, false);
  swOpenCard = null;
}

function swDown(e) {
  if (e.pointerType === 'mouse' || !pbActive()) return;
  const card = e.target.closest('.pb-swipe > .pb-res');
  if (!card) return;
  if (swOpenCard && swOpenCard !== card) swClose();
  const open = swWrap(card).classList.contains('is-open');
  const width = swWrap(card).querySelector('.pb-swipe-del').offsetWidth;
  Object.assign(swDrag, { card, x0: e.clientX, y0: e.clientY, start: open ? -width : 0, width, axis: '', offset: open ? -width : 0, lastX: e.clientX, lastT: e.timeStamp, velocity: 0 });
}

function swMove(e) {
  const d = swDrag;
  if (!d.card) return;
  if (!d.axis) {
    d.axis = swAxis(e.clientX - d.x0, e.clientY - d.y0);
    // A scroll: the page has it. (No setPointerCapture for a swipe: touch and pen pointers stay on the card they started on anyway, and
    // the call throws once the pointer is gone.)
    if (d.axis === 'y') { d.card = null; return; }
  }
  if (d.axis !== 'x') return;
  if (e.timeStamp > d.lastT) d.velocity = (e.clientX - d.lastX) / (e.timeStamp - d.lastT);
  d.lastX = e.clientX;
  d.lastT = e.timeStamp;
  d.offset = swOffset(d.start, e.clientX - d.x0, d.width);
  swPlace(d.card, d.offset, true);
}

function swUp(e) {
  const d = swDrag;
  if (!d.card) return;
  const card = d.card;
  d.card = null;
  if (d.axis !== 'x') return; // a tap: the click handler decides
  swSkipClick = true;
  setTimeout(() => { swSkipClick = false; }, 400);
  swSet(card, e.type === 'pointercancel' ? d.start < 0 : swSettleOpen(d.offset, d.width, d.velocity));
}

// Removes the reservation and redraws the Dining list where it is: nothing keeps focus (so the page does not scroll), then the day's
// "+ Add" takes it without scrolling, so a keyboard or switch user is not left on the page body.
function swRemove(btn) {
  const id = Number(btn.dataset.id);
  const day = (budget.dining.find(r => r.id === id)?.date || '').slice(0, 10);
  swOpenCard = null;
  btn.blur();
  removeDining(id);
  pbRender();
  pbScreenEl().querySelector(`[data-act="dining-add"][data-date="${CSS.escape(day)}"]`)?.focus({ preventScroll: true });
}

// Capture phase, so it runs before phone-budget.js's click handler: Delete, the click that ends a drag, and the tap that closes an open card.
function swClick(e) {
  const del = e.target.closest('.pb-swipe-del');
  if (del) { e.stopPropagation(); swRemove(del); return; }
  const onOpen = swOpenCard && swWrap(swOpenCard).contains(e.target);
  if (swSkipClick || onOpen) e.stopPropagation();
  swSkipClick = false;
  if (swOpenCard) swClose();
}

function wireSwipeDelete() {
  const screen = pbScreenEl();
  if (!screen) return;
  screen.addEventListener('pointerdown', swDown);
  screen.addEventListener('pointermove', swMove);
  screen.addEventListener('pointerup', swUp);
  screen.addEventListener('pointercancel', swUp);
  screen.addEventListener('click', swClick, true);
}

wireSwipeDelete();
