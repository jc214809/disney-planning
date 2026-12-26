/**
 * Reads a receipt's text (what Google Drive's OCR made of the photo, receipt-scan.js) into { name, date, total, sure, items }. Pure, Node-testable.
 * The text is untrusted: OCR misreads digits, drops lines and often returns the label column and the amount column one after the other,
 * so every result is only a suggestion that fills an editable card. See docs/dev/redesign.md ("Scan a receipt").
 */

// 12.34 / $1,234.56 (US), not a piece of a date (12.24.26) or of a negative amount.
const RC_AMOUNT = /(^|[^\d.,-])(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?![.,]?\d)/g;
const RC_TOTAL = /\b(total|amount due|balance due|amount paid)\b/i;
const RC_NOT_TOTAL = /\bsub[\s-]*total|\btotal\s+(tax|savings?|saved|discounts?|items?|qty|quantity|tips?|before)\b|\b(tax|savings?|discount|items?|tip|gratuity)\s+total\b|%/i;
const RC_SUBTOTAL = /\bsub[\s-]*total/i; // no word end: "Subtotala1" is a real reading
const RC_MONEY_LABEL = /\b(sub[\s-]*total|total|tax|tips?|gratuity|discount|amount|balance)\b/i; // a bare line that has its own amount in the other column
const RC_SUGGESTED = /\bsuggest(ed|ions?)?\b.*\b(tips?|gratuit(y|ies))\b|\b(tip|gratuity) (guide|suggestions?|calculat)/i;
const RC_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const RC_NOT_NAME = /^(emp|trn|loc|print)\b|walt disney world|most magical place|^disney ?parks?$|official way|guest (receipt|copy|check)|customer copy|receipt|welcome|thank|www\.|\.com|\b(tel|phone|date|time|server|cashier|table|check|order|store|reg|register|trans|total|cash|change|visa|mastercard|amex|discover)\b\s*[:#]?/i;

// Every amount on a line, in cents (whole numbers, so sums compare exactly).
const rcAmounts = line => [...line.matchAll(RC_AMOUNT)].map(m => Number(m[2].replaceAll(',', '')) * 100 + Number(m[3]));
const rcIsAmountOnly = line => rcAmounts(line).length > 0 && !/[a-z]/i.test(line);
const rcIsTotal = line => RC_TOTAL.test(line) && !RC_NOT_TOTAL.test(line);

// The lines that count: everything before a printed "Suggested gratuity" block, whose lines carry totals nobody paid.
function rcLines(text) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.replace(/[\s\uFEFF]+/g, ' ').trim()).filter(Boolean);
  const cut = lines.findIndex(l => RC_SUGGESTED.test(l));
  return cut < 0 ? lines : lines.slice(0, cut);
}

// The amounts of the amount-only lines that start at `from`, one per line.
function rcAmountRun(lines, from) {
  const stop = lines.findIndex((l, i) => i >= from && !rcIsAmountOnly(l));
  return lines.slice(from, stop < 0 ? lines.length : stop).map(l => rcAmounts(l).at(-1));
}

// The amount for the bare label at `index` when OCR put it on a later line: "Total / 48.21", or a run of labels and then their amounts
// ("Tip / Total / 40.00 / 248.74"). null unless there is exactly one amount per label and nothing else in between: one line too many
// ("Customer copy") would pair every label with its neighbour's amount.
function rcColumnAmount(lines, index) {
  const isLabel = l => RC_MONEY_LABEL.test(l) && !rcAmounts(l).length;
  const next = lines.findIndex((l, i) => i > index && !isLabel(l));
  if (next < 0) return null;
  let first = index;
  while (first > 0 && isLabel(lines[first - 1])) first--;
  const amounts = rcAmountRun(lines, next);
  return amounts.length === next - first ? amounts[index - first] : null;
}

// Three amounts in a row where the first two make the third (subtotal + tax = total): the last such sum, else null.
function rcSummedAmount(lines) {
  const all = lines.filter(l => !/%.*\b(tip|total)|\b(tip|gratuity)\b.*%/i.test(l)).flatMap(rcAmounts); // not "20% tip = 9.64 total = 57.85"
  let found = null;
  for (let i = 2; i < all.length; i++) if (all[i - 1] > 0 && all[i - 2] > 0 && all[i - 2] + all[i - 1] === all[i]) found = all[i];
  return found;
}

