// The app logo: one inline #app-logo-mark symbol in index.html whose shapes take theme colours (css/logo.css, var(--c-*) only, so
// the mark follows the theme), the Waltograph font file the wordmark needs, and the desktop top bar showing it before the trip name.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(repoRoot, 'css/logo.css'), 'utf8');

const symbol = (html.match(/<symbol id="app-logo-mark"[\s\S]*?<\/symbol>/g) || []);

test('index.html has exactly one #app-logo-mark symbol, with no hardcoded colours', () => {
  assert.equal(symbol.length, 1);
  assert.doesNotMatch(symbol[0], /\b(fill|stroke)=/, 'colours belong in css/logo.css so they follow the theme');
});

test('every lg-* class the mark uses is coloured in css/logo.css from the theme roles', () => {
  const used = new Set(symbol[0].match(/\blg-[a-z]+\b/g));
  assert.ok(used.size > 0);
  for (const cls of used) {
    const rule = css.match(new RegExp(`\\.${cls} \\{([^}]*)\\}`));
    assert.ok(rule, `.${cls} has no rule`);
    assert.match(rule[1], /var\(--c-[a-z-]+\)/, `.${cls} must use a theme role`);
  }
});

test('the wordmark font file exists', () => {
  const src = css.match(/url\('\.\.\/([^']+)'\)/);
  assert.ok(src, 'no @font-face url');
  assert.ok(fs.statSync(path.join(repoRoot, src[1])).size > 0);
});

test('the desktop top bar starts with the logo, then the trip name', () => {
  const bar = html.slice(html.indexOf('<div class="desk-bar">'));
  const brand = bar.indexOf('class="dk-brand"');
  assert.ok(brand > 0, 'no .dk-brand in the top bar');
  assert.ok(brand < bar.indexOf('class="dk-bar-name"'));
  assert.match(bar, /class="dk-brand" role="img" aria-label="Disney Trip Planner"/);
  assert.match(bar, /<use href="#app-logo-mark"\/>/);
});

test('below 1200px the desktop bar hides the wordmark, so it keeps to one row', () => {
  const desk = fs.readFileSync(path.join(repoRoot, 'css/desk.css'), 'utf8');
  assert.match(desk, /@media \(max-width: 1199px\) \{ \.dk-brand \.app-word \{ display: none; \} \}/);
});

test('the phone trip pill starts with the mark, hidden from screen readers (the button has its own label)', () => {
  const pill = html.match(/<button type="button" class="ps-trip"[\s\S]*?<\/button>/);
  assert.ok(pill, 'no .ps-trip button');
  const mark = pill[0].indexOf('class="app-mark ps-mark"');
  assert.ok(mark > 0, 'no .ps-mark inside .ps-trip');
  assert.ok(mark < pill[0].indexOf('class="ps-name"'));
  assert.match(pill[0], /class="app-mark ps-mark"[^>]*aria-hidden="true"[^>]*><use href="#app-logo-mark"\/>/);
});
