// js/app/app-core.js: where the app loads dining data from (published data-branch copy vs the repo copy) and the fallback.
const test = require('node:test');
const assert = require('node:assert/strict');
const { DINING_DATA_PUBLISHED, DINING_DATA_REPO, diningDataSources, fetchDiningData } = require('../js/app/app-core.js');

test('live site reads the published copy first, local runs the repo copy first', () => {
  assert.deepEqual(diningDataSources('jc214809.github.io'), [DINING_DATA_PUBLISHED, DINING_DATA_REPO]);
  for (const host of ['localhost', '127.0.0.1', '']) {
    assert.deepEqual(diningDataSources(host), [DINING_DATA_REPO, DINING_DATA_PUBLISHED], host);
  }
  assert.match(DINING_DATA_PUBLISHED, /\/disney-planning\/data\/dining-data\.json$/);
});

function fakeFetch(answers) {
  const asked = [];
  const fn = async (url) => {
    asked.push(url);
    const a = answers[url];
    if (a instanceof Error) throw a;
    return { ok: a.status === 200, status: a.status, json: async () => (a.body instanceof Error ? Promise.reject(a.body) : a.body) };
  };
  return { fn, asked };
}

test('uses the first source that answers with restaurants', async () => {
  const { fn, asked } = fakeFetch({ a: { status: 200, body: [{ id: 'x' }] }, b: { status: 200, body: [{ id: 'y' }] } });
  assert.deepEqual(await fetchDiningData(fn, ['a', 'b']), [{ id: 'x' }]);
  assert.deepEqual(asked, ['a']);
});

test('falls back on a network error, a bad status, bad JSON or an empty/odd body', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const good = { status: 200, body: [{ id: 'y' }] };
  for (const bad of [new Error('offline'), { status: 404 }, { status: 200, body: new SyntaxError('bad json') },
    { status: 200, body: [] }, { status: 200, body: { byDate: {} } }]) {
    const { fn, asked } = fakeFetch({ a: bad, b: good });
    assert.deepEqual(await fetchDiningData(fn, ['a', 'b']), [{ id: 'y' }]);
    assert.deepEqual(asked, ['a', 'b']);
  }
});

test('empty list when every source fails', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const { fn } = fakeFetch({ a: { status: 500 }, b: new Error('offline') });
  assert.deepEqual(await fetchDiningData(fn, ['a', 'b']), []);
  assert.equal(warn.mock.callCount(), 2);
});
