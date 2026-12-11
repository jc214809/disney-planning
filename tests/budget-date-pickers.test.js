// Regression: the Budget editors' date and date-time pickers closed after each part was picked (hour, minutes, AM/PM) and Done needed
// several taps, because every `change` re-rendered the screen and replaced the input. js/budget/phone-budget.js runs in a sandbox with
// stubbed setters: while the field has focus a change refreshes only the live pieces; the full render runs once focus leaves it (after
// the click of a tap elsewhere, so that click is not lost); a discrete field still re-renders at once.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '..', 'js/budget/phone-budget.js'), 'utf8');

function fakeDocument() {
  const listeners = [];
  return {
    activeElement: null, body: { dataset: {} }, querySelector: () => null,
    addEventListener(type, fn, opts) { listeners.push({ type, fn, once: Boolean(opts?.once) }); },
    removeEventListener(type, fn) { const i = listeners.findIndex(l => l.type === type && l.fn === fn); if (i >= 0) listeners.splice(i, 1); },
    fire(type, event = {}) {
      for (const l of listeners.filter(x => x.type === type)) { if (l.once) this.removeEventListener(type, l.fn); l.fn(event); }
    },
  };
}

function sandbox() {
  const writes = [];
  const timers = [];
  const record = name => (...args) => writes.push([name, ...args.filter(a => typeof a !== 'object' || a === null)]);
  const document = fakeDocument();
  const screen = { addEventListener: (type, fn) => document.addEventListener(`screen:${type}`, fn) };
  document.querySelector = sel => (sel === '.phone-budget .pb-screen' ? screen : sel === '.pb-sheet' || sel === '.pb-backdrop' ? { addEventListener() {} } : null);
  const ctx = {
    document, window: { matchMedia: () => ({ addEventListener() {} }) },
    setTimeout: fn => timers.push(fn), PHONE_QUERY: '(max-width: 999px)',
    dfBlank: () => ({}),
    budget: { hotels: [{ id: 1 }], dining: [{ id: 2 }] },
    setHotelDate: record('setHotelDate'), setFlightTime: record('setFlightTime'), setDiningField: record('setDiningField'),
    updateExtra: record('updateExtra'), setCruiseField: record('setCruiseField'), setAnnualPass: record('setAnnualPass'),
  };
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  const calls = { render: 0, live: 0 };
  ctx.pbRender = () => { calls.render += 1; };
  ctx.renderPhoneBudget = () => { calls.live += 1; };
  const field = (name, id) => ({ dataset: { field: name, ...(id ? { id: String(id) } : {}) } });
  const change = (target, value, { focused = true } = {}) => {
    target.value = value;
    target.checked = value;
    document.activeElement = focused ? target : null;
    ctx.onBudgetChange({ target });
  };
  const blur = (target) => { document.activeElement = null; document.fire('screen:focusout', { target }); };
  const flush = () => { while (timers.length) timers.shift()(); };
  return { field, change, blur, flush, document, calls, writes };
}

const DATE_FIELDS = [
  ['checkin', '2027-03-01', 1], ['checkout', '2027-03-05', 1], ['arrive', '2027-03-01T09:30'], ['depart', '2027-03-05T18:00'],
  ['date', '2027-03-02T19:15', 2], ['extra-date', '2027-03-03', 7], ['cruise-sail', '2027-03-06'],
];

test('a date field changed while its picker is open writes and refreshes only the live pieces; closing it re-renders once', () => {
  for (const [name, value, id] of DATE_FIELDS) {
    const s = sandbox();
    const input = s.field(name, id);
    s.change(input, value);
    s.flush();
    assert.equal(s.writes.length, 1, `${name}: written once`);
    assert.ok(s.writes[0].includes(value), `${name}: writes ${value}`);
    assert.deepEqual(s.calls, { render: 0, live: 1 }, `${name}: live refresh, input kept`);
    s.blur(input);
    s.flush();
    assert.deepEqual(s.calls, { render: 1, live: 1 }, `${name}: full render once the picker closes`);
  }
});

test('a picker firing once per part (hour, minutes, AM/PM) never re-renders until it closes', () => {
  const s = sandbox();
  const input = s.field('date', 2);
  for (const value of ['2027-03-02T07:00', '2027-03-02T07:45', '2027-03-02T19:45']) s.change(input, value);
  s.flush();
  assert.deepEqual(s.calls, { render: 0, live: 3 });
  assert.deepEqual(s.writes.at(-1), ['setDiningField', 'date', '2027-03-02T19:45']);
  s.blur(input);
  s.flush();
  assert.equal(s.calls.render, 1);
});

test('a tap elsewhere closes the picker: the render waits for that tap\'s click', () => {
  const s = sandbox();
  const input = s.field('arrive');
  s.change(input, '2027-03-01T09:30');
  s.document.fire('pointerdown');
  s.blur(input);
  s.flush();
  assert.equal(s.calls.render, 0, 'nothing replaced under the finger');
  s.document.fire('pointerup');
  s.document.fire('click');
  s.flush();
  assert.equal(s.calls.render, 1, 'renders after the click has been handled');
});

test('a change after the picker closed (change on blur) re-renders at once; leaving an unchanged date field does not', () => {
  const s = sandbox();
  s.change(s.field('checkin', 1), '2027-03-01', { focused: false });
  assert.deepEqual(s.calls, { render: 1, live: 0 });
  s.blur(s.field('checkout', 1));
  s.flush();
  assert.equal(s.calls.render, 1);
});

test('a discrete field (a switch) still re-renders the screen', () => {
  const s = sandbox();
  s.change(s.field('annual-pass'), true);
  assert.deepEqual(s.calls, { render: 1, live: 0 });
});
