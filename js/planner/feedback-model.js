/**
 * Pure rules for the phone loading, error and unsaved-changes states (step 4c, docs/dev/redesign.md): the in-memory last-seen
 * schedule cache, what a load's outcome means, and the copy for the banners, toast and unsaved-changes sheet.
 * No DOM, no fetch, so it is unit-tested in Node: `npm test`. Loaded before phone-load.js and phone.js.
 */

const rangeKey = (start, end) => `${start}|${end}`;

// Schedules that loaded fully, by date range, for this page session only (nothing is persisted).
function createScheduleCache() {
  const seen = new Map();
  return { remember: (key, data) => seen.set(key, data), recall: key => seen.get(key) ?? null };
}

/**
 * What to show after a schedule load. outcome = { failed, total } counts the park-month requests (api.js loadPlannerData).
 * Every request answered: the data is cached and shown. Any failed: the cached copy of this exact range if there is one
 * (lastSeen), else whatever partial data came back; either way `failed` is true.
 * Returns { data, failed, lastSeen }.
 */
function resolveSchedule(cache, key, data, outcome) {
  if (!outcome.failed) {
    cache.remember(key, data);
    return { data, failed: false, lastSeen: false };
  }
  const cached = cache.recall(key);
  return { data: cached ?? data, failed: true, lastSeen: cached !== null };
}

// Banner copy for a failed schedule load; says whether the days below are last-seen prices.
function loadErrorCopy({ lastSeen }) {
  const base = "The park schedule service didn't answer. Your picks and budget are safe";
  return {
    title: "Couldn't load park hours and prices",
    body: lastSeen ? `${base}; prices shown are from your last load.` : `${base}.`,
  };
}

const LOADING_COPY = {
  banner: 'Loading park hours and Lightning Lane prices…',
  foot: 'Your saved picks and budget are already loaded; only live hours and prices are still coming in.',
};

const EVENTS_FAILED_COPY = "Special events couldn't load right now.";

const SAVE_FAILED_COPY = { title: "Couldn't save to Google Sheets", body: 'Your changes are still here. Nothing was lost.' };

// The unsaved-changes sheet's text when switching from trip `current` to trip `target`.
function unsavedCopy(current, target) {
  return {
    title: `Save ${current} first?`,
    before: 'You changed this trip since the last save. You’re opening ',
    target,
    save: `Save and open ${target}`,
    discard: 'Discard changes and open',
    stay: `Stay on ${current}`,
  };
}

if (typeof module !== 'undefined') {
  module.exports = { rangeKey, createScheduleCache, resolveSchedule, loadErrorCopy, unsavedCopy, LOADING_COPY, EVENTS_FAILED_COPY, SAVE_FAILED_COPY };
}
