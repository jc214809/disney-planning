/**
 * The app's version: shown at the bottom of the phone Trips tab and in the desktop account menu, compared with the one published on the site.
 * The deploy (scripts/stamp-version.js) writes "127 2026-12-25" into index.html's app-version meta tag and the same into version.json, and adds
 * ?v=127 to every script and stylesheet link, so the page and its files are always one version. Both are empty in a local copy.
 * See docs/dev/redesign.md ("App version").
 */
const VR_TIMEOUT_MS = 10000;
const vrState = { latest: null, phase: 'checking' }; // phase: 'checking' | 'checked' | 'failed' | 'updating' | 'saving'

// "127 2026-12-25" -> { number, date }, or null.
function vrParse(text) {
  const m = String(text || '').match(/^(\d+) (\d{4}-\d{2}-\d{2})$/);
  return m && Number(m[1]) > 0 ? { number: Number(m[1]), date: m[2] } : null;
}

function vrName({ number, date }) {
  const day = new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return `Version ${number} · ${day}`;
}

const VR_STATUS = {
  checking: 'Checking for a newer version…',
  failed: 'Couldn\'t check for a newer version',
  updating: 'Updating…',
  saving: 'Your trip is saving. Try again in a moment.',
};

// What to show: { name, status, button ('' for none), update: the button updates (else it checks again) }.
function vrView(current, { latest, phase }) {
  if (!current) return { name: 'Development copy', status: 'Not a published version', button: '', update: false };
  const update = Boolean(latest) && latest.number > current.number;
  const busy = phase === 'checking' || phase === 'updating';
  const checked = update ? `Version ${latest.number} is available` : 'You have the latest version';
  return { name: vrName(current), status: VR_STATUS[phase] || checked, button: busy ? '' : update ? 'Update' : 'Check again', update };
}

// ── DOM side ──────────────────────────────────────────────────────────────────
const vrCurrent = () => vrParse(document.querySelector('meta[name="app-version"]')?.content);

function vrRender() {
  const view = vrView(vrCurrent(), vrState);
  for (const box of document.querySelectorAll('[data-version]')) {
    const btn = box.querySelector('button');
    box.querySelector('b').textContent = view.name;
    box.querySelector('small').textContent = view.status;
    btn.textContent = view.button;
    btn.hidden = !view.button;
    box.classList.toggle('has-update', view.update);
  }
}

function vrSet(phase) {
  vrState.phase = phase;
  vrRender();
}

// Fetches past the browser's and GitHub's caches (both keep a file for up to 10 minutes). Throws on a timeout or an error status.
async function vrFetch(url, read) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), VR_TIMEOUT_MS);
  try {
    const res = await fetch(url, { cache: 'reload', signal: abort.signal });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return await read(res);
  } finally {
    clearTimeout(timer);
  }
}

async function vrCheck() {
  if (!vrCurrent() || vrState.phase === 'updating') return;
  vrSet('checking');
  try {
    const latest = vrParse(await vrFetch(`version.json?t=${Date.now()}`, async res => (await res.json())?.version));
    if (!latest) throw new Error('version.json has no version');
    vrState.latest = latest;
    vrSet('checked');
  } catch (e) {
    console.warn('Version check failed', e);
    vrSet('failed');
  }
}

// Reloads into the new version. Reloading drops unsaved changes, so it asks first; also when signed out, where changes are never tracked or saved.
async function vrUpdate() {
  if (saveInFlight) { vrSet('saving'); return; } // sheets-data.js
  if ((stateDirty || !signedIn) && !window.confirm('Updating reloads the app, and changes you have not saved will be lost. Update anyway?')) return;
  vrSet('updating');
  try {
    await vrFetch(window.location.pathname, res => res.text()); // the reload then uses this fresh page, not a cached one
    window.location.reload();
  } catch (e) {
    console.warn('Update failed', e);
    vrSet('failed');
  }
}

function wireVersion() {
  for (const box of document.querySelectorAll('[data-version]')) {
    box.querySelector('button').addEventListener('click', () => (vrView(vrCurrent(), vrState).update ? vrUpdate() : vrCheck()));
  }
  // The home-screen app can stay open for days: check again when it comes back.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') vrCheck(); });
  vrRender();
  vrCheck();
}

if (typeof module !== 'undefined') module.exports = { vrParse, vrView };
else wireVersion();
