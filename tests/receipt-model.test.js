// Reading a receipt's OCR text (js/budget/receipt-model.js): the total, the date and the shop, from clean and from badly read text.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseReceipt, receiptMessage } = require('../js/budget/receipt-model.js');

const TODAY = '2026-12-26';
const parse = text => parseReceipt(text, TODAY);
const total = text => parse(text).total;

test('a clean receipt gives the shop, the date and the total', () => {
  const text = '\uFEFFWalt Disney World\nEMPORIUM\n12/24/2026 3:41 PM\nMickey Ears 34.99\nPin 9.99\nSubtotal $44.98\nTax 2.92\nTotal $47.90\nVisa 47.90\n';
  assert.deepEqual(parse(text), { name: 'Emporium', date: '2026-12-24', total: 47.9, sure: true });
});

test('a tip written in: the total after it wins, not the one before', () => {
  assert.equal(total('Cafe\nSubtotal 45.00\nTax 3.21\nTotal 48.21\nTip 10.00\nTotal 58.21'), 58.21);
  assert.equal(total('Cafe\nTotal 48.21\nTip\nTotal\nThank you'), 48.21, 'left blank');
});

test('suggested gratuity amounts, savings and tax totals, cash and change are not the total', () => {
  assert.equal(total('Cafe\nTotal 48.21\nSuggested Gratuity\n18% 8.68 Total 56.89\n20% 9.64 Total 57.85'), 48.21);
  assert.equal(total('Cafe\nTotal 48.21\n20% tip = 9.64 total = 57.85'), 48.21);
  assert.equal(total('Shop\nTotal before discount 90.00\nTotal savings 60.00\nTotal tax 55.00\nTotal 30.00\nCash 100.00\nChange 70.00'), 30);
  assert.equal(total('Shop\nTotal 30.00\nBalance due 0.00'), 30);
});

test('labels and amounts read as separate columns are paired up', () => {
  assert.deepEqual([total('Shop\nSubtotal\nTax\nTotal\n45.00\n3.21\n48.21'), parse('Shop\nSubtotal\nTax\nTotal\n45.00\n3.21\n48.21').sure], [48.21, true]);
  assert.equal(total('Shop\nTotal\n$48.21\nThank you'), 48.21);
});

test('an unpaired column falls back to subtotal + tax = total, and says it is not sure', () => {
  const r = parse('Shop\nEars\nPin\nSubtotal\nTax\nTotal\n34.99\n9.99\n44.98\n2.92\n47.90');
  assert.deepEqual([r.total, r.sure], [47.9, false]);
  const missing = parse('Shop\nSubtotal 44.98\nTax 2.92');
  assert.deepEqual([missing.total, missing.sure], [47.9, false]);
});

test('thousands separators are read; dates, negatives and whole numbers are not amounts', () => {
  assert.equal(total('Shop\nTotal $1,234.56'), 1234.56);
  assert.equal(total('Shop\nTotal 12.24.26'), null);
  assert.equal(total('Shop\nTotal -5.00'), null);
  assert.equal(total('Shop\nTotal items 3'), null);
});

test('no total found is null, never a guess from a single price; no text is null', () => {
  assert.deepEqual(parse('Shop\nEars 34.99'), { name: 'Shop', date: '', total: null, sure: false });
  for (const text of ['', '\uFEFF \n\n', '____\n--', null, undefined]) assert.equal(parse(text), null);
});

test('dates: US, ISO and month names; impossible and future ones are dropped', () => {
  const date = text => parse(`Shop\n${text}`).date;
  assert.equal(date('12-24-26 15:41'), '2026-12-24');
  assert.equal(date('2026-12-24'), '2026-12-24');
  assert.equal(date('Dec 24, 2026'), '2026-12-24');
  assert.equal(date('13/45/2026'), '');
  assert.equal(date('02/30/2026'), '');
  assert.equal(date('12/24/2028'), '', 'a misread year');
  assert.equal(date('12/28/2028\n12/24/2026'), '2026-12-24');
});

test('the shop skips headings, addresses and numbers; "Receipt" when nothing fits', () => {
  assert.equal(parse('Welcome to\nGuest Receipt\n1180 Seven Seas Dr\n407-555-0100\nSunshine Seasons\nTotal 9.00').name, 'Sunshine Seasons');
  assert.equal(parse('CASEY\'S CORNER\nTotal 9.00').name, 'Casey\'s Corner');
  assert.equal(parse('Total 9.00').name, 'Receipt');
});

test('the message says what was spent, or that it needs checking or typing', () => {
  assert.match(receiptMessage({ name: 'Emporium', total: 1047.9, sure: true }), /^You spent \$1,047\.90 at Emporium\./);
  assert.match(receiptMessage({ name: 'Receipt', total: 9, sure: true }), /^You spent \$9\.00\. /);
  assert.match(receiptMessage({ name: 'Emporium', total: 47.9, sure: false }), /hard to read.*please check/);
  assert.match(receiptMessage({ name: 'Emporium', total: null, sure: false }), /couldn't find the total/);
});
