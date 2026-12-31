/**
 * "Scan a receipt" in Events & extras (phone and desktop): camera or file -> Google Drive OCR -> parseReceipt (receipt-model.js) -> a custom extra.
 * Drive turns an uploaded image into a Google Doc by reading its text, which the sign-in's existing drive.file permission allows, so there is
 * no other service, key or cost. The temporary Doc is deleted straight after. See docs/dev/redesign.md ("Scan a receipt").
 */

const RC_DOC_NAME = 'Receipt scan (temporary)';
const RC_MAX_SIDE = 2400;       // px: small print stays readable and the JPEG stays well under Drive's 5 MB multipart limit
const RC_TIMEOUT_MS = 60000;    // per request
const rcState = { busy: false, text: '', error: false };
let rcInput = null;

// Today on this device as 'YYYY-MM-DD' (toISOString would give tomorrow in a US evening).
function rcToday(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

const rcView = () => ({ ...rcState });

function rcSay(text, error = false) {
  Object.assign(rcState, { text, error });
  renderPhoneBudget(); // refreshes the [data-live] status in place, on the phone and in the desktop editor
}

// ── Photo ─────────────────────────────────────────────────────────────────────
function rcLoadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not a photo this browser can open.')); };
    img.src = url;
  });
}

// A smaller, upright JPEG. Redrawing it also drops the photo's metadata (its location).
async function rcShrink(file) {
  const img = await rcLoadImage(file);
  const scale = Math.min(1, RC_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => { canvas.toBlob(resolve, 'image/jpeg', 0.85); });
  if (!blob) throw new Error('The photo could not be prepared. Try again.');
  return blob;
}

// ── Google Drive ──────────────────────────────────────────────────────────────
// One Drive request; `read` takes the body while the timeout still runs. Throws an Error whose message can be shown.
async function rcDrive(token, url, options, read) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), RC_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` }, signal: abort.signal });
    if (res.status === 401) {
      tokenExpiresAt = Date.now(); // sheets-auth.js: the next tap asks Google for a new token
      throw new Error('Your Google sign-in has expired. Tap Scan a receipt again.');
    }
    if (!res.ok) throw new Error(`Google Drive could not read the photo (error ${res.status}). Try again.`);
    return await read(res);
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Google Drive took too long. Try again.', { cause: e });
    if (e instanceof TypeError) throw new Error('No connection to Google Drive. Try again.', { cause: e });
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function rcUpload(token, photo) {
  const boundary = 'receipt-scan-boundary';
  const metadata = JSON.stringify({ name: RC_DOC_NAME, mimeType: 'application/vnd.google-apps.document' });
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: image/jpeg\r\n\r\n`, photo, `\r\n--${boundary}--`,
  ]);
  const doc = await rcDrive(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&ocrLanguage=en&fields=id',
    { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body }, res => res.json());
  if (!doc?.id) throw new Error('Google Drive sent an unexpected answer. Try again.');
  return doc.id;
}

// The text Drive reads in the photo. The temporary Doc is deleted whether or not reading it worked.
async function rcReadText(photo) {
  const token = gapi.client.getToken().access_token; // one token throughout, so signing out mid-scan still lets the Doc be deleted
  const file = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(await rcUpload(token, photo))}`;
  try {
    return await rcDrive(token, `${file}/export?mimeType=text%2Fplain`, {}, res => res.text());
  } finally {
    await rcDrive(token, file, { method: 'DELETE' }, () => {}).catch(e => console.warn(`Could not delete "${RC_DOC_NAME}" from Google Drive`, e));
  }
}

// ── The scan ──────────────────────────────────────────────────────────────────
const rcExtrasShown = () => (dbIsOpen() ? dbItem() === 'extras' : pbActive() && pbState.screen === 'extras');

function rcAddExtra(receipt) {
  const extra = addExtra({ kind: 'custom', name: receipt.name, date: receipt.date, amount: receipt.total ?? 0, items: receipt.items });
  rcSay(receiptMessage(receipt));
  // The new card shows; focus stays where it was, unless there is an amount to type.
  if (rcExtrasShown()) pbRender(receipt.total === null ? `[data-field="extra-amount"][data-id="${extra.id}"]` : undefined);
}

async function rcScanPhoto(file) {
  const trip = loadedSheetName; // sheets-auth.js
  rcState.busy = true;
  rcSay('Reading your receipt…');
  try {
    const receipt = parseReceipt(await rcReadText(await rcShrink(file)), rcToday());
    if (loadedSheetName !== trip) rcSay('You opened another trip while the receipt was being read, so it was not added. Scan it again.', true);
    else if (!receipt) rcSay('No text found in that photo. Lay the receipt flat in good light and try again.', true);
    else rcAddExtra(receipt);
  } catch (e) {
    console.warn('Receipt scan failed', e);
    rcSay(e.message, true);
  } finally {
    rcState.busy = false;
  }
}

function rcOpenCamera() {
  if (!rcInput) {
    rcInput = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
    rcInput.setAttribute('capture', 'environment'); // iPhone: straight to the back camera; a computer ignores it and shows its file picker
    rcInput.addEventListener('change', () => {
      const [file] = rcInput.files;
      if (file) rcScanPhoto(file);
    });
    document.body.append(rcInput);
  }
  rcInput.value = ''; // the same photo can be picked again
  rcInput.click();
}

// The button. A sign-in past its hour is renewed here, not after the photo: Safari only allows Google's pop-up straight from a tap (and the
// camera too, hence the second tap).
async function scanReceipt() {
  if (rcState.busy) return;
  if (!signedIn) { rcSay('Sign in with Google first: your own Google Drive reads the receipt.', true); return; }
  if (!tokenExpired(tokenExpiresAt, Date.now())) { rcOpenCamera(); return; }
  try {
    await ensureToken();
    rcSay('Signed in again. Tap Scan a receipt to open the camera.');
  } catch (e) {
    rcSay(`Google sign-in failed: ${e.message}`, true);
  }
}
