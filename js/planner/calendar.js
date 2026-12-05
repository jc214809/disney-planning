// ── renderPlanner ─────────────────────────────────────────────────────────────
function renderPlanner(data) {
  lastPlannerData = data;
  const planner = document.getElementById('planner');

  const dates = Object.keys(data).sort();
  if (!dates.length) {
    planner.innerHTML = '<div class="empty-state">No data found for these dates.</div>';
    renderPhoneAgenda(data);
    renderDesktop(data);
    recalcTotals();
    return;
  }

  const parkOrder      = ['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom'];
  const activeParkOrder = parkOrder.filter(p => activeParkFilters.has(p));

  const headerCells = dates.map(date => {
    const d       = new Date(date + 'T12:00:00');
    const weekday = d.toLocaleDateString(undefined, { weekday: 'short' });
    const mmdd    = d.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' });
    return `<div class="cal-header-cell"><span class="cal-weekday">${weekday}</span><span class="cal-date">${mmdd}</span></div>`;
  }).join('');

  const PARK_NAMES = new Set(['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom']);

  // Top-level notes row: events not tied to a specific main park
  const notesCells = dates.map(date => {
    const evs = getEventsForDate(date).filter(ev => !PARK_NAMES.has(ev.park));
    if (!evs.length) return `<div class="cal-cell cal-cell-notes cal-cell-empty"></div>`;
    const badges = evs.map(ev => {
      const price = ev.priceNote ? ` · ${ev.priceNote}` : '';
      const cls   = ev.requiresTicket ? 'ticketed-event' : 'festival-event';
      const icon  = ev.requiresTicket ? '🎟 ' : '🎪 ';
      return `<span class="event-badge ${cls}">${icon}${escHtml(ev.name)}${escHtml(price)}</span>`;
    }).join('');
    return `<div class="cal-cell cal-cell-notes"><div class="cell-events">${badges}</div></div>`;
  }).join('');

  const numRows = 4 + (showPremierPass ? 1 : 0);

  const parkGroups = activeParkOrder.map(parkName => {
    const icon = PARK_ICONS[parkName] ? `<img src="${PARK_ICONS[parkName]}" alt="">` : '';

    function rowCells(rowFn) {
      return dates.map(date => {
        const d = data[date]?.[parkName];
        return rowFn(d, date);
      }).join('');
    }

    const hoursCells = rowCells((d, date) => {
      if (!d) return `<div class="cal-cell cal-cell-empty"></div>`;
      const tierOnDate     = hotelTierOnDate(date);
      const isResortOnDate = tierOnDate !== '';
      const isDeluxeOnDate = tierOnDate === 'deluxe';
      const earlyEntry     = d.specialEvents.find(e => e.description === 'Early Entry');
      const effectiveOpen  = isResortOnDate && earlyEntry ? earlyEntry.openTime : d.openTime;
      const apiBadges = d.specialEvents.flatMap(e => {
        if (e.description === 'Early Entry') return [];
        if (e.description === 'Extended Evening') {
          const eligible = isDeluxeOnDate;
          return [`<span class="event-badge extended-evening${eligible ? ' eligible' : ''}">${eligible ? '⭐ ' : ''}Deluxe &amp; DVC Extended Hours ${formatTime(e.openTime)}–${formatTime(e.closeTime)}</span>`];
        }
        return [`<span class="event-badge special-event">After-Hours Event ${formatTime(e.openTime)}–${formatTime(e.closeTime)}</span>`];
      }).join('');
      return `<div class="cal-cell">
        <div class="cell-hours">${formatTime(effectiveOpen)}–${formatTime(d.closeTime)}</div>
        ${apiBadges ? `<div class="cell-events">${apiBadges}</div>` : ''}
      </div>`;
    });

    // Park-specific events row — only shown if at least one date has events for this park
    const hasEvents = dates.some(date => getEventsForDate(date).some(ev => ev.park === parkName));
    const eventsCells = !hasEvents ? '' : rowCells((d, date) => {
      const evs = getEventsForDate(date).filter(ev => ev.park === parkName);
      if (!evs.length) return `<div class="cal-cell cal-cell-empty"></div>`;
      const badges = evs.map(ev => {
        const adult = ev.priceAdult != null ? `$${ev.priceAdult.toFixed(2)}` : null;
        const child = ev.priceChild != null && ev.priceChild !== ev.priceAdult ? ` / $${ev.priceChild.toFixed(2)} child` : '';
        const price = adult ? ` · ${adult}${child}` : (ev.priceNote ? ` · ${ev.priceNote}` : '');
        const cls   = ev.requiresTicket ? 'ticketed-event' : 'festival-event';
        const icon  = ev.requiresTicket ? '🎟 ' : '🎪 ';
        return `<span class="event-badge ${cls}">${icon}${escHtml(ev.name)}${escHtml(price)}</span>`;
      }).join('');
      return `<div class="cal-cell"><div class="cell-events">${badges}</div></div>`;
    });

    const llspCells = rowCells((d, date) => {
      if (!d) return `<div class="cal-cell cal-cell-empty"></div>`;
      if (!d.llsp.length) return `<div class="cal-cell"><span class="cell-none">—</span></div>`;
      const items = d.llsp.map(r => {
        const key          = `${r.name}|${date}`;
        const currentRiders = llspRiders.get(key) ?? 0;
        let opts = '';
        for (let i = 0; i <= payingGuests(budget); i++) {
          opts += `<option value="${i}"${i === currentRiders ? ' selected' : ''}>${i}</option>`;
        }
        return `
        <div class="cell-ll-item ${r.available ? 'available' : 'unavailable'}">
          <div class="cell-ll-item-top">
            <select class="llsp-riders-select" data-key="${escAttr(key)}" title="Riders">${opts}</select>
            <span class="cell-ll-name">${escHtml(r.name)}</span>
            <span class="cell-ll-price">${r.price || '—'}</span>
          </div>
        </div>`;
      }).join('');
      return `<div class="cal-cell">${items}</div>`;
    });

    const llmpCells = rowCells((d, date) => {
      if (!d) return `<div class="cal-cell cal-cell-empty"></div>`;
      if (!d.llmp.length) return `<div class="cal-cell"><span class="cell-none">—</span></div>`;
      const mpKey    = `${parkName}|${date}`;
      const included = llmpIncluded.get(mpKey) ?? false;
      const mp       = d.llmp[0];
      return `<div class="cal-cell">
        <div class="cell-ll-item ${mp.available ? 'available' : 'unavailable'}">
          <div class="cell-ll-item-top">
            <input type="checkbox" class="llmp-include-check" data-key="${escAttr(mpKey)}" data-date="${escAttr(date)}" ${included ? 'checked' : ''}>
            <span class="cell-ll-name">LLMP</span>
            <span class="cell-ll-price">${mp.price || '—'}</span>
          </div>
        </div>
      </div>`;
    });

    const premierCells = !showPremierPass ? '' : rowCells((d, date) => {
      if (!d) return `<div class="cal-cell cal-cell-empty"></div>`;
      if (!d.llpp.length) return `<div class="cal-cell"><span class="cell-none">—</span></div>`;
      const ppKey = `${parkName}|${date}`;
      const pp = d.llpp[0];
      return `<div class="cal-cell">
        <div class="cell-ll-item ${pp.available ? 'available' : 'unavailable'}">
          <div class="cell-ll-item-top">
            <input type="checkbox" class="llpp-include-check" data-key="${escAttr(ppKey)}" data-date="${escAttr(date)}" ${llppIncluded.get(ppKey) ? 'checked' : ''}>
            <span class="cell-ll-name">Premier Pass</span>
            <span class="cell-ll-price">${pp.price || '—'}</span>
          </div>
        </div>
      </div>`;
    });

    const parkNumRows   = numRows - (hasEvents ? 0 : 1);
    const lastLlmpClass    = showPremierPass ? '' : ' cal-row-last';
    const lastPremierClass = ' cal-row-last';

    return `
      <div class="cal-park-group" style="--num-rows: ${parkNumRows}">
        <div class="cal-park-col">
          ${icon}
          <span class="cal-park-name">${escHtml(parkName)}</span>
        </div>
        <div class="cal-subrows">
          <div class="cal-row">
            <div class="cal-row-label"><span class="row-type-only">Hours</span></div>
            <div class="cal-row-cells">${hoursCells}</div>
          </div>
          ${!hasEvents ? '' : `<div class="cal-row">
            <div class="cal-row-label"><span class="row-type-only">Events</span></div>
            <div class="cal-row-cells">${eventsCells}</div>
          </div>`}
          <div class="cal-row">
            <div class="cal-row-label"><span class="row-type-only">Single Pass</span></div>
            <div class="cal-row-cells">${llspCells}</div>
          </div>
          <div class="cal-row${lastLlmpClass}">
            <div class="cal-row-label"><span class="row-type-only">LL Multi Pass</span></div>
            <div class="cal-row-cells">${llmpCells}</div>
          </div>
          ${!showPremierPass ? '' : `
          <div class="cal-row${lastPremierClass}">
            <div class="cal-row-label"><span class="row-type-only">Premier Pass</span></div>
            <div class="cal-row-cells">${premierCells}</div>
          </div>`}
        </div>
      </div>`;
  }).join('');

  planner.innerHTML = `
    <div class="calendar-grid" style="--col-count: ${dates.length}">
      <div class="cal-header">
        <div class="cal-park-col-spacer"></div>
        <div class="cal-row-label-spacer"></div>
        <div class="cal-header-cells">${headerCells}</div>
      </div>
      <div class="cal-notes-row">
        <div class="cal-park-col-spacer"></div>
        <div class="cal-row-label cal-notes-label"><span class="row-type-only">Notes</span></div>
        <div class="cal-row-cells">${notesCells}</div>
      </div>
      ${parkGroups}
    </div>`;

  renderPhoneAgenda(data);
  renderDesktop(data);
  recalcTotals();
}

