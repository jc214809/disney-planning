// Reopening the app reuses the Google access token kept from the last visit (js/sheets/sheets-auth.js), so iPhone Safari shows no
// pop-up prompt; past its expiry, or when Google rejects it, the silent token request runs as before. sheets-auth.js runs in a sandbox
// with sheets-model.js (its token helpers) and stubbed gapi / GIS.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repoRoot = path.resolve(__dirname, '..');
const modelSource = fs.readFileSync(path.join(repoRoot, 'js/sheets/sheets-model.js'), 'utf8');
const authSource = fs.readFileSync(path.join(repoRoot, 'js/sheets/sheets-auth.js'), 'utf8');

const HOUR = 60 * 60 * 1000;
const settle = () => new Promise((resolve) => setImmediate(resolve));

// tokenResp: what Google's token request answers. loadSheetTabs(token): the stubbed trip load, given the token in gapi.
function sandbox({ items = {}, tokenResp = { access_token: 'fresh', expires_in: 3599 }, loadSheetTabs = async () => {} } = {}) {
  const requests = [];
  const revoked = [];
  let gapiToken = null;
  const ctx = {
    document: { documentElement: { dataset: {} }, getElementById: () => ({}) }, // signOut clears the date inputs and planner
    localStorage: {
      getItem: (k) => (k in items ? items[k] : null),
      setItem: (k, v) => { items[k] = String(v); },
      removeItem: (k) => { delete items[k]; },
    },
    console: { warn() {} },
    fetch: async () => ({ ok: true, json: async () => ({ name: 'Joel' }) }),
    gapi: { client: { setToken: (t) => { gapiToken = t; }, getToken: () => gapiToken } },
    google: { accounts: { oauth2: { revoke: (t) => revoked.push(t) } } },
    refreshTripsUi() {},
    hideSheetsControls() {},
    setSheetsStatus() {},
    clearDirty() {},
    loadSheetTabs: () => loadSheetTabs(gapiToken && gapiToken.access_token),
  };
  vm.createContext(ctx);
  vm.runInContext(modelSource, ctx);
  vm.runInContext(authSource, ctx);
  ctx.requests = requests;
  ctx.tokenResp = tokenResp;
  vm.runInContext('tokenClient = { requestAccessToken(opts) { requests.push(opts); this.callback(tokenResp); } }; gapiReady = true; gisReady = true;', ctx);
  return { ctx, items, requests, revoked, token: () => gapiToken && gapiToken.access_token, reconnectPending: () => vm.runInContext('reconnectPending', ctx) };
}

const kept = (token, expiresAt) => JSON.stringify({ token, expiresAt });

test('a reopen with a kept token that is still good asks Google for nothing (no iPhone pop-up)', async () => {
  const s = sandbox({ items: { sheets_spreadsheet_id: 'abc', sheets_access_token: kept('old', Date.now() + HOUR / 2) } });
  s.ctx.checkReady();
  await settle();
  assert.equal(s.requests.length, 0);
  assert.equal(s.token(), 'old');
  assert.equal(vm.runInContext('signedIn', s.ctx), true);
});

test('a silent reconnect keeps the new token with its expiry for the next reopen', async () => {
  const s = sandbox({ items: { sheets_spreadsheet_id: 'abc' } });
  const before = Date.now();
  s.ctx.checkReady();
  await settle();
  assert.equal(s.requests.length, 1);
  assert.equal(s.requests[0].prompt, 'none');
  const entry = JSON.parse(s.items.sheets_access_token);
  assert.equal(entry.token, 'fresh');
  assert.ok(entry.expiresAt >= before + 3599 * 1000 && entry.expiresAt <= Date.now() + 3599 * 1000);
});

test('an expired or nearly expired kept token is not used: the silent request runs as before', async () => {
  for (const expiresAt of [Date.now() - 1000, Date.now() + 60 * 1000]) {
    const s = sandbox({ items: { sheets_spreadsheet_id: 'abc', sheets_access_token: kept('old', expiresAt) } });
    s.ctx.checkReady();
    await settle();
    assert.equal(s.requests.length, 1);
    assert.equal(s.token(), 'fresh');
  }
});

test('a kept token Google rejects is forgotten and the silent request takes over', async () => {
  const s = sandbox({
    items: { sheets_spreadsheet_id: 'abc', sheets_access_token: kept('revoked', Date.now() + HOUR / 2) },
    loadSheetTabs: async (token) => { if (token === 'revoked') throw new Error('401'); },
  });
  s.ctx.checkReady();
  await settle();
  assert.equal(s.requests.length, 1);
  assert.equal(s.token(), 'fresh');
  assert.equal(JSON.parse(s.items.sheets_access_token).token, 'fresh');
  assert.equal(s.reconnectPending(), false);
});

test('a rejected kept token and an expired Google session end at the Reconnect prompt with nothing kept', async () => {
  const s = sandbox({
    items: { sheets_spreadsheet_id: 'abc', sheets_access_token: kept('revoked', Date.now() + HOUR / 2) },
    tokenResp: { error: 'interaction_required' },
    loadSheetTabs: async () => { throw new Error('401'); },
  });
  s.ctx.checkReady();
  await settle();
  assert.equal(s.reconnectPending(), true);
  assert.equal(s.items.sheets_access_token, undefined);
  assert.equal(s.token(), null);
});

test('no remembered workbook: no token request even with a kept token', async () => {
  const s = sandbox({ items: { sheets_access_token: kept('old', Date.now() + HOUR) } });
  s.ctx.checkReady();
  await settle();
  assert.equal(s.requests.length, 0);
});

test('sign-out forgets the kept token', async () => {
  const s = sandbox({ items: { sheets_spreadsheet_id: 'abc', sheets_access_token: kept('old', Date.now() + HOUR / 2) } });
  s.ctx.checkReady();
  await settle();
  s.ctx.signOut();
  assert.equal(s.items.sheets_access_token, undefined);
  assert.deepEqual(s.revoked, ['old']);
});

test('ensureToken: a good token is used as is; past its expiry a new one is asked for the same account, not the chooser', async () => {
  const s = sandbox({ items: { sheets_spreadsheet_id: 'abc', sheets_user_email: 'a@b.c', sheets_access_token: kept('old', Date.now() + HOUR / 2) } });
  s.ctx.checkReady();
  await settle();
  await s.ctx.ensureToken();
  assert.equal(s.requests.length, 0);

  vm.runInContext('tokenExpiresAt = Date.now() - 1', s.ctx);
  await s.ctx.ensureToken();
  assert.equal(s.requests.length, 1);
  assert.equal(s.requests[0].prompt, '');
  assert.equal(s.requests[0].login_hint, 'a@b.c');
  assert.equal(s.token(), 'fresh');
  assert.equal(JSON.parse(s.items.sheets_access_token).token, 'fresh');
});

test('an interactive sign-in keeps its token too', async () => {
  const s = sandbox();
  await s.ctx.ensureToken();
  assert.equal(s.requests[0].prompt, 'select_account');
  assert.equal(JSON.parse(s.items.sheets_access_token).token, 'fresh');
});
