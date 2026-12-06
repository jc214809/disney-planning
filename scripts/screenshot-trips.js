// Dev-only: the trips and account UI states (step 14) for scripts/screenshot.js, against the fake gapi/GIS (scripts/sheets-fake.js).
// Every state runs at either layout (`trips:list` at the default desktop size, `trips:list@phone` at 390x844): the helpers in
// sheets-fake.js drive the phone Trips tab or the desktop trip switcher and avatar menu, so one state asserts both. All of them assert
// (a failed check sets a non-zero exit code):
//   trips:signed-out   no trips, no Save, no New trip, nothing claiming to be saved; sign-in offered; Theme still reachable; no local trip storage
//   trips:list         sign in: trips grouped by year, the open trip marked, the account (email, Sign out / avatar menu)
//   trips:menu         the ⋯ / switcher / avatar menus: aria-expanded, Escape closes and returns focus, an outside tap closes
//   trips:switch       open another trip from the list; with unsaved changes the 4c prompt comes first (stay, discard, save)
//   trips:new          the New Trip sheet: dates validated, Create adds the tab with the guests, focus rules
//   trips:rename       Rename from the menu: saves first, renames the tab; a taken name stays in the dialog with the error
//   trips:delete       Delete from the menu: in-page confirm (no confirm()), Cancel keeps the trip, Delete removes it
//   trips:save         Save (the Save bar on the phone, the pill on desktop): saving state, clears when saved, stays unsaved on failure
//   trips:savebar      phone Save bar on Plan, Budget and Trips; hidden clean / signed out; room below the page; the toast stacks above it
//   trips:sign-out     Sign out returns to the signed-out view and clears the trips from the UI (and the dirty state)
//   trips:switcher-open, trips:avatar-open   leave the menu open (screenshots; they assert it is open)

const { tripHelpers } = require('./sheets-fake');
const { report } = require('./phone-common');

const H = tripHelpers;
const { sheets, signedIn, fail, settle, tap, goTripsTab, phoneSized, openTripMenu, TRIP_MARCH, TRIP_DEC, TRIP_JUNE, TRIP_EMPTY } = H;
const UPDATE = 'sheets.values.update';
const ALL_TRIPS = [TRIP_DEC, TRIP_MARCH, TRIP_JUNE, TRIP_EMPTY].join('|');

const all = (...conditions) => conditions.every(Boolean); // keeps each check one expression without branching (the lint caps complexity)
const none = (...conditions) => !conditions.some(Boolean);
const evalIn = (page, fn, arg) => page.evaluate(fn, arg);
const joined = (list) => list.join('|');

// What the page shows, read from the DOM (visible = laid out; the other layout's copy is display: none).
const view = (page) => evalIn(page, () => {
  const shown = (sel) => [...document.querySelectorAll(sel)].some((el) => el.getClientRects().length > 0);
  const text = (sel) => [...document.querySelectorAll(sel)].filter((el) => el.getClientRects().length > 0).map((el) => el.textContent.trim());
  const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
  const names = (sel, attr) => [...document.querySelectorAll(sel)].map((el) => el.getAttribute(attr));
  return {
    current: currentSheetName, dirty: stateDirty, signedIn,
    signInShown: shown('[data-tr="sign-in"]'), signOutShown: shown('[data-tr="sign-out"]'), newTripShown: shown('[data-tr="new-trip"]'),
    saveShown: shown('[data-tr="save"]'), pillShown: shown('.dk-pill'), barShown: shown('.phone-savebar'),
    years: text('.tr-year'), rows: text('.tr-trip-main b'), openRows: [...document.querySelectorAll('.tr-trip.is-open .tr-trip-main b')].map((el) => el.textContent),
    phoneText: document.querySelector('.phone-trips').innerText, accountText: document.querySelector('.phone-trips [data-slot="account"]').innerText, deskSlot: document.querySelector('.dk-slot').textContent.trim(),
    switcherItems: names('.dk-trips [data-tr="open-trip"]', 'data-name'), switcherChecked: names('.dk-trips [aria-checked="true"]', 'data-name'),
    switcherHeads: [...document.querySelectorAll('.dk-trips .dk-menu-h')].map((el) => el.textContent),
    switcherAttr: document.querySelector('.dk-bar-name').dataset.tr || document.querySelector('.dk-bar-name').dataset.act,
    options: [...document.querySelectorAll('#header-trip-select option')].map((o) => o.value), status: document.getElementById('sheets-status').textContent,
    storage: Object.keys(localStorage), themeInputs: document.querySelectorAll('.phone-theme-options input, .dk-theme-options input').length,
    barText: document.querySelector('.phone-savebar').textContent, barBottom: rect('.phone-savebar').bottom, barTop: rect('.phone-savebar').top,
    tabsTop: rect('.phone-tabs').top, bodyPad: parseFloat(getComputedStyle(document.body).paddingBottom), tabsH: rect('.phone-tabs').height, barH: rect('.phone-savebar').height,
    avatar: document.querySelector('.dk-av .dk-av-pic').textContent, menuEmail: document.querySelector('.dk-account [data-field="email"]').textContent,
  };
});

