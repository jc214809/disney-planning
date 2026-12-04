// ── Special Events (scraped from mousesavers.com weekly) ─────────────────────
let specialEventsData = null;
let specialEventsReady = Promise.resolve();
let specialEventsFailed = false; // the last fetch failed: the phone agenda shows a quiet note with Try again

const EVENTS_DATA_URL = 'https://raw.githubusercontent.com/jc214809/disney-planning/data/events-data.json';

function loadSpecialEvents() {
  specialEventsReady = (async () => {
    specialEventsFailed = false;
    try {
      const res = await fetch(EVENTS_DATA_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      specialEventsData = await res.json();
    } catch (e) {
      console.warn('Could not load events data:', e.message);
      specialEventsData = { byDate: {} };
      specialEventsFailed = true;
    }
  })();
  return specialEventsReady;
}

function getEventsForDate(date) {
  return specialEventsData?.byDate?.[date] ?? [];
}

// ─────────────────────────────────────────────────────────────────────────────

const PARKS = [
  { name: 'Magic Kingdom',      id: '75ea578a-adc8-4116-a54d-dccb60765ef9' },
  { name: 'EPCOT',              id: '47f90d2c-e191-4239-a466-5892ef59a88b' },
  { name: 'Hollywood Studios',  id: '288747d1-8b4f-4a64-867e-ea7c9b27bad8' },
  { name: 'Animal Kingdom',     id: '1c84a229-8862-4648-9c71-378ddd2c7693' },
];

const BASE = 'https://api.themeparks.wiki/v1';

async function fetchSchedule(parkId, year, month) {
  const url = `${BASE}/entity/${parkId}/schedule/${year}/${String(month).padStart(2, '0')}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'disney-planning/1.0' } });
  if (!res.ok) throw new Error(`Schedule fetch failed: ${res.status}`);
  return res.json();
}

// Returns map of date string -> park name -> { park, date, openTime, closeTime, specialEvents, llsp, llmp, llpp }.
// `outcome` (optional) is filled with { total, failed }: how many park-month schedule requests were made and how many failed
// (a failed request leaves that park-month empty rather than throwing, so the caller needs this to tell "no data" from "no answer").
async function loadPlannerData(startDate, endDate, outcome = {}) {
  const start = new Date(startDate + 'T12:00:00');
  const end   = new Date(endDate   + 'T12:00:00');

  // Collect unique year+month combos needed
  const months = new Set();
  const cur = new Date(start);
  while (cur <= end) {
    months.add(`${cur.getFullYear()}-${cur.getMonth() + 1}`);
    cur.setDate(cur.getDate() + 1);
  }

  const results = {}; // date -> park -> data
  outcome.total = PARKS.length * months.size;
  outcome.failed = 0;

  await Promise.all(PARKS.map(async park => {
    const schedules = await Promise.all(
      [...months].map(m => {
        const [y, mo] = m.split('-');
        return fetchSchedule(park.id, y, mo).catch(err => { outcome.failed++; return { error: err.message, schedule: [] }; });
      })
    );

    processParkSchedules(results, park, schedules, startDate, endDate);
  }));

  return results;
}
