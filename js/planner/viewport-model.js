/**
 * Is the phone page shifted? (Pure, Node-tested; viewport-nudge.js is the DOM side.)
 * iOS can leave its visible area (window.visualViewport) offset from the page's layout after a screen change, so the fixed tab bar
 * floats partway up the screen with the page showing under it (seen in the Home Screen app, Dec 2026, on the Lightning Lane screen).
 * vv: { offsetTop, height, scale } from window.visualViewport; innerHeight: window.innerHeight; editing: a text box or picker has focus
 * (the keyboard shrinks the visible area on purpose, so that is never "shifted"). A pinch zoom (scale > 1) is never shifted either.
 */
const VN_SLOP = 2; // px of rounding iOS reports at rest

function vnShifted(vv, innerHeight, editing) {
  if (!vv || editing) return false;
  if (Math.abs((vv.scale || 1) - 1) > 0.01) return false;
  return vv.offsetTop > VN_SLOP || Math.abs(innerHeight - vv.height) > VN_SLOP;
}

// A focused element that brings up the keyboard or a picker.
function vnEditing(el) {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag !== 'input') return false;
  return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes((el.type || 'text').toLowerCase());
}

if (typeof module !== 'undefined') module.exports = { VN_SLOP, vnShifted, vnEditing };