const spreadsheet = (page) => evalIn(page, () => window.__fake.snapshot().spreadsheet);
const calls = (page, fn) => evalIn(page, (f) => window.__fake.calls.filter((c) => c.fn === f).map((c) => c.args[0]), fn);
const rowValue = (tab, key) => { const row = tab.rows.find((r) => r[0] === key); if (!row) return undefined; try { return JSON.parse(row[1]); } catch { return row[1]; } }; // strings are saved as they are
const sheetNames = (snap) => snap.map((t) => t.title);
const isHidden = (page, selector) => evalIn(page, (s) => document.querySelector(s).hidden, selector);
const dirtyNow = (page) => evalIn(page, () => markDirty());

// ── Signed out ────────────────────────────────────────────────────────────────
const accountMenuShown = (page) => evalIn(page, () => {
  const shown = (sel) => [...document.querySelectorAll(sel)].some((el) => el.getClientRects().length > 0);
  return { signIn: shown('.dk-account [data-tr="sign-in"]'), signOut: shown('.dk-account [data-tr="sign-out"]') };
});

function signedOutChecks(r) {
  return [
    ['not signed in, nothing dirty', all(r.signedIn === false, r.dirty === false)], ['Google sign-in offered, no Sign out', all(r.signInShown, !r.signOutShown)],
    ['no trips listed anywhere', all(r.rows.length === 0, r.years.length === 0, r.options.length === 0, r.switcherItems.length === 0)],
    ['no New trip, no Save, no Save bar, no save pill', all(!r.newTripShown, !r.saveShown, !r.barShown, !r.pillShown, r.deskSlot === '')],
    ['no trip storage: only the theme key', r.storage.every((k) => k === 'theme')], ['Theme picker still there', r.themeInputs >= 3],
  ];
}

const signedOutPhone = (r) => [
  ['the "Not signed in" card', all(r.accountText.includes('Not signed in'), r.accountText.includes('Sign in to create and save trips'))],
  ['nothing claims to be saved or synced (account card and trip list)', !/\bSaved\b|Unsaved|sync/i.test(r.accountText + r.phoneText.replace(/Saved on this device\./, ''))],
];

const signedOutDesk = (r, menu) => [
  ['the top bar name is the settings button, not a switcher', r.switcherAttr === 'open-settings'],
  ['avatar menu says not signed in and offers sign-in, not sign-out', all(r.menuEmail === 'Not signed in', menu.signIn, !menu.signOut)],
];

async function signedOutCheck(page) {
  await goTripsTab(page);
  await dirtyNow(page); // there is nothing to save when signed out
  const r = await view(page);
  const phone = phoneSized(page);
  if (!phone) await tap(page, '.dk-av');
  const menu = await accountMenuShown(page);
  const layout = phone ? signedOutPhone(r) : signedOutDesk(r, menu);
  report('signed out: no trips, no save UI, sign-in offered', [...signedOutChecks(r), ...layout]);
}

// ── Signed in: the list ───────────────────────────────────────────────────────
const YEARS = '2026|2027|Other';

