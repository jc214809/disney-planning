const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/planner/ll-times-model.js');

const E = (over = {}) => ({ date: '2027-01-06', park: 'Magic Kingdom', ride: 'TRON Lightcycle / Run', pass: 'single', time: '14:35', ...over });

test('lltNormalize keeps valid entries, drops bad ones, one per date + park + ride (the last wins)', () => {
  const out = m.lltNormalize([E(), E({ time: '15:00' }), E({ ride: 'Space Mountain', pass: 'multi' }), null, 'x', E({ date: '1/6' }), E({ time: '25:00' }),
    E({ time: '9:05' }), E({ pass: 'premier' }), E({ ride: '  ' }), E({ park: '' }), E({ ride: 7 })]);
  assert.deepEqual(out, [E({ time: '15:00' }), E({ ride: 'Space Mountain', pass: 'multi' })]);
  assert.deepEqual(m.lltNormalize(undefined), []);
  assert.deepEqual(m.lltNormalize({ date: 'x' }), []);
});

test('lltSet adds or replaces without mutating; an invalid entry changes nothing; lltClear removes one ride', () => {
  const a = [E()];
  const b = m.lltSet(a, E({ time: '16:10' }));
  assert.deepEqual(a, [E()]);
  assert.deepEqual(b, [E({ time: '16:10' })]);
  const c = m.lltSet(b, E({ ride: 'Space Mountain', pass: 'multi', time: '10:00' }));
  assert.equal(c.length, 2);
  assert.equal(m.lltSet(c, E({ time: 'late' })), c);
  assert.deepEqual(m.lltClear(c, '2027-01-06', 'Magic Kingdom', 'Space Mountain'), [E({ time: '16:10' })]);
  assert.deepEqual(m.lltClear(c, '2027-01-07', 'Magic Kingdom', 'Space Mountain'), c, 'another day: nothing removed');
  assert.deepEqual(m.lltFind(c, '2027-01-06', 'Magic Kingdom', 'Space Mountain').time, '10:00');
  assert.equal(m.lltFind(c, '2027-01-06', 'EPCOT', 'Space Mountain'), null);
});

test('clock helpers: HH:MM, minutes, "2:35 PM" and the one-hour window', () => {
  assert.equal(m.lltToMin('14:35'), 875);
  assert.equal(m.lltToMin('24:00'), null);
  assert.equal(m.lltToTime(875), '14:35');
  assert.equal(m.lltToTime(5000), '23:55', 'clamped to the last time HH:MM can hold');
  assert.equal(m.lltClock(875), '2:35 PM');
  assert.equal(m.lltClock(0), '12:00 AM');
  assert.equal(m.lltClock(720), '12:00 PM');
  assert.equal(m.lltWindow(875), '2:35 – 3:35 PM');
  assert.equal(m.lltWindow(690), '11:30 AM – 12:30 PM');
  assert.equal(m.lltWindow(1410), '11:30 PM – 12:30 AM');
});

const REC = { openTime: '2027-01-06T09:00:00-05:00', closeTime: '2027-01-06T22:00:00-05:00', specialEvents: [{ description: 'Early Entry', openTime: '2027-01-06T08:30:00-05:00' }] };

test('lltBounds: open to close, Early Entry open when the day shows it, whole 5 minutes, odd data handled', () => {
  assert.deepEqual(m.lltBounds(REC, false), { min: 540, max: 1320 });
  assert.deepEqual(m.lltBounds(REC, true), { min: 510, max: 1320 });
  assert.deepEqual(m.lltBounds({ openTime: '2027-01-06T09:02:00', closeTime: '2027-01-06T21:58:00' }, false), { min: 545, max: 1315 });
  assert.deepEqual(m.lltBounds({ openTime: '2027-01-06T09:00:00', closeTime: '2027-01-07T01:00:00' }, false), { min: 540, max: 1435 }, 'past midnight stops at 11:55 PM');
  assert.deepEqual(m.lltBounds(null, true), { min: 540, max: 1320 }, 'no schedule: 9 AM - 10 PM');
  assert.equal(m.lltBounds({ specialEvents: [{ description: 'Early Entry' }], openTime: '2027-01-06T09:00:00' }, true).min, 540, 'Early Entry with no time falls back to opening');
});

