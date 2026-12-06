/**
 * Keyboard focus rules shared by the redesign's modal dialogs (trip settings sheet / panel, price-by-day dialog): which controls
 * Tab can reach, and keeping Tab inside the dialog. A classic script (globals), also require()-able for tests.
 */

// The controls inside `root` that Tab can reach (visible and enabled).
function dialogFocusable(root) {
  return [...root.querySelectorAll('button, input, select, textarea, summary, [tabindex="0"]')].filter(el => !el.disabled && el.offsetParent !== null);
}

// Call from the dialog's keydown handler for a Tab: wraps focus from the last control to the first (and back with Shift), and treats
// `title` (the programmatically focused heading) as the first stop. Returns true when it moved focus (the caller need not do more).
function trapDialogTab(e, root, title) {
  const items = dialogFocusable(root);
  if (!items.length) return false;
  const first = items[0], last = items[items.length - 1];
  const here = document.activeElement;
  if (e.shiftKey && (here === first || here === title)) { last.focus(); e.preventDefault(); return true; }
  if (!e.shiftKey && here === last) { first.focus(); e.preventDefault(); return true; }
  return false;
}

if (typeof module !== 'undefined') {
  module.exports = { dialogFocusable, trapDialogTab };
}