const listPhone = (r) => [
  ['New trip offered', r.newTripShown], ['grouped by year: 2026, 2027, then undated', joined(r.years) === YEARS], ['one open trip, the current one', joined(r.openRows) === r.current],
  ['rows in date order (Dec 2026, Mar 2027, Jun 2027, then the empty tab)', joined(r.rows) === ALL_TRIPS],
  ['account card: email and Sign out', all(r.phoneText.includes('test@example.com'), r.signOutShown)],
];

const listDesk = (open) => [
  ['the top bar name is the switcher', open.switcherAttr === 'trip-switcher'], ['grouped by year', joined(open.switcherHeads) === YEARS],
  ['all four trips, in date order', joined(open.switcherItems) === ALL_TRIPS], ['the open trip is the checked one', joined(open.switcherChecked) === open.current],
  ['avatar shows the initials from the name, Saved pill', all(open.avatar === 'TU', open.deskSlot === 'Saved')],
];

async function listCheck(page) {
  await goTripsTab(page);
  const r = await view(page);
  const phone = phoneSized(page);
  if (!phone) await tap(page, '.dk-bar-name');
  const layout = phone ? listPhone(r) : listDesk(await view(page));
  report('signed in: trips grouped by year, open trip marked, account shown', [
    ['signed in, an open trip', all(r.signedIn, r.current)], ['the hidden list has all four trips', r.options.length === 4], ['no Save while clean', none(r.saveShown, r.barShown)], ...layout,
  ]);
}

// ── Menus ─────────────────────────────────────────────────────────────────────
const menuState = (page) => evalIn(page, () => ({
  open: [...document.querySelectorAll('.tr-menu, .dk-menu')].filter((m) => !m.hidden).length,
  expanded: [...document.querySelectorAll('[data-tr][aria-expanded="true"]')].length,
}));
const focusOn = (page, selector) => evalIn(page, (s) => document.activeElement === document.querySelector(s), selector);

async function menuChecks(page, sel) {
  await tap(page, sel);
  const opened = await menuState(page);
  await page.keyboard.press('Escape');
  const escaped = await menuState(page);
  const returned = await focusOn(page, sel);
  await tap(page, sel);
  await page.mouse.click(5, 5); // a click outside
  const outside = await menuState(page);
  return [
    [`${sel}: opens, aria-expanded`, all(opened.open === 1, opened.expanded === 1)],
    [`${sel}: Escape closes it and focus returns to the button`, all(escaped.open === 0, escaped.expanded === 0, returned)], [`${sel}: a click outside closes it`, outside.open === 0],
  ];
}

async function menuCheck(page) {
  const phone = phoneSized(page);
  if (phone) await goTripsTab(page);
  const checks = [];
  for (const sel of phone ? ['.tr-more'] : ['.dk-bar-name', '.dk-av']) checks.push(...await menuChecks(page, sel));
  checks.push(await roadmapCheck(page, phone));
  report('menus: aria-expanded, Escape returns focus, outside click closes', checks);
}

// The Roadmap link: on the phone Trips tab, and in the desktop avatar menu where the arrow keys reach it (it is an <a>, not a button).
async function roadmapCheck(page, phone) {
  const isRoadmap = () => /\/ROADMAP\.md$/.test(document.activeElement?.getAttribute('href') || '');
  if (phone) {
    const shown = await evalIn(page, () => { const a = document.querySelector('.phone-trips .tr-roadmap'); return Boolean(a && a.offsetParent && /\/ROADMAP\.md$/.test(a.href)); });
    return ['Trips tab: the Roadmap link shows', shown];
  }
  await tap(page, '.dk-av');
  let reached = false;
  for (let i = 0; i < 8 && !reached; i++) {
    await page.keyboard.press('ArrowDown');
    reached = await evalIn(page, isRoadmap);
  }
  await page.keyboard.press('Escape');
  return ['avatar menu: ArrowDown reaches the Roadmap link', reached];
}

