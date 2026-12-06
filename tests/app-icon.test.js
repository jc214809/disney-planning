// The home-screen icon and name: index.html links the manifest and a PNG apple-touch-icon (iOS ignores SVG there),
// every icon the manifest lists exists as a PNG of its declared size, and the short name fits under an icon.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

function headHref(rel) {
  const m = html.match(new RegExp(`<link\\b[^>]*\\brel="${rel}"[^>]*\\bhref="([^"]+)"`));
  return m && m[1];
}

function metaContent(name) {
  const m = html.match(new RegExp(`<meta\\b[^>]*\\bname="${name}"[^>]*\\bcontent="([^"]+)"`));
  return m && m[1];
}

// Width and height from a PNG's IHDR chunk (bytes 16-23); null when the file is not a PNG.
function pngSize(file) {
  const buf = fs.readFileSync(path.join(repoRoot, file));
  if (buf.subarray(1, 4).toString('latin1') !== 'PNG') return null;
  return `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
}

test('index.html links a 180x180 PNG apple-touch-icon', () => {
  const href = headHref('apple-touch-icon');
  assert.ok(href, 'no apple-touch-icon link');
  assert.equal(pngSize(href), '180x180');
});

test('every manifest icon is a PNG of its declared size, with a 512 any and a maskable icon', () => {
  const href = headHref('manifest');
  assert.ok(href, 'no manifest link');
  const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, href), 'utf8'));
  for (const icon of manifest.icons) {
    assert.equal(icon.type, 'image/png', icon.src);
    assert.equal(pngSize(icon.src), icon.sizes, icon.src);
  }
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
});

test('tapping a box never zooms the page, in the browser and from the home-screen icon (one viewport for both)', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, headHref('manifest')), 'utf8'));
  assert.equal(manifest.start_url, './');
  assert.equal(metaContent('viewport'), 'width=device-width, initial-scale=1.0, maximum-scale=1.0');
  assert.doesNotMatch(html, /homescreen/, 'no separate home-screen launch handling');
});

test('the home-screen name is set once and fits under an icon', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, headHref('manifest')), 'utf8'));
  assert.equal(metaContent('apple-mobile-web-app-title'), manifest.short_name);
  assert.equal(metaContent('application-name'), manifest.short_name);
  assert.ok(manifest.short_name.length <= 12, `"${manifest.short_name}" is truncated on the home screen`);
});
