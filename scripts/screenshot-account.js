// Dev-only: the owner-feedback states (account in the top bar, menus over the budget editor, settings parks row, Annual Pass logo, top bar) for
// scripts/screenshot.js. All assert (a failed check sets a non-zero exit code). The account states use the fake gapi/GIS (scripts/sheets-fake.js).
//   account:signed-in      Google photo + initials fallback + first name next to the avatar (desktop); card with photo, name, email (phone); never "?"
//   account:signed-out     desktop: a "Sign in" button and only a person-icon menu button (Theme still reachable), no "?" circle; phone: the sign-in card
//   account:reconnect      the automatic reconnect on page load reads userinfo like a sign-in: photo, first name, email, no "?"
//   account:reconnect-no-email  userinfo without an email (the profile scope only gives the name): the name still gives the avatar, the stored key the email
//   account:reconnect-denied    the session expired: "Reconnect" offered, the remembered email shown, no "?"
//   desk:menu-over-editor  with the budget editor open the avatar menu, trip switcher and theme submenu draw above it; "Trip settings" closes the editor first
//   settings:parks         the four park chips share one row (desktop panel, phone sheet at 390px); phone: icon + MK / EPCOT / HS / AK with the full name as label
//   budget:logo            Annual Pass on: the logo (with alt text) replaces the Tickets amount on the budget column / rail / editor header (desktop) and the
//                          overview tile / editor header (phone); off: dollars again
//   dining:characters      a character-dining reservation shows the Mickey-head icon right after its name (desktop editor card, phone dining list) and in the add-a-meal results; no "Characters" chip
//   desk:topbar            the countdown is big and bold, no Premier / Cruise chips, park name and hours on one line (and nothing truncated at 1000px)

const { sheets, signedIn, settle, tap, goTripsTab, phoneSized, TRIP_DEC, USERINFO, WORKBOOK_ID } = require('./sheets-fake').tripHelpers;
const { report } = require('./phone-common');
const { PHONE_TRIP } = require('./screenshot-phone');
const { PB_TRIP } = require('./screenshot-phone-budget');

const all = (...conditions) => conditions.every(Boolean);
const PINNED = { sheets_tab_name: TRIP_DEC };
const RECONNECT = { sheets_spreadsheet_id: WORKBOOK_ID, sheets_user_email: 'test@example.com', sheets_tab_name: TRIP_DEC };

// What the account area shows, read from the DOM (visible = laid out; the other layout's copy is display: none).
const accountView = page => page.evaluate(() => {
  const vis = el => Boolean(el) && el.getClientRects().length > 0;
  const q = sel => document.querySelector(sel);
  const av = q('.dk-av');
  const card = q('.phone-trips [data-slot="account"]');
  return {
    avText: av.textContent.trim(), avOut: av.classList.contains('is-out'), avShown: vis(av), who: q('.dk-who').textContent, whoShown: vis(q('.dk-who')),
    avW: av.getBoundingClientRect().width, deskImg: Boolean(q('.dk-av-pic img')), deskImgOk: q('.dk-av-pic img')?.naturalWidth > 0, pic: q('.dk-av-pic').textContent,
    signIn: vis(q('.dk-signin')), signInText: q('.dk-signin').textContent, menuHead: q('.dk-account [data-field="email"]').textContent,
    cardText: card.innerText, cardImg: Boolean(card.querySelector('img.tr-av-img')), cardAv: card.querySelector('.tr-av')?.textContent.trim(),
    cardSignIn: vis(card.querySelector('[data-tr="sign-in"]')),
  };
});

async function signedInCheck(page) {
  const v = await accountView(page);
  if (phoneSized(page)) {
    await goTripsTab(page);
    const c = await accountView(page);
    report('phone account card: photo, name and email', [['photo over the initials', c.cardImg], ['initials TU under it', c.cardAv.startsWith('TU')], ['name and email shown', c.cardText.includes('Test User') && c.cardText.includes('test@example.com')], ['no "?"', !c.cardText.includes('?')]]);
    return;
  }
  report('desktop top bar: photo avatar and first name', [
    ['the avatar button is the signed-in one, laid out', all(v.avShown, !v.avOut)], ['photo image loaded over the initials', all(v.deskImg, v.deskImgOk, v.pic.startsWith('TU'))],
    ['first name next to it', all(v.whoShown, v.who === 'Test')], ['no "?" anywhere in the button', !v.avText.includes('?')], ['the menu header shows the email', v.menuHead === 'test@example.com'], ['no Sign in button', !v.signIn],
  ]);
}