// No total was printed or read: subtotal + tax, when both lines have their amount.
function rcSubtotalPlusTax(lines) {
  const at = pattern => lines.filter(l => pattern.test(l) && !l.includes('%')).map(l => rcAmounts(l).at(-1)).find(Boolean);
  const subtotal = at(RC_SUBTOTAL);
  const tax = at(/\btax\b/i);
  return subtotal && tax ? subtotal + tax : null;
}

// A total was printed but not paired: the largest amount, when it is there twice (the total, then the card payment). Else null.
function rcRepeatedLargest(lines) {
  const all = lines.flatMap(rcAmounts);
  const largest = Math.max(0, ...all);
  return all.filter(a => a === largest).length > 1 ? largest : null;
}

// Paid in cash: total, cash, change in a row, where total + change = cash. Else null.
function rcCashTotal(lines) {
  if (!lines.some(l => /\bchange\b/i.test(l))) return null;
  const all = lines.flatMap(rcAmounts);
  return all.find((a, i) => a > 0 && all[i + 2] > 0 && a + all[i + 2] === all[i + 1]) ?? null;
}

// The total worked out from the amounts alone, when no total line has a usable one. Else null.
const rcGuess = (lines, summed, hasTotalLine) => summed || rcSubtotalPlusTax(lines) || rcCashTotal(lines) || (hasTotalLine ? rcRepeatedLargest(lines) : null);

// { total (dollars, or null), sure }. The largest total wins: with a tip added, the receipt has a total before it and one after. Not sure when
// a total line's amount could not be read (a handwritten one may be the real total), when the amounts add up to more than the total read, or
// when there are two subtotals (two receipts in one photo).
function rcTotal(lines) {
  const totals = lines.flatMap((line, i) => (rcIsTotal(line) ? [rcAmounts(line).at(-1) ?? rcColumnAmount(lines, i)] : []));
  const read = Math.max(0, ...totals);
  const summed = rcSummedAmount(lines);
  if (read >= (summed || 1)) return { total: read / 100, sure: !totals.includes(null) && lines.filter(l => RC_SUBTOTAL.test(l)).length < 2 };
  const guess = rcGuess(lines, summed, totals.length > 0);
  return { total: guess ? guess / 100 : null, sure: false };
}

// 'YYYY-MM-DD' for a real calendar day no later than `today` (a later one is a misread), else ''.
function rcIso(year, month, day, today) {
  const y = Number(year) < 100 ? 2000 + Number(year) : Number(year);
  const date = new Date(Date.UTC(y, Number(month) - 1, Number(day)));
  if (date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return '';
  const iso = date.toISOString().slice(0, 10);
  return y >= 2000 && iso <= today ? iso : '';
}

// Date patterns, tried in this order: with a year first, then without one. Spaces may be missing or stray ("12 /24/ 26", "Dec24'26",
// "12/24/2606:12PM"). A year or day may run into a time, but is never part of one ("Dec 24 06:12" has no year). No lookbehind: older iPhones
// would refuse the whole file.
const RC_MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])';
const RC_BEFORE_MONTH = '(?:^|[^a-z]|sun|mon|tue|wed|thu|fri|sat)';
const RC_ENDS = '(?=\\d{1,2}:\\d{2}|:(?!\\d)|[^\\d:]|$)';
const RC_YEAR = `(20\\d{2}|\\d{2})${RC_ENDS}`;
const RC_DAY = '(\\d{2}|\\d)(?=\\d{2}:|\\D|$)';
const RC_NTH = '(?:st|nd|rd|th)?';
const RC_GAP = '[ ,.\'’‘`´"/-]*'; // between the parts of a date with a month name
const RC_NO_YEAR = `(?!${RC_GAP}\\d{2,4}(?![\\d:]))`; // "Dec 24, 2028" has a year (a misread one), so it is not "Dec 24"
const rcDatePattern = (source, order) => ({ re: new RegExp(source, 'gim'), order });
const RC_DATES = [
  rcDatePattern(`(?:^|\\D)(20\\d{2}) ?([/.-]) ?(\\d{1,2}) ?[/.-] ?(\\d{2}|\\d)${RC_ENDS}`, { y: 1, m: 3, d: 4 }),
  rcDatePattern(`(?:^|\\D)(\\d{1,2}) ?([/.-]) ?(\\d{1,2}) ?\\2 ?${RC_YEAR}`, { m: 1, d: 3, y: 4 }),
  rcDatePattern(`${RC_BEFORE_MONTH}${RC_MONTH}${RC_GAP}(\\d{1,2})${RC_NTH}${RC_GAP}(20\\d{2})${RC_ENDS}`, { m: 1, d: 2, y: 3 }),
  rcDatePattern(`${RC_BEFORE_MONTH}${RC_MONTH}${RC_GAP}(\\d{1,2})${RC_NTH} ?[,'’‘\`´"/-] ?(\\d{2})${RC_ENDS}`, { m: 1, d: 2, y: 3 }),
  rcDatePattern(`${RC_BEFORE_MONTH}${RC_MONTH}${RC_GAP}(\\d{1,2})${RC_NTH} (\\d{2})(?= ?\\d{1,2}:\\d{2}| ?$)`, { m: 1, d: 2, y: 3 }), // the ' was not read
  rcDatePattern(`(?:^|\\D)(\\d{1,2})${RC_NTH}${RC_GAP}${RC_MONTH}${RC_GAP}${RC_YEAR}`, { d: 1, m: 2, y: 3 }),
];
const RC_DATES_NO_YEAR = [
  rcDatePattern(`(?:^|[^\\d/.-])(\\d{1,2}) ?/ ?${RC_DAY}(?! ?[/.-] ?\\d{2}(?!:))`, { m: 1, d: 2 }),
  rcDatePattern(`${RC_BEFORE_MONTH}${RC_MONTH}${RC_GAP}${RC_DAY}${RC_NTH}${RC_NO_YEAR}`, { m: 1, d: 2 }),
  rcDatePattern(`(?:^|\\D)(\\d{1,2})${RC_NTH}${RC_GAP}${RC_MONTH}${RC_NO_YEAR}`, { d: 1, m: 2 }),
];
const RC_TIME = /\d{1,2} ?: ?\d{2}/;
const RC_MAX_AGE_DAYS = 183; // a date without a year is only believed this far back

