/**
 * The DOM side of viewport-model.js: after a phone screen change (a Budget screen, a tab switch) or when iOS reports its visible area
 * moved, re-pin the page if it is shifted, so the fixed tab bar sits back at the bottom. A no-op on desktop and when nothing is shifted.
 * Not confirmed on a device yet (the trigger is unknown; see docs/dev/redesign.md "Phone layout").
 */

let vnQueued = false;

function vnNudge() {
  vnQueued = false;
  if (!phoneMode() || !vnShifted(window.visualViewport, window.innerHeight, vnEditing(document.activeElement))) return;
  const y = window.scrollY;
  window.scrollTo(0, y + 1); // a real scroll makes iOS lay the visible area out again; then back to where the user was
  window.scrollTo(0, y);
  const tabs = document.querySelector('.phone-tabs');
  if (tabs) { tabs.style.transform = 'translateZ(0)'; requestAnimationFrame(() => { tabs.style.transform = ''; }); } // repaint the fixed bar
  console.info('viewport-nudge: re-pinned a shifted page', { offsetTop: window.visualViewport.offsetTop, scrollY: y });
}

// At most once a frame, after the change has been laid out.
function vnQueue() {
  if (vnQueued) return;
  vnQueued = true;
  requestAnimationFrame(() => requestAnimationFrame(vnNudge));
}

function wireViewportNudge() {
  window.visualViewport?.addEventListener('resize', vnQueue);
  window.visualViewport?.addEventListener('scroll', vnQueue);
  window.addEventListener('focusout', vnQueue); // a keyboard or picker closing
  const watch = new MutationObserver(vnQueue);
  watch.observe(document.body, { attributes: true, attributeFilter: ['data-phone-tab'] }); // tab switches
  const screen = document.querySelector('.phone-budget .pb-screen');
  if (screen) watch.observe(screen, { childList: true }); // a Budget screen opening or closing re-renders it
}

wireViewportNudge();
