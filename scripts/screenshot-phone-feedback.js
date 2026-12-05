// Phone loading, error and unsaved-changes states (step 4c) for scripts/screenshot.js (dev-only). Run with @phone, e.g. `loading@phone`.
//   loading                 the schedule request is held pending: skeleton day cards and the status line, while the summary card already shows
//                           the saved trip's name, dates and totals (asserted)
//   error                   every schedule request fails (HTTP 500), no earlier load of this range: the Retry banner (an alert), days that say
//                           hours are unavailable, picks and budget untouched
//   error:retry             as above, then the service recovers and Retry loads the days (banner gone, hours back)
//   error:last-seen         the range loaded fine, then a reload fails: the banner says prices are from the last load and the days keep those
//                           prices marked "last seen"; the budget total does not change
//   events:error            the special-events JSON fails: a quiet note (not an alert), the schedule and the rest of the page work
//   events:retry            ...and Try again fetches it, showing an event
//   sheets:save-failed      a Save fails: the toast (an alert) says the changes are kept; the state is still dirty
//   sheets:save-retry       ...and the toast's Retry saves it (toast gone, dirty cleared, the sheet written)
//   sheets:unsaved-sheet    switching trips with unsaved changes opens the bottom sheet (not the desktop banner); nothing has switched yet
//   sheets:unsaved-save     "Save and open": saves the old tab, then opens the other trip
//   sheets:unsaved-discard  "Discard changes and open": opens the other trip without writing anything
//   sheets:unsaved-stay     "Stay": nothing changes, still dirty
//   sheets:unsaved-save-fails  "Save and open" with a failing save: stays on the trip, still dirty, the toast shows (no lost changes)
// Assertion states fail the dump (exit 1) like the others. Phone states only: the dump runs them through DUMP_VARIANTS (with @phone).

const { PHONE_TRIP, report } = require('./phone-common');
const { phoneHelpers } = require('./sheets-fake');

const SCHEDULE_URL = 'https://api.themeparks.wiki/**';
const UPDATE = 'sheets.values.update';

// Routes the schedule API through a switch: held (never answered), failing (HTTP 500) or passing through to the harness fixture.
async function scheduleSwitch(page, mode) {
  const sw = { mode };
  sw.release = () => { sw.mode = 'pass'; };
  await page.route(SCHEDULE_URL, (route) => {
    if (sw.mode === 'hold') return undefined; // never answered
    if (sw.mode === 'fail') return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
    return route.fallback();
  });
  return sw;
}

// Applies the trip without waiting for the planner to finish loading (a held or failing load never "finishes").
async function startTrip(page) {
  await page.evaluate((trip) => {
    document.getElementById('trip-name-text').textContent = 'Christmas Week';
    applyAppState(trip);
  }, PHONE_TRIP);
}

const read = (page, fn, arg) => page.evaluate(fn, arg);

async function loadingCheck(page) {
  await scheduleSwitch(page, 'hold');
  await startTrip(page);
  await page.waitForSelector('.phone-agenda .ph-sk-card');
  return read(page, () => {
    const agenda = document.querySelector('.phone-agenda');
    return {
      busy: agenda.getAttribute('aria-busy'), status: agenda.querySelector('.ph-loading')?.getAttribute('role'),
      statusText: agenda.querySelector('.ph-loading')?.textContent, cards: agenda.querySelectorAll('.ph-sk-card').length,
      headings: [...agenda.querySelectorAll('.ph-dh b')].map((b) => b.textContent), controls: agenda.querySelectorAll('button, input').length,
      foot: agenda.querySelector('.ph-foot')?.textContent,
      name: document.querySelector('.ps-name').textContent, meta: document.querySelector('.ps-meta').textContent,
      slot: document.querySelector('.ps-slot').textContent, total: document.querySelector('.ps-total').textContent,
      label: document.querySelector('.ps-label').textContent,
    };
  });
}

