/**
 * Google Sheets integration — Disney Trip Planner
 *
 * Flow:
 *   1. gapi + GIS load → "Sign in" button appears in header top-right.
 *   2. User clicks Sign in → OAuth popup → avatar + name shown.
 *   3. On sign-in: search Drive for "Disney Trip Planner" spreadsheet.
 *      Found → open it. Not found → create it with a "Sheet1" tab.
 *   4. Sheets panel shows tab dropdown + Save / Load / Rename / New tab.
 *   5. Clicking avatar shows a mini dropdown with Sign out.
 *
 * GOOGLE_CLIENT_ID and GOOGLE_API_KEY loaded from config.js (gitignored).
 *
 * The integration is split across classic scripts that share globals, loaded in this order (see index.html):
 *   sheets-model.js  pure save/load rules (Node-tested)        sheets-data.js   dirty flag, Save, Load, Rename
 *   sheets-auth.js   this file: sign-in, shared state          sheets-trips.js  dropdowns, tab list, Delete, New Trip
 *   sheets-ui.js     event wiring, runs on DOMContentLoaded
 */

const SCOPES        = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.profile';
const WORKBOOK_NAME = 'Disney Trip Planner';
const DISCOVERY_DOCS = [
  'https://sheets.googleapis.com/$discovery/rest?version=v4',
  'https://www.googleapis.com/discovery/v1/apis/drive/v3/rest',
];

// ── State ─────────────────────────────────────────────────────────────────────
let gapiReady            = false;
let gisReady             = false;
let tokenClient          = null;
let currentSpreadsheetId = null;
let currentSheetName     = null;
let signedIn             = false;
let stateDirty           = false;

// ── gapi / GIS bootstrap ──────────────────────────────────────────────────────
function gapiLoaded() {
  gapi.load('client', async () => {
    await gapi.client.init({ apiKey: GOOGLE_API_KEY, discoveryDocs: DISCOVERY_DOCS });
    gapiReady = true;
    checkReady();
  });
}

function gisLoaded() {
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope:     SCOPES,
    callback:  () => {},
  });


  gisReady = true;
  checkReady();
}

function silentReconnect(savedId, savedEmail) {
  // Try to get a fresh access token silently (no popup).
  // Works as long as the user has an active Google session cookie in the browser.
  // Falls back to the reconnect button if the session has expired.
  tokenClient.callback = async (resp) => {
    if (resp.error || resp.error_description) {
      showReconnectPrompt();
      return;
    }
    try {
      gapi.client.setToken({ access_token: resp.access_token });
      await autoReconnect(savedId);
    } catch (_) {
      showReconnectPrompt();
    }
  };
  try {
    tokenClient.requestAccessToken({ prompt: 'none', login_hint: savedEmail || '' });
  } catch (_) {
    showReconnectPrompt();
  }
}

function checkReady() {
  if (!gapiReady || !gisReady) return;
  renderAuthButton();

  const savedId    = localStorage.getItem('sheets_spreadsheet_id');
  const savedEmail = localStorage.getItem('sheets_user_email');
  if (savedId) {
    silentReconnect(savedId, savedEmail);
  }
}

function showReconnectPrompt() {
  const btn = document.getElementById('google-auth-btn');
  if (!btn) return;
  btn.hidden = false;
  const savedEmail = localStorage.getItem('sheets_user_email') || '';
  btn.innerHTML = `<svg class="g-logo" viewBox="0 0 24 24" width="16" height="16"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg><span class="g-name">Reconnect${savedEmail ? ' · ' + savedEmail.split('@')[0] : ''}</span>`;
  btn.title = 'Click to reconnect' + (savedEmail ? ' as ' + savedEmail : '');
}

// ── Auth ──────────────────────────────────────────────────────────────────────
function ensureToken() {
  return new Promise((resolve, reject) => {
    if (gapi.client.getToken()) { resolve(); return; }
    tokenClient.callback = (resp) => {
      if (resp.error) { reject(new Error(resp.error)); return; }
      resolve();
    };
    tokenClient.requestAccessToken({ prompt: 'select_account' });
  });
}

async function signIn() {
  try {
    await ensureToken();
  } catch (e) {
    setSheetsStatus('Sign-in failed: ' + e.message, true);
    return;
  }
  signedIn = true;
  await loadUserProfile();
  await findOrCreateWorkbook();
}

