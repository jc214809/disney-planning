// Source files stay at most MAX_LINES long. Today's offenders are held at their current length
// (a file may shrink but not grow); when one shrinks, lower its cap. See docs/CODE-HEALTH-PLAN.md.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const MAX_LINES = 600;
const ALLOWLIST = {
  'style.css': 2512,
  'app.js': 1423,
  'sheets.js': 959,
  'scrape-events.py': 827,
};

const repoRoot = path.resolve(__dirname, '..');

function trackedSourceFiles() {
  const out = execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot, encoding: 'utf8' });
  return out
    .split('\0')
    .filter((f) => /\.(js|py|css)$/.test(f) && !f.startsWith('tests/'));
}

function lineCount(file) {
  const text = fs.readFileSync(path.join(repoRoot, file), 'utf8');
  return text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
}

test('source files are within the length limit', () => {
  const tooLong = [];
  for (const file of trackedSourceFiles()) {
    const cap = ALLOWLIST[file] ?? MAX_LINES;
    const n = lineCount(file);
    if (n > cap) tooLong.push(`${file}: ${n} lines, limit ${cap}`);
  }
  assert.deepEqual(tooLong, [], `over the limit (split the file; do not raise a cap):\n${tooLong.join('\n')}`);
});

test('allowlisted files are still at their cap', () => {
  const stale = [];
  const tracked = new Set(trackedSourceFiles());
  for (const [file, cap] of Object.entries(ALLOWLIST)) {
    if (!tracked.has(file)) {
      stale.push(`${file}: not a tracked source file, remove it from ALLOWLIST`);
      continue;
    }
    const n = lineCount(file);
    if (n < cap) stale.push(`${file}: now ${n} lines, lower its cap from ${cap} to ${n}${n <= MAX_LINES ? ' or remove it' : ''}`);
  }
  assert.deepEqual(stale, [], `allowlist is stale:\n${stale.join('\n')}`);
});