async function errorCheck(page) {
  await startTrip(page);
  await page.waitForSelector('.phone-agenda .ph-alert');
  return read(page, () => {
    const alert = document.querySelector('.phone-agenda .ph-alert');
    return {
      role: alert.getAttribute('role'), title: alert.querySelector('b').textContent, body: alert.querySelector('.ph-alert-text span').textContent,
      retry: alert.querySelector('[data-act="retry-load"]')?.textContent, alerts: document.querySelectorAll('.phone-agenda [role="alert"]').length,
      skeleton: document.querySelectorAll('.ph-sk-card').length, busy: document.querySelector('.phone-agenda').getAttribute('aria-busy'),
      days: document.querySelectorAll('.phone-agenda .ph-day').length, none: document.querySelector('.phone-agenda .ph-none')?.textContent,
      name: document.querySelector('.ps-name').textContent, meta: document.querySelector('.ps-meta').textContent,
      picks: Object.fromEntries(getAppState().llspRiders), status: document.getElementById('status').className,
      total: document.querySelector('.ps-total').textContent, slot: document.querySelector('.ps-slot').textContent,
    };
  });
}

async function retryCheck(page, sw) {
  sw.mode = 'pass';
  await page.click('.phone-agenda [data-act="retry-load"]');
  await page.waitForSelector('.phone-agenda .ph-park');
  return read(page, () => ({
    alerts: document.querySelectorAll('.phone-agenda .ph-alert').length, hours: document.querySelector('.phone-agenda .ph-park .ph-ph').textContent,
    lastSeen: document.querySelector('.phone-agenda').textContent.includes('last seen'), status: document.getElementById('status').textContent,
    picks: Object.fromEntries(getAppState().llspRiders), grid: document.querySelectorAll('.cal-header-cell').length,
  }));
}

async function lastSeenCheck(page, sw) {
  const before = await read(page, () => ({
    total: document.getElementById('cs-total-val').textContent, summary: document.querySelector('.ps-total').textContent,
    price: document.querySelector('.phone-agenda .ph-price').textContent, hours: document.querySelector('.phone-agenda .ph-ph').textContent,
  }));
  sw.mode = 'fail';
  await page.evaluate(() => load());
  await page.waitForSelector('.phone-agenda .ph-alert');
  const after = await read(page, () => {
    const agenda = document.querySelector('.phone-agenda');
    return {
      body: agenda.querySelector('.ph-alert-text span').textContent, prices: [...agenda.querySelectorAll('.ph-price')].map((el) => el.textContent),
      hours: [...agenda.querySelectorAll('.ph-park .ph-ph')].map((el) => el.textContent), total: document.getElementById('cs-total-val').textContent,
      summary: document.querySelector('.ps-total').textContent, days: agenda.querySelectorAll('.ph-day').length,
      multi: agenda.querySelector('[data-act="multi"][data-key="Magic Kingdom|2026-12-22"]')?.checked, status: document.getElementById('status').textContent,
    };
  });
  return { before, after };
}

const EVENT_JSON = { byDate: { '2026-12-22': [{ name: 'Very Merry Christmas Party', park: 'Magic Kingdom', requiresTicket: true, priceAdult: 179 }] } };

async function eventsSwitch(page) {
  const sw = { mode: 'fail' };
  await page.route('**/events-data.json', (route) => (sw.mode === 'fail'
    ? route.fulfill({ status: 500, body: '{}' })
    : route.fulfill({ contentType: 'application/json', body: JSON.stringify(EVENT_JSON) })));
  await page.evaluate(() => loadSpecialEvents()); // the page's own fetch already succeeded: fetch again, now failing
  return sw;
}

const eventsRead = (page) => read(page, () => ({
  note: document.querySelector('.phone-agenda .ph-quiet')?.textContent, role: document.querySelector('.phone-agenda .ph-quiet')?.getAttribute('role'),
  alerts: document.querySelectorAll('.phone-agenda [role="alert"]').length, hours: document.querySelector('.phone-agenda .ph-ph')?.textContent,
  feature: document.querySelector('.phone-agenda .ph-feature')?.textContent || '',
}));

