// "Scan a receipt" end to end (js/budget/receipt-scan.js) with Google Drive, the photo and the editor stubbed: what is sent to Drive, that
// the temporary Doc is always deleted, and that a failure or a trip switch adds nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', 'js/budget', file), 'utf8');
const RECEIPT = 'EMPORIUM\n12/24/2020\nSubtotal 44.98\nTax 2.92\nTotal 47.90';
const answer = (status, body = '') => ({ ok: status < 400, status, json: async () => body, text: async () => body });

// drive: { upload, export, delete }, each () => a response (or a throw), over a Drive where everything works.
function sandbox(drive = {}) {
  const calls = [];
  const steps = { upload: () => answer(200, { id: 'doc1' }), export: () => answer(200, RECEIPT), delete: () => answer(204), ...drive };
  const ctx = {
    calls, added: [], renders: [], asked: 0, clicks: 0, console: { warn() {} }, Blob, AbortController, setTimeout, clearTimeout, URL, TypeError,
    signedIn: true, loadedSheetName: 'Trip A', tokenExpiresAt: Date.now() + 60000, tokenExpired: (at, now) => now >= at,
    gapi: { client: { getToken: () => ({ access_token: 'tok' }) } },
    pbState: { screen: 'extras' }, pbActive: () => true, dbIsOpen: () => false, renderPhoneBudget() {},
    fetch: async (url, options) => {
      const step = options.method === 'DELETE' ? 'delete' : url.includes('/export') ? 'export' : 'upload';
      calls.push({ step, url, options });
      return steps[step](ctx);
    },
  };
  ctx.addExtra = extra => { ctx.added.push(extra); return { id: 7, ...extra }; };
  ctx.pbRender = focus => ctx.renders.push(focus);
  ctx.ensureToken = async () => { ctx.asked++; };
  ctx.document = { createElement: () => ({ setAttribute(k, v) { this[k] = v; }, addEventListener() {}, click() { ctx.clicks++; } }), body: { append(el) { ctx.input = el; } } };
  vm.createContext(ctx);
  vm.runInContext(read('receipt-model.js'), ctx);
  vm.runInContext(read('receipt-scan.js'), ctx);
  vm.runInContext('rcShrink = async file => file;', ctx); // no canvas here
  ctx.scan = async () => { await ctx.rcScanPhoto('jpeg-bytes'); return vm.runInContext('rcView()', ctx); };
  return ctx;
}
const steps = ctx => ctx.calls.map(c => c.step);

test('a scan uploads the photo as a Doc, reads its text, deletes it and adds the extra', async () => {
  const s = sandbox();
  const view = await s.scan();
  assert.deepEqual(steps(s), ['upload', 'export', 'delete']);
  assert.ok(s.calls.every(c => c.options.headers.Authorization === 'Bearer tok'));
  const body = await s.calls[0].options.body.text();
  assert.match(body, /"mimeType":"application\/vnd\.google-apps\.document"/);
  assert.match(body, /Content-Type: image\/jpeg\r\n\r\njpeg-bytes\r\n--receipt-scan-boundary--$/);
  assert.match(s.calls[2].url, /\/files\/doc1$/);
  assert.deepEqual(JSON.parse(JSON.stringify(s.added[0])), { kind: 'custom', name: 'Emporium', date: '2020-12-24', amount: 47.9, items: [] });
  assert.match(view.text, /You spent \$47\.90 at Emporium/);
  assert.deepEqual([view.busy, view.error], [false, false]);
});

test('no total: the card is added at 0 with focus on its amount', async () => {
  const s = sandbox({ export: () => answer(200, 'EMPORIUM\nEars 34.99') });
  await s.scan();
  assert.equal(s.added[0].amount, 0);
  assert.deepEqual(s.renders, ['[data-field="extra-amount"][data-id="7"]']);
});

test('the temporary Doc is deleted when reading it fails; a failed delete does not lose the receipt', async () => {
  const failed = sandbox({ export: () => answer(500) });
  const view = await failed.scan();
  assert.deepEqual(steps(failed), ['upload', 'export', 'delete']);
  assert.equal(failed.added.length, 0);
  assert.deepEqual([view.error, view.busy], [true, false]);
  const kept = sandbox({ delete: () => answer(500) });
  await kept.scan();
  assert.equal(kept.added.length, 1);
});

test('bad answers, no connection and blank photos add nothing and say why', async () => {
  const cases = [
    [{ upload: () => answer(200, {}) }, /unexpected answer/], [{ upload: () => answer(403) }, /error 403/],
    [{ upload: () => { throw new TypeError('Load failed'); } }, /No connection/], [{ export: () => answer(200, '\uFEFF\n') }, /No text found/],
  ];
  for (const [drive, message] of cases) {
    const s = sandbox(drive);
    const view = await s.scan();
    assert.equal(s.added.length, 0);
    assert.equal(view.error, true);
    assert.match(view.text, message);
  }
});

test('a receipt never lands in another trip opened while it was being read', async () => {
  const s = sandbox({ export: ctx => { ctx.loadedSheetName = 'Trip B'; return answer(200, RECEIPT); } });
  assert.match((await s.scan()).text, /another trip/);
  assert.equal(s.added.length, 0);
});

test('the button: camera when signed in, a message when signed out, a new token first when the old one ran out', async () => {
  const ok = sandbox();
  await ok.scanReceipt();
  assert.deepEqual([ok.clicks, ok.input.capture, ok.input.accept], [1, 'environment', 'image/*']);
  const out = sandbox();
  out.signedIn = false;
  await out.scanReceipt();
  assert.equal(out.clicks, 0);
  assert.match(vm.runInContext('rcView()', out).text, /Sign in with Google/);
  const expired = sandbox({ upload: () => answer(401) });
  await expired.scan(); // Google rejects the token: the next tap renews it
  await expired.scanReceipt();
  assert.deepEqual([expired.asked, expired.clicks], [1, 0]);
});

test('today is the local date', () => {
  assert.equal(sandbox().rcToday(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
});
