// Theme names and persistence. The colour roles live in css/theme.css (see docs/dev/redesign.md).
// The inline <script> in index.html's <head> holds a copy of this list so the theme is set before
// first paint; tests/theme.test.js asserts the two lists match.
const THEMES = { castle: 'Castle Morning', 'main-street': 'Main Street', 'park-day': 'Park Day' };
const DEFAULT_THEME = 'castle';
const THEME_STORAGE_KEY = 'theme';

function resolveTheme(value) {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(THEMES, value) ? value : DEFAULT_THEME;
}

// Applies a theme and saves it for this device. Storage may be blocked; the theme still applies.
function setTheme(name) {
  const theme = resolveTheme(name);
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch (e) {
    console.warn('Could not save theme', e);
  }
  return theme;
}

if (typeof module !== 'undefined') {
  module.exports = { THEMES, DEFAULT_THEME, THEME_STORAGE_KEY, resolveTheme, setTheme };
}