async function signedOutCheck(page) {
  const v = await accountView(page);
  if (phoneSized(page)) {
    await goTripsTab(page);
    const c = await accountView(page);
    report('phone signed out: the sign-in card', [['Sign in offered', c.cardSignIn], ['no photo', !c.cardImg]]);
    return;
  }
  await tap(page, '.dk-av');
  const theme = await page.evaluate(() => [...document.querySelectorAll('.dk-theme summary')].some(el => el.getClientRects().length > 0));
  report('desktop signed out: Sign in and a small menu button, no "?" circle', [
    ['a "Sign in" button', all(v.signIn, v.signInText === 'Sign in')], ['the menu button is icon-only and small', all(v.avShown, v.avOut, v.avW <= 44, !v.whoShown)], ['no "?" in the top bar', !v.avText.includes('?')],
    ['Theme still reachable from the menu', theme],
  ]);
}

async function reconnectCheck(page) {
  await settle(page);
  const v = await accountView(page);
  const desk = !phoneSized(page);
  report('automatic reconnect shows who is signed in', desk
    ? [['signed-in avatar, not "?"', all(!v.avOut, !v.avText.includes('?'))], ['photo and first name', all(v.deskImg, v.who === 'Test')], ['menu header has the email', v.menuHead === 'test@example.com']]
    : [['account card has photo, name and email', all(v.cardImg, v.cardText.includes('Test User'), v.cardText.includes('test@example.com'))]]);
}

async function reconnectNoEmailCheck(page) {
  await settle(page);
  const v = await accountView(page);
  const desk = !phoneSized(page);
  report('userinfo without an email: the name still shows, no "?"', desk
    ? [['initials TU, first name Test', all(v.pic.startsWith('TU'), v.who === 'Test')], ['the broken photo is removed, the initials show', !v.deskImg], ['no "?"', !v.avText.includes('?')], ['menu header falls back to the name', v.menuHead === 'Test User' || v.menuHead.includes('Test')]]
    : [['card shows the name, no "?"', all(v.cardText.includes('Test User'), !v.cardText.includes('?'))]]);
}

async function reconnectDeniedCheck(page) {
  await settle(page);
  const v = await accountView(page);
  if (phoneSized(page)) { await goTripsTab(page); report('reconnect denied (phone)', [['"Reconnect" offered with the remembered email', (await accountView(page)).cardText.includes('test@example.com')]]); return; }
  report('reconnect denied: Reconnect offered, email remembered, no "?"', [
    ['a Reconnect button', all(v.signIn, v.signInText === 'Reconnect')], ['icon-only menu button, no "?"', all(v.avOut, !v.avText.includes('?'))], ['the menu header remembers the email', v.menuHead.includes('test@example.com')],
  ]);
}

// ── Menus over the budget editor ──────────────────────────────────────────────
// True when the element at the middle of `selector` is inside it (nothing, e.g. the editor, is drawn over it).
const onTop = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return Boolean(hit) && el.contains(hit);
}, selector);

async function menuOverEditor(page) {
  if (phoneSized(page)) { report('menus over the editor (desktop only)', [['skipped on the phone', true]]); return; }
  await page.waitForSelector('.dk-card');
  await page.click('.dk-line[data-line="hotels"]');
  await page.waitForSelector('.desk-budget:not([hidden])');
  await tap(page, '.dk-av');
  await page.click('.dk-theme summary');
  const avatar = await onTop(page, '.dk-account');
  const theme = await onTop(page, '.dk-theme-pop');
  await page.keyboard.press('Escape'); // closes the avatar menu, the editor stays
  await tap(page, '.dk-bar-name');
  const switcher = await onTop(page, '.dk-trips');
  await page.keyboard.press('Escape');
  await tap(page, '.dk-av');
  await tap(page, '.dk-account [data-tr="settings"]');
  await page.waitForTimeout(150);
  const after = await page.evaluate(() => ({ editorHidden: document.querySelector('.desk-budget').hidden, settingsOpen: !document.querySelector('.desk-settings').hidden, scrimHidden: document.querySelector('.db-scrim').hidden }));
  report('menus draw above the budget editor', [
    ['the avatar menu (element at its centre is inside it)', avatar], ['the theme submenu', theme], ['the trip switcher', switcher],
    ['"Trip settings" closes the editor first and opens settings', all(after.editorHidden, after.scrimHidden, after.settingsOpen)],
  ]);
}

