const test = require('node:test');
const assert = require('node:assert/strict');
const { lltSheetHtml, lltStatusText } = require('../js/planner/ll-times-render.js');

const view = (over = {}) => ({
  sub: 'Wed, Jan 6 · Magic Kingdom', options: [{ name: 'TRON', pass: 'single' }, { name: 'Space Mountain', pass: 'multi' }], selected: 0, typed: false, typedName: '', loading: false,
  canSet: true, hasTime: true, bounds: { min: 540, max: 1320, value: 875 }, ticks: [{ min: 540, text: '9 AM', pct: 0 }, { min: 900, text: '3 PM', pct: 46 }],
  readout: '2:35 PM', until: '3:35 PM', status: '', ...over,
});

test('the sheet: heading, day and park, ride select, readout, window, slider, steps, Clear and a close button (no Save)', () => {
  const html = lltSheetHtml(view());
  assert.match(html, /<h2 class="lt-title" tabindex="-1">Return time<\/h2><p class="lt-sub">Wed, Jan 6 · Magic Kingdom<\/p>/);
  assert.match(html, /<span class="lt-lab">Ride<\/span><select class="lt-in" data-field="ride"><option value="0" selected>TRON \(Single Pass\)<\/option><option value="1">Space Mountain<\/option><\/select>/);
  assert.match(html, /data-field="readout">2:35 PM<\/p>/);
  assert.match(html, /data-field="until">Return until 3:35 PM<\/p>/);
  assert.match(html, /<input type="range" class="lt-range" data-field="time" aria-label="Return time" min="540" max="1320" step="5" value="875" aria-valuetext="2:35 PM">/);
  assert.match(html, /aria-label="5 minutes earlier"/);
  assert.match(html, /aria-label="5 minutes later"/);
  assert.match(html, /<span style="left:46%">3 PM<\/span>/);
  assert.match(html, /data-act="clear">Clear time<\/button>/);
  assert.match(html, /data-act="close" aria-label="Close"/);
  assert.doesNotMatch(html, /Save/);
});

test('a ride with no time: Clear is off and the status line says so; each autosave state has its own text', () => {
  const html = lltSheetHtml(view({ hasTime: false }));
  assert.match(html, /data-act="clear" disabled>/);
  assert.match(html, /role="status">No time set yet/);
  assert.equal(lltStatusText('saving', true), 'Saving…');
  assert.equal(lltStatusText('saved', true), 'Saved');
  assert.match(lltStatusText('failed', true), /Couldn't save/);
  assert.match(lltStatusText('offline', true), /Sign in/);
  assert.equal(lltStatusText('', true), '');
});

test('loading the Multi Pass rides, and the typed-name fallback when they cannot load', () => {
  assert.match(lltSheetHtml(view({ loading: true })), /Loading Multi Pass rides…/);
  const failed = lltSheetHtml(view({ typed: true }));
  assert.match(failed, /Couldn't load the Multi Pass ride list/);
  assert.match(failed, /<option value="__typed__">Another ride…<\/option>/);
  assert.doesNotMatch(failed, /data-field="typed"/);
  const typing = lltSheetHtml(view({ typed: true, selected: -1, typedName: 'Peter "Pan"' }));
  assert.match(typing, /<span class="lt-lab">Ride name<\/span><input class="lt-in" type="text" data-field="typed" value="Peter &quot;Pan&quot;"/);
  const only = lltSheetHtml(view({ options: [], typed: true, selected: -1 }));
  assert.doesNotMatch(only, /<select/);
  assert.match(only, /data-field="typed"/);
});

test('no ride yet: the slider and the steps are off; the ride and park names are escaped', () => {
  const off = lltSheetHtml(view({ canSet: false, hasTime: false, options: [], loading: true, selected: -1 }));
  assert.equal((off.match(/ disabled/g) || []).length, 4, 'earlier, later, the slider, Clear');
  assert.match(lltSheetHtml(view({ sub: 'A <b> · B', options: [{ name: '<i>', pass: 'multi' }] })), /A &lt;b&gt; · B.*<option value="0" selected>&lt;i&gt;<\/option>/s);
});