test('lltDefaultMin is an hour after opening, in 5 minutes, inside the range; lltClamp keeps values in range and on the step', () => {
  assert.equal(m.lltDefaultMin({ min: 540, max: 1320 }), 600);
  assert.equal(m.lltDefaultMin({ min: 545, max: 1320 }), 605);
  assert.equal(m.lltDefaultMin({ min: 540, max: 560 }), 560, 'a short day clamps to its close');
  assert.equal(m.lltClamp(1330, { min: 540, max: 1320 }), 1320);
  assert.equal(m.lltClamp(500, { min: 540, max: 1320 }), 540);
  assert.equal(m.lltClamp(873, { min: 540, max: 1320 }), 875);
});

test('lltTicks: whole-hour labels inside the range, at most five, with their position', () => {
  const t = m.lltTicks({ min: 540, max: 1320 });
  assert.ok(t.length <= 5 && t.length >= 3);
  assert.deepEqual(t[0], { min: 540, text: '9 AM', pct: 0 });
  assert.ok(t.every(x => x.pct >= 0 && x.pct <= 100));
  assert.deepEqual(m.lltTicks({ min: 540, max: 600 }).map(x => x.text), ['9 AM', '10 AM']);
  assert.deepEqual(m.lltTicks({ min: 545, max: 555 }), [], 'no whole hour in range');
});

const LIVE = {
  liveData: [
    { name: 'Space Mountain', entityType: 'ATTRACTION', queue: { RETURN_TIME: { state: 'AVAILABLE', returnStart: '2027-01-06T10:00:00-05:00' } } },
    { name: 'Haunted Mansion', entityType: 'ATTRACTION', queue: { RETURN_TIME: { state: 'FINISHED' }, STANDBY: { waitTime: 5 } } },
    { name: 'Carousel', entityType: 'ATTRACTION', queue: { STANDBY: { waitTime: 5 } } },
    { name: 'Meet Mickey', entityType: 'SHOW', queue: { RETURN_TIME: {} } },
    { name: 'Space Mountain', entityType: 'ATTRACTION', queue: { RETURN_TIME: {} } },
    { entityType: 'ATTRACTION', queue: { RETURN_TIME: {} } },
    { name: 'No queue', entityType: 'ATTRACTION' },
    null,
  ],
};

test('lltParseReturnRides: attractions with a RETURN_TIME queue, sorted and unique; null for a bad response', () => {
  assert.deepEqual(m.lltParseReturnRides(LIVE), ['Haunted Mansion', 'Space Mountain']);
  assert.deepEqual(m.lltParseReturnRides({ liveData: [] }), []);
  for (const bad of [null, undefined, 'x', 5, {}, { liveData: 'no' }, []]) assert.equal(m.lltParseReturnRides(bad), null);
});

const PARK = over => ({ name: 'Magic Kingdom', singles: [{ name: 'TRON', riders: 2 }, { name: 'Seven Dwarfs', riders: 0 }], multi: { included: true }, ...over });

test('lltRideOptions: Single Pass picks, then Multi Pass live rides when the Multi Pass is picked', () => {
  assert.deepEqual(m.lltRideOptions(PARK(), ['Space Mountain', 'TRON']),
    { options: [{ name: 'TRON', pass: 'single' }, { name: 'Space Mountain', pass: 'multi' }], typed: false, loading: false });
  assert.deepEqual(m.lltRideOptions(PARK({ multi: { included: false } }), ['Space Mountain']).options, [{ name: 'TRON', pass: 'single' }]);
  assert.equal(m.lltRideOptions(PARK({ multi: null }), ['Space Mountain']).typed, false);
});