const rcMonthNumber = m => (/\d/.test(m) ? Number(m) : RC_MONTHS.indexOf(m.slice(0, 3).toLowerCase()) + 1);

// A line where a date without a year is a date, not a fraction or a card's expiry ("1/2 Chicken", "EXP 12/24"): it also has a time, "date" or a
// weekday, or nothing else.
const rcIsDateLine = l => !/\b(exp|valid|thru)/i.test(l)
  && (RC_TIME.test(l) || /\bdate|\b(sun|mon|tue|wed|thu|fri|sat)/i.test(l) || /^(\d{1,2} ?\/ ?\d{1,2}|[a-z]{3,9}[ .-]*\d{1,2}|\d{1,2}[ .-]*[a-z]{3,9})$/i.test(l));

// The last time that day came round, as 'YYYY-MM-DD'; '' when that is over half a year ago.
function rcIsoNoYear(month, day, today) {
  const year = Number(today.slice(0, 4));
  const iso = rcIso(year, month, day, today) || rcIso(year - 1, month, day, today);
  return iso && Date.parse(today) - Date.parse(iso) <= RC_MAX_AGE_DAYS * 86400000 ? iso : '';
}

// The date on the receipt (US order) as 'YYYY-MM-DD', or ''.
function rcDate(lines, today) {
  const read = (patterns, text, toIso) => {
    for (const { re, order } of patterns) {
      const iso = [...text.matchAll(re)].map(m => toIso(m[order.y], rcMonthNumber(m[order.m]), m[order.d])).find(Boolean);
      if (iso) return iso;
    }
    return '';
  };
  return read(RC_DATES, lines.join('\n'), (y, m, d) => rcIso(y, m, d, today))
    || read(RC_DATES_NO_YEAR, lines.filter(rcIsDateLine).join('\n'), (_, m, d) => rcIsoNoYear(m, d, today));
}

const rcIsName = l => (l.match(/[a-z]/gi) || []).length >= 3 && !/^\d/.test(l) && !/\d{4}/.test(l) && !rcAmounts(l).length && !RC_TIME.test(l) && !RC_NOT_NAME.test(l);

// OCR can return the whole label column before the heading ("Hot Dog / Total / Cash / CASEY'S CORNER / 12/24/2026 / 12.49"): the lines between
// the last label and the date are the heading then. [] for a receipt in normal order.
function rcLateHeading(lines, today) {
  const dateAt = lines.findIndex(l => rcDate([l], today));
  const head = lines.slice(0, Math.max(0, dateAt));
  if (head.some(l => rcAmounts(l).length)) return [];
  const lastLabel = head.reduce((at, l, i) => (RC_MONEY_LABEL.test(l) ? i : at), -1);
  return lastLabel < 0 ? [] : head.slice(lastLabel + 1);
}