// ── Switching ─────────────────────────────────────────────────────────────────
const unsavedPrompt = (page) => evalIn(page, () => ({ sheet: !document.querySelector('.phone-unsaved').hidden, banner: Boolean(document.getElementById('unsaved-banner')) }));
const choiceSelector = (page, choice) => (phoneSized(page) ? `.phone-unsaved [data-act="${choice}"]` : `.unsaved-btn-${choice}`);

async function switchCheck(page) {
  const first = await evalIn(page, () => currentSheetName);
  await H.selectTrip(page, TRIP_MARCH);
  const clean = await view(page);
  const cleanPrompt = await unsavedPrompt(page);
  const loads = await calls(page, 'sheets.values.get');
  await dirtyNow(page);
  await H.selectTrip(page, TRIP_JUNE);
  const prompt = await unsavedPrompt(page);
  const stayed = await view(page);
  await tap(page, choiceSelector(page, 'discard'));
  await settle(page);
  const after = await view(page);
  const writtenByDiscard = (await calls(page, UPDATE)).length;
  await dirtyNow(page);
  await H.selectTrip(page, TRIP_DEC);
  await tap(page, choiceSelector(page, 'save'));
  await settle(page);
  const saved = await view(page);
  const writes = await calls(page, UPDATE);
  report('switching trips from the list, with the unsaved-changes prompt', [
    ['a clean switch opens the other trip, no prompt', all(first !== TRIP_MARCH, clean.current === TRIP_MARCH, none(cleanPrompt.sheet, cleanPrompt.banner))],
    ['its tab was loaded', loads.some((c) => c.range.startsWith(`'${TRIP_MARCH}'!`))],
    ['unsaved changes: the prompt opens first (sheet on phone, banner on desktop)', phoneSized(page) ? prompt.sheet : prompt.banner],
    ['and the trip does not change yet', all(stayed.current === TRIP_MARCH, stayed.dirty)],
    ['Discard opens the other trip, clean, wrote nothing', all(after.current === TRIP_JUNE, !after.dirty, !after.barShown, writtenByDiscard === 0)],
    ['Save then switch: wrote the old trip, opened the other, clean', all(saved.current === TRIP_DEC, !saved.dirty, writes.some((c) => c.range.startsWith(`'${TRIP_JUNE}'!`)))],
  ]);
}

// ── New Trip ──────────────────────────────────────────────────────────────────
const newTripOpened = (page) => evalIn(page, () => ({
  role: document.querySelector('.tr-new').getAttribute('role'), focus: document.activeElement.dataset.field, hidden: document.querySelector('.tr-new').hidden,
  start: document.querySelector('.tr-new [data-field="start"]').value, guests: document.querySelector('.tr-new [data-field="ages10plus"]').textContent,
}));
const newTripError = (page) => evalIn(page, () => ({ text: document.querySelector('.tr-new [data-field="error"]').textContent, invalid: document.querySelector('.tr-new [data-field="end"]').getAttribute('aria-invalid') }));
const fieldText = (page, field) => evalIn(page, (f) => document.querySelector(`.tr-new [data-field="${f}"]`).value || document.querySelector(`.tr-new [data-field="${f}"]`).textContent, field);

async function newTripSteps(page) {
  await H.openNewTripSheet(page);
  const opened = await newTripOpened(page);
  await page.keyboard.press('Escape');
  const closed = { sheet: await isHidden(page, '.tr-new'), backdrop: await isHidden(page, '.tr-backdrop') };
  await H.openNewTripSheet(page);
  await page.fill('.tr-new [data-field="start"]', '2027-05-05');
  await page.fill('.tr-new [data-field="end"]', '2027-05-01');
  const bad = await newTripError(page);
  await tap(page, '[data-tr="nt-create"]');
  await settle(page);
  const tabsBefore = (await spreadsheet(page)).length;
  await page.fill('.tr-new [data-field="start"]', '2027-05-01');
  await page.fill('.tr-new [data-field="end"]', '2027-05-05');
  const name = await fieldText(page, 'name');
  await H.stepTo(page, 'ages10plus', 0);
  const floor = await fieldText(page, 'ages10plus');
  await H.stepTo(page, 'ages10plus', 3);
  await H.stepTo(page, 'ages3to9', 2);
  await tap(page, '[data-tr="nt-create"]');
  await settle(page);
  const version = await evalIn(page, () => STATE_VERSION);
  return { opened, closed, bad, tabsBefore, name, floor, version };
}