// ── Sheets states (phone size) ───────────────────────────────────────────────
const { signedIn, selectTrip, fail, settle, TRIP_MARCH } = phoneHelpers;

const appRead = (page) => page.evaluate(() => ({
  current: currentSheetName, dirty: stateDirty, bar: !document.querySelector('.phone-savebar').hidden, status: document.getElementById('sheets-status').textContent,
  toast: !document.querySelector('.phone-toast').hidden, sheetOpen: !document.querySelector('.phone-unsaved').hidden,
  banner: Boolean(document.getElementById('unsaved-banner')), selects: [...document.querySelectorAll('#header-trip-select')].map((s) => s.value),
  updates: window.__fake.calls.filter((c) => c.fn === 'sheets.values.update').map((c) => c.args[0].range),
  gets: window.__fake.calls.filter((c) => c.fn === 'sheets.values.get').map((c) => c.args[0].range),
}));

async function dirtyAndSwitch(page) {
  await page.evaluate(() => markDirty());
  const old = await page.evaluate(() => currentSheetName);
  await selectTrip(page, TRIP_MARCH);
  return old;
}

// Opens the unsaved sheet, runs the click, and returns what the page looks like before and after.
async function unsavedFlow(page, { choice, failSave }) {
  const old = await dirtyAndSwitch(page);
  const open = await appRead(page);
  open.focus = await page.evaluate(() => document.activeElement.dataset.act);
  open.title = await page.evaluate(() => document.querySelector('.phone-unsaved [data-field="title"]').textContent);
  open.buttons = await page.evaluate(() => [...document.querySelectorAll('.phone-unsaved .pun-btn')].map((b) => b.textContent));
  open.role = await page.evaluate(() => document.querySelector('.phone-unsaved').getAttribute('role'));
  open.updatesBefore = open.updates.length;
  if (!choice) return { old, open };
  if (failSave) await fail(page, UPDATE);
  await page.click(`.phone-unsaved [data-act="${choice}"]`);
  await settle(page);
  return { old, open, after: await appRead(page) };
}