// The shop's line: the first of the top lines that is a name, not an address, a phone number, a price, a date or a heading. undefined when none is.
// A store line: "8320-Sport Goofy Gifts and Sundries", "Loc: 8320-Sport Goofy Gifts and Sundries". rcNoStoreNumber leaves the name.
// "Loc" is also read as "Lc" or "luc", without its colon: then only with the number and the dash.
const RC_STORE = /^(?:loc ?: ?(?:(\d{3,5}) ?[-–—]? ?)?|(?:[l1i|][a-z0]{0,2} ?[:.;]? ?)?(\d{3,5}) ?[-–—] ?)(?=[a-z])/i;
const rcNoStoreNumber = l => l.replace(RC_STORE, '');
const rcStoreNumber = l => { const m = l.match(RC_STORE); return m?.[1] || m?.[2] || ''; };
const rcIsStoreLine = l => RC_STORE.test(l) && rcLetters(l) >= 3 && !rcAmounts(l).length;

// A store line wins: the logos above it are read as anything ("VAlr DiENEp Worl"). A numbered one counts near the top only (lower down it can be
// an item with its stock number); "Loc:" counts anywhere, because OCR can put the heading's lines in any order.
function rcNameLine(lines, today) {
  const top = lines.slice(0, 12);
  return top.find(rcIsStoreLine) || lines.find(l => /^loc ?:/i.test(l) && rcIsStoreLine(l))
    || [...rcLateHeading(lines, today), ...top].find(l => rcIsName(l) && !rcDate([l], today));
}

// All capitals become Title Case.
function rcTidyName(name) {
  return name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s&/-])([a-z])/g, (_, before, c) => before + c.toUpperCase()) : name;
}

// ── The items ─────────────────────────────────────────────────────────────────
// The same rules for every shop: the lines between the heading and the first subtotal / tax / total / payment line are the items.
const RC_SIGNED = /(^|[^\d.,-])(-|\()?\$?(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?![.,]?\d)([-)])?/g; // as RC_AMOUNT, with -2.35, (2.35) and 2.35-
const RC_PAYMENT = /^(tips?|gratuity|amount|balance|cash|change|visa|vis|master ?card|amex|american express|discover|gift card|payment|tender)\b/i;
const RC_NOT_ITEM = new RegExp([
  '\\btotal\\b', 'walt disney world', 'most magical place', '^disney ?parks?$', 'official way', '\\bretu\\w* ?val', 'you saved', 'guest (receipt|copy|check)', '(customer|merchant) copy', '\\breceipt\\b', '^welcome', '^thank', 'www\\.', '\\.com\\b', 'dining plan',
  '^(dine|eat)[ -]?in$', '^(take|carry)[ -]?out$', '^to[ -]?go$', '^mobile order', '^(server|cashier|cast member)\\b',
  '^(tel|phone|date|time|trn|loc|emp|print|table|tbl|check|chk|order|store|reg|register|trans|transaction|guests?|gst|covers|party|terminal|till|host|ref|auth|invoice|card|item count)\\b[^a-z]*[\\d:#]',
  '\\d{3}[ .)-]+\\d{4}\\b', '\\b[a-z]{2} \\d{5}\\b', '^\\d+ .*\\b(st|street|ave|avenue|blvd|dr|drive|rd|road|ln|lane|hwy|pkwy)\\.?$',
].join('|'), 'i');
const RC_DISCOUNT = /\b(discount|coupon|promo|savings?|saved|off)\b|\d%/i;
const RC_UNIT_LINE = /^(\d{1,2}) ?[@x] ?\$?\d/i; // "2 @ 34.99 69.98", under or over the item's name

const rcLetters = text => (text.match(/[a-z]/gi) || []).length;
const rcSigned = line => [...line.matchAll(RC_SIGNED)].map(m => (m[2] || m[5] === '-' ? -1 : 1) * (Number(m[3].replaceAll(',', '')) * 100 + Number(m[4])));
const rcIsUnitLine = line => RC_UNIT_LINE.test(line) && rcLetters(line) < 3;
const RC_SIZE = /^\d{0,2}x{0,4}[sml]$/i; // "3XL", the end of a long name, on its own line with the price
// A price with no name ("34.99", "34.99 T", "3XL x1 69.99 T"); not "19.99)", the end of a note like "(Return Value: 19.99)".
const rcIsLoosePrice = line => rcSigned(line).length > 0 && !rcItemRow(line).length && !rcIsUnitLine(line) && !/^[^(]*\)$/.test(line);

