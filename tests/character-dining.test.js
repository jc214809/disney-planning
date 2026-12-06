// Character dining on the Dining cards (character-dining-model.js / character-dining-render.js) and where it meets the Budget models and markup.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const m = require('../js/budget/character-dining-model.js');
const r = require('../js/budget/character-dining-render.js');
const pb = require('../js/budget/phone-budget-model.js');
const pr = require('../js/budget/phone-budget-render.js');
const dr = require('../js/budget/desk-budget-render.js');

const lineup = (over = {}) => ({
  meals: ['breakfast', 'dinner'], theme: 'Wish <makers>', rotatingLineup: false, seasonal: false,
  characters: [
    { name: 'Aladdin', costume: 'Prince Ali outfit', emoji: 'Aladdin.png', costumeMatch: false },
    { name: 'Minnie', costume: 'Holiday dress', emoji: 'HolidayMinnie.png', costumeMatch: true },
  ],
  ...over,
});
const place = (over = {}) => ({ id: 'pf', name: '1900 Park Fare', location: 'Grand Floridian', characters: true, reservations: true, characterDining: lineup(), ...over });

test('meal words: one meal "only", two joined with "and", breakfast + lunch + dinner is "every meal"', () => {
  assert.equal(m.cdMealWords(['breakfast']), 'breakfast only');
  assert.equal(m.cdMealWords(['breakfast', 'dinner']), 'breakfast and dinner');
  assert.equal(m.cdMealWords(['breakfast', 'brunch', 'dinner']), 'breakfast, brunch and dinner');
  assert.equal(m.cdMealWords(['breakfast', 'lunch', 'dinner']), 'every meal');
});

test('a reservation at a character meal: faces (icon path, costume, match), names, the meal and theme, the not-guaranteed note', () => {
  const v = m.cdReservationView(place(), 'Dinner');
  assert.deepEqual(v.faces[1], { name: 'Minnie', costume: 'Holiday dress', src: 'icons/characters/HolidayMinnie.png', match: true });
  assert.equal(v.faces[0].match, false);
  assert.equal(v.names, 'Aladdin, Minnie');
  assert.equal(v.lead, 'Characters at dinner · Wish <makers>');
  assert.equal(v.note, "Characters aren't guaranteed.");
  assert.equal(m.cdReservationView(place({ characterDining: lineup({ rotatingLineup: true }) }), 'Dinner').note, 'Rotating lineup: you may not meet everyone.');
  assert.match(m.cdReservationView(place({ characterDining: lineup({ seasonal: true }) }), 'Dinner').note, /Costumes change with the season\.$/);
  assert.equal(m.cdReservationView(place(), '').lead, 'Characters at breakfast and dinner · Wish <makers>', 'no meal yet: every character meal');
});

test("a meal without characters shows one line instead ('Ohana dinner); 'special' meals stay out of the words", () => {
  assert.deepEqual(m.cdReservationView(place({ characterDining: lineup({ meals: ['breakfast'] }) }), 'Dinner'), { none: 'No characters at dinner. Characters are at breakfast only.' });
  assert.deepEqual(m.cdReservationView(place({ characterDining: lineup({ meals: ['breakfast', 'lunch', 'special'] }) }), 'Dinner'), { none: 'No characters at dinner. Characters are at breakfast and lunch.' });
});

test('no lineup, no faces: a plain restaurant, characters: true without curated characters, an unchosen restaurant', () => {
  assert.equal(m.cdReservationView({ id: 'x', name: 'Be Our Guest' }, 'Dinner'), null);
  assert.equal(m.cdReservationView(place({ characterDining: lineup({ characters: [] }) }), 'Dinner'), null);
  assert.equal(m.cdReservationView(undefined, 'Dinner'), null);
  assert.equal(m.cdSearchView({ id: 'x' }), null);
  assert.equal(r.cdReservationHtml(null), '');
  assert.equal(r.cdSearchHtml(null), '');
});

test('search view: the faces, and the meals only when characters are not at every meal', () => {
  assert.equal(m.cdSearchView(place()).meals, 'breakfast and dinner');
  assert.equal(m.cdSearchView(place({ characterDining: lineup({ meals: ['breakfast', 'lunch', 'dinner', 'special'] }) })).meals, '');
  assert.equal(m.cdSearchView(place()).faces.length, 2);
});