test('lltRideOptions: loading, failed and empty live lists; a typed Multi Pass ride with a saved time stays offered', () => {
  assert.deepEqual(m.lltRideOptions(PARK(), undefined), { options: [{ name: 'TRON', pass: 'single' }], typed: false, loading: true });
  for (const live of [null, []]) assert.equal(m.lltRideOptions(PARK(), live).typed, true);
  const saved = [E({ ride: 'Peter Pan', pass: 'multi' }), E({ ride: 'Gone Single', pass: 'single' })];
  assert.deepEqual(m.lltRideOptions(PARK(), null, saved).options, [{ name: 'TRON', pass: 'single' }, { name: 'Peter Pan', pass: 'multi' }]);
  assert.deepEqual(m.lltRideOptions(null, null), { options: [], typed: false, loading: false });
});

// A fake clock for the autosave: timers run only when the test says so.
function fakeClock() {
  const c = { timers: new Map(), id: 0 };
  c.setTimer = (fn, ms) => { c.id++; c.timers.set(c.id, { fn, ms }); return c.id; };
  c.clearTimer = id => c.timers.delete(id);
  c.fire = async () => { const [id, t] = [...c.timers][0]; c.timers.delete(id); await t.fn(); };
  return c;
}

function saver(over = {}) {
  const clock = fakeClock();
  const log = { saves: 0, status: [] };
  const state = { signedIn: true, busy: false, ok: true };
  const auto = m.lltCreateAutosave({
    save: async () => { log.saves++; return state.ok; }, canSave: () => state.signedIn, isBusy: () => state.busy, onStatus: s => log.status.push(s),
    setTimer: clock.setTimer, clearTimer: clock.clearTimer, ...over,
  });
  return { auto, clock, log, state };
}

test('autosave: changes in a row make one save, 2 s after the last one', async () => {
  const { auto, clock, log } = saver();
  auto.touch(); auto.touch(); auto.touch();
  assert.equal(clock.timers.size, 1, 'the timer restarts, it does not stack');
  assert.equal([...clock.timers.values()][0].ms, 2000);
  assert.equal(log.saves, 0);
  await clock.fire();
  assert.equal(log.saves, 1);
  assert.deepEqual(log.status, ['saving', 'saved']);
  assert.equal(auto.isPending(), false);
});

test('autosave: closing the sheet saves a pending change now, and does nothing when nothing is pending', async () => {
  const { auto, clock, log } = saver();
  await auto.flush();
  assert.equal(log.saves, 0);
  auto.touch();
  await auto.flush();
  assert.equal(log.saves, 1);
  assert.equal(clock.timers.size, 0, 'the waiting timer is gone');
});

test('autosave: a save already in flight is retried after it, never dropped (also when the sheet closes meanwhile)', async () => {
  const { auto, clock, log, state } = saver();
  state.busy = true;
  auto.touch();
  await clock.fire();
  assert.equal(log.saves, 0);
  assert.equal(auto.isPending(), true);
  assert.equal([...clock.timers.values()][0].ms, 1000, 'tried again shortly');
  state.busy = false;
  await clock.fire();
  assert.equal(log.saves, 1);
  state.busy = true;
  auto.touch();
  await auto.flush();
  assert.equal(log.saves, 1);
  assert.equal(auto.isPending(), true);
  assert.equal(clock.timers.size, 1, 'a retry is waiting');
});

test('autosave: not signed in leaves the change as an unsaved edit; a failed save is reported', async () => {
  const off = saver();
  off.state.signedIn = false;
  off.auto.touch();
  assert.equal(off.clock.timers.size, 0);
  assert.deepEqual(off.log.status, ['offline']);
  await off.auto.flush();
  assert.equal(off.log.saves, 0);
  const bad = saver();
  bad.state.ok = false;
  bad.auto.touch();
  await bad.clock.fire();
  assert.deepEqual(bad.log.status, ['saving', 'failed']);
});

test('autosave: an edit made during a save gets its own save', async () => {
  const clock = fakeClock();
  let saves = 0;
  const auto = m.lltCreateAutosave({
    save: async () => { saves++; if (saves === 1) auto.touch(); return true; }, canSave: () => true, isBusy: () => false, setTimer: clock.setTimer, clearTimer: clock.clearTimer,
  });
  auto.touch();
  await clock.fire();
  assert.equal(clock.timers.size, 1);
  await clock.fire();
  assert.equal(saves, 2);
});