// ── Status ────────────────────────────────────────────────────────────────────
function setStatus(msg, isError = false) {
  const el = document.getElementById('status');
  el.textContent = msg;
  el.className   = isError ? 'error' : 'loading';
  el.style.display = msg ? 'block' : 'none';
}

// ── Load ──────────────────────────────────────────────────────────────────────
// Every load() call takes the next number; a load that finds a newer number after its await is stale and
// drops its result. Taken before validation so an invalid-date call also cancels loads still in flight.
let loadSeq = 0;

// Schedules that loaded fully this page session, by date range: shown as "last seen" if the same range fails to load later.
const scheduleCache = createScheduleCache();

// The status line for a schedule load that had failed requests (the phone shows its own banner; the settings sheet reads this text).
const failedLoadStatus = shown => `${loadErrorCopy(shown).title}.${shown.lastSeen ? ' Showing prices from your last load.' : ''}`;

async function load() {
  const seq = ++loadSeq;
  const start = document.getElementById('start-date').value;
  const end   = document.getElementById('end-date').value;
  if (!start || !end) { setStatus('Please select a start and end date.', true); return; }
  if (start > end)    { setStatus('Start date must be before end date.', true); return; }
  setStatus('Loading park data…');
  document.getElementById('planner').innerHTML = '';
  setPhoneLoading();
  try {
    // Wait for events JSON so it can't lose a race with the schedule fetch
    const outcome = {};
    const [data] = await Promise.all([loadPlannerData(start, end, outcome), specialEventsReady]);
    // Keep a column for every date in the range, even when the schedule API
    // returned nothing, so special events (parties, etc.) still show.
    for (const d = new Date(start + 'T12:00:00'), last = new Date(end + 'T12:00:00'); d <= last; d.setDate(d.getDate() + 1)) {
      const key = localDate(d);
      if (!data[key]) data[key] = {};
    }
    if (seq !== loadSeq) return;
    const shown = resolveSchedule(scheduleCache, rangeKey(start, end), data, outcome);
    setPhoneLoadResult(shown);
    renderPlanner(shown.data);
    if (shown.failed) setStatus(failedLoadStatus(shown), true);
    else setStatus('');
  } catch (err) {
    if (seq !== loadSeq) return;
    setPhoneLoadError();
    setStatus(`Error loading data: ${err.message}`, true);
  }
}

