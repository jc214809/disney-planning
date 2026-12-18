const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {
  lbAddLeaveTimes, lbTravel, lbStartPlace, lbText, LB_RESORT_PLACE, LB_TRAVEL, LB_PARKS, LB_DS, LB_RESORT_GROUPS,
} = require('../js/planner/leave-by-model.js');

const root = path.join(__dirname, '..');
// app-constants.js is a classic script with no exports: read its RESORT_GROUPS in a sandbox.
const RESORT_GROUPS = vm.runInNewContext(`${fs.readFileSync(path.join(root, 'js/app/app-constants.js'), 'utf8')}\nRESORT_GROUPS`);
const NO_LINE_HOTELS = ['Off-site / Day Guest', 'Lakeshore Lodge']; // no Disney transport / not announced yet
const NO_LINE_PLACES = ['Blizzard Beach', 'Typhoon Lagoon', 'Four Seasons']; // restaurants we have no leg for (yet)

test('every Disney hotel in the picker has a place with all five legs, except the ones left out on purpose', () => {
  const names = RESORT_GROUPS.flatMap(g => g.options.map(o => o.name));
  for (const name of names.filter(n => !NO_LINE_HOTELS.includes(n))) {
    const place = LB_RESORT_PLACE[name];
    assert.ok(place, `${name} has a place`);
    assert.equal(LB_TRAVEL[place]?.length, 5, `${place} has five legs`);
  }
  for (const name of Object.keys(LB_RESORT_PLACE)) assert.ok(names.includes(name), `${name} is a picker hotel`);
});

test('every restaurant location in the dining data is a park, Disney Springs, a resort place, or knowingly left out', () => {
  const dining = JSON.parse(fs.readFileSync(path.join(root, 'data/dining-data.json'), 'utf8'));
  const known = new Set([...LB_PARKS, LB_DS, ...Object.keys(LB_TRAVEL), ...NO_LINE_PLACES]);
  const unknown = [...new Set(dining.map(r => r.location))].filter(l => !known.has(l));
  assert.deepEqual(unknown, []);
});

test('the resort groups only name resort places', () => {
  for (const g of LB_RESORT_GROUPS) for (const p of g.places) assert.ok(LB_TRAVEL[p], p);
});

test('lbTravel: resort and park either way, park to park, resort to resort', () => {
  assert.deepEqual(lbTravel('Polynesian', 'Magic Kingdom'), { mode: 'Monorail', mins: 20 });
  assert.deepEqual(lbTravel('Magic Kingdom', 'Polynesian'), { mode: 'Monorail', mins: 20 });
  assert.deepEqual(lbTravel('Riviera', 'EPCOT'), { mode: 'Skyliner', mins: 15 });
  assert.deepEqual(lbTravel('Saratoga Springs', 'Disney Springs'), { mode: 'Walk', mins: 15 });
  assert.deepEqual(lbTravel('EPCOT', 'Magic Kingdom'), { mode: 'Monorail', mins: 40 });
  assert.deepEqual(lbTravel('Hollywood Studios', 'EPCOT'), { mode: 'Skyliner', mins: 30 });
  assert.deepEqual(lbTravel('BoardWalk', 'Swan and Dolphin'), { mode: 'Walk', mins: 10 });
  assert.deepEqual(lbTravel('Art of Animation', 'Pop Century'), { mode: 'Walk', mins: 10 });
  assert.deepEqual(lbTravel('Contemporary', 'Grand Floridian'), { mode: 'Monorail', mins: 20 });
});

test('lbTravel: no line when you stay in the same place or Disney runs nothing direct', () => {
  assert.equal(lbTravel('Polynesian', 'Polynesian'), null, 'dinner at your own hotel');
  assert.equal(lbTravel('EPCOT', 'EPCOT'), null, 'two stops in the same park: no change of place, no line');
  assert.equal(lbTravel('Magic Kingdom', 'Disney Springs'), null, 'no park to Disney Springs transport');
  assert.equal(lbTravel('Disney Springs', 'EPCOT'), null);
  assert.equal(lbTravel('All-Star Music', 'Polynesian'), null, 'resort to resort across property');
  assert.equal(lbTravel('Polynesian', 'Typhoon Lagoon'), null);
  assert.equal(lbTravel('', 'EPCOT'), null);
  assert.equal(lbTravel('Polynesian', undefined), null);
});