// ── Settings parks on one row ─────────────────────────────────────────────────
const parkRow = page => page.evaluate((phone) => {
  const root = document.querySelector(phone ? '.phone-sheet' : '.desk-settings');
  const chips = [...root.querySelectorAll('.pk')];
  const box = root.querySelector(phone ? '.pst-chips' : '.dst-chips').getBoundingClientRect();
  const rects = chips.map(c => c.getBoundingClientRect());
  return {
    count: chips.length, tops: [...new Set(rects.map(r => Math.round(r.top)))], inside: rects.every(r => r.left >= box.left - 0.5 && r.right <= box.right + 0.5),
    labels: chips.map(c => c.getAttribute('aria-label') || c.textContent.trim()), texts: chips.map(c => c.textContent.trim()), titles: chips.map(c => c.title),
    icons: chips.map(c => c.querySelector('img')?.getAttribute('src') || ''), clipped: chips.some(c => c.scrollWidth > c.clientWidth + 1), width: window.innerWidth,
  };
}, phoneSized(page));

async function settingsParks(page) {
  await page.click(phoneSized(page) ? '.ps-trip' : '.dk-bar-name');
  await page.waitForSelector(phoneSized(page) ? '.phone-sheet:not([hidden])' : '.desk-settings:not([hidden])');
  const r = await parkRow(page);
  const checks = [['four chips on one row (one offsetTop)', all(r.count === 4, r.tops.length === 1)], ['inside the row, nothing clipped or wrapped', all(r.inside, !r.clipped)]];
  if (phoneSized(page)) {
    checks.push(['icon + short labels MK / EPCOT / HS / AK', r.texts.join() === 'MK,EPCOT,HS,AK' && r.icons.join() === 'icons/magic-kingdom.svg,icons/epcot.svg,icons/hollywood-studios.svg,icons/animal-kingdom.svg']);
    checks.push(['full park name as aria-label and title', all(r.labels.join() === 'Magic Kingdom,EPCOT,Hollywood Studios,Animal Kingdom', r.titles.join() === r.labels.join())]);
  } else checks.push(['full park names on the desktop chips', r.texts.join() === 'Magic Kingdom,EPCOT,Hollywood Studios,Animal Kingdom']);
  report(`settings parks on one line at ${r.width}px`, checks);
}

// ── Annual Pass logo ──────────────────────────────────────────────────────────
const logoAt = (page, selector) => page.evaluate(async (sel) => {
  const img = document.querySelector(`${sel} img.ap-logo`);
  if (img) await img.decode().catch(() => {}); // the image may still be decoding right after a screen change
  return img ? { alt: img.alt, shown: img.getClientRects().length > 0, loaded: img.naturalWidth > 0, h: img.getBoundingClientRect().height, text: img.parentElement.textContent.trim() } : null;
}, selector);

const okLogo = l => Boolean(l) && l.alt === 'Annual Pass' && l.shown && l.loaded && l.h >= 10 && l.h <= 32 && l.text === '';