// ── Event listeners ───────────────────────────────────────────────────────────

// Shared by the desktop park buttons and the phone settings sheet: flips a park filter, mirrors it on the desktop button, reloads.
function toggleParkFilter(park) {
  const on = !activeParkFilters.has(park);
  if (on) activeParkFilters.add(park);
  else activeParkFilters.delete(park);
  document.querySelector(`.park-toggle[data-park="${park}"]`)?.classList.toggle('active', on);
  if (typeof markDirty === 'function') markDirty();
  if (document.getElementById('planner').innerHTML) load();
}

document.getElementById('park-toggles').addEventListener('click', e => {
  const btn = e.target.closest('.park-toggle');
  if (btn) toggleParkFilter(btn.dataset.park);
});

document.getElementById('load-btn').addEventListener('click', load);

// Shared by the desktop checkboxes and the phone settings sheet.
function setPremierPass(on) {
  showPremierPass = on;
  recalcTotals(); // Premier picks count only while it is on
  if (typeof markDirty === 'function') markDirty();
  if (document.getElementById('planner').innerHTML) load();
}

function setCruiseEnabled(on) {
  budget.cruise.enabled = on;
  const cruiseWrap = document.getElementById('cs-cruise-wrap');
  if (cruiseWrap) cruiseWrap.hidden = !on;
  // Show/hide the whole cruise budget section
  const cruiseSection = document.getElementById('bs-cruise');
  if (cruiseSection) cruiseSection.hidden = !on;
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

document.getElementById('toggle-premier').addEventListener('change', e => setPremierPass(e.target.checked));
document.getElementById('toggle-cruise').addEventListener('change', e => setCruiseEnabled(e.target.checked));