async function newTripCheck(page) {
  const s = await newTripSteps(page);
  const tab = (await spreadsheet(page)).find((t) => t.title === s.name) || { rows: [] };
  const after = await view(page);
  const guests = { ages10plus: 3, ages3to9: 2, under3: 0 };
  report('New Trip sheet validates, creates the tab with the guests', [
    ['opens as a dialog with the title focused', all(s.opened.role === 'dialog', !s.opened.hidden, s.opened.focus === 'title')],
    ['prefilled from the open trip (dates, 10+ guests)', all(s.opened.start === '2026-12-20', s.opened.guests === '4')], ['Escape closes it and the backdrop', all(s.closed.sheet, s.closed.backdrop)],
    ['end before start: inline error, aria-invalid, no tab created', all(s.bad.text === 'Last day is before first day', s.bad.invalid === 'true', s.tabsBefore === 4)],
    ['the name follows the dates', s.name === 'May 1 – May 5'], ['guests stepper never goes below one adult', s.floor === '1'],
    ['the tab exists and is open', all(tab.rows.length > 0, after.current === s.name)], ['saved with the dates', all(rowValue(tab, 'startDate') === '2027-05-01', rowValue(tab, 'endDate') === '2027-05-05')],
    ['saved with guests 3 + 2 children, travelers 5, the current version', all(JSON.stringify(rowValue(tab, 'guests')) === JSON.stringify(guests), rowValue(tab, 'travelers') === 5, rowValue(tab, 'stateVersion') === s.version)],
    ['the sheet closed, listed, clean', all(await isHidden(page, '.tr-new'), after.options.includes(s.name), !after.dirty)],
  ]);
}

// ── Rename ────────────────────────────────────────────────────────────────────
const renameOpened = (page) => evalIn(page, () => ({ value: document.querySelector('.tr-rename [data-field="name"]').value, focus: document.activeElement.dataset.field, hint: document.querySelector('.tr-rename .tr-hint').textContent }));
const renameState = (page) => evalIn(page, () => ({ open: !document.querySelector('.tr-rename').hidden, error: document.querySelector('.tr-rename [data-field="error"]').textContent, current: currentSheetName }));

async function renameCheck(page) {
  const old = await evalIn(page, () => currentSheetName);
  await H.openRename(page);
  const opened = await renameOpened(page);
  await page.fill('.tr-rename [data-field="name"]', TRIP_MARCH);
  await H.submitRename(page);
  await settle(page);
  const taken = await renameState(page);
  await page.fill('.tr-rename [data-field="name"]', 'Renamed Trip');
  await evalIn(page, () => { window.__fake.calls.length = 0; markDirty(); });
  await H.submitRename(page);
  await settle(page);
  const order = await evalIn(page, () => window.__fake.calls.map((c) => c.fn).filter((f) => f === 'sheets.values.update' || f === 'sheets.batchUpdate'));
  const names = sheetNames(await spreadsheet(page));
  const after = await view(page);
  report('Rename from the menu saves first, renames the tab, keeps a taken name in the dialog', [
    ['dialog prefilled with the open trip name, says it saves first', all(opened.value === old, opened.focus === 'title', opened.hint.includes('saved first'))],
    ['a taken name stays open with the error', all(taken.open, taken.error.includes('already exists'), taken.current === old)],
    ['saved the old tab first, then renamed it', all(order.indexOf('sheets.values.update') !== -1, order.indexOf('sheets.values.update') < order.indexOf('sheets.batchUpdate'))],
    ['the tab is renamed in the spreadsheet', all(names.includes('Renamed Trip'), !names.includes(old))],
    ['the UI follows: open trip, list, clean', all(after.current === 'Renamed Trip', after.options.includes('Renamed Trip'), !after.dirty)], ['the dialog closed', await isHidden(page, '.tr-rename')],
  ]);
}

