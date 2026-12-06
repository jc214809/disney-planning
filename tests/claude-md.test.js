// CLAUDE.md must stay slim: feature detail lives in docs/dev/*.md.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const text = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8');

test('CLAUDE.md is under 16,000 characters', () => {
  assert.ok(text.length < 16000, `CLAUDE.md is ${text.length} characters; move detail into docs/dev/*.md`);
});

test('every docs/dev note referenced in CLAUDE.md exists', () => {
  const refs = new Set(text.match(/docs\/dev\/[\w.-]+\.md/g) || []);
  assert.ok(refs.size > 0, 'CLAUDE.md should list its topic notes');
  for (const ref of refs) {
    assert.ok(fs.existsSync(path.join(root, ref)), `${ref} is referenced in CLAUDE.md but missing`);
  }
});
