// Events & extras (step 10) for scripts/screenshot.js (dev-only). Runs at either layout: `extras` (desktop) and `extras@phone`, over PB_TRIP (Dec 22-26, 2 adults).
// The events come from a fixture the state installs itself (EVENTS), so the numbers do not depend on EVENTS_JSON: Mickey's party Dec 22 ($243.89 adult /
// $233.24 child), Jollywood Nights Dec 23 ($211.94 / $201.29) and a Dec 24 party with no price yet.
//   extras           the whole flow, as assertions (a failure fails the dump):
//                    - the Dec 22 event card offers "Add to budget" for $487.78 (2 x $243.89); nothing is saved yet;
//                    - Add: `extras` holds one event extra with that snapshot amount, the card says "In budget · $487.78" (and has no Add), focus moves to Remove,
//                      the cost bar's Extras item and total rose by $488, and the layout's own total, the budget column / rail all say the same;
//                    - a second add of the same event and date (setter call) adds nothing; the same event on another date would be a new extra;
//                    - the event's price changing in the data later leaves the saved amount and the card as they were;
//                    - Open on the card opens the Events & extras editor on its own item (phone Budget tab / desktop dialog) with the header amount = the cost bar,
//                      the event's card, and the other ticketed events on the trip dates as "not added" suggestions (the unpriced one without an Add button);
//                    - editing the amount (400) reaches the saved state, the card and every total; adding a suggestion snapshots its amount; a custom extra can be added,
//                      named, priced and dated, and removed; every total agrees after each step;
//                    - Remove on the card takes the event out (Add comes back, focus returns to it); adding it again takes the new price.
//   extras:card      the Dec 22 event card before adding;   extras:added  after adding it;
//   extras:editor    the editor with an event, a custom extra and a suggestion still to add
// Assertion state: a failure fails the dump (exit 1).

const { report } = require('./phone-common');
const { PB_TRIP } = require('./screenshot-phone-budget');

const PARTY = "Mickey's Very Merry Christmas Party";
const EVENTS = (partyAdult = 243.89) => ({
  '2026-12-22': [{ name: PARTY, park: 'Magic Kingdom', requiresTicket: true, priceAdult: partyAdult, priceChild: 233.24, priceNote: null }, { name: 'Festival of the Holidays', park: 'EPCOT', requiresTicket: false }],
  '2026-12-23': [{ name: 'Disney Jollywood Nights', park: 'Hollywood Studios', requiresTicket: true, priceAdult: 211.94, priceChild: 201.29, priceNote: null }],
  '2026-12-24': [{ name: 'Late Night Party', park: 'Animal Kingdom', requiresTicket: true, priceAdult: null, priceChild: null, priceNote: 'Price TBD' }],
});

const num = value => Number(String(value).replace(/[^0-9.]/g, ''));
const all = (...conditions) => conditions.every(Boolean);