async function logoDesktop(page) {
  const column = await logoAt(page, '.dk-line[data-line="tickets"]');
  await page.click('.dk-line[data-line="tickets"]');
  await page.waitForSelector('.desk-budget:not([hidden]) [data-screen="tickets"]');
  const rail = await logoAt(page, '.db-nav[data-item="tickets"]');
  const head = await logoAt(page, '.desk-budget .pb-amount');
  await page.evaluate(() => { document.querySelector('.desk-budget [data-field="annual-pass"]').click(); });
  const off = await page.evaluate(() => ({ imgs: document.querySelectorAll('.dk-line[data-line="tickets"] img, .db-nav[data-item="tickets"] img, .desk-budget .pb-amount img').length, col: document.querySelector('.dk-line[data-line="tickets"] b').textContent }));
  report('Annual Pass logo on the desktop budget (column, rail, editor header)', [
    ['budget column line', okLogo(column)], ['editor rail', okLogo(rail)], ['editor header', okLogo(head)], ['pass off: dollars again, no logo', all(off.imgs === 0, off.col.startsWith('$'))],
  ]);
}

async function logoPhone(page) {
  await page.evaluate(() => document.querySelector('.phone-tab[data-tab="budget"]').click());
  await page.waitForSelector('.pb-tile[data-item="tickets"]');
  const tile = await logoAt(page, '.pb-tile[data-item="tickets"]');
  await page.click('.pb-tile[data-item="tickets"]');
  await page.waitForSelector('[data-screen="tickets"]');
  const head = await logoAt(page, '.pb-amount');
  report('Annual Pass logo on the phone budget (overview tile, editor header)', [['overview tile', okLogo(tile)], ['editor header', okLogo(head)]]);
}

// ── Character-dining icon ─────────────────────────────────────────────────────
const iconAfterName = (page, nameSel) => page.evaluate((sel) => {
  const name = document.querySelector(sel);
  const icon = name?.querySelector('svg.pb-char');
  if (!icon) return null;
  const n = name.getBoundingClientRect();
  const i = icon.getBoundingClientRect();
  const sub = name.parentElement.querySelector('small')?.getBoundingClientRect();
  return {
    label: icon.getAttribute('aria-label'), role: icon.getAttribute('role'), title: icon.querySelector('title')?.textContent, shown: i.width > 4 && i.height > 4,
    after: i.left >= n.left && Math.abs((i.top + i.height / 2) - (n.top + n.height / 2)) < 12, h: i.height, subSameLine: !sub || Math.abs(sub.top - n.top) < 14,
    chip: [...document.querySelectorAll('.pb-badge')].some(b => b.textContent === 'Characters'),
  };
}, nameSel);

const okIcon = r => Boolean(r) && r.label === 'Character dining' && r.role === 'img' && r.title === 'Character dining' && r.shown && r.after && r.h >= 8 && r.h <= 20 && !r.chip;

async function characterResults(page, addButton, resultSel) {
  await page.click(addButton);
  await page.click('[data-act="add-chars"]');
  await page.waitForTimeout(200);
  return page.evaluate((sel) => ({ rows: document.querySelectorAll(sel).length, icons: document.querySelectorAll(`${sel} svg.pb-char`).length }), resultSel);
}

async function charactersCheck(page) {
  const phone = phoneSized(page);
  if (phone) {
    await page.evaluate(() => document.querySelector('.phone-tab[data-tab="budget"]').click());
    await page.click('.pb-tile[data-item="dining"]');
    await page.waitForSelector('.pb-res-name');
  } else {
    await page.click('.dk-line[data-line="dining"]');
    await page.waitForSelector('.db-res-name');
  }
  const card = await iconAfterName(page, phone ? '.pb-res-name b' : '.db-res-name');
  const found = await characterResults(page, phone ? '.pb-day-add' : '.db-day-add', '.pb-pick');
  report(`character-dining icon next to the restaurant name (${phone ? 'phone' : 'desktop'})`, [
    ['icon right after the name, labelled, titled, name-height, no Characters chip', okIcon(card)], ['the location stays on the name line (desktop)', phone || card.subSameLine],
    ['every character-dining search result carries the icon', all(found.rows > 0, found.icons === found.rows)],
  ]);
}

