// Every icon the app points at must be tracked in git, or it never reaches the deployed site. Regression: .gitignore ignores *.png, so the
// Lightning Lane pass icons (icons/ll-*-source.png) worked locally and were missing on GitHub Pages.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' });
const tracked = new Set(git('ls-files', '-z', 'icons').split('\0').filter(Boolean));
const sources = git('ls-files', '-z', 'index.html', 'js', 'css').split('\0').filter((f) => /\.(html|js|css)$/.test(f));

test('every literal icons/… path in index.html, js/ and css/ is a tracked file', () => {
  const missing = [];
  for (const file of sources) {
    const text = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    for (const [ref] of text.matchAll(/icons\/[\w./-]+\.(?:png|svg)/g)) {
      if (!tracked.has(ref)) missing.push(`${file}: ${ref}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('the Lightning Lane pass icons (built from the pass kind) are tracked', () => {
  for (const kind of ['multi', 'single', 'premier']) assert.ok(tracked.has(`icons/ll-${kind}-source.png`), kind);
});
