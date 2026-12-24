/**
 * Reads a receipt's text (what Google Drive's OCR made of the photo, receipt-scan.js) into { name, date, total, sure }. Pure, Node-testable.
 * The text is untrusted: OCR misreads digits, drops lines and often returns the label column and the amount column one after the other,
 * so every result is only a suggestion that fills an editable card. See docs/dev/redesign.md ("Scan a receipt").
 */

// 12.34 / $1,234.56 (US), not a piece of a date (12.24.26) or of a negative amount.
const RC_AMOUNT = /(^|[^\d.,-])(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?![.,]?\d)/g;
const RC_TOTAL = /\b(total|amount due|balance due|amount paid)\b/i;
const RC_NOT_TOTAL = /\bsub[\s-]*total|\btotal\s+(tax|savings?|saved|discounts?|items?|qty|quantity|tips?|before)\b|\b(tax|savings?|discount|items?|tip|gratuity)\s+total\b|%/i;
const RC_SUBTOTAL = /\bsub[\s-]*total\b/i;
const RC_SUGGESTED = /\bsuggest(ed|ions?)?\b.*\b(tips?|gratuit(y|ies))\b|\b(tip|gratuity) (guide|suggestions?|calculat)/i;
const RC_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const RC_NOT_NAME = /walt disney world|guest (receipt|copy|check)|customer copy|receipt|welcome|thank|www\.|\.com|\b(tel|phone|date|time|server|cashier|table|check|order|store|reg|register|trans|total)\b\s*[:#]?/i;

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

// The amount for the bare label at `index` when OCR put it on a later line: "Total / 48.21", or the label column as one run of lines and the
// amounts as the next ("Subtotal / Tax / Total / 45.00 / 3.21 / 48.21"). null unless there is exactly one amount per label.
function rcColumnAmount(lines, index) {
  const next = lines.findIndex((l, i) => i > index && rcAmounts(l).length > 0);
  if (next < 0) return null;
  const amounts = rcAmountRun(lines, next);
  const before = lines.slice(0, index).reduce((at, l, i) => (rcAmounts(l).length ? i + 1 : at), 0); // where this run of bare lines starts
  const subtotal = lines.findIndex((l, i) => i >= before && i < index && RC_SUBTOTAL.test(l));
  const first = subtotal < 0 ? index : subtotal;
  return amounts.length === next - first ? amounts[index - first] : null;
}

// Three amounts in a row where the first two make the third (subtotal + tax = total): the last such sum, else null.
function rcSummedAmount(lines) {
  const all = lines.flatMap(rcAmounts);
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

// { total (dollars, or null), sure }. The largest total wins: with a tip written in, the receipt has a total before it and one after.
function rcTotal(lines) {
  const labelled = lines.flatMap((line, i) => (rcIsTotal(line) ? [rcAmounts(line).at(-1) ?? rcColumnAmount(lines, i)] : [])).filter(Boolean);
  if (labelled.length) return { total: Math.max(...labelled) / 100, sure: true };
  const guess = rcSummedAmount(lines) || rcSubtotalPlusTax(lines);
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

// The first date on the receipt: 12/24/2026, 12-24-26, 2026-12-24 or Dec 24, 2026 (US order).
function rcDate(lines, today) {
  const text = lines.join('\n');
  const found = [
    ...[...text.matchAll(/\b(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})\b/g)].map(m => [m.index, m[4], m[1], m[3]]),
    ...[...text.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)].map(m => [m.index, m[1], m[2], m[3]]),
    ...[...text.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2}),? (20\d{2})\b/gi)]
      .map(m => [m.index, m[3], RC_MONTHS.indexOf(m[1].toLowerCase()) + 1, m[2]]),
  ].sort((a, b) => a[0] - b[0]);
  return found.map(([, y, m, d]) => rcIso(y, m, d, today)).find(Boolean) || '';
}

// The shop: the first of the top lines that is a name, not an address, a phone number, a price or a heading. All capitals become Title Case.
function rcName(lines) {
  const name = lines.slice(0, 8).find(l => (l.match(/[a-z]/gi) || []).length >= 3 && !/^\d/.test(l) && !/\d{4}/.test(l) && !rcAmounts(l).length && !RC_NOT_NAME.test(l));
  if (!name) return 'Receipt';
  return name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s&/-])([a-z])/g, (_, before, c) => before + c.toUpperCase()) : name;
}

/** text: the OCR text; today: 'YYYY-MM-DD'. Returns { name, date ('' when not found), total (null when not found), sure }, or null for no text. */
function parseReceipt(text, today) {
  const lines = rcLines(text);
  if (!lines.some(l => /[a-z\d]/i.test(l))) return null;
  return { name: rcName(lines), date: rcDate(lines, today), ...rcTotal(lines) };
}

/** What the scan says once the card is added ("You spent $48.21 at Emporium…"). */
function receiptMessage(receipt) {
  if (receipt.total === null) return 'I couldn\'t find the total. I added a card to your extras: type the amount there.';
  const amount = `$${receipt.total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const where = receipt.name === 'Receipt' ? '' : ` at ${receipt.name}`;
  return receipt.sure ? `You spent ${amount}${where}. Added to your extras; check it against the receipt.`
    : `It looks like ${amount}${where}, but the total was hard to read. Added to your extras; please check it.`;
}

if (typeof module !== 'undefined') module.exports = { parseReceipt, receiptMessage };