// ── Delete ────────────────────────────────────────────────────────────────────
const deleteOpened = (page) => evalIn(page, () => ({
  shown: !document.getElementById('delete-trip-modal').hidden, name: document.getElementById('delete-trip-name').textContent,
  role: document.querySelector('#delete-trip-modal .modal').getAttribute('role'), focus: document.activeElement.id,
}));

async function deleteCheck(page) {
  const old = await evalIn(page, () => currentSheetName);
  await evalIn(page, () => { window.confirm = () => { window.confirmCalled = true; return true; }; });
  await H.openDelete(page);
  const opened = await deleteOpened(page);
  await page.keyboard.press('Escape');
  const escaped = await isHidden(page, '#delete-trip-modal');
  await H.openDelete(page);
  await page.click('#dt-cancel-btn');
  const kept = sheetNames(await spreadsheet(page));
  await H.openDelete(page);
  await page.click('#dt-confirm-btn');
  await settle(page);
  const snap = await spreadsheet(page);
  const after = await view(page);
  report('Delete from the menu confirms in the page, then removes the trip', [
    ['an in-page confirmation naming the trip, Cancel focused', all(opened.shown, opened.name === old, opened.role === 'alertdialog', opened.focus === 'dt-cancel-btn')],
    ['confirm() was never called', !(await evalIn(page, () => window.confirmCalled))], ['Escape and Cancel keep the trip', all(escaped, kept.includes(old))],
    ['Delete removes the tab', all(!sheetNames(snap).includes(old), snap.length === 3)], ['the UI drops it and opens another trip', all(!after.options.includes(old), after.current !== old, after.current)],
  ]);
}

// ── Save ──────────────────────────────────────────────────────────────────────
const savingNow = (page) => evalIn(page, () => ({ bar: document.querySelector('.phone-savebar').textContent, disabled: document.querySelector('.psb-btn')?.disabled, pill: document.querySelector('.dk-slot').textContent.trim() }));

async function saveSteps(page) {
  const clean = await view(page);
  await evalIn(page, () => { window.__fake.delay = 400; markDirty(); });
  const dirty = await view(page);
  await tap(page, '[data-tr="save"]');
  await page.waitForTimeout(100);
  const saving = await savingNow(page);
  await page.waitForFunction(() => !stateDirty && !saveInFlight, null, { timeout: 5000 });
  const saved = await view(page);
  const writes = (await calls(page, UPDATE)).length;
  await evalIn(page, () => { window.__fake.delay = 0; markDirty(); });
  await fail(page, UPDATE);
  await tap(page, '[data-tr="save"]');
  await settle(page);
  return { clean, dirty, saving, saved, writes, failed: await view(page) };
}

async function saveCheck(page) {
  const s = await saveSteps(page);
  const phone = phoneSized(page);
  report(`Save ${phone ? 'bar' : 'pill'}: shows when unsaved, shows saving, clears when saved, stays on failure`, [
    ['clean: no Save control', all(!s.clean.saveShown, !s.clean.barShown, phone || s.clean.deskSlot === 'Saved')],
    ['unsaved: Save shown', all(s.dirty.dirty, s.dirty.saveShown, phone ? s.dirty.barShown : s.dirty.deskSlot === 'Unsaved · Save')],
    ['while saving: "Saving…" (button disabled on the bar)', phone ? all(s.saving.bar.includes('Saving…'), s.saving.disabled) : s.saving.pill === 'Saving…'],
    ['saved: Save control gone, clean, written once', all(!s.saved.dirty, !s.saved.saveShown, !s.saved.barShown, s.writes === 1, phone || s.saved.deskSlot === 'Saved')],
    ['a failed save stays unsaved with Save still offered', all(s.failed.dirty, s.failed.saveShown, s.failed.status.startsWith('Save failed'))],
  ]);
}

// ── Save bar on every phone tab ───────────────────────────────────────────────
const showTab = async (page, tab) => {
  await evalIn(page, (t) => document.querySelector(`.phone-tab[data-tab="${t}"]`).click(), tab);
  return view(page);
};
const toastAbove = (page) => evalIn(page, () => {
  const toast = document.querySelector('.phone-toast'), t = toast.getBoundingClientRect(), b = document.querySelector('.phone-savebar').getBoundingClientRect();
  return { shown: !toast.hidden, above: t.bottom <= b.top };
});

