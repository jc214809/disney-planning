// Character dining states for scripts/screenshot.js (dev-only). Run at either layout: `characters` (desktop) and `characters@phone`, over PB_TRIP
// (Dec 22-26, 2 adults) with an Annual Pass, a Standard dining plan and four dinners: Hollywood & Vine (every face a costume match), Story Book Dining
// paid with one table credit (Disney takes 2 there), 1900 Park Fare, and 'Ohana (characters at breakfast only).
//   characters         assertions (a failure fails the dump):
//                      - three reservations get the compact face row (faces, the names on one line, about 40px), 'Ohana dinner gets "No characters at
//                        dinner. Characters are at breakfast only." instead; Hollywood & Vine's names are its lineup's, every ring a costume match;
//                      - the row opens and closes from the keyboard (Enter / Space on the <summary>): the lineup panel with one face per character,
//                        a caption per known costume, and the not-guaranteed note; its images load;
//                      - the Annual Pass icon on the Hollywood & Vine card (the trip has an Annual Pass), its note naming the 10%; Story Book's card warns "Disney takes 2 credits each
//                        at dinner", and ticking its 2-credit box clears the warning;
//                      - the add-a-meal search: 'Ohana's result has the faces (named for assistive tech) and "breakfast only" plus the AP icon;
//                        Ravello says "Not on plan"; Story Book "2 credits".
//                      Ends with Hollywood & Vine's lineup open (the screenshot).
//   characters:search  the add-a-meal search with the Character dining chip on: every character restaurant with its faces
// Assertion state: a failure fails the dump (exit 1).

const { report } = require('./phone-common');
const { PB_TRIP } = require('./screenshot-phone-budget');
const { loadTrip, goTo, isPhone } = require('./screenshot-dining-plan');

const HV = 'hollywood-vine';
const res = (id, restaurantId, name, date, costPerPerson, more = {}) => ({ id, restaurantId, _nameInput: name, date, meal: 'Dinner', adults: 2, children: 0, costPerPerson, childCostPerPerson: 0, ...more });
const CHAR_TRIP = {
  ...PB_TRIP, annualPass: true, diningPlan: { type: 'standard', adults: 2, children: 0, nights: 4, adultPerNight: 60, childPerNight: 0 },
  dining: [
    res(11, HV, 'Hollywood & Vine', '2026-12-22T19:00', 64),
    res(12, 'story-book-dining', 'Story Book Dining at Artist Point with Snow White', '2026-12-23T18:00', 72, { credit: 'table' }),
    ...PB_TRIP.dining,
    res(13, '1d659f1e-9aa9-45ff-8aa9-a75bd55a7c49', "'Ohana", '2026-12-26T18:00', 69),
  ],
};

const all = (...conditions) => conditions.every(Boolean);
const EDITOR = '.pb-editor[data-screen="dining"]';

// The open Dining editor's cards: each one's name, faces row (names, ring classes, row height), "no characters" line and badges.
const readCards = page => page.evaluate((sel) => [...document.querySelectorAll(`${sel} .pb-res, ${sel} .db-res`)].map(card => {
  const summary = card.querySelector('.cd-row summary');
  const names = card.querySelector('.cd-names');
  return {
    name: card.querySelector('.pb-res-name b, .db-res-name').firstChild.textContent, names: names?.textContent ?? null, oneLine: names ? names.clientHeight < 24 : null,
    rowHeight: summary ? Math.round(summary.getBoundingClientRect().height) : null, rings: [...card.querySelectorAll('.cd-mini .cd-img')].map(i => i.classList.contains('is-match')),
    ap: [...card.querySelectorAll('.pb-ap summary')].map(x => ({ label: x.getAttribute('aria-label'), note: x.querySelector('.pb-ap-note').textContent })),
    none: card.querySelector('.cd-none')?.textContent ?? null, badges: [...card.querySelectorAll('.pb-badge')].map(b => `${b.classList.contains('is-warn') ? '!' : ''}${b.textContent}`),
  };
}), EDITOR);

// A restaurant's lineup from the loaded dining data: the names, and how many characters have a costume caption (unverified costumes stay blank).
const lineup = (page, id) => page.evaluate((x) => {
  const chars = diningData.find(d => d.id === x).characterDining.characters;
  return { names: chars.map(c => c.name).join(', '), captions: chars.filter(c => c.costume).length };
}, id);

// Enter on the first face row opens it (panel, faces, captions, note, images loaded), Space closes it, Enter opens it again.
async function keyboard(page) {
  const summary = `${EDITOR} .cd-row summary`;
  await page.focus(summary);
  await page.keyboard.press('Enter');
  await page.waitForFunction(sel => [...document.querySelectorAll(`${sel} .cd-row[open] .cd-face img`)].every(i => i.complete && i.naturalWidth > 0), EDITOR, { timeout: 5000 }).catch(() => {});
  const open = await page.evaluate((sel) => {
    const d = document.querySelector(`${sel} .cd-row`);
    return {
      open: d.open, faces: d.querySelectorAll('.cd-face').length, captions: d.querySelectorAll('.cd-face small').length, lead: d.querySelector('.cd-lead').textContent,
      note: d.querySelector('.cd-note').textContent, loaded: [...d.querySelectorAll('.cd-img')].every(i => i.tagName !== 'IMG' || (i.complete && i.naturalWidth > 0)),
      focus: document.activeElement.tagName,
    };
  }, EDITOR);
  await page.keyboard.press('Space');
  const closed = await page.evaluate(sel => !document.querySelector(`${sel} .cd-row`).open, EDITOR);
  await page.keyboard.press('Enter');
  return { ...open, closed };
}

