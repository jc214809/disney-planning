/**
 * Google Sheets integration — Disney Trip Planner
 *
 * Flow:
 *   1. gapi + GIS load → the "Sign in with Google" buttons appear (phone Trips tab, desktop top bar).
 *   2. User clicks Sign in → OAuth popup → the account card / avatar menu shows the account.
 *   3. On sign-in: search Drive for "Disney Trip Planner" spreadsheet.
 *      Found → open it. Not found → create it with a "Sheet1" tab.
 *   4. The trips UI (trips-ui.js) lists the tabs: switch, New Trip, Rename, Delete, Save.
 *   5. Sign out is in the phone account card / desktop avatar menu.
 *
 * GOOGLE_CLIENT_ID and GOOGLE_API_KEY loaded from config.js (gitignored).
 *
 * The integration is split across classic scripts that share globals, loaded in this order (see index.html):
 *   sheets-model.js  pure save/load rules (Node-tested)        sheets-data.js   dirty flag, Save, Load, Rename
 *   sheets-auth.js   this file: sign-in, shared state          sheets-trips.js  dropdowns, tab list, Delete, New Trip
 *   sheets-ui.js     event wiring, runs on DOMContentLoaded
 *   trips-model.js / trips-render.js / trips-ui.js / new-trip.js   the trips and account UI (pure rules, markup, DOM side, New Trip sheet)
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
let loadedSheetName      = null;   // the tab whose data is on screen (set only after a successful load / create / rename); Save needs it to equal currentSheetName
let signedIn             = false;
let stateDirty           = false;
let accountInfo          = null;   // Google userinfo of the signed-in account ({ email, name, picture }), when it could be read
let reconnectPending     = false;  // a saved workbook is remembered but the Google session has expired: offer one-tap Reconnect
let tokenExpiresAt       = null;   // when the access token in gapi runs out (ms), when Google said; ensureToken asks for a new one after it

// The access token is kept on the device for its lifetime (sheets-model.js tokenCacheEntry / tokenFromCache) so a reopen needs no token request.
const TOKEN_STORAGE_KEY = 'sheets_access_token';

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

// ── Access token on the device ────────────────────────────────────────────────
// Puts a token Google just issued into gapi and keeps it (with its expiry) for the next reopen. Storage may be blocked: then it is just not kept.
function useNewToken(resp) {
  gapi.client.setToken({ access_token: resp.access_token });
  const entry = tokenCacheEntry(resp.access_token, resp.expires_in, Date.now());
  tokenExpiresAt = entry ? entry.expiresAt : null;
  try {
    if (entry) localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(entry));
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch (e) {
    console.warn('Could not keep the Google token on this device', e);
  }
}

// The kept token if it still has a while to run, else null.
function cachedToken() {
  try {
    return tokenFromCache(localStorage.getItem(TOKEN_STORAGE_KEY), Date.now());
  } catch (_) {
    return null; // storage blocked
  }
}

function forgetToken() {
  tokenExpiresAt = null;
  try { localStorage.removeItem(TOKEN_STORAGE_KEY); } catch (_) { /* storage blocked: nothing kept */ }
}

function silentReconnect(savedId, savedEmail) {
  // Try to get a fresh access token silently (no popup).
  // Works as long as the user has an active Google session cookie in the browser.
  // Falls back to the reconnect button if the session has expired.
  // On iPhone Safari this request opens a pop-up without a tap (Safari blocks or asks about it), so a reopen first tries the kept token (checkReady).
  tokenClient.callback = async (resp) => {
    if (resp.error || resp.error_description) {
      showReconnectPrompt();
      return;
    }
    try {
      useNewToken(resp);
      await autoReconnect(savedId); // reads the Google profile (loadUserProfile) exactly as an interactive sign-in does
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
  if (!savedId) return;
  const kept = cachedToken();
  if (kept) {
    // Reuse the token from the last visit: no token request, so no pop-up. If Google rejects it (revoked, or the clock was off), forget it and
    // fall back to the silent request, as before.
    gapi.client.setToken({ access_token: kept.token });
    tokenExpiresAt = kept.expiresAt;
    autoReconnect(savedId, () => silentReconnect(savedId, savedEmail));
  } else {
    silentReconnect(savedId, savedEmail);
  }
}

function showReconnectPrompt() {
  reconnectPending = true;
  endStartupLoading();
  refreshTripsUi(); // js/sheets/trips-ui.js: the sign-in buttons say "Reconnect · email"
}

// Takes down the "Opening your trip" screen (index.html head script, css/startup.css) once the page-load reconnect has finished either way.
function endStartupLoading() {
  delete document.documentElement.dataset.startup;
}

// ── Auth ──────────────────────────────────────────────────────────────────────
// A token for the next Google call. Signed out: the account chooser. Signed in with a token past its known expiry (a reused token has less
// than the full hour): ask again for the same account, so a Save after the hour gets a new token instead of failing.
function ensureToken() {
  return new Promise((resolve, reject) => {
    const hasToken = Boolean(gapi.client.getToken());
    if (hasToken && !tokenExpired(tokenExpiresAt, Date.now())) { resolve(); return; }
    tokenClient.callback = (resp) => {
      if (resp.error) { reject(new Error(resp.error)); return; }
      useNewToken(resp);
      resolve();
    };
    if (hasToken) tokenClient.requestAccessToken({ prompt: '', login_hint: localStorage.getItem('sheets_user_email') || '' });
    else tokenClient.requestAccessToken({ prompt: 'select_account' });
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
  reconnectPending = false;
  await loadUserProfile();
  await findOrCreateWorkbook();
}

function signOut() {
  const token = gapi.client.getToken();
  if (token) google.accounts.oauth2.revoke(token.access_token, () => {});
  gapi.client.setToken(null);
  forgetToken();
  signedIn = false;
  reconnectPending = false;
  accountInfo = null;
  currentSpreadsheetId = null;
  currentSheetName     = null;
  loadedSheetName      = null;
  localStorage.removeItem('sheets_spreadsheet_id');
  localStorage.removeItem('sheets_tab_name');
  localStorage.removeItem('sheets_user_email');
  hideSheetsControls();
  setSheetsStatus('');
  clearDirty();
  renderAuthButton(); // after the trips are cleared: the trips UI shows the signed-out view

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
    if (!res.ok) throw new Error('userinfo ' + res.status);
    const info = await res.json();
    if (info.email) localStorage.setItem('sheets_user_email', info.email);
    renderAuthButton(info);
  } catch (_) {
    console.warn('Could not read the Google profile; showing the remembered email'); // the UI falls back to the sheets_user_email key
    renderAuthButton();
  }
}

// ── Account UI ────────────────────────────────────────────────────────────────
// Remembers who signed in (when Google told us) and redraws the account UI: the phone account card, the desktop avatar menu.
function renderAuthButton(userInfo = null) {
  if (userInfo) accountInfo = userInfo;
  refreshTripsUi(); // js/sheets/trips-ui.js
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

// Opens the remembered workbook with the token in gapi. On failure the token is dropped and `onFail` runs (the kept-token path passes the
// silent token request); without one, the Reconnect prompt shows.
async function autoReconnect(id, onFail = null) {
  try {
    signedIn = true;
    reconnectPending = false;
    await loadUserProfile();
    currentSpreadsheetId = id;
    await loadSheetTabs();
    endStartupLoading();
  } catch (_) {
    signedIn = false;
    gapi.client.setToken(null);
    forgetToken();
    hideSheetsControls();
    setSheetsStatus('');
    if (onFail) onFail();
    else showReconnectPrompt(); // also ends the startup screen
  }
}
