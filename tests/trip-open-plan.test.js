// On the phone, tapping a trip on the Trips tab opens it and shows its Plan (js/sheets/sheets-ui.js). A failed load stays on Trips; the
// desktop, and a switch made from another tab, don't change tabs. sheets-ui.js runs in a sandbox with stubbed loading and tabs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '..', 'js/sheets/sheets-ui.js'), 'utf8');

function sandbox({ phone = true, tab = 'trips', loads = true, dirty = false } = {}) {
  const tabs = [];
  const prompts = [];
  const ctx = {
    document: { body: { dataset: { phoneTab: tab } }, addEventListener() {}, getElementById: () => null },
    localStorage: { setItem() {} },
    phoneMode: () => phone,
    setPhoneTab: (t) => { tabs.push(t); ctx.document.body.dataset.phoneTab = t; },
    loadFromSheet: async () => loads,
    clearDirty() { vm.runInContext("savedFingerprint = 'cleared'; stateDirty = false", ctx); }, refreshTripsUi() {}, showTripName() {}, tripSelects: () => [],
    saveToSheet: async () => true,
    showPhoneUnsavedSheet: (from, to, onSave, onDiscard) => prompts.push({ onSave, onDiscard }),
    showUnsavedBanner() {},
  };
  vm.createContext(ctx);
  vm.runInContext(`var currentSheetName = 'Spring Break', stateDirty = ${dirty}, savedFingerprint = 'spring-break-as-loaded';`, ctx);
  vm.runInContext(source, ctx);
  return { ctx, tabs, prompts, current: () => vm.runInContext('currentSheetName', ctx) };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('phone: tapping another trip on Trips opens it and shows Plan', async () => {
  const s = sandbox();
  s.ctx.onTripSelectChange("Foster's Birthday");
  await settle();
  assert.equal(s.current(), "Foster's Birthday");
  assert.deepEqual(s.tabs, ['plan']);
});

test('phone: with unsaved changes, Plan shows only after the prompt\'s Save or Discard has opened the trip', async () => {
  for (const choice of ['onSave', 'onDiscard']) {
    const s = sandbox({ dirty: true });
    s.ctx.onTripSelectChange('Christmas');
    await settle();
    assert.deepEqual(s.tabs, [], 'nothing moves while the prompt is up (Stay keeps you on Trips)');
    s.prompts[0][choice]();
    await settle();
    assert.deepEqual(s.tabs, ['plan'], choice);
  }
});

test('phone: a trip that fails to load stays on Trips', async () => {
  const s = sandbox({ loads: false });
  s.ctx.onTripSelectChange('Christmas');
  await settle();
  assert.deepEqual(s.tabs, []);
  assert.equal(s.current(), 'Spring Break');
  assert.equal(vm.runInContext('savedFingerprint', s.ctx), 'spring-break-as-loaded', 'edits are still compared with the open trip as last loaded');
});

test('phone: tapping the trip that is already open shows its Plan', async () => {
  const s = sandbox();
  s.ctx.onTripSelectChange('Spring Break');
  await settle();
  assert.deepEqual(s.tabs, ['plan']);
});

test('desktop, or a switch from another phone tab, does not change tabs', async () => {
  for (const opts of [{ phone: false }, { tab: 'budget' }]) {
    const s = sandbox(opts);
    s.ctx.onTripSelectChange('Christmas');
    await settle();
    assert.equal(s.current(), 'Christmas');
    assert.deepEqual(s.tabs, [], JSON.stringify(opts));
  }
});
