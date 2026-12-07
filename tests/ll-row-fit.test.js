// Regression: in the Lightning Lane editor, the pass logo added before each pick wrapped "Guardians of the Galaxy: Cosmic Rewind" onto a
// second line on a 390px iPhone. The name's size and the row's spacing (css/phone-budget.css, css/phone-budget-items.css) must leave room
// for it down to a 375px phone (iPhone SE / mini). Widths measured in Chromium with Inter (2026-12-07): the name at 13px semi-bold (600) =
// 254.5px (regular 13px = 249.4px; bold 700 wraps at 375px), a bold 14px "$100" = 34.1px.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
const items = read('css/phone-budget-items.css');
const budget = read('css/phone-budget.css');
const rule = (css, selector) => css.match(new RegExp(`^${selector.replace(/[.[\]]/g, '\\$&')} \\{([^}]*)\\}`, 'm'))[1];
const px = (decls, prop) => Number(decls.match(new RegExp(`(?:^|;)\\s*${prop}:\\s*(-?[\\d.]+)px`))[1]);

const NAME_13_SEMIBOLD = 254.5;
const AMOUNT = 34.1;
const PHONE = 375;
const PAGE_PADDING = 16; // .phone-budget, each side
const CARD_BORDER = 1;

test('a long ride name ("Guardians of the Galaxy: Cosmic Rewind", $100) fits on one line beside its pass logo at 375px', () => {
  const row = rule(items, '.pb-li');
  const logo = rule(items, '.pb-li-logo');
  const list = rule(budget, '.pb-card.pb-list');
  const nameRule = rule(items, '.pb-li > span');
  assert.equal(px(nameRule, 'font-size'), 13, 'the measured width is for 13px; remeasure before changing it');
  assert.match(nameRule, /font-weight:\s*600/, 'the measured width is for semi-bold; bold 700 wraps at 375px');
  const name = NAME_13_SEMIBOLD;
  const sidePadding = Number(list.match(/padding:\s*0\s+([\d.]+)px/)[1]);
  const inner = PHONE - 2 * (PAGE_PADDING + CARD_BORDER + sidePadding);
  const gap = px(row, 'gap');
  const used = px(logo, 'width') + gap + px(logo, 'margin-right') + name + gap + AMOUNT;
  assert.ok(used + 2 <= inner, `needs ${used.toFixed(1)}px + 2px slack, the row has ${inner}px`);
});