function phoneFeedbackStates() {
  const loading = async (page) => {
    const r = await loadingCheck(page);
    report('phone loading state', [
      ['a status line and aria-busy', r.status === 'status' && r.busy === 'true' && r.statusText.includes('Loading park hours')],
      ['skeleton cards for the first days only', r.cards === 3 && r.headings.join('|') === 'Tuesday, Dec 22|Wednesday, Dec 23|Thursday, Dec 24'],
      ['no controls in the skeleton', r.controls === 0], ['says saved picks and budget are already loaded', r.foot.includes('already loaded')],
      ['the saved trip shows instantly: name', r.name === 'Christmas Week'], ['dates and guests', r.meta === 'Dec 22 – 26 · 2 guests'],
      ['countdown, not "No trip loaded"', r.label !== 'No trip loaded'], ['total from the saved trip, not $0', /\$[1-9]/.test(r.total)],
      ['summary slot says Loading…', r.slot === 'Loading…'],
    ]);
  };
  loading.holdsLoad = true; // the schedule stays pending, so settleState must not wait for the load to finish

  return {
    loading,
    async error(page) {
      await scheduleSwitch(page, 'fail');
      const r = await errorCheck(page);
      report('schedule failure shows the Retry banner', [
        ['an alert with the title', r.role === 'alert' && r.title === "Couldn't load park hours and prices"], ['one alert only', r.alerts === 1],
        ['says picks and budget are safe, no last-seen claim', r.body.includes('picks and budget are safe') && !r.body.includes('last load')],
        ['Retry button', r.retry === 'Retry'], ['no skeleton left, not busy', r.skeleton === 0 && r.busy === null],
        ['days still listed, saying hours are unavailable', r.days === 5 && r.none === 'Park hours unavailable right now.'],
        ['saved name and dates remain', r.name === 'Christmas Week' && r.meta === 'Dec 22 – 26 · 2 guests'], ['picks untouched', r.picks['Seven Dwarfs Mine Train|2026-12-22'] === 2],
        ['page status line carries the error for the settings sheet', r.status === 'error'], ['slot not stuck on Loading…', r.slot === ''],
      ]);
    },
    async 'error:retry'(page) {
      const sw = await scheduleSwitch(page, 'fail');
      await errorCheck(page);
      const r = await retryCheck(page, sw);
      report('Retry loads the schedule after a failure', [
        ['banner gone', r.alerts === 0], ['hours back', /AM/.test(r.hours)], ['nothing marked last seen', r.lastSeen === false], ['status line cleared', r.status === ''],
        ['picks kept', r.picks['Seven Dwarfs Mine Train|2026-12-22'] === 2], ['desktop grid rebuilt for 5 days', r.grid === 5],
      ]);
    },
    async 'error:last-seen'(page) {
      const sw = await scheduleSwitch(page, 'pass');
      await startTrip(page);
      await page.waitForSelector('.phone-agenda .ph-day');
      const { before, after } = await lastSeenCheck(page, sw);
      report('a failed reload keeps the last-seen prices, marked', [
        ['banner says prices are from the last load', after.body.includes('prices shown are from your last load')],
        ['every price is marked last seen', after.prices.length > 0 && after.prices.every((p) => p.endsWith('last seen'))],
        ['the price itself is the earlier one', after.prices[0] === `${before.price}last seen`],
        ['hours say unavailable', after.hours.length > 0 && after.hours.every((h) => h.startsWith('Hours unavailable'))],
        ['all 5 days still listed', after.days === 5], ['budget total unchanged', after.total === before.total && after.summary === before.summary],
        ['Multi Pass pick kept', after.multi === true], ['status line says so', after.status.includes('last load')],
      ]);
    },
    async 'events:error'(page) {
      await eventsSwitch(page);
      await startTrip(page);
      await page.waitForSelector('.phone-agenda .ph-day');
      const r = await eventsRead(page);
      report('an events failure shows a quiet note and the rest works', [
        ['note text', r.note.includes("Special events couldn't load right now.") && r.note.includes('Try again')], ['a status, not an alert', r.role === 'status' && r.alerts === 0],
        ['schedule loaded fine', /AM/.test(r.hours)],
      ]);
    },
    async 'events:retry'(page) {
      const sw = await eventsSwitch(page);
      await startTrip(page);
      await page.waitForSelector('.phone-agenda .ph-quiet');
      sw.mode = 'ok';
      await page.click('.phone-agenda [data-act="retry-events"]');
      await page.waitForSelector('.phone-agenda .ph-feature');
      const r = await eventsRead(page);
      report('Try again fetches the events', [['note gone', r.note === undefined], ['the event shows', r.feature.includes('Very Merry Christmas Party')]]);
    },
    'sheets:save-failed': signedIn({}, async (page) => {
      await page.evaluate(() => markDirty());
      await fail(page, UPDATE);
      await page.click('.phone-savebar [data-tr="save"]');
      await settle(page);
      const r = await appRead(page);
      const t = await page.evaluate(() => {
        const toast = document.querySelector('.phone-toast').getBoundingClientRect(), bar = document.querySelector('.phone-savebar').getBoundingClientRect();
        return { role: document.querySelector('.phone-toast').getAttribute('role'), text: document.querySelector('.phone-toast').textContent, aboveBar: toast.bottom <= bar.top };
      });
      report('a failed save shows the toast and keeps the state dirty', [
        ['toast shown as an alert', r.toast && t.role === 'alert'], ['title and "changes are still here"', t.text.includes("Couldn't save to Google Sheets") && t.text.includes('Your changes are still here')],
        ['Retry button', t.text.includes('Retry')], ['still dirty, the Save bar stays', r.dirty === true && r.bar], ['the toast stacks above the Save bar', t.aboveBar], ['status line also says it failed', r.status.startsWith('Save failed')],
      ]);
    }),
    'sheets:save-retry': signedIn({}, async (page) => {
      await page.evaluate(() => markDirty());
      await fail(page, UPDATE);
      await page.click('.phone-savebar [data-tr="save"]');
      await settle(page);
      await page.evaluate((m) => window.__fake.fail.delete(m), UPDATE);
      await page.click('.phone-toast .pto-btn');
      await settle(page);
      const r = await appRead(page);
      report('the toast Retry saves the trip', [
        ['toast gone', r.toast === false], ['dirty cleared, the Save bar gone', r.dirty === false && !r.bar], ['two update calls (failed, then saved)', r.updates.length === 2],
        ['status says saved', r.status.startsWith('Saved to')],
      ]);
    }),
    'sheets:unsaved-sheet': signedIn({}, async (page) => {
      const { old, open } = await unsavedFlow(page, {});
      report('unsaved changes on a trip switch open the phone sheet', [
        ['sheet open, desktop banner not used', open.sheetOpen && !open.banner], ['an alertdialog', open.role === 'alertdialog'],
        ['title names the open trip', open.title === `Save ${old} first?`],
        ['three choices', open.buttons.join('|') === `Save and open ${TRIP_MARCH}|Discard changes and open|Stay on ${old}`],
        ['focus on Save and open', open.focus === 'save'], ['nothing switched yet', open.current === old && open.dirty === true],
        ['selects reverted to the open trip', open.selects.every((v) => v === old)], ['nothing saved yet', open.updates.length === 0],
      ]);
    }),
    'sheets:unsaved-save': signedIn({}, async (page) => {
      const { old, after } = await unsavedFlow(page, { choice: 'save' });
      report('Save and open saves the old trip, then opens the other', [
        ['old tab written', after.updates.length === 1 && after.updates[0].startsWith(`'${old}'!`)], ['switched', after.current === TRIP_MARCH], ['dirty cleared', after.dirty === false],
        ['new tab loaded', after.gets.some((r) => r.startsWith(`'${TRIP_MARCH}'!`))], ['sheet closed, no toast', !after.sheetOpen && !after.toast],
      ]);
    }),
    'sheets:unsaved-discard': signedIn({}, async (page) => {
      const { after } = await unsavedFlow(page, { choice: 'discard' });
      report('Discard opens the other trip without saving', [
        ['nothing written', after.updates.length === 0], ['switched', after.current === TRIP_MARCH], ['dirty cleared', after.dirty === false], ['sheet closed', !after.sheetOpen],
        ['new tab loaded', after.gets.some((r) => r.startsWith(`'${TRIP_MARCH}'!`))],
      ]);
    }),
    'sheets:unsaved-stay': signedIn({}, async (page) => {
      const { old, after } = await unsavedFlow(page, { choice: 'stay' });
      report('Stay leaves the trip and its changes alone', [
        ['same trip', after.current === old], ['still dirty', after.dirty === true], ['nothing written', after.updates.length === 0], ['sheet closed', !after.sheetOpen],
        ['selects on the open trip', after.selects.every((v) => v === old)], ['no other tab loaded', !after.gets.some((r) => r.startsWith(`'${TRIP_MARCH}'!`))],
      ]);
    }),
    'sheets:unsaved-save-fails': signedIn({}, async (page) => {
      const { old, after } = await unsavedFlow(page, { choice: 'save', failSave: true });
      report('a failing Save and open stays on the trip with its changes', [
        ['same trip', after.current === old], ['still dirty', after.dirty === true], ['toast shown', after.toast === true], ['sheet closed', !after.sheetOpen],
        ['the other tab was not opened', !after.gets.some((r) => r.startsWith(`'${TRIP_MARCH}'!`))],
      ]);
    }),
  };
}

const PHONE_FEEDBACK_STATES = [
  'loading', 'error', 'error:retry', 'error:last-seen', 'events:error', 'events:retry', 'sheets:save-failed', 'sheets:save-retry',
  'sheets:unsaved-sheet', 'sheets:unsaved-save', 'sheets:unsaved-discard', 'sheets:unsaved-stay', 'sheets:unsaved-save-fails',
];

module.exports = { phoneFeedbackStates, PHONE_FEEDBACK_STATES, scheduleSwitch };
