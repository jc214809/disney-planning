// ── Dining data ──────────────────────────────────────────────────────────────
// The scrape-dining workflow publishes the checked copy (prices etc. from Disney, weekly) to the data branch; the repo's
// data/dining-data.json is the curated source it starts from.
const DINING_DATA_PUBLISHED = 'https://raw.githubusercontent.com/jc214809/disney-planning/data/dining-data.json';
const DINING_DATA_REPO = 'data/dining-data.json';

// Where to load from, in order: the published copy on the live site; the repo copy first on a local server or file://,
// so curation shows at once. Each falls back to the other.
function diningDataSources(hostname) {
  const local = !hostname || hostname === 'localhost' || hostname === '127.0.0.1';
  return local ? [DINING_DATA_REPO, DINING_DATA_PUBLISHED] : [DINING_DATA_PUBLISHED, DINING_DATA_REPO];
}

// The first source that answers with a non-empty list of restaurants; [] when none does.
async function fetchDiningData(fetchFn, sources) {
  for (const url of sources) {
    try {
      const res = await fetchFn(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data) || !data.length) throw new Error('not a list of restaurants');
      return data;
    } catch (e) {
      console.warn(`Could not load dining data from ${url}:`, e.message);
    }
  }
  return [];
}

let diningData = [];
if (typeof window !== 'undefined') {
  (async () => {
    diningData = await fetchDiningData(fetch, diningDataSources(window.location.hostname));
  })();
}

const diningFilter = { location: '', type: '', cuisine: '', characters: false };

// keepId: a closed restaurant (`closed: true`) is left out unless it is this one, the reservation's current pick.
function filteredDiningData(keepId) {
  return diningData.filter(d => !d.closed || d.id === keepId).filter(d => {
    if (diningFilter.location   && d.location !== diningFilter.location)   return false;
    if (diningFilter.type       && d.type     !== diningFilter.type)       return false;
    if (diningFilter.cuisine    && d.cuisine  !== diningFilter.cuisine)    return false;
    if (diningFilter.characters && !d.characters)                          return false;
    return true;
  });
}

// ── App state ────────────────────────────────────────────────────────────────
let activeParkFilters = new Set(['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom']);
let isResortGuest   = false;
let isDeluxeGuest   = false;
let showPremierPass = false;

// Budget state
let budget = {
  travelers:  1,            // the guest total (derived from `guests`; saved so an older app version can still read the trip)
  guests: { ages10plus: 1, ages3to9: 0, under3: 0 },  // Who's going: the source of truth
  hotels: [],              // [{ id, resort, checkIn, checkOut, ratePerNight }]
  flights:    0,
  flightsMode: 'person',   // 'person' | 'total'
  arriveAt: '',            // datetime-local string
  departAt: '',            // datetime-local string
  otherTransport: 0,        // rental car, rideshare, parking: counts on top of Mears (whose price is computed, never stored)
  ticketPerPersonPerDay: 0, // ages 10+ (and ages 3-9 while ticketChildPerDay is 0)
  ticketChildPerDay: 0,     // ages 3-9; 0 = same as the adult price
  skippedParkDays: [],      // ['YYYY-MM-DD']: trip days that are not park days (tickets are charged for the rest)
  annualPass: false,
  mears: {
    enabled: false,
    under3: 0,         // the three ages mirror `guests` (setGuests keeps them in step)
    ages3to9: 0,
    ages10plus: 1,
    ways: 2,               // 1 = one-way, 2 = round trip
  },
  dining: [],               // [{ id, restaurantId, date, meal, adults, children, costPerPerson, childCostPerPerson, credit?, twoCredits? }]
  diningPlan: null,         // null, or { type: 'quick' | 'standard', adults, children, nights, adultPerNight, childPerNight }: one plan for the party (budget-costs.js)
  extras: [],               // [{ id, kind: 'event' | 'custom', name, date?, amount }]: paid events (amount snapshotted when added) and custom extras
  cruise: {
    enabled: false,
    ship: '',
    sailDate: '',
    nights: 0,
    cabinCost: 0,          // total cabin cost (not per person)
    portFees: 0,           // total port fees & taxes
    onboard: 0,            // onboard spending budget
  },
};
let nextHotelId  = 1;
let nextDiningId = 1;

// LL rider/include state
const llspRiders   = new Map(); // "rideName|date" -> rider count
const llmpIncluded = new Map(); // "parkName|date" -> boolean
const llppIncluded = new Map(); // "parkName|date" -> boolean (Premier Pass picks)

// Last loaded planner data
let lastPlannerData = null;

// ── Helpers ──────────────────────────────────────────────────────────────────
// 'early': a typed-in hotel with Early Entry (hotelTier, budget-costs.js): Early Entry, no Extended Evening Hours.
const TIER_RANK = { '': 0, early: 1, value: 2, moderate: 3, deluxe: 4 };

const resortTier = resortName => RESORT_GROUPS.flatMap(g => g.options).find(o => o.name === resortName)?.tier || '';
const higherTier = (a, b) => ((TIER_RANK[b] ?? 0) > (TIER_RANK[a] ?? 0) ? b : a);
const highestTier = hotels => hotels.reduce((highest, h) => higherTier(highest, hotelTier(h, resortTier)), '');

// A stay covers the nights from check-in up to (not including) check-out.
const hotelCoversDate = (h, date) => Boolean(h.checkIn && h.checkOut && date) && date >= h.checkIn && date < h.checkOut;

function hotelTierOnDate(date) {
  return highestTier(budget.hotels.filter(h => hotelCoversDate(h, date)));
}

function updateResortTier() {
  const highest = highestTier(budget.hotels);
  isResortGuest = highest !== '';
  isDeluxeGuest = highest === 'deluxe';
}

function formatTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function formatDate(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric', year: 'numeric' })
    + ' — ' + d.toLocaleDateString(undefined, { weekday: 'long' });
}

function renderBadge(available) {
  return available
    ? `<span class="badge yes">● YES</span>`
    : `<span class="badge no">● NO</span>`;
}

function fmtMoney(n) {
  return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function toDateTimeInputValue(dateStr, time = '12:00') {
  if (!dateStr) return '';
  if (dateStr.includes('T')) return dateStr.slice(0, 16);
  return `${dateStr}T${time}`;
}

function parsePriceStr(str) {
  if (!str) return 0;
  const n = parseFloat(str.replace(/[^0-9.]/g, ''));
  return isNaN(n) ? 0 : n;
}

function escAttr(s) {
  return s.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

if (typeof module !== 'undefined') {
  module.exports = { DINING_DATA_PUBLISHED, DINING_DATA_REPO, diningDataSources, fetchDiningData };
}
