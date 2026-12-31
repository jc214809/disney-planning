// The app version: what the Trips tab and account menu say (js/app/version.js), and what the deploy writes (scripts/stamp-version.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { vrParse, vrView } = require('../js/app/version.js');
const { stampHtml } = require('../scripts/stamp-version.js');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const V127 = { number: 127, date: '2026-12-25' };
const V128 = { number: 128, date: '2026-12-26' };

test('only a number and a date is a version', () => {
  assert.deepEqual(vrParse('127 2026-12-25'), V127);
  for (const bad of ['', null, undefined, '127', '0 2026-12-25', '<b>1</b> 2026-12-25', {}]) assert.equal(vrParse(bad), null);
});

test('the view: latest, newer available, failed, busy, local copy', () => {
  const view = (latest, phase) => vrView(V127, { latest, phase });
  assert.deepEqual(view(V127, 'checked'), { name: 'Version 127 · Dec 25, 2026', status: 'You have the latest version', button: 'Check again', update: false });
  assert.deepEqual([view(V128, 'checked').status, view(V128, 'checked').button, view(V128, 'checked').update], ['Version 128 is available', 'Update', true]);
  assert.match(view(null, 'failed').status, /^Couldn't check/);
  assert.equal(view(null, 'failed').button, 'Check again');
  assert.equal(view(null, 'checking').button, '');
  assert.deepEqual([vrView(null, { latest: null, phase: 'checking' }).name, vrView(null, { latest: null, phase: 'checking' }).button], ['Development copy', '']);
});

test('the deploy stamps the page and every local script and stylesheet, nothing else', () => {
  const out = stampHtml(html, '127', '2026-12-25');
  assert.ok(out.includes('<meta name="app-version" content="127 2026-12-25">'));
  const local = [...html.matchAll(/<(?:script|link rel="stylesheet")[^>]*(?:src|href)="(?!https?:)([^"]+)"/g)].map(m => m[1]);
  assert.ok(local.length > 90, `${local.length} local files`);
  for (const file of local) assert.ok(out.includes(`"${file}?v=127"`), file);
  assert.equal(out.split('?v=127').length - 1, local.length);
  assert.throws(() => stampHtml(html, '', '2026-12-25'), /Bad version/);
  assert.throws(() => stampHtml(out, '128', '2026-12-26'), /exactly one/);
});

test('the deploy counts versions from the full history, after the tests and before the upload', () => {
  const yml = fs.readFileSync(path.join(root, '.github/workflows/deploy.yml'), 'utf8');
  assert.match(yml, /fetch-depth: 0/, 'a shallow checkout would count 1');
  const at = ['Run tests', 'stamp-version.js', 'upload-pages-artifact'].map(s => yml.indexOf(s));
  assert.ok(at[0] > 0 && at[0] < at[1] && at[1] < at[2]);
});

// The DOM side against a fake page.
async function page({ answer, dirty = false, saving = false, signedIn = true, confirm = true }) {
  const part = () => ({ textContent: '', hidden: false, addEventListener(_, fn) { this.click = fn; } });
  const parts = { b: part(), small: part(), button: part() };
  const box = { querySelector: s => parts[s], classList: { toggle() {} } };
  const log = { urls: [], reloads: 0, asked: 0 };
  const context = {
    document: { querySelector: () => ({ content: '127 2026-12-25' }), querySelectorAll: () => [box], addEventListener() {} },
    window: { location: { pathname: '/app/', reload: () => { log.reloads++; } }, confirm: () => { log.asked++; return confirm; } },
    fetch: async url => { log.urls.push(url); return answer(url); },
    console: { warn() {} }, stateDirty: dirty, saveInFlight: saving, signedIn, AbortController, setTimeout, clearTimeout, Date,
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'js/app/version.js'), 'utf8'), context);
  const settle = () => new Promise(resolve => { setTimeout(resolve, 5); });
  await settle();
  return { parts, log, click: async () => { parts.button.click(); await settle(); } };
}
const ok = body => ({ ok: true, json: async () => body, text: async () => '' });
const newer = () => ok({ version: '128 2026-12-26' });

test('Update fetches the fresh page, then reloads', async () => {
  const p = await page({ answer: newer });
  assert.equal(p.parts.small.textContent, 'Version 128 is available');
  await p.click();
  assert.deepEqual([p.log.urls.at(-1), p.log.reloads, p.log.asked], ['/app/', 1, 0]);
});

test('unsaved changes: Update asks first; during a save it waits', async () => {
  const no = await page({ answer: newer, dirty: true, confirm: false });
  await no.click();
  assert.deepEqual([no.log.asked, no.log.reloads], [1, 0]);
  const out = await page({ answer: newer, signedIn: false, confirm: false });
  await out.click();
  assert.deepEqual([out.log.asked, out.log.reloads], [1, 0], 'signed out: changes are not tracked');
  const yes = await page({ answer: newer, dirty: true });
  await yes.click();
  assert.equal(yes.log.reloads, 1);
  const saving = await page({ answer: newer, saving: true });
  await saving.click();
  assert.equal(saving.log.reloads, 0);
  assert.match(saving.parts.small.textContent, /saving/);
});

test('offline, an error page or a bad version.json: says it could not check, never "latest"', async () => {
  const answers = [() => { throw new TypeError('offline'); }, () => ({ ok: false, status: 404 }), () => ok({}), () => ok(null), () => ({ ok: true, json: async () => { throw new SyntaxError('html'); } })];
  for (const answer of answers) {
    const p = await page({ answer });
    assert.match(p.parts.small.textContent, /^Couldn't check/);
    assert.equal(p.parts.button.textContent, 'Check again');
  }
});
