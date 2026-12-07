// Regression: on the phone Dining card the Annual Pass note hung from the icon (left: 0, up to 280px wide) and ran off the screen's right
// edge when the icon sat mid-row. css/character-dining.css hangs it from the card's line 2 instead and spans that line.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.resolve(__dirname, '..', 'css/character-dining.css'), 'utf8');

test('card Annual Pass note is positioned from line 2 and spans it', () => {
  assert.match(css, /\.pb-res-l2 \{[^}]*position: relative/);
  assert.match(css, /\.pb-res-l2 \.pb-ap \{[^}]*position: static/);
  assert.match(css, /\.pb-res-l2 \.pb-ap-note \{[^}]*left: 0; right: 0; width: auto; max-width: none/);
});

test('desktop card note stays narrow at the right edge', () => {
  assert.match(css, /\.db-res-top \.pb-res-l2 \.pb-ap-note \{[^}]*right: 0; width: max-content; max-width: 280px/);
});