async function saveBarSteps(page) {
  const cleanTabs = [];
  for (const tab of ['plan', 'budget', 'trips']) cleanTabs.push((await showTab(page, tab)).barShown);
  await showTab(page, 'plan');
  await evalIn(page, () => setPremierPass(true)); // an edit on Plan, through the setter its control calls
  const plan = await view(page);
  const budget = await showTab(page, 'budget');
  const trips = await showTab(page, 'trips');
  await tap(page, '.phone-savebar [data-tr="save"]');
  await settle(page);
  const cleared = await view(page);
  await showTab(page, 'budget');
  await evalIn(page, () => setOtherTransport(75)); // an edit on Budget
  const onBudget = await view(page);
  await fail(page, UPDATE);
  await tap(page, '.phone-savebar [data-tr="save"]');
  await settle(page);
  return { cleanTabs, plan, budget, trips, cleared, onBudget, toast: await toastAbove(page), still: await view(page) };
}

async function saveBarCheck(page) {
  if (!phoneSized(page)) { await saveCheck(page); return; } // the desktop pill is covered by trips:save
  const s = await saveBarSteps(page);
  const { plan } = s;
  report('phone Save bar on Plan, Budget and Trips', [
    ['clean on Plan, Budget and Trips: no bar', none(...s.cleanTabs)],
    ['edit on Plan: the bar appears with the trip name and "Unsaved changes"', all(plan.barShown, plan.barText.includes(plan.current), plan.barText.includes('Unsaved changes'))],
    ['above the tab bar, not over it', all(plan.barBottom <= plan.tabsTop + 0.5, plan.barTop < plan.tabsTop)], ['the page keeps room for it below its last row', plan.bodyPad >= plan.tabsH + plan.barH - 1],
    ['still there on Budget and Trips', all(s.budget.barShown, s.trips.barShown)], ['Save clears it', all(!s.cleared.barShown, !s.cleared.dirty)],
    ['edit on Budget: it appears there too', all(s.onBudget.barShown, s.onBudget.dirty)], ['a failed save keeps the bar and the toast stacks above it', all(s.toast.shown, s.toast.above, s.still.barShown)],
  ]);
}

async function savebarSignedOut(page) {
  await dirtyNow(page);
  const r = await view(page);
  report('signed out: no Save bar even after an edit', [['no bar, no dirty flag', all(!r.barShown, !r.dirty)]]);
}

// ── Sign out ──────────────────────────────────────────────────────────────────
async function signOutCheck(page) {
  await dirtyNow(page);
  await H.signOutUi(page);
  await settle(page);
  const r = await view(page);
  const state = await evalIn(page, () => ({ start: document.getElementById('start-date').value, store: Object.keys(localStorage).filter((k) => k.startsWith('sheets_')) }));
  await goTripsTab(page);
  const back = await view(page);
  report('sign out returns to the signed-out view and clears the trips', [
    ['signed out, no open trip, not dirty', all(!r.signedIn, !r.current, !r.dirty)], ['no trips in the list, switcher or hidden select', all(r.rows.length === 0, r.years.length === 0, r.options.length === 0)],
    ['no Save, no Save bar, no pill, no New trip', all(!r.saveShown, !r.barShown, !r.pillShown, !r.newTripShown, r.deskSlot === '')], ['sign-in offered again', all(back.signInShown, !back.signOutShown)],
    ['the planner reset and the reconnect keys cleared', all(state.start === '', state.store.length === 0)],
  ]);
}

// ── Screenshots with a menu open ──────────────────────────────────────────────
async function openSwitcher(page) {
  await openTripMenu(page);
  const r = await menuState(page);
  report('the trip menu is open', [['one menu open, aria-expanded', all(r.open === 1, r.expanded === 1)]]);
}

async function openAvatar(page) {
  if (phoneSized(page)) { await goTripsTab(page); return; } // the phone has no avatar menu: its account card is on the Trips tab
  await tap(page, '.dk-av');
  const r = await menuState(page);
  report('the avatar menu is open', [['one menu open, aria-expanded', all(r.open === 1, r.expanded === 1)]]);
}

