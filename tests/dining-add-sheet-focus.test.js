// Opening the phone Dining add sheet ("+ Add" on a day) puts focus on the sheet's "Add a meal" heading, not the search box: a focused
// search box popped the phone keyboard up over the results. The user taps the box to type. js/budget/phone-budget.js runs in a sandbox.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '..', 'js/budget/phone-budget.js'), 'utf8');

function fakeEl(name, focused) {
  return { name, hidden: true, innerHTML: '', focus() { focused.push(name); } };
}

function sandbox() {
  const focused = [];
  const title = fakeEl('title', focused);
  const search = fakeEl('search', focused);
  const sheet = { ...fakeEl('sheet', focused), querySelector: sel => (sel === '.pb-sheet-title' ? title : sel.includes('add-query') ? search : null) };
  const backdrop = fakeEl('backdrop', focused);
  const els = { '.pb-sheet': sheet, '.pb-backdrop': backdrop };
  const ctx = {
    document: { querySelector: sel => els[sel] || null, addEventListener() {}, body: { dataset: {}, classList: { add() {}, remove() {} } } },
    window: { matchMedia: () => ({ addEventListener() {} }) },
    dfBlank: () => ({}),
  };
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  ctx.pbAddView = () => ({});
  ctx.pbDiningAddHtml = () => '<div></div>';
  return { ctx, sheet, backdrop, focused };
}

test('+ Add opens the sheet with the heading focused, never the search box (no phone keyboard)', () => {
  const s = sandbox();
  s.ctx.openDiningSheet('2027-03-02');
  assert.equal(s.sheet.hidden, false);
  assert.equal(s.backdrop.hidden, false);
  assert.deepEqual(s.focused, ['title']);
});
