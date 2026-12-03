// Lint config. See docs/CODE-HEALTH-PLAN.md. The app is plain <script> tags sharing globals,
// so the cross-file names are declared below (not turned off), and the structural rules are a
// ratchet: existing offenders carry `// eslint-disable-next-line <rule>`, new code may not.
import js from '@eslint/js';
import globals from 'globals';

// Names one script defines at top level and another script (or the screenshot helper) uses.
const apiGlobals = {
  loadSpecialEvents: 'readonly', getEventsForDate: 'readonly', loadPlannerData: 'readonly', specialEventsReady: 'readonly',
};
const appGlobals = {
  applyAppState: 'readonly', blankAppState: 'readonly', getAppState: 'readonly', resortSelectHtml: 'readonly',
  budget: 'readonly', addDining: 'readonly', diningData: 'readonly', renderDining: 'readonly',
  recalcTotals: 'readonly', diningMealPrice: 'readonly',
};
const plannerDataGlobals = { processParkSchedules: 'readonly' };
const sheetsGlobals = { markDirty: 'readonly', refreshSheetsTabName: 'readonly' };
const tripSortGlobals = {
  tripStartDate: 'readonly', tripStartDates: 'readonly', formatTripDates: 'readonly',
  tripOptionsHtml: 'readonly', sortSheetNames: 'readonly',
};
// From the gitignored config.js and the Google scripts loaded in index.html.
const externalGlobals = { GOOGLE_CLIENT_ID: 'readonly', GOOGLE_API_KEY: 'readonly', gapi: 'readonly', google: 'readonly' };

const scriptFile = (file, extra) => ({
  files: [file],
  languageOptions: { sourceType: 'script', globals: { ...globals.browser, ...extra } },
});

export default [
  { ignores: ['node_modules/**', 'config.js', 'events-data.json'] },
  js.configs.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      complexity: ['error', 10],
      'max-statements': ['error', 50],
      'max-params': ['error', 7],
      'max-depth': ['error', 4],
      // Top-level declarations are globals shared with other scripts and index.html handlers, so
      // they are not "unused" (vars: local); unused locals, parameters and catch bindings still are.
      'no-unused-vars': ['error', { vars: 'local', caughtErrorsIgnorePattern: '^_' }],
    },
  },
  scriptFile('api.js', { ...appGlobals, ...sheetsGlobals, ...plannerDataGlobals }),
  scriptFile('app.js', { ...apiGlobals, ...sheetsGlobals }),
  scriptFile('sheets.js', { ...appGlobals, ...tripSortGlobals, ...externalGlobals, ...apiGlobals }),
  // trip-sort.js also runs under Node's require (tests), hence `module`.
  scriptFile('trip-sort.js', { module: 'writable' }),
  // planner-data.js also runs under Node's require (tests), hence `module`.
  scriptFile('planner-data.js', { module: 'writable' }),
  scriptFile('config.example.js', {}),
  {
    // Playwright's page.evaluate callbacks run in the page, so they see the browser and app globals.
    files: ['scripts/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { ...globals.node, ...globals.browser, ...appGlobals },
    },
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
  },
];
