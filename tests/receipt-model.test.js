// Reading a receipt's OCR text (js/budget/receipt-model.js): the total, the date and the shop, from clean and from badly read text.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseReceipt, receiptMessage } = require('../js/budget/receipt-model.js');

const TODAY = '2026-12-26';
const parse = text => parseReceipt(text, TODAY);
const total = text => parse(text).total;

test('a clean receipt gives the shop, the date and the total', () => {
  const text = '\uFEFFWalt Disney World\nEMPORIUM\n12/24/2026 3:41 PM\nMickey Ears 34.99\nPin 9.99\nSubtotal $44.98\nTax 2.92\nTotal $47.90\nVisa 47.90\n';
  assert.deepEqual(parse(text), {
    name: 'Emporium', date: '2026-12-24', total: 47.9, sure: true, items: [{ name: 'Mickey Ears', qty: 1, amount: 34.99 }, { name: 'Pin', qty: 1, amount: 9.99 }],
  });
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
  assert.deepEqual(parse('Shop\nEars 34.99'), { name: 'Shop', date: '', total: null, sure: false, items: [{ name: 'Ears', qty: 1 }] });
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

test('the message says when no date was found', () => {
  assert.match(receiptMessage({ name: 'Emporium', date: '', total: 9, sure: true }), /couldn't find the date/);
  assert.match(receiptMessage({ name: 'Emporium', date: '', total: null, sure: false }), /couldn't find the total.*couldn't find the date/);
  assert.doesNotMatch(receiptMessage({ name: 'Emporium', date: '2026-12-24', total: 9, sure: true }), /date/);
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

// ── More date formats ─────────────────────────────────────────────────────────
const dateOf = text => parse(`Shop\n${text}`).date;

test('dates in every printed form, with stray or missing spaces', () => {
  for (const text of ['Dec24\'26 06:12PM', '24-Dec-26', 'Dec 24 \'26', '2026/12/24', '2026.12.24', '12 / 24 / 2026', '12/24/202606:12PM', '12/24/2606:12PM', 'Dec24’2606:12PM',
    'FriDec24\'26', '24DEC26', 'Dec 24 26 6:12PM', 'Dec. 24th, 2026', 'Table 12 Dec 24 2026', 'Date12/24/26', '24 December 2026']) assert.equal(dateOf(text), '2026-12-24', text);
});

test('a date without a year is the last time that day came round, within half a year', () => {
  for (const text of ['12/24', '12/24 06:12PM', '12/2406:12PM', 'Date: 12/24', 'Thu Dec 24', 'Dec 24 06:12PM', 'Dec 2406:12PM', '24 Dec']) assert.equal(dateOf(text), '2026-12-24', text);
  assert.equal(parseReceipt('Shop\n12/31 6:12PM', '2027-01-02').date, '2026-12-31');
  assert.equal(dateOf('12/28 6:12PM'), '', 'almost a year ago');
});

test('fractions, card expiries, item names and misread years are not dates', () => {
  for (const text of ['1/2 Chicken 9.99', 'EXP 12/24', 'Table 12/3', 'Decaf 12 24', 'Mark 12 26', 'Mayo 12', '6:12PM', '407-555-0100', 'Dec 24, 2028 06:12PM', 'Dec 24 \'28 6:12PM']) assert.equal(dateOf(text), '', text);
});

// ── The items ─────────────────────────────────────────────────────────────────
const items = text => parse(text).items.map(i => [i.qty, i.name, i.amount]);

test('repeats are one row; quantities in front, behind and on their own line; stock numbers and tax flags are dropped', () => {
  assert.deepEqual(items('Shop\n12/24/2026\nMUG 19.99 T\nMug 19.99 T\n400912464028\n2x Pin 9.98\nTote x3 30.00\nEars\n2 @ 34.99 69.98\n12 oz Coke 5.00\nSubtotal 154.94\nTax 1.00\nTotal 155.94'),
    [[2, 'Mug', 39.98], [2, 'Pin', 9.98], [3, 'Tote', 30], [2, 'Ears', 69.98], [1, '12 oz Coke', 5]]);
});

test('prices only when they add up to the subtotal; else names only, without discounts', () => {
  const text = subtotal => `Cafe\n12/24/2026\nSteak 52.00\nNo salt\nCoke 5.00\nAP Discount -5.00\nSubtotal ${subtotal}\nTax 1.00\nTotal 53.00`;
  assert.deepEqual(items(text('52.00')), [[1, 'Steak', 52], [1, 'Coke', 5], [1, 'AP Discount', -5]], 'a note without a price is left out');
  assert.deepEqual(items(text('51.00')), [[1, 'Steak', undefined], [1, 'No salt', undefined], [1, 'Coke', undefined]]);
  assert.deepEqual(items('Shop\nPin 9.99\nTotal 9.99'), [[1, 'Pin', 9.99]], 'no subtotal or tax printed: the total');
});

test('names and prices split into columns are paired in order; two receipts in one photo give no items', () => {
  assert.deepEqual(items(DRIVE_READS.find(([what]) => what === 'items out of order')[1]), [[1, 'Spirit Jersey', 79.99], [1, 'Plush Stitch', 29.99], [2, 'Mug', 39.98], [1, 'Tote', 24.99]]);
  assert.deepEqual(items(DRIVE_READS.find(([what]) => what === 'faded, the tax misread')[1]), [[1, 'Mickey Ear Headband', undefined], [1, 'Trading Pin', undefined]]);
  assert.deepEqual(items(DRIVE_READS.find(([what]) => what === 'two receipts in one photo')[1]), []);
});

// Two real Disney shop receipts (2026-12-24), as macOS text recognition read the photo: a garbled logo, a store number before the name, discounts
// under each item, "Return Value" notes, and names and prices in separate columns.
test('real Disney shop receipts: the shop, the date, the total and the items after the Annual Pass discount', () => {
  const goofy = parse('VAlr DiENEp Worl\nTHE MOST MAGICAL PLACE ON EARTH\nDISNEY +:VISA\nVisa - The Official Way to Pay\nof Walt Disney World. Resort\n8320-Sport Goofy Gifts and Sundries\nLake Buena Vista, FL 32830\nDate: 2026.12.24\nTime: 21:08:24\nLoc: 8320-Sport Goufy Gifts and Sundries\n400912464028\nBIC CMFT 3 SHVR MEN\n(64 20% AP Merch)\n(Return Value: 2.79)\n401060655887\nHD2026 WB WDW OEPN\n(64 20% AP Merch)\n(Return Value: 19.99)\n×1\n3.49 T\n-0.70\nГx1\n24.99 îł\n-5.00\nSubtotala1\nTax:\nTotal:\n22.78\n1.71\nTotal Paid:\n$ 24.49\n$ 24.49\n24.49\nGUEST COPY\nPrint:\n2026.12.24 21:08:24\nYou saved $5.70 today! E\nSold Item Count: 2');
  assert.deepEqual([goofy.name, goofy.date, goofy.total], ['Sport Goofy Gifts and Sundries', '2026-12-24', 24.49]);
  assert.deepEqual(goofy.items.map(i => [i.qty, i.amount]), [[1, 3.49], [2, -5.7], [1, 24.99]]);
  assert.equal(goofy.items[1].name, '20% AP Merch');
  const trading = parse('WALT DiSNEpWorld\nTHE MOST MAGICAL PLACE ON EARTH\nDiSNEp + VISA\nVisa - The Official Way to Pay\nat Wallt Disney World Resort\n6113-Discovery Trading Company\nLake Buena Vista, FL 32830\nTime: 20:32:03\nDate: 2026.12.24\nLoc: 6113-Discovery Trading Company\n401060715826\nCHRS LGHTS YDCAL W\n(64 20% AP Merch)\n×1\n(Return Value:, 5.59)\n401060655887\nHD2026 WB WDW OEPN\n2 @ 24.99\nx2\n(64 20% AP Merch)\n(Return Value: 19.99)\n(Return Value:\n19.99)\n6.99 T\n-1.40\n49.98 ŚîłŚ\n-10.00\nSubtotal:\nTax:\nTotal:\n45.57\n2.96\n$ 48.53\n$ 48.53\nTotal Paid:\n48.53\nGUEST COPY\nPrint:\n2026.12.24 20:32:03\nYou saved $11.40 today!\nSold Item Count: 3');
  assert.deepEqual([trading.name, trading.date, trading.total], ['Discovery Trading Company', '2026-12-24', 48.53]);
  assert.deepEqual(trading.items.map(i => [i.qty, i.amount]), [[1, 6.99], [2, -11.4], [2, 49.98]]);
});

test('the shop is the store line wherever the heading\'s lines end up, never the employee; the store line is not an item', () => {
  const tail = 'CHRS LGHTS\nHD2026 WB\nSubtotal\n45.57\nTax\n2.96\nTotal\n48.53';
  const late = parse(`Date: 2026.12.24\nEmp: Renato RafaelZ\n6113-Discovery Trading Company\n${tail}`);
  assert.equal(late.name, 'Discovery Trading Company');
  assert.deepEqual(late.items.map(i => i.name), ['Chrs Lghts', 'Hd2026 Wb']);
  const filler = Array(12).fill('Visa').join('\n');
  const loc = parse(`${filler}\nEmp: Renato RafaelZ\nLoc: 6113-Discovery Trading Company\n6113-Discovery Trading Company\n${tail}`);
  assert.equal(loc.name, 'Discovery Trading Company');
  assert.deepEqual(loc.items.map(i => i.name), ['Chrs Lghts', 'Hd2026 Wb']);
  assert.equal(parse('Emp: Renato RafaelZ\nTotal 9.00').name, 'Receipt');
  assert.equal(parse('8320-The Art Store\nTotal 9.00').name, 'The Art Store');
});

// A faded, creased receipt (2026-12-25), as macOS text recognition read the photo: no minus signs, "Lc" for "Loc:", "Emo" for "Emp:", and an item whose
// size and price are on its second line.
test('a faded Disney receipt: discounts without their minus, a price on the size line, misread labels', () => {
  const faded = parse('WALT DiENEpWorkl\nTHE MOST MAGICAL PLACE DN EARTH\nDiSNEP. +. VISA\nVsa The Offidal Way to Pay\nof Walt Dangy Wadd Reson\n2124 star Iraders\nFake Juena Vista: fL 3263)\nitale: 2026-12.25\n7T2A: 12:12:36\nTre\n02124000526122517114878šŚ\nLc 2124-Star Traders\nEmo: Alexande:N\n401060650158\nMVC127 SNTAMM POHD W\n3YL\n(64 20% AP Merch)\n(Returi Value: 55.90)\n461060655887\nND2026 HB WON DEPN\n(64 20% AP Mercb)\n(Return Value: 19 ¼ 99)\n69.99 1\n14.00\n24.99 T\n5.00\nSubtotal\nTax\n75.98\n4.94\nTotal:\n$ 80.92\nVTS ****\n*****1470\n1 80.92\nTotal Paid:\n80.92\nPrint\nGUEST CARK\n2026.12.25 17:12:36\nYou saved $19.00 today!');
  assert.deepEqual([faded.name, faded.date, faded.total], ['Star Traders', '2026-12-25', 80.92]);
  assert.deepEqual(faded.items.map(i => [i.name, i.amount]), [['Mvc127 Sntamm Pohd W', 69.99], ['20% AP Merch', -14], ['Nd2026 Hb Won Depn', 24.99], ['20% AP Mercb', -5]]);
  const inRows = minus => parse(`2124-Star Traders\nDate: 2026-12.25\nEmo: AlexanderM\n401060650158\nMVL127 SNTAMN\n3XL x1 69.99 T\n(64 20% AP Merch) ${minus}14.00\n(Return Value: 55.99)\n401060655887\nHD2026 WB x1 24.99 T\n(64 20% AP Merch) ${minus}5.00\n(Return Value: 19.99)\nSubtotal: 75.98\nTax 4.94\nTotal: $ 80.92`);
  for (const minus of ['', '-']) {
    assert.equal(inRows(minus).date, '2026-12-25');
    assert.deepEqual(inRows(minus).items.map(i => [i.name, i.amount]), [['Mvl127 Sntamn', 69.99], ['20% AP Merch', -19], ['Hd2026 Wb', 24.99]]);
  }
});

test('a product with a number and a dash is not the shop', () => {
  assert.equal(parse('EMPORIUM\nLego 1000-Piece Set 9.99\nTotal 9.99').name, 'Emporium');
});
