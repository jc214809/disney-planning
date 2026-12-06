// The app's local <script>s are classic scripts sharing one global scope. A top-level const / let / class whose name is
// declared at the top level of another script throws "Identifier has already been declared" in the browser and that
// whole file never runs (Node tests load each file alone, so they cannot see it). This happened with `isoDate` in
// trip-sort.js vs planner-data.js and broke Google sign-in.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script[^>]*\ssrc="(js\/[^"]+)"/g)].map(m => m[1]);

// Top-level declarations: those starting at column 0 (code inside blocks is indented in this repo).
function topLevelNames(file) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  return [...src.matchAll(/^(const|let|class|function|async function)\s+([A-Za-z_$][\w$]*)/gm)].map(m => ({ kind: m[1], name: m[2] }));
}

test('index.html loads the local scripts this test checks', () => {
  assert.ok(scripts.includes('js/sheets/trip-sort.js') && scripts.includes('js/planner/planner-data.js'));
});

test('no top-level const / let / class name is declared in two classic scripts', () => {
  const seen = new Map(); // name -> [{ file, kind }]
  for (const file of scripts) {
    for (const { kind, name } of topLevelNames(file)) {
      if (!seen.has(name)) seen.set(name, []);
      seen.get(name).push({ file, kind });
    }
  }
  const clashes = [...seen]
    .filter(([, decls]) => new Set(decls.map(d => d.file)).size > 1 && decls.some(d => !d.kind.endsWith('function')))
    .map(([name, decls]) => `${name}: ${decls.map(d => `${d.file} (${d.kind})`).join(', ')}`);
  assert.deepEqual(clashes, []);
});
