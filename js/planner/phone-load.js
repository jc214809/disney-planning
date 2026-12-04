/**
 * Phone loading and error states for the Plan agenda (step 4c, docs/dev/redesign.md): the skeleton while the schedule loads, the
 * Retry banner when it fails, and the quiet note when the special-events JSON fails. State only; load() in calendar.js decides
 * when each applies (setPhoneLoading / setPhoneLoadResult / setPhoneLoadError), and phone.js renders from it.
 * The rules and copy are pure: feedback-model.js. Loaded before phone.js, which reads `phoneLoad` at load time.
 */

const SKELETON_DAYS = 3;

// status: 'idle' (nothing asked yet), 'loading', 'done' (a load landed; failed/lastSeen say how it went) or 'error' (the load threw: banner only).
let phoneLoad = { status: 'idle', failed: false, lastSeen: false };

function setPhoneLoading() {
  phoneLoad = { status: 'loading', failed: false, lastSeen: false };
  if (phoneMode()) recalcTotals(); // a freshly applied trip has not been totalled yet; its saved totals show now, not after the schedule
  renderPhoneAgenda();
}

// Call before renderPlanner so the agenda renders with the outcome. result = { failed, lastSeen } from resolveSchedule.
function setPhoneLoadResult(result) {
  phoneLoad = { status: 'done', failed: result.failed, lastSeen: result.lastSeen };
}

// The load itself threw (not a failed schedule request, which resolveSchedule covers): show the Retry banner alone.
function setPhoneLoadError() {
  phoneLoad = { status: 'error', failed: true, lastSeen: false };
  renderPhoneAgenda();
}

// The skeleton: one card per day heading for the first days of the trip.
function loadingHtml() {
  const dates = datesInRange(document.getElementById('start-date').value, document.getElementById('end-date').value, SKELETON_DAYS);
  return skeletonHtml(dates.map(formatDayHeading), LOADING_COPY);
}

// The banners above the days: the schedule failure and the special-events note.
function phoneNoticesHtml(hasDays) {
  const failure = phoneLoad.failed ? loadErrorHtml(loadErrorCopy(phoneLoad)) : '';
  return failure + (hasDays && specialEventsFailed ? eventsNoteHtml(EVENTS_FAILED_COPY) : '');
}

// "Try again" on the events note: fetch again, then redraw both layouts with whatever arrived.
function retryEvents() {
  loadSpecialEvents().then(() => { if (lastPlannerData) renderPlanner(lastPlannerData); });
}