test('lbStartPlace is the hotel slept in the night before; none on the day you arrive or off-site', () => {
  const hotels = [
    { resort: 'Pop Century Resort', checkIn: '2027-01-06', checkOut: '2027-01-08' },
    { resort: 'Polynesian Villas & Bungalows', checkIn: '2027-01-08', checkOut: '2027-01-10' },
  ];
  assert.equal(lbStartPlace('2027-01-06', hotels), null);
  assert.equal(lbStartPlace('2027-01-07', hotels), 'Pop Century');
  assert.equal(lbStartPlace('2027-01-08', hotels), 'Pop Century', 'split stay: you wake up at the first hotel');
  assert.equal(lbStartPlace('2027-01-09', hotels), 'Polynesian');
  assert.equal(lbStartPlace('2027-01-07', [{ resort: 'Off-site / Day Guest', checkIn: '2027-01-06', checkOut: '2027-01-08' }]), null);
  assert.equal(lbStartPlace('2027-01-07', undefined), null);
});

const row = (kind, min, extra = {}) => ({ kind, min, ...extra });

test('lbAddLeaveTimes: a reservation 10 minutes early, each from where the last fixed row left you; none without a change of place', () => {
  const items = lbAddLeaveTimes([
    row('park', 540, { place: 'Magic Kingdom', anchor: true }),
    row('ll', 630.02, { place: 'Magic Kingdom', anchor: true, leaveKind: 'll' }),
    row('dining', 1080, { place: 'EPCOT', anchor: true, leaveKind: 'dining' }),
  ], 'Pop Century');
  assert.equal(items[0].leave, undefined, 'the park opening gets no line');
  assert.equal(items[1].leave, undefined, 'a return in the park you are already in: no change of place, no line');
  assert.deepEqual(items[2].leave, { min: 1030, time: '5:10 PM', mode: 'Monorail', mins: 40 });
  assert.equal(lbText(items[2].leave), 'Leave 5:10 PM · Monorail, ~40 min');
});

test('lbAddLeaveTimes: rounds down to 5 minutes and starts from the hotel', () => {
  const [res] = lbAddLeaveTimes([row('dining', 8 * 60 + 7, { place: 'Magic Kingdom', anchor: true, leaveKind: 'dining' })], 'Grand Floridian');
  assert.deepEqual(res.leave, { min: 7 * 60 + 40, time: '7:40 AM', mode: 'Monorail', mins: 15 });
});

test('lbAddLeaveTimes: untimed rows do not move you, a flight leaves you nowhere we know, a check-in puts you at the hotel', () => {
  const items = lbAddLeaveTimes([
    row('flight', 600),
    row('dining', 720, { place: 'Magic Kingdom', anchor: true, leaveKind: 'dining' }),
    row('hotel', 900, { place: 'Riviera', anchor: true }),
    row('park', 1019.9, { place: 'EPCOT', anchor: false }),
    row('dining', 1080, { place: 'EPCOT', anchor: true, leaveKind: 'dining' }),
  ], 'Polynesian');
  assert.equal(items[1].leave, undefined, 'just landed: no line');
  assert.deepEqual(items[4].leave, { min: 1055, time: '5:35 PM', mode: 'Skyliner', mins: 15 }, 'from the hotel, not the park hop row');
});

test('lbAddLeaveTimes: no line without a start place, a leg we know, or a time after midnight', () => {
  const unknownStart = lbAddLeaveTimes([row('ll', 600, { place: 'EPCOT', anchor: true, leaveKind: 'll' })], null);
  assert.equal(unknownStart[0].leave, undefined);
  const early = lbAddLeaveTimes([row('ll', 10, { place: 'EPCOT', anchor: true, leaveKind: 'll' })], 'All-Star Music');
  assert.equal(early[0].leave, undefined);
  const springs = lbAddLeaveTimes([row('dining', 1080, { place: 'Disney Springs', anchor: true, leaveKind: 'dining' })], null);
  assert.equal(springs[0].leave, undefined);
});