// ── Sheets status toast ──────────────────────────────────────────────────────
const toastNow = (page) => evalIn(page, () => {
  const el = document.querySelector('.sheets-toast');
  const bar = document.querySelector('.phone-savebar'), r = el.getBoundingClientRect();
  return { shown: !el.hidden, text: el.textContent.replace('×', '').trim(), role: el.getAttribute('role'), live: el.getAttribute('aria-live'), error: el.classList.contains('is-error'),
    aboveBar: bar.hidden || r.bottom <= bar.getBoundingClientRect().top, onScreen: r.top >= 0 && r.bottom <= innerHeight, phoneToast: !document.querySelector('.phone-toast').hidden, statusLineShown: document.getElementById('trip-name-bar').getClientRects().length > 0 };
});

async function toastCheck(page) {
  await page.clock.install(); // from here setTimeout is driven by runFor, so the 4 s auto-hide is checked without waiting
  await dirtyNow(page);
  await tap(page, '[data-tr="save"]');
  await page.waitForFunction(() => !stateDirty && !saveInFlight, null, { timeout: 5000 });
  const saved = await toastNow(page);
  await page.clock.runFor(2000);
  await evalIn(page, () => document.querySelector('.sheets-toast').dispatchEvent(new Event('mouseenter')));
  await page.clock.runFor(10000);
  const hovered = await toastNow(page);
  await evalIn(page, () => document.querySelector('.sheets-toast').dispatchEvent(new Event('mouseleave')));
  await page.clock.runFor(4100);
  const gone = await toastNow(page);
  await dirtyNow(page);
  await fail(page, UPDATE);
  await tap(page, '[data-tr="save"]');
  await settle(page);
  await page.clock.runFor(30000);
  const saveFailed = await toastNow(page);
  await evalIn(page, () => setSheetsStatus('Delete failed: network down', true));
  await page.clock.runFor(30000);
  const error = await toastNow(page);
  await tap(page, '.st-close');
  const dismissed = await toastNow(page);
  report('Sheets status toast: info auto-hides after ~4 s, hover pauses, an error stays until dismissed', [
    ['Saved toast shows, role=status aria-live=polite, stacked above the Save bar, on screen', all(saved.shown, saved.text.startsWith('Saved to'), saved.role === 'status', saved.live === 'polite', saved.aboveBar, saved.onScreen)],
    ['no persistent status line', !saved.statusLineShown], ['hover keeps it past 4 s', hovered.shown], ['gone ~4 s after the pointer leaves', !gone.shown],
    ['a failed save: the error toast on desktop, the 4c save-failed toast (not a second one) on the phone', phoneSized(page) ? all(saveFailed.phoneToast, !saveFailed.shown) : all(saveFailed.shown, saveFailed.error, saveFailed.text.startsWith('Save failed'))],
    ['an error toast is still there after 30 s', all(error.shown, error.error, error.text.startsWith('Delete failed'))],
    ['the dismiss button hides it', !dismissed.shown],
  ]);
}

function tripsStates() {
  const signedInState = (run) => signedIn({ localStorage: { sheets_tab_name: TRIP_DEC } }, run); // the open trip is pinned, whatever today's date is
  return {
    'trips:signed-out': sheets({}, signedOutCheck),
    'trips:list': signedInState(listCheck),
    'trips:menu': signedInState(menuCheck),
    'trips:switch': signedInState(switchCheck),
    'trips:new': signedInState(newTripCheck),
    'trips:rename': signedInState(renameCheck),
    'trips:delete': signedInState(deleteCheck),
    'trips:save': signedInState(saveCheck),
    'trips:savebar': signedInState(saveBarCheck),
    'trips:toast': signedInState(toastCheck),
    'trips:savebar-signed-out': sheets({}, savebarSignedOut),
    'trips:sign-out': signedInState(signOutCheck),
    'trips:switcher-open': signedInState(openSwitcher),
    'trips:avatar-open': signedInState(openAvatar),
  };
}

module.exports = { tripsStates };
