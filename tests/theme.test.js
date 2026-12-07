// css/theme.css colour roles: every theme defines the same roles, text pairs meet WCAG contrast,
// and the theme list in index.html's head script matches THEMES in js/app/theme.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { THEMES, DEFAULT_THEME, resolveTheme } = require('../js/app/theme.js');

const repoRoot = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(repoRoot, 'css/theme.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// { castle: { bg: '#f3f6fb', 'on-primary': ... }, ... } keyed by data-theme value.
function parseThemes() {
  const out = {};
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const key = selector.match(/\[data-theme="([^"]+)"\]/)[1];
    out[key] = Object.fromEntries([...body.matchAll(/--c-([a-z-]+):\s*([^;]+?)\s*;/g)].map((m) => [m[1], m[2]]));
  }
  return out;
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [foreground role, background role, minimum ratio]: 4.5 for text, 3 for non-text UI.
const PAIRS = [
  ['ink', 'bg', 4.5], ['ink', 'surface', 4.5], ['ink', 'raised', 4.5], ['ink', 'sel', 4.5],
  ['muted', 'surface', 4.5], ['muted', 'bg', 4.5],
  ['on-primary', 'primary', 4.5], ['head-ink', 'head', 4.5], ['countdown', 'head', 4.5],
  ['good', 'good-soft', 4.5], ['accent', 'accent-soft', 4.5],
  ['accent', 'surface', 4.5], ['good', 'surface', 4.5], ['primary', 'surface', 3],
  ['on-primary', 'accent', 4.5], // the filled credits-warning badge on the Dining cards (css/character-dining.css)
  // Lightning Lane header pills (css/phone-budget.css): pass colour text on a 12% tint of itself over the surface; 5:1 on the plain
  // surface leaves room for the tint.
  ['ll-multi', 'surface', 5], ['ll-single', 'surface', 5], ['ll-premier', 'surface', 5],
];

// Known failures, reported to the owner rather than changing palette values: "<theme> <fg>/<bg>" -> reason.
const EXCEPTIONS = {};

const themes = parseThemes();

test('css/theme.css defines castle, main-street and park-day', () => {
  assert.deepEqual(Object.keys(themes).sort(), Object.keys(THEMES).sort());
});

test('every theme defines the same roles', () => {
  const roles = (t) => Object.keys(themes[t]).sort();
  const castle = roles('castle');
  assert.equal(castle.length, 21);
  for (const t of Object.keys(themes)) assert.deepEqual(roles(t), castle, `${t} roles differ from castle`);
});

test('park-day head-ink on its solid head-btn meets 4.5:1', () => {
  const r = themes['park-day'];
  assert.ok(contrast(r['head-ink'], r['head-btn']) >= 4.5);
});

test('the default theme is castle and is also the :root block', () => {
  assert.equal(DEFAULT_THEME, 'castle');
  assert.match(css, /:root,\s*\[data-theme="castle"\]\s*\{/);
});

for (const [name, roles] of Object.entries(themes)) {
  for (const [fg, bg, min] of PAIRS) {
    const id = `${name} ${fg}/${bg}`;
    test(`contrast ${id} >= ${min}`, (t) => {
      if (!/^#[0-9a-f]{6}$/i.test(roles[fg]) || !/^#[0-9a-f]{6}$/i.test(roles[bg])) return t.skip('non-hex colour');
      const ratio = contrast(roles[fg], roles[bg]);
      if (id in EXCEPTIONS) {
        t.diagnostic(`known exception: ${EXCEPTIONS[id]} (ratio ${ratio.toFixed(2)})`);
        return;
      }
      assert.ok(ratio >= min, `${id} is ${ratio.toFixed(2)}:1, needs ${min}:1`);
    });
  }
}

test('index.html head script lists the same themes as THEMES and defaults to castle', () => {
  const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
  const head = html.split('</head>')[0];
  const list = head.match(/var themes = \[([^\]]*)\]/)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));
  assert.deepEqual(list, Object.keys(THEMES));
  assert.match(head, /t = 'castle'/);
  assert.ok(head.indexOf('css/theme.css') > head.indexOf('var themes'), 'head script must run before the stylesheets');
  assert.ok(head.indexOf('css/theme.css') < head.indexOf('css/base.css'), 'theme.css must be linked before base.css');
});

test('resolveTheme returns known themes and falls back to castle', () => {
  for (const key of Object.keys(THEMES)) assert.equal(resolveTheme(key), key);
  for (const bad of [null, undefined, '', 'glow', 'Castle', 'toString', '__proto__', 42, {}]) {
    assert.equal(resolveTheme(bad), 'castle', String(bad));
  }
});

test('setTheme applies and saves a valid theme, falls back for unknown, survives blocked storage', () => {
  const { setTheme } = require('../js/app/theme.js');
  const saved = {};
  global.document = { documentElement: { dataset: {} } };
  global.localStorage = { setItem: (k, v) => { saved[k] = v; } };
  assert.equal(setTheme('park-day'), 'park-day');
  assert.equal(global.document.documentElement.dataset.theme, 'park-day');
  assert.equal(saved.theme, 'park-day');
  assert.equal(setTheme('nope'), 'castle');
  assert.equal(saved.theme, 'castle');
  global.localStorage = { setItem: () => { throw new Error('blocked'); } };
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(setTheme('main-street'), 'main-street');
  } finally {
    console.warn = warn;
  }
  assert.equal(global.document.documentElement.dataset.theme, 'main-street');
  delete global.document;
  delete global.localStorage;
});
