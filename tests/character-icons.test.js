// Character dining lineups (data/dining-data.json characterDining) and their face icons (icons/characters/): every emoji a lineup
// names exists, every icon is used by some lineup (so none ship unused), and each curated lineup has the agreed shape.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const ICON_DIR = 'icons/characters';
const restaurants = JSON.parse(fs.readFileSync(path.join(repoRoot, 'data/dining-data.json'), 'utf8'));
const iconFiles = fs.readdirSync(path.join(repoRoot, ICON_DIR)).filter((f) => !f.startsWith('.'));
const lineups = restaurants.filter((r) => Array.isArray(r.characterDining?.characters));

function pngSize(file) {
  const buf = fs.readFileSync(path.join(repoRoot, ICON_DIR, file));
  if (buf.subarray(1, 4).toString('latin1') !== 'PNG') return null;
  return `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
}

test('every character restaurant has a curated lineup, and only character restaurants do', () => {
  const flagged = restaurants.filter((r) => r.characters && !r.closed).map((r) => r.name);
  assert.deepEqual(lineups.map((r) => r.name).sort(), flagged.sort());
});

test('every emoji a lineup names is a file in icons/characters/', () => {
  const have = new Set(iconFiles);
  for (const r of lineups) {
    for (const c of r.characterDining.characters) assert.ok(have.has(c.emoji), `${r.name}: ${c.name} -> ${c.emoji} is missing`);
  }
});

test('every file in icons/characters/ is used by a lineup', () => {
  const used = new Set(lineups.flatMap((r) => r.characterDining.characters.map((c) => c.emoji)));
  assert.deepEqual(iconFiles.filter((f) => !used.has(f)), []);
});

test('character icons are 128x128 PNGs', () => {
  for (const f of iconFiles) assert.equal(pngSize(f), '128x128', f);
});

test('each lineup has the curated fields, typed', () => {
  for (const r of lineups) {
    const b = r.characterDining;
    assert.ok(Array.isArray(b.meals) && b.meals.length, `${r.name}: meals`);
    assert.equal(typeof b.theme, 'string', `${r.name}: theme`);
    assert.equal(typeof b.rotatingLineup, 'boolean', `${r.name}: rotatingLineup`);
    assert.equal(typeof b.seasonal, 'boolean', `${r.name}: seasonal`);
    assert.match(b.lastVerified, /^\d{4}-\d{2}-\d{2}$/, `${r.name}: lastVerified`);
    assert.ok(b.characters.length, `${r.name}: no characters`);
    const names = b.characters.map((c) => c.name);
    assert.equal(new Set(names).size, names.length, `${r.name}: a character is listed twice`);
    for (const c of b.characters) {
      assert.ok(c.name && typeof c.costume === 'string', `${r.name}: ${JSON.stringify(c)}`);
      assert.equal(typeof c.costumeMatch, 'boolean', `${r.name}: ${c.name} costumeMatch`);
    }
  }
});