// Serves `partyAdult` as the party's adult price and reloads the events (the app has loaded them once already), then redraws Plan from them.
async function setEvents(page, partyAdult) {
  await page.route('**/events-data.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ byDate: EVENTS(partyAdult) }) }));
  await page.evaluate(async () => {
    loadSpecialEvents();
    await specialEventsReady;
    if (lastPlannerData) renderPlanner(lastPlannerData);
  });
}

async function loadTrip(page, applyTripFixture) {
  await page.evaluate(() => { document.getElementById('trip-name-text').textContent = 'Christmas Week'; });
  await setEvents(page, 243.89);
  await applyTripFixture(page, { ...PB_TRIP, extras: [] });
  await page.waitForSelector('.dk-card, .ph-day', { state: 'attached' });
}

// The open Events & extras editor (null when it is not showing): its figures, fields and suggestions, and what has focus.
const readEditor = page => page.evaluate(() => {
  const phone = window.innerWidth < 1000;
  const hidden = phone && document.body.dataset.phoneTab !== 'budget'; // the phone editor stays in the DOM under the Plan tab
  const selector = phone ? '.phone-budget .pb-editor[data-screen="extras"]' : '.desk-budget:not([hidden]) .pb-editor[data-screen="extras"]';
  const editor = hidden ? null : document.querySelector(selector);
  if (!editor) return null;
  const text = sel => editor.querySelector(sel).textContent;
  const values = field => [...editor.querySelectorAll(`[data-field="${field}"]`)].map(i => i.value);
  const suggest = s => s.querySelector('[data-act="extra-suggest"]');
  return {
    amount: text('.pb-amount'), math: text('.pb-math'), names: values('extra-name'), amounts: values('extra-amount').map(Number),
    suggestions: [...editor.querySelectorAll('.pb-ev')].map(s => [s.querySelector('b').textContent, suggest(s) ? suggest(s).textContent : null]),
    focus: [document.activeElement.dataset.field, document.activeElement.dataset.id],
  };
});

// What the visible layout shows now: the saved extras, the event card's state, the cost bar and the layout's own totals, and the editor (when open).
async function read(page) {
  const s = await page.evaluate(() => {
    const phone = window.innerWidth < 1000;
    const text = (sel, from = document) => (from.querySelector(sel) ? from.querySelector(sel).textContent : null);
    const day = document.querySelector(phone ? '.ph-day[data-date="2026-12-22"]' : '.dk-day');
    const desk = !phone;
    const railOpen = desk && Boolean(document.querySelector('.desk-budget:not([hidden])'));
    return {
      phone, extras: JSON.parse(JSON.stringify(getAppState().extras)),
      card: { add: Boolean(day.querySelector('[data-act="extra-add"]')), addText: text('[data-act="extra-add"]', day), status: text('.ph-in-budget, .dk-in-budget', day), open: Boolean(day.querySelector('[data-act="extra-open"]')) },
      focus: [document.activeElement.dataset.act, document.activeElement.dataset.date],
      extrasCost: document.getElementById('cs-extras-val').textContent, total: document.getElementById('cs-total-val').textContent,
      own: phone ? text('.ps-total', document.querySelector('.phone-summary')) : text('.dk-total'),
      column: desk ? text('.dk-line[data-line="extras"] b') : null, railOpen, rail: desk ? text('[data-rail="total"]') : null, railExtras: desk ? text('[data-rail="amt-extras"]') : null,
    };
  });
  return { ...s, editor: await readEditor(page) };
}

// Every total view says one number: the cost bar, the layout's own total (phone summary / desktop column + rail) and the extras figures.
const agrees = s => all(s.own === s.total, s.phone || (s.column === s.extrasCost && (!s.railOpen || (s.rail === s.total && s.railExtras === s.extrasCost))), !s.editor || s.editor.amount === s.extrasCost);

const dayRoot = phone => (phone ? '.ph-day[data-date="2026-12-22"]' : '.dk-day');
const isPhone = page => page.evaluate(() => window.innerWidth < 1000);
const cardButton = async (page, act) => `${dayRoot(await isPhone(page))} [data-act="${act}"]`;

async function openEditor(page) {
  await page.click(await cardButton(page, 'extra-open'));
  await page.waitForSelector('.pb-editor[data-screen="extras"]');
}

async function closeEditor(page) {
  if (await isPhone(page)) await page.click('.phone-tab[data-tab="plan"]');
  else await page.click('.desk-budget .pb-x');
}

const editorField = (field, id) => `.pb-editor[data-screen="extras"] [data-field="${field}"][data-id="${id}"]`;

async function runScenario(page) {
  const s = { before: await read(page) };
  await page.click(await cardButton(page, 'extra-add'));
  s.added = await read(page);
  s.twice = await page.evaluate(() => {
    addEventExtra('2026-12-22', "Mickey's Very Merry Christmas Party");
    addExtra({ kind: 'event', name: "Mickey's Very Merry Christmas Party", date: '2026-12-22', amount: 1 });
    return getAppState().extras.length;
  });
  await setEvents(page, 300);
  s.repriced = await read(page);
  await openEditor(page);
  s.editor = await read(page);
  await page.fill(editorField('extra-amount', 1), '400');
  s.edited = await read(page);
  await page.click('[data-act="extra-suggest"][data-date="2026-12-23"]');
  s.suggested = await read(page);
  await page.click('[data-act="extra-add-custom"]');
  s.custom = await read(page);
  await page.fill(editorField('extra-name', 3), 'Souvenirs');
  await page.fill(editorField('extra-amount', 3), '75.5');
  await page.fill(editorField('extra-date', 3), '2026-12-24');
  s.customFilled = await read(page);
  await page.click('[data-act="extra-remove"][data-id="3"]');
  s.customRemoved = await read(page);
  await closeEditor(page);
  await page.click(await cardButton(page, 'extra-remove'));
  s.removed = await read(page);
  await page.click(await cardButton(page, 'extra-add'));
  s.readded = await read(page);
  return s;
}

const PARTY_EXTRA = { id: 1, kind: 'event', name: PARTY, date: '2026-12-22', amount: 487.78 };

function cardChecks({ before, added, twice, repriced }) {
  return [
    ['before: the card offers "Add to budget" for $487.78 (2 x $243.89) and nothing is saved', all(before.card.add, before.card.addText === 'Add to budget$487.78', !before.card.status, !before.extras.length, num(before.extrasCost) === 0)],
    ['Add: one event extra with the snapshot amount, name and date', JSON.stringify(added.extras) === JSON.stringify([PARTY_EXTRA])],
    ['the card says "In budget · $487.78", has Open and no Add, and focus moved to Remove', all(added.card.status === 'In budget · $487.78', added.card.open, !added.card.add, added.focus[0] === 'extra-remove', added.focus[1] === '2026-12-22')],
    ['the cost bar Extras item is $488 and the total rose by it; every total view agrees', all(num(added.extrasCost) === 488, num(added.total) - num(before.total) === 488, agrees(added))],
    ['a second add of the same event and date adds nothing', twice === 1],
    ['a later price change in the data leaves the saved amount, the card and the totals alone', all(repriced.extras[0].amount === 487.78, repriced.card.status === 'In budget · $487.78', repriced.total === added.total, agrees(repriced))],
  ];
}

function editorChecks({ repriced, editor, edited, suggested }) {
  return [
    ['Open shows the editor with the event\'s card (name, amount), the header amount = the cost bar, and the other ticketed events as suggestions', all(editor.editor, editor.editor.names[0] === PARTY, editor.editor.amounts[0] === 487.78, editor.editor.amount === editor.extrasCost, agrees(editor))],
    ['suggestions: Jollywood offers "Add $423.88" (2 x $211.94), the unpriced event has no button, the added event is not offered', JSON.stringify(editor.editor.suggestions) === JSON.stringify([['Disney Jollywood Nights', 'Add $423.88'], ['Late Night Party', null]])],
    ['the header math says "1 event"', editor.editor.math === '1 event'],
    ['typing an amount (400) is saved, shown on the card and in every total', all(edited.extras[0].amount === 400, edited.card.status === 'In budget · $400.00', num(edited.extrasCost) === 400, num(edited.total) - num(repriced.total) === -88, agrees(edited))],
    ['adding a suggestion snapshots its amount, drops it from the suggestions and focuses its amount field', all(suggested.extras.length === 2, suggested.extras[1].amount === 423.88, suggested.extras[1].name === 'Disney Jollywood Nights', suggested.editor.suggestions.length === 1, suggested.editor.focus[0] === 'extra-amount', suggested.editor.focus[1] === '2', num(suggested.extrasCost) === 824, agrees(suggested))],
  ];
}

function customChecks({ suggested, custom, customFilled, customRemoved, removed, readded }) {
  return [
    ['"Add your own extra" adds a blank custom extra and focuses its name', all(custom.extras.length === 3, custom.extras[2].kind === 'custom', custom.editor.focus[0] === 'extra-name', custom.editor.focus[1] === '3', agrees(custom))],
    ['name, amount (75.50) and date are saved and counted: $823.88 + $75.50 = $899.38 shows as $899', all(customFilled.extras[2].name === 'Souvenirs', customFilled.extras[2].amount === 75.5, customFilled.extras[2].date === '2026-12-24', num(customFilled.extrasCost) === 899, agrees(customFilled))],
    ['Remove takes the custom extra out again', all(customRemoved.extras.length === 2, num(customRemoved.extrasCost) === num(suggested.extrasCost), agrees(customRemoved))],
    ['Remove on the card takes the event out: Add is back (focused) and the total fell', all(removed.extras.length === 1, removed.card.add, !removed.card.status, removed.focus[0] === 'extra-add', num(removed.extrasCost) === 424, agrees(removed))],
    ['adding it again takes today\'s price: 2 x $300 = $600', all(readded.extras.length === 2, readded.extras[1].amount === 600, readded.card.status === 'In budget · $600.00', agrees(readded))],
  ];
}

function extrasStates({ applyTripFixture }) {
  const trip = async page => loadTrip(page, applyTripFixture);
  return {
    async extras(page) {
      await trip(page);
      const s = await runScenario(page);
      report(`events & extras (${s.before.phone ? 'phone' : 'desktop'})`, [...cardChecks(s), ...editorChecks(s), ...customChecks(s)]);
    },
    async 'extras:card'(page) {
      await trip(page);
    },
    async 'extras:added'(page) {
      await trip(page);
      await page.click(await cardButton(page, 'extra-add'));
    },
    async 'extras:editor'(page) {
      await trip(page);
      await page.click(await cardButton(page, 'extra-add'));
      await page.evaluate(() => { addExtra({ kind: 'custom', name: 'Souvenirs', date: '2026-12-24', amount: 75.5 }); });
      await openEditor(page);
    },
  };
}

module.exports = { extrasStates };
