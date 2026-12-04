/**
 * One trip-settings controller for both layouts: the phone bottom sheet (phone-settings.js) and the desktop panel (desk-settings.js).
 * See docs/dev/redesign.md. Each layout has its own markup (same `data-field` names, `.pk` park chips, `[data-step]` stepper, `[data-act="close"]`)
 * and passes the layout-specific bits in `opts`. The controller holds no state of its own: it is filled from the live state on open and
 * every field writes through the path the old control uses (onTripDatesChange + load(), setTravelers, toggleParkFilter, setPremierPass,
 * setCruiseEnabled, the Rename flow in sheets-data.js), so getAppState(), dirty-marking and the totals behave as before.
 * Pure rules: settings-model.js.
 *
 * opts: { root: CSS selector of the dialog, show(el), hide(el): layout-specific reveal/hide (backdrop, scroll lock),
 *         afterName(): refresh the layout's summary after a rename }
 */

function createSettingsController(opts) {
  const panel = () => document.querySelector(opts.root);
  const field = name => panel().querySelector(`[data-field="${name}"]`);
  let opener = null;

  // ── Fill the fields from the live state ─────────────────────────────────────
  function note(name, message) {
    const el = field(name);
    el.textContent = message;
    el.hidden = !message;
  }

  function dateError(result) {
    note('date-error', result.ok ? '' : result.message);
    for (const name of ['start', 'end']) {
      const bad = !result.ok && result.field === name;
      if (bad) field(name).setAttribute('aria-invalid', 'true');
      else field(name).removeAttribute('aria-invalid');
    }
  }

  function syncToggles() {
    field('travelers').textContent = String(budget.travelers);
    field('premier').checked = showPremierPass;
    field('cruise').checked = budget.cruise.enabled;
    for (const chip of panel().querySelectorAll('.pk')) chip.setAttribute('aria-pressed', String(activeParkFilters.has(chip.dataset.park)));
  }

  function sync() {
    field('name-row').hidden = !(signedIn && currentSheetName);
    field('name').value = currentSheetName || '';
    note('name-error', '');
    field('start').value = document.getElementById('start-date').value;
    field('end').value = document.getElementById('end-date').value;
    dateError({ ok: true });
    syncToggles();
  }

  // ── Open / close ────────────────────────────────────────────────────────────
  function open(from) {
    const el = panel();
    if (!el || !el.hidden) return;
    opener = from || document.activeElement;
    sync();
    el.hidden = false;
    opts.show(el);
    field('title').focus();
  }

  function close() {
    const el = panel();
    if (!el || el.hidden) return;
    el.hidden = true;
    opts.hide(el);
    opener?.focus?.();
    opener = null;
  }

  function focusable() {
    return [...panel().querySelectorAll('button, input, summary, [tabindex="0"]')].filter(el => !el.disabled && el.offsetParent !== null);
  }

  function onKeydown(e) {
    if (e.key === 'Escape') {
      field('name').value = currentSheetName || ''; // Escape abandons an unsaved rename
      close();
      e.stopPropagation();
    } else if (e.key === 'Tab') {
      const items = focusable();
      const first = items[0], last = items[items.length - 1];
      const here = document.activeElement;
      if (e.shiftKey && (here === first || here === field('title'))) { last.focus(); e.preventDefault(); }
      else if (!e.shiftKey && here === last) { first.focus(); e.preventDefault(); }
    }
  }

  // ── Fields ──────────────────────────────────────────────────────────────────
  // A valid range is written to the old date inputs, goes through onTripDatesChange (hotel clamping, totals, dirty) and reloads the
  // planner after a pause, so typing a date does not fire several loads. An invalid range shows the error and changes nothing.
  const reload = debounce(async () => {
    note('load-note', 'Reloading hours and prices…');
    await load();
    const status = document.getElementById('status');
    const failed = status.classList.contains('error');
    note('load-note', failed ? status.textContent : '');
    field('load-note').classList.toggle('is-error', failed);
  }, RELOAD_DELAY_MS);

  function onDates() {
    const start = field('start').value, end = field('end').value;
    const result = validateTripRange(start, end);
    dateError(result);
    if (!result.ok) return;
    const startInput = document.getElementById('start-date'), endInput = document.getElementById('end-date');
    if (start === startInput.value && end === endInput.value) return;
    startInput.value = start;
    endInput.value = end;
    onTripDatesChange();
    reload();
  }

  function onTravelers(delta) {
    const next = steppedTravelers(budget.travelers, delta);
    if (next === budget.travelers) return;
    document.getElementById('b-travelers').value = String(next);
    setTravelers(next);
    syncToggles();
  }

  // Renaming a saved trip is the Rename flow: it saves the open trip first, then renames the tab (sheets-data.js).
  async function onName() {
    const name = field('name').value.trim();
    if (!name || name === currentSheetName) { field('name').value = currentSheetName || ''; return; }
    document.getElementById('sheets-tab-name').value = name;
    await renameCurrentTab();
    opts.afterName();
    if (currentSheetName === name) { note('name-error', ''); return; }
    note('name-error', document.getElementById('sheets-status')?.textContent || 'Could not rename the trip');
    field('name').value = currentSheetName || '';
  }

  function onClick(e) {
    const chip = e.target.closest('.pk');
    if (chip) { toggleParkFilter(chip.dataset.park); syncToggles(); return; }
    const step = e.target.closest('[data-step]');
    if (step) onTravelers(Number(step.dataset.step));
    if (e.target.closest('[data-act="close"]')) close();
  }

  function onChange(e) {
    if (e.target === field('premier')) {
      document.getElementById('toggle-premier').checked = e.target.checked;
      setPremierPass(e.target.checked);
    } else if (e.target === field('cruise')) {
      document.getElementById('toggle-cruise').checked = e.target.checked;
      setCruiseEnabled(e.target.checked);
    } else if (e.target === field('name')) onName();
  }

  function wire() {
    const el = panel();
    if (!el) return;
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    el.addEventListener('keydown', onKeydown);
    for (const name of ['start', 'end']) {
      field(name).addEventListener('input', onDates);
      field(name).addEventListener('change', onDates);
    }
  }

  wire();
  return { open, close };
}