function signOut() {
  const token = gapi.client.getToken();
  if (token) google.accounts.oauth2.revoke(token.access_token, () => {});
  gapi.client.setToken(null);
  signedIn = false;
  currentSpreadsheetId = null;
  currentSheetName     = null;
  localStorage.removeItem('sheets_spreadsheet_id');
  localStorage.removeItem('sheets_tab_name');
  localStorage.removeItem('sheets_user_email');
  renderAuthButton();
  hideSheetsControls();
  setSheetsStatus('');
  closeUserMenu();
  clearDirty();

  // Reset all app state since it can no longer be saved
  if (typeof applyAppState === 'function') {
    applyAppState({
      startDate: '',
      endDate: '',
      travelers: 1,
      flights: 0,
      flightsMode: 'person',
      otherTransport: 0,
      annualPass: false,
      ticketPerPersonPerDay: 0,
      ticketChildPerDay: 0,
      skippedParkDays: [],
      hotels: [],
      mears: { enabled: false, under3: 0, ages3to9: 0, ages10plus: 0, ways: 2 },
      cruise: { ship: '', sailDate: '', nights: 0, cabinCost: 0, portFees: 0, onboard: 0 },
      activeParkFilters: ['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom'],
      showPremierPass: false,
      llspRiders: [],
      llmpIncluded: [],
      llppIncluded: [],
    });
  }
  document.getElementById('start-date').value = '';
  document.getElementById('end-date').value   = '';
  document.getElementById('planner').innerHTML = '';
}

// ── User profile ──────────────────────────────────────────────────────────────
async function loadUserProfile() {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: 'Bearer ' + gapi.client.getToken().access_token },
    });
    const info = await res.json();
    if (info.email) localStorage.setItem('sheets_user_email', info.email);
    renderAuthButton(info);
  } catch (_) {
    renderAuthButton();
  }
}

// ── Auth button rendering ──────────────────────────────────────────────────────
function renderAuthButton(userInfo = null) {
  const btn = document.getElementById('google-auth-btn');
  if (!btn) return;

  if (!gapiReady || !gisReady) {
    btn.hidden = true;
    return;
  }

  btn.hidden = false;

  if (signedIn && userInfo) {
    btn.innerHTML = userInfo.picture
      ? `<img class="g-avatar" src="${userInfo.picture}" alt="${userInfo.name}" referrerpolicy="no-referrer"><span class="g-name">${userInfo.given_name || userInfo.name}</span>`
      : `<span class="g-name">${userInfo.name}</span>`;
    btn.title = 'Signed in as ' + userInfo.email;
  } else if (signedIn) {
    btn.innerHTML = `<span class="g-name">Signed in</span>`;
  } else {
    btn.innerHTML = `<svg class="g-logo" viewBox="0 0 24 24" width="18" height="18"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg><span class="g-name">Sign in</span>`;
    btn.title = 'Sign in with Google';
  }
}

// ── User menu ──────────────────────────────────────────────────────────────────
function toggleUserMenu() {
  const menu = document.getElementById('google-user-menu');
  if (!menu) return;
  menu.hidden = !menu.hidden;
}

function closeUserMenu() {
  const menu = document.getElementById('google-user-menu');
  if (menu) menu.hidden = true;
}

// ── Find or create workbook ───────────────────────────────────────────────────
async function findOrCreateWorkbook() {
  setSheetsStatus('Looking for "' + WORKBOOK_NAME + '"…');
  try {
    // Search Drive for existing workbook created by this app
    const search = await gapi.client.drive.files.list({
      q: `name='${WORKBOOK_NAME}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`,
      fields: 'files(id,name)',
      spaces: 'drive',
      pageSize: 1,
    });

    let spreadsheetId;
    if (search.result.files.length > 0) {
      spreadsheetId = search.result.files[0].id;
      setSheetsStatus('Found existing workbook.');
    } else {
      setSheetsStatus('Creating "' + WORKBOOK_NAME + '"…');
      const created = await gapi.client.sheets.spreadsheets.create({
        resource: { properties: { title: WORKBOOK_NAME } },
      });
      spreadsheetId = created.result.spreadsheetId;
      setSheetsStatus('Created new workbook.');
    }

    currentSpreadsheetId = spreadsheetId;
    localStorage.setItem('sheets_spreadsheet_id', spreadsheetId);
    await loadSheetTabs();
  } catch (e) {
    setSheetsStatus('Error: ' + (e.result?.error?.message || e.message), true);
  }
}

async function autoReconnect(id) {
  try {
    signedIn = true;
    await loadUserProfile();
    currentSpreadsheetId = id;
    await loadSheetTabs();
  } catch (_) {
    signedIn = false;
    hideSheetsControls();
    setSheetsStatus('');
    showReconnectPrompt();
  }
}