test('reservation markup: a keyboard-ready <details> row (faces, names), the lineup with match rings, escaped text', () => {
  const html = r.cdReservationHtml(m.cdReservationView(place(), 'Dinner'));
  assert.match(html, /^<details class="cd-row"><summary><span class="cd-mini" aria-hidden="true">/);
  assert.match(html, /<span class="cd-names">Aladdin, Minnie<\/span><\/summary>/);
  assert.match(html, /<p class="cd-lead">Characters at dinner · Wish &lt;makers&gt;<\/p>/);
  assert.match(html, /<li class="cd-face" data-match="true"><img class="cd-img is-match" src="icons\/characters\/HolidayMinnie.png" alt="" width="44" height="44"/);
  assert.match(html, /<img class="cd-img" src="icons\/characters\/Aladdin.png" alt="" width="26" height="26"/);
  assert.match(html, /<b>Aladdin<\/b><small>Prince Ali outfit<\/small>/);
  assert.match(html, /<p class="cd-note">Characters aren&#39;t guaranteed\.<\/p>/);
  assert.equal(r.cdReservationHtml({ none: 'No characters at dinner.' }), '<p class="cd-none">No characters at dinner.</p>');
});

test('a character without an image yet shows its first letter, not a broken image', () => {
  const v = m.cdReservationView(place({ characterDining: lineup({ characters: [{ name: 'Mirabel', costume: '' }] }) }), 'Breakfast');
  assert.equal(v.faces[0].src, '');
  assert.match(r.cdReservationHtml(v), /<span class="cd-img cd-blank" aria-hidden="true">M<\/span>/);
});

test('search markup: spans only (it sits in a button), the faces named for assistive tech, the meals text', () => {
  const html = r.cdSearchHtml(m.cdSearchView(place()));
  assert.ok(!/<(div|p|details|button|ul)/.test(html));
  assert.match(html, /<span class="cd-mini" role="img" aria-label="Characters: Aladdin, Minnie">/);
  assert.match(html, /<span class="cd-meals">breakfast and dinner<\/span>/);
});

test('the Budget cards carry it: phone and desktop reservations, and search results', () => {
  const dining = [{ id: 1, restaurantId: 'pf', date: '2026-12-24T18:00', meal: 'Dinner', adults: 2, children: 0, costPerPerson: 69, childCostPerPerson: 0 }];
  const item = pb.pbDiningDays(['2026-12-24'], dining, [place()], 2).days[0].items[0];
  assert.equal(item.chars.names, 'Aladdin, Minnie');
  const phone = pr.pbDiningHtml({ head: { title: 'Dining', amount: 0, math: '' }, chrome: { tabs: [], tab: 'res', chips: [] }, plan: null, groups: { days: [{ date: '2026-12-24', heading: 'Thu', items: [item] }], other: [] } });
  assert.match(phone, /<details class="cd-compact"><summary aria-label="Characters: Aladdin, Minnie"><span class="cd-mini"/, 'the compact card: the minis alone, in line 2');
  assert.doesNotMatch(phone, /cd-row|cd-names/, 'no separate faces row, no names on the compact card');
  const edit = { restaurantId: 'pf', meal: 'Dinner', date: '', adults: 2, children: 0, cost: 69, childCost: 0 };
  const collapsed = dr.dbReservationHtml({ ...item, edit }, [], ['Dinner']);
  assert.match(collapsed, /<details class="cd-compact">/);
  assert.doesNotMatch(collapsed, /cd-row/);
  assert.match(dr.dbReservationHtml({ ...item, edit }, [], ['Dinner'], true), /<\/div><details class="cd-row">/, 'the open form keeps the full faces row under the header');
  const [result] = pb.pbDiningSearch([place()], { meal: '' }, { ages10plus: 2 });
  assert.match(pr.pbDiningResultsHtml([result], true), /<\/small><span class="cd-line">/);
});

test('every lineup in data/dining-data.json renders, and every face points at an icon that exists', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/dining-data.json'), 'utf8'));
  const withLineups = data.filter(x => x.characterDining);
  assert.ok(withLineups.length >= 12);
  for (const x of withLineups) {
    const v = m.cdSearchView(x);
    assert.ok(v, `${x.name} has faces`);
    for (const f of v.faces) assert.ok(fs.existsSync(path.join(__dirname, '..', f.src)), `${x.name}: ${f.src}`);
  }
});
