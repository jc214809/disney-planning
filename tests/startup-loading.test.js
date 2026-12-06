// The "Opening your trip" screen: index.html's head script turns it on only when a Google workbook is remembered (with a timeout
// so it can't stick), and js/sheets/sheets-auth.js takes it down when the page-load reconnect finishes, whether it worked or not.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repoRoot = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const headScript = html.match(/<head>[\s\S]*?<script>([\s\S]*?)<\/script>/)[1];
const authSource = fs.readFileSync(path.join(repoRoot, 'js/sheets/sheets-auth.js'), 'utf8');
const modelSource = fs.readFileSync(path.join(repoRoot, 'js/sheets/sheets-model.js'), 'utf8'); // sheets-auth.js's token helpers

function fakeStorage(items, { blocked = false } = {}) {
  return {
    getItem: (k) => { if (blocked) throw new Error('blocked'); return k in items ? items[k] : null; },
    setItem: (k, v) => { items[k] = String(v); },
    removeItem: (k) => { delete items[k]; },
  };
}

function runHead(storage) {
  const timers = [];
  const documentElement = { dataset: {} };
  vm.runInNewContext(headScript, {
    localStorage: storage,
    sessionStorage: fakeStorage({}),
    location: { search: '', pathname: '/', hash: '' },
    URLSearchParams,
    history: { replaceState() {} },
    document: { documentElement, querySelector: () => ({ setAttribute() {} }) },
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
  });
  return { dataset: documentElement.dataset, timers };
}

test('head script shows the startup screen when a workbook is remembered, with a timeout that clears it', () => {
  const { dataset, timers } = runHead(fakeStorage({ sheets_spreadsheet_id: 'abc' }));
  assert.equal(dataset.startup, 'restoring');
  assert.equal(timers.length, 1);
  assert.ok(timers[0].ms > 0 && timers[0].ms <= 20000);
  timers[0].fn();
  assert.equal(dataset.startup, undefined);
});

test('head script leaves the page alone with no remembered workbook or blocked storage', () => {
  for (const storage of [fakeStorage({}), fakeStorage({}, { blocked: true })]) {
    const { dataset, timers } = runHead(storage);
    assert.equal(dataset.startup, undefined);
    assert.equal(timers.length, 0);
  }
});

// sheets-auth.js in a sandbox, restoring: tokenResp is what Google's silent token request answers, loadSheetTabs the stubbed trip load.
function authSandbox({ tokenResp, loadSheetTabs }) {
  const documentElement = { dataset: { startup: 'restoring' } };
  const ctx = {
    document: { documentElement, getElementById: () => null },
    localStorage: fakeStorage({}),
    console: { warn() {} },
    fetch: async () => ({ ok: true, json: async () => ({ name: 'Joel' }) }),
    gapi: { client: { setToken() {}, getToken: () => ({ access_token: 't' }) } },
    refreshTripsUi() {},
    hideSheetsControls() {},
    setSheetsStatus() {},
    loadSheetTabs,
  };
  vm.createContext(ctx);
  vm.runInContext(modelSource, ctx);
  vm.runInContext(authSource, ctx);
  ctx.tokenResp = tokenResp;
  vm.runInContext('tokenClient = { requestAccessToken() { this.callback(tokenResp); } };', ctx); // a top-level let, not on ctx
  return { ctx, dataset: documentElement.dataset };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('the startup screen stays up during the reconnect and goes once the trip has loaded', async () => {
  let finishLoad;
  const { ctx, dataset } = authSandbox({ tokenResp: { access_token: 't' }, loadSheetTabs: () => new Promise((r) => { finishLoad = r; }) });
  ctx.silentReconnect('abc', 'a@b.c');
  await settle();
  assert.equal(dataset.startup, 'restoring');
  finishLoad();
  await settle();
  assert.equal(dataset.startup, undefined);
});

test('the startup screen goes when the Google session has expired or the trip list fails', async () => {
  const expired = authSandbox({ tokenResp: { error: 'interaction_required' }, loadSheetTabs: async () => {} });
  expired.ctx.silentReconnect('abc', '');
  await settle();
  assert.equal(expired.dataset.startup, undefined);

  const failed = authSandbox({ tokenResp: { access_token: 't' }, loadSheetTabs: async () => { throw new Error('403'); } });
  failed.ctx.silentReconnect('abc', '');
  await settle();
  assert.equal(failed.dataset.startup, undefined);
});