// Ticks Story Book's 2-credit box (phone: its edit screen, then Back; desktop: inline) and reads the cards again.
async function tickTwoCredits(page) {
  if (await isPhone(page)) {
    await page.click('[data-act="dining-edit"][data-id="12"]');
    await page.check('[data-field="res-two"][data-id="12"]');
    await page.click('.pb-back');
    await page.waitForSelector(EDITOR);
  } else await page.check('[data-field="res-two"][data-id="12"]');
  return readCards(page);
}

// The add-a-meal results for a query: each result's name, faces label, meals text and badges.
async function search(page, query) {
  await page.fill('[data-field="add-query"]', query);
  return page.evaluate(() => [...document.querySelectorAll('[data-live="results"] .pb-pick')].map(b => ({
    name: b.querySelector('b').firstChild.textContent, faces: b.querySelector('.cd-mini')?.getAttribute('aria-label') ?? null,
    meals: b.querySelector('.cd-meals')?.textContent ?? null, ap: b.querySelector('.pb-ap')?.getAttribute('aria-label') ?? null, badges: [...b.querySelectorAll('.pb-badge')].map(x => x.textContent),
  })));
}

async function searchChecks(page) {
  await page.click('[data-act="dining-add"][data-date="2026-12-25"]');
  await page.waitForSelector('[data-field="add-query"]');
  const ohana = (await search(page, 'ohana')).find(r => r.name === "'Ohana");
  const ravello = (await search(page, 'ravello')).find(r => r.name === 'Ravello');
  const storyBook = (await search(page, 'story book')).find(r => r.name.startsWith('Story Book'));
  await page.keyboard.press('Escape');
  return { ohana, ravello, storyBook };
}

async function runCharacters(page) {
  const s = { phone: await isPhone(page) };
  s.cards = await readCards(page);
  s.hv = await lineup(page, HV);
  s.keys = await keyboard(page);
  s.ticked = await tickTwoCredits(page);
  s.search = await searchChecks(page);
  if (s.phone) await goTo(page, 'dining');
  await page.click(`${EDITOR} .cd-row summary`); // the screenshot: Hollywood & Vine's lineup open
  return s;
}

function characterChecks(s) {
  const card = (cards, start) => cards.find(c => c.name.startsWith(start)) || {};
  const hv = card(s.cards, 'Hollywood');
  const story = card(s.cards, 'Story Book');
  const { ohana, ravello, storyBook } = s.search;
  return [
    ['three cards get the face row; \'Ohana dinner says so instead', all(s.cards.filter(c => c.names).length === 3, card(s.cards, "'Ohana").none === 'No characters at dinner. Characters are at breakfast only.', card(s.cards, "'Ohana").names === null)],
    ['Hollywood & Vine: its lineup\'s names on one line, every ring a costume match, the row about 40px', all(hv.names === s.hv.names, hv.oneLine, hv.rings.length === 4, hv.rings.every(Boolean), hv.rowHeight >= 26 && hv.rowHeight <= 44)],
    ['Enter opens the lineup from the keyboard: one face per character, a caption per known costume, lead, the not-guaranteed note, images loaded', all(s.keys.open, s.keys.faces === 4, s.keys.captions === s.hv.captions, s.keys.lead.startsWith('Characters at dinner · '), s.keys.note.includes('Costumes change with the season'), s.keys.loaded, s.keys.focus === 'SUMMARY')],
    ['Space closes it again', s.keys.closed],
    ['the Annual Pass icon on the Hollywood & Vine card (the trip has an Annual Pass), its note naming the 10%', all(hv.ap.length === 1, hv.ap[0]?.label === 'Annual Pass: 10% off', hv.ap[0]?.note.startsWith('Annual Pass: 10% off '))],
    ['Story Book on one table credit warns that Disney takes 2 at dinner', story.badges?.includes('!Disney takes 2 credits each at dinner')],
    ['ticking its 2-credit box clears the warning', !card(s.ticked, 'Story Book').badges.some(b => b.startsWith('!'))],
    ["search: 'Ohana's faces are named, at breakfast only, with the AP icon", all(ohana?.faces === 'Characters: Lilo, Stitch, Mickey, Pluto', ohana?.meals === 'breakfast only', ohana?.ap === 'Annual Pass: 10% off')],
    ['search: Ravello is not on the plan; Story Book takes 2 credits at dinner', all(ravello?.badges.includes('Not on plan'), storyBook?.badges.includes('2 credits'))],
  ];
}

function characterStates({ applyTripFixture }) {
  return {
    async characters(page) {
      await loadTrip(page, applyTripFixture, CHAR_TRIP);
      await goTo(page, 'dining');
      const s = await runCharacters(page);
      report(`character dining (${s.phone ? 'phone' : 'desktop'})`, characterChecks(s));
    },
    async 'characters:search'(page) {
      await loadTrip(page, applyTripFixture, CHAR_TRIP);
      await goTo(page, 'dining');
      await page.click('[data-act="dining-add"][data-date="2026-12-25"]');
      await page.waitForSelector('[data-field="add-query"]');
      await page.click('[data-act="add-chars"]');
      await page.waitForSelector('[data-live="results"] .cd-line');
    },
  };
}

module.exports = { characterStates };
