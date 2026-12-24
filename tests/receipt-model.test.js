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

// What Google Drive really returned for test receipts (2026-12-24): it reads the label and amount columns in whatever order it likes.
const DRIVE_READS = [
  ['tip and total split into columns', '________________\r\n\r\nLIBERTY TREE TAVERN\r\n12/23/2026 6:12 PM\r\nServer: Pat Table 12\r\n4 Dinner Adult\r\n196.00\r\nSubtotal\r\n196.00\r\nTax\r\n12.74\r\nTotal\r\n208.74\r\nTip\r\nTotal\r\n40.00\r\n248.74\r\nSuggested Gratuity.\r\n18% 35.28 Total\r\n244.02\r\n20% 39.20 Total\r\n247.94',
    { name: 'Liberty Tree Tavern', date: '2026-12-23', total: 248.74, sure: true }],
  ['total and tip split into columns', 'LIBERTY TREE TAVERN\n12/23/2026 6:12 PM\n4 Dinner Adult\n196.00\nSubtotal\n196.00\nTax\n12.74\nTotal\nTip\n208.74\n40.00\nTotal\n248.74\nSuggested Gratuity\n18% 35.28 Total\n20% 39.20 Total\n244.02\n247.94',
    { name: 'Liberty Tree Tavern', date: '2026-12-23', total: 248.74, sure: true }],
  ['faded, the tax misread', '________________\n\nWalt Disney World.\nEMPORIUM.\nMagic Kingdom Park\n12/24/2026 9:41 AM\nMickey Ear Headband.\n34.99\nTrading Pin\n999\nSubtotal\n$44.98\nTax\nTotal\nVisa ****1234\nThank you\n2792\n$47.90\n47.90',
    { name: 'Emporium', date: '2026-12-24', total: 47.9, sure: false }],
  ['a discount and change', 'PECOS BILL TALL TALE INN\nAND CAFE\nDate: Dec 24, 2026 12:20 PM\n1 Beef Nachos\n13.49\n2 Fountain Drink\n9.98\nAP Discount\n-2.35\nSubtotal\n21.12\nSales Tax 6.5%\n1.37\nTotal Due\n$22.49\nAmount Paid\n$22.49\nChange Due\n0.00',
    { name: 'Pecos Bill Tall Tale Inn', date: '2026-12-24', total: 22.49, sure: true }],
  ['items out of order', 'WORLD OF DISNEY\nDisney Springs\n12/22/26 8:05 PM\nSpirit Jersey\n79.99.\nPlush Stitch\n29.99\n$19.99\nMug\n19.99\nMug\n24.99\nTote\nMerchandise Total\n174.95\n11.37.\nTax\nOrder Total\n186.32\nMastercard\n186.32\nYou saved\n0.00',
    { name: 'World Of Disney', date: '2026-12-22', total: 186.32 }],
  ['crumpled, handwritten tip, a line between labels and amounts', 'CHEF MICKEYS\n12/23/2026 6:12 PM\n3 Dinner Buffet\nSubtotal\nTax\nTotal\nTip\nTotal\nCustomer Copy\n201.00\n201.00\n13.07\n214.07\n43.00\n257.07',
    { name: 'Chef Mickeys', date: '2026-12-23', total: 257.07, sure: false }],
  ['cash and change, the heading after the labels', 'Hot Dog\nTotal\nCash\nChange\nCASEYS CORNER\n12/24/2026\n12.49\n13.30\n100.00\n86.70', { name: 'Caseys Corner', total: 13.3, sure: false }],
  ['upside down, all columns split', 'EMPORIUM\n12/24/2026 9:41 AM\nMickey Ear Headband\nTrading Pin\nSubtotal\nTax\nTotal\nVisa\n34.99\n9.99\n44.98\n2.92\n47.90\n47.90', { name: 'Emporium', total: 47.9, sure: false }],
  ['two receipts in one photo', 'EMPORIUM\n12/24/2026 9:41 AM\nMickey Ear Headband\nTrading Pin\nSubtotal\nTax\n34.99\nNachos\n9.99\nSubtotal\n44.98\nTax\nPECOS BILL\n12/24/2026 1:10 PM\n13.49\n13.49\n0.88\n2.92\nTotal\n14.37\nTotal\n47.90\nVisa\n47.90', { sure: false }],
  ['a refund', 'EMPORIUM\n12/24/2026\nReturn Ears\n-34.99\nSubtotal\n-34.99\nTax\n-2.27\nTotal\n-37.26\nRefund Visa\n37.26', { name: 'Emporium', total: null }],
  ['a free meal', 'Dinner\nDining Plan\nTotal\nBE OUR GUEST\n12/24/2026\n70.00\n-70.00\n0.00', { name: 'Be Our Guest', total: null }],
];
for (const [what, text, want] of DRIVE_READS) {
  test(`a real Drive reading: ${what}`, () => {
    const got = parse(text);
    for (const [key, value] of Object.entries(want)) assert.equal(got[key], value, key);
  });
}

test('a total line with no readable amount (a handwritten one) makes the result not sure', () => {
  const r = parse('Cafe\nTotal 48.21\nTip\nTotal\nThank you');
  assert.deepEqual([r.total, r.sure], [48.21, false]);
});
