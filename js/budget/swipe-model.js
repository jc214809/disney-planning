/**
 * Swipe to delete on the phone Dining cards: the gesture maths, no DOM, so it is Node-testable. swipe-delete.js is the DOM side.
 * A left swipe slides a card over its Delete button (`width` px wide). Let go past half the button, or flick left, and the card stays
 * open; the Delete button then needs a tap (there is no undo). Every top-level name starts with `sw`: one global scope.
 */

const SW_SLOP = 10; // px a finger moves before the gesture picks an axis
const SW_FLICK = 0.5; // px/ms: a quicker let-go opens (left) or closes (right) whatever the distance

/** 'x' (a swipe), 'y' (a scroll: left to the page) or '' (not moved far enough to tell) for a move of dx, dy from the touch start. */
function swAxis(dx, dy) {
  if (Math.abs(dx) < SW_SLOP && Math.abs(dy) < SW_SLOP) return '';
  return Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
}

/** The card's offset while dragging: `start` (0 closed, -width open) + dx, never right of 0; past -width it moves a third as far. */
function swOffset(start, dx, width) {
  const x = start + dx;
  if (x > 0) return 0;
  if (x < -width) return -width + (x + width) / 3;
  return x;
}

/** Whether the card ends open: a flick (velocity in px/ms, negative = left) decides; otherwise past half the button. */
function swSettleOpen(offset, width, velocity = 0) {
  if (velocity <= -SW_FLICK) return true;
  if (velocity >= SW_FLICK) return false;
  return offset < -width / 2;
}

if (typeof module !== 'undefined') {
  module.exports = { SW_SLOP, SW_FLICK, swAxis, swOffset, swSettleOpen };
}
