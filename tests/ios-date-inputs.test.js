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