// "2 Fountain Drink", "2x Mug", "Mug x2", "Mug 2 @" -> { name, qty }. "12 oz Coke" is a size, not 12 of them.
function rcNameAndQty(text) {
  const bare = text.replace(/\b\d{5,}\b/g, ' ').replace(/^\(\d+ (?=\d+%)/, '').replace(/[$*]+|^\(|\)$/g, ' ').replace(/\s+/g, ' ').trim(); // no stock numbers or discount codes
  const lead = bare.match(/^(\d{1,2}) ?[x@]? +(?!(?:oz|in|inch|pc|pcs|pk|ct|pack|piece)\b)(?=[a-z])/i) || bare.match(/^(\d{1,2})[x@] ?(?=[a-z])/i);
  const rest = lead ? bare.slice(lead[0].length) : bare;
  const tail = rest.match(/ (?:x ?(\d{1,2})|(\d{1,2}) ?@)$/i);
  const name = rcTidyName((tail ? rest.slice(0, tail.index) : rest).replace(/^[\s.,:;-]+|[\s.,:;-]+$/g, ''));
  return { name, qty: Number(lead?.[1] || tail?.[1] || tail?.[2]) || 1 };
}

// One item line -> [{ name, qty, amount (cents, undefined when the line has none) }], or [] when there is no name in it.
function rcItemRow(line) {
  const amounts = rcSigned(line);
  const before = line.slice(0, amounts.length ? line.search(new RegExp(RC_SIGNED.source)) : line.length);
  const row = rcNameAndQty(rcLetters(before) >= 3 ? before : line.replace(RC_SIGNED, ' '));
  if (rcLetters(row.name) < 3 || RC_SIZE.test(row.name)) return [];
  const onlyUnitPrice = amounts.length === 1 && /@ ?\$?$/.test(before);
  return [{ ...row, amount: onlyUnitPrice ? undefined : amounts.at(-1) }];
}

// "2 @ 34.99 69.98" under an item gives that item its quantity, and its price when it has none yet.
function rcAddUnitLine(row, line) {
  const amounts = rcSigned(line);
  row.qty = Number(line.match(RC_UNIT_LINE)[1]) || 1;
  if (amounts.length > 1) row.amount ??= amounts.at(-1);
}

const rcIsHeadingLine = (line, today) => RC_NOT_ITEM.test(line) || RC_TIME.test(line) || Boolean(rcDate([line], today));

function rcItemRows(lines, today) {
  const rows = [];
  for (const line of lines) {
    if (rcIsUnitLine(line) && rows.length) rcAddUnitLine(rows.at(-1), line);
    else if (!rcIsHeadingLine(line, today)) rows.push(...rcItemRow(line));
  }
  return rows;
}

// Where the items are: [start, end). The heading ends at the shop's name or the last date / server / address line before the first price.
function rcItemRange(lines, today) {
  const label = lines.findIndex(l => RC_SUBTOTAL.test(l) || /\btax\b/i.test(l) || rcIsTotal(l));
  const last = label < 0 ? lines.findIndex(l => RC_PAYMENT.test(l)) : label; // only then: Disney prints "Visa - The Official Way to Pay" at the top
  const end = last < 0 ? lines.length : last;
  const priced = lines.findIndex(l => rcSigned(l).length > 0);
  const head = lines.slice(0, priced < 0 ? end : Math.min(priced, end));
  const meta = head.reduce((at, l, i) => (rcIsHeadingLine(l, today) ? i : at), -1);
  return [Math.max(head.indexOf(rcNameLine(lines, today)), meta) + 1, end];
}

// What the items must add up to, in cents: the printed subtotal; else, with `next` the amounts that follow the items', the first of "subtotal, tax,
// total" where the first two make the third; else the total, on a receipt with no subtotal or tax at all. null when there is nothing to check against.
function rcItemsSubtotal(lines, next, total) {
  const at = lines.findIndex(l => RC_SUBTOTAL.test(l));
  const printed = at < 0 ? null : rcAmounts(lines[at]).at(-1) ?? rcColumnAmount(lines, at);
  if (printed) return printed;
  const [subtotal, tax, sum] = next;
  if (subtotal > 0 && tax > 0 && subtotal + tax === sum) return subtotal;
  return total === null || lines.some(l => RC_SUBTOTAL.test(l) || /\btax\b/i.test(l)) ? null : Math.round(total * 100);
}

// A faded "-14.00" is read as 14.00: the same rows with every discount taken off.
const rcMinusDiscounts = rows => rows.map(r => (RC_DISCOUNT.test(r.name) ? { ...r, amount: -Math.abs(r.amount) } : r));

// The rows with their prices (cents), or null unless they add up to the subtotal. First the rows with a price on their own line (the others are
// notes, like "no ice"); then the rows without one take the loose prices in order (OCR read the names and the prices as two columns).
function rcPricedRows(rows, loose, lines, total) {
  const queue = [...loose];
  const own = rows.filter(r => r.amount !== undefined);
  const paired = rows.map(r => (r.amount === undefined ? { ...r, amount: queue.shift() } : r));
  const addsUp = (list, next) => list.length > 0 && list.reduce((sum, r) => sum + r.amount, 0) === rcItemsSubtotal(lines, next, total);
  const tries = [[own, loose], [paired, queue], [rcMinusDiscounts(own), loose], [rcMinusDiscounts(paired), queue]];
  return tries.find(([list, next]) => addsUp(list, next))?.[0] ?? null;
}

// The same name twice is one row: quantities and prices added together.
function rcCombine(rows) {
  const byName = new Map();
  for (const row of rows) {
    const key = row.name.toLowerCase();
    const same = byName.get(key);
    byName.set(key, same ? { ...same, qty: same.qty + row.qty, amount: same.amount + row.amount } : row);
  }
  return [...byName.values()];
}

// [{ name, qty, amount (dollars) }], a discount as a negative amount; without prices ({ name, qty }, no discounts) when they don't add up to the
// subtotal. [] for two receipts in one photo.
function rcItems(lines, today, total) {
  if (lines.filter(l => RC_SUBTOTAL.test(l)).length > 1) return [];
  const store = rcStoreNumber(rcNameLine(lines, today) || '');
  const [afterHeading, end] = rcItemRange(lines, today);
  // A numbered store prints a 12-digit stock number above each item: nothing before the first one is an item ("Emo: AlexanderM").
  const stock = store ? lines.findIndex(l => /^\d{12}$/.test(l)) : -1;
  const start = stock < end ? Math.max(afterHeading, stock) : afterHeading;
  const rows = rcItemRows(lines.slice(start, end).filter(l => !store || rcStoreNumber(l) !== store), today); // not the shop's own line
  const loose = lines.slice(start).filter(rcIsLoosePrice).map(l => rcSigned(l).at(-1));
  const priced = rcPricedRows(rows, loose, lines, total);
  if (priced) return rcCombine(priced).map(r => ({ ...r, amount: r.amount / 100 }));
  return rcCombine(rows.filter(r => !RC_DISCOUNT.test(r.name))).map(({ name, qty }) => ({ name, qty }));
}

/** text: the OCR text; today: 'YYYY-MM-DD'. Returns { name, date ('' when not found), total (null when not found), sure, items (rcItems) }, or null for no text. */
function parseReceipt(text, today) {
  const lines = rcLines(text);
  if (!lines.some(l => /[a-z\d]/i.test(l))) return null;
  const name = rcNameLine(lines, today);
  const { total, sure } = rcTotal(lines);
  return { name: name ? rcTidyName(rcNoStoreNumber(name).replace(/[\s.,:;]+$/, '')) : 'Receipt', date: rcDate(lines, today), total, sure, items: rcItems(lines, today, total) };
}

/** What the scan says once the card is added ("You spent $48.21 at Emporium…"). */
function receiptMessage(receipt) {
  const noDate = receipt.date ? '' : ' I couldn\'t find the date: add it on the card.';
  if (receipt.total === null) return `I couldn't find the total. I added a card to your extras: type the amount there.${noDate}`;
  const amount = `$${receipt.total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const where = receipt.name === 'Receipt' ? '' : ` at ${receipt.name}`;
  const spent = receipt.sure ? `You spent ${amount}${where}. Added to your extras; check it against the receipt.`
    : `It looks like ${amount}${where}, but the total was hard to read. Added to your extras; please check it.`;
  return spent + noDate;
}

if (typeof module !== 'undefined') module.exports = { parseReceipt, receiptMessage };
