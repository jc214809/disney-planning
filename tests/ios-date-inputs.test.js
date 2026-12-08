// Regression: on iPhone Safari the reservation form's "Date and time" box ran past the card's right edge (date / datetime-local inputs
// have an intrinsic minimum width there and ignore width: 100%). css/phone-budget.css resets them for iOS only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.resolve(__dirname, '..', 'css/phone-budget.css'), 'utf8');

test('phone budget date inputs drop the iOS intrinsic width and left-align their value', () => {
  const block = css.match(/@supports \(-webkit-touch-callout: none\) \{([\s\S]*?)\n\}/);
  assert.ok(block, 'iOS-only @supports block');
  for (const type of ['date', 'datetime-local']) {
    assert.match(block[1], new RegExp(`\\.pb-in\\[type="${type}"\\][^{]*\\{[^}]*min-width: 0`), `${type}: min-width 0`);
    assert.match(block[1], new RegExp(`\\.pb-in\\[type="${type}"\\]::-webkit-date-and-time-value[^{]*\\{[^}]*text-align: left`), `${type}: left-aligned`);
  }
  assert.match(block[1], /-webkit-appearance: none/);
});

// Regression: with appearance: none, iOS drew the "Date and time" value at the top of the box. line-height follows the box height.
test('phone budget date inputs centre their value vertically on iOS', () => {
  const block = css.match(/@supports \(-webkit-touch-callout: none\) \{([\s\S]*?)\n\}/);
  assert.match(block[1], /\.pb-in\[type="datetime-local"\][^{]*\{[^}]*line-height: calc\(var\(--pb-in-h\) - 2px\)/);
  assert.match(block[1], /\.pb-in\[type="datetime-local"\] \{[^}]*display: flex; align-items: center/);
  assert.match(block[1], /::-webkit-date-and-time-value \{[^}]*margin: 0; line-height: inherit/);
  assert.match(css, /\.pb-in \{[^}]*--pb-in-h: 48px;[^}]*height: var\(--pb-in-h\)/);
  const desk = fs.readFileSync(path.resolve(__dirname, '..', 'css/desk-budget.css'), 'utf8');
  assert.doesNotMatch(desk, /\.pb-in \{[^}]*[^-]height:/, 'desk sizes set --pb-in-h, not height, so the iOS line-height matches');
});

// Regression: on iPhone the phone Trip settings FIRST DAY / LAST DAY boxes overlapped and the right one ran off the edge (.pst-in had
// no iOS date fix). They share the .pb-in rule rather than a copy of it.
test('phone Trip settings date boxes share the iOS date fix', () => {
  const block = css.match(/@supports \(-webkit-touch-callout: none\) \{([\s\S]*?)\n\}/);
  assert.match(block[1], /\.pst-in\[type="date"\],[^{]*\{[^}]*-webkit-appearance: none;[^}]*min-width: 0/);
  assert.match(block[1], /\.pst-in\[type="date"\]::-webkit-date-and-time-value,[^{]*\{[^}]*margin: 0/);
  const settings = fs.readFileSync(path.resolve(__dirname, '..', 'css/phone-settings.css'), 'utf8');
  assert.match(settings, /\.pst-in \{[^}]*--pb-in-h: 46px;[^}]*height: var\(--pb-in-h\)/);
  assert.doesNotMatch(settings, /webkit-touch-callout/, 'no second copy of the rule');
  // The dates are centred in the boxes, with selectors that outrank the shared left-aligning rule.
  assert.match(settings, /\.pst-dates \.pst-in\[type="date"\] \{[^}]*text-align: center; justify-content: center/);
  assert.match(settings, /\.pst-dates \.pst-in\[type="date"\]::-webkit-date-and-time-value \{[^}]*text-align: center/);
});
