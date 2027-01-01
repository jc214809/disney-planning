const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const m = require('../js/sheets/sheets-model.js');

const src = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// new-trip.js with the real blankAppState, and applyAppState replaced to capture what it is given.
function applied(form) {
  const ctx = vm.createContext({ STATE_VERSION: m.STATE_VERSION, starterState: m.starterState, document: { querySelector: () => null } });
  vm.runInContext(src('js/app/app-state.js'), ctx);
  vm.runInContext(src('js/sheets/new-trip.js'), ctx);
  let state;
  ctx.applyAppState = s => { state = s; };
  ctx.applyStarterState(form);
  return { state: JSON.parse(JSON.stringify(state)), blank: JSON.parse(JSON.stringify(ctx.blankAppState())) };
}

test('New Trip starts from a blank trip: nothing is carried over from the open one', () => {
  const guests = { ages10plus: 2, ages3to9: 1, under3: 0 };
  const { state, blank } = applied({ startDate: '2027-05-01', endDate: '2027-05-05', guests });
  // Every saved section is present, so applyAppState overwrites what the open trip left behind.
  assert.deepEqual(state, { ...blank, startDate: '2027-05-01', endDate: '2027-05-05', guests, travelers: 3 });
});
