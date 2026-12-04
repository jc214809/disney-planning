// Every tracked css/*.css file is linked exactly once in index.html, and every linked
// stylesheet exists, so a new CSS file cannot be left out of the page.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');

function trackedStylesheets() {
  const out = execFileSync('git', ['ls-files', '-z', 'css'], { cwd: repoRoot, encoding: 'utf8' });
  return out.split('\0').filter((f) => f.endsWith('.css'));
}

function linkedStylesheets() {
  const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
  return [...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((href) => !/^https?:/.test(href));
}

test('every css/*.css file is linked exactly once in index.html', () => {
  const linked = linkedStylesheets();
  for (const file of trackedStylesheets()) {
    const n = linked.filter((href) => href === file).length;
    assert.equal(n, 1, `${file} is linked ${n} times in index.html (expected once)`);
  }
});

test('every linked stylesheet exists', () => {
  for (const href of linkedStylesheets()) {
    assert.ok(fs.existsSync(path.join(repoRoot, href)), `index.html links ${href}, which does not exist`);
  }
});