// ── Top bar ───────────────────────────────────────────────────────────────────
async function topbarCheck(page) {
  await page.setViewportSize({ width: 1000, height: 900 });
  const narrow = await page.evaluate(() => [...document.querySelectorAll('.dk-park-head')].map(h => {
    const hours = h.querySelector('.dk-hours').getBoundingClientRect();
    const name = h.querySelector('.dk-park-name');
    const nameBox = name.getBoundingClientRect();
    return {
      clipped: [h.querySelector('.dk-hours'), name].some(el => el.scrollWidth > el.clientWidth + 1), inside: hours.right <= h.getBoundingClientRect().right + 0.5,
      placed: hours.left >= nameBox.right - 0.5 || hours.top >= nameBox.bottom - 0.5, // beside the name, or wrapped below it
    };
  }));
  report('park headers at 1000px: hours drop below only when needed, never truncated', [['no clipping, hours inside the header, beside or below the name', narrow.every(n => !n.clipped && n.inside && n.placed)]]);
  await page.setViewportSize({ width: 1920, height: 1000 }); // wide columns: the hours fit beside the name
  const r = await page.evaluate(() => {
    const num = document.querySelector('.dk-bar-count b');
    const bar = document.querySelector('.desk-bar').getBoundingClientRect();
    const head = document.querySelector('.dk-park[data-park="mk"] .dk-park-head');
    const name = head.querySelector('.dk-park-name').getBoundingClientRect();
    const hours = head.querySelector('.dk-hours').getBoundingClientRect();
    return {
      size: parseFloat(getComputedStyle(num).fontSize), weight: getComputedStyle(num).fontWeight, text: document.querySelector('.dk-bar-count').textContent, barH: bar.height,
      chips: [...document.querySelectorAll('.desk-bar [data-bar]')].map(el => el.dataset.bar), nameMid: name.top + name.height / 2, hoursMid: hours.top + hours.height / 2,
      hoursNowrap: getComputedStyle(head.querySelector('.dk-hours')).whiteSpace, clipped: [...document.querySelectorAll('.dk-hours, .dk-park-name')].some(el => el.scrollWidth > el.clientWidth + 1),
    };
  });
  report('desktop top bar and park headers', [
    ['countdown number is big and bold', all(r.size >= 32, Number(r.weight) >= 800)], ['"N days to go" text', /^\d+\s*days? to go/.test(r.text)], ['bar height stays sensible', r.barH <= 90],
    ['no Premier / Cruise chips; dates and guests stay', all(!r.chips.includes('premier'), !r.chips.includes('cruise'), r.chips.includes('dates'), r.chips.includes('guests'))],
    ['park hours on the name line (same vertical middle), nowrap', all(Math.abs(r.nameMid - r.hoursMid) < 8, r.hoursNowrap === 'nowrap')], ['nothing truncated', !r.clipped],
  ]);
}

function accountStates({ applyTripFixture }) {
  const loaded = (trip, run) => async (page) => {
    await page.evaluate(() => { document.getElementById('trip-name-text').textContent = 'Christmas Week'; });
    await applyTripFixture(page, trip);
    await page.waitForSelector('.dk-card', { state: 'attached' });
    await run(page);
  };
  const noEmail = { name: USERINFO.name, given_name: USERINFO.given_name, picture: 'data:image/png;base64,AAAA' }; // a photo that fails to load: the initials stay
  const noEmailSeed = { localStorage: { sheets_spreadsheet_id: WORKBOOK_ID, sheets_tab_name: TRIP_DEC }, userinfo: noEmail };
  return {
    'account:signed-in': signedIn({ localStorage: PINNED }, signedInCheck),
    'account:signed-out': sheets({}, signedOutCheck),
    'account:reconnect': sheets({ localStorage: RECONNECT }, reconnectCheck),
    'account:reconnect-no-email': sheets(noEmailSeed, reconnectNoEmailCheck),
    'account:reconnect-denied': sheets({ localStorage: RECONNECT, tokenError: 'interaction_required' }, reconnectDeniedCheck),
    'desk:menu-over-editor': signedIn({ localStorage: PINNED }, menuOverEditor),
    'settings:parks': sheets({}, settingsParks),
    'budget:logo': loaded({ ...PB_TRIP, annualPass: true }, (page) => (phoneSized(page) ? logoPhone(page) : logoDesktop(page))),
    'dining:characters': loaded(PB_TRIP, charactersCheck),
    'desk:topbar': loaded(PHONE_TRIP, topbarCheck),
  };
}

module.exports = { accountStates };
