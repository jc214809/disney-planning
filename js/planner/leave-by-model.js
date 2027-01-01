/**
 * Leave-by times on the Itinerary: when to leave for each timed Lightning Lane return and dining reservation, by Disney transport only (v1, owner's
 * call 2026-12-17). Pure (no DOM), Node-tested: tests/leave-by-model.test.js. itinerary-model.js calls lbAddLeaveTimes on each day's sorted rows.
 * See docs/dev/redesign.md "Leave-by times".
 *
 * Disney publishes no travel-time table, so this is our own: each cell is the usual best Disney mode and door-to-door minutes, ride time (seeded from
 * MagicGuides, Mar 2025) plus a wait allowance per mode (bus +20, monorail +10, boat +10, Skyliner +5, walk +0). Tune it from real trips.
 */

// A hotel's name (RESORT_GROUPS in app-constants.js) -> its place: the same short names the dining data uses for a restaurant's `location`.
// Villas share their resort's place. Lakeshore Lodge is left out until Disney says how it connects; off-site has no Disney transport.
const LB_RESORT_PLACE = {
  'All-Star Movies Resort': 'All-Star Movies', 'All-Star Music Resort': 'All-Star Music', 'All-Star Sports Resort': 'All-Star Sports',
  'Art of Animation Resort': 'Art of Animation', 'Pop Century Resort': 'Pop Century', 'Caribbean Beach Resort': 'Caribbean Beach',
  'Coronado Springs Resort': 'Coronado Springs', 'Port Orleans – French Quarter': 'Port Orleans', 'Port Orleans – Riverside': 'Port Orleans',
  'Animal Kingdom Lodge': 'Animal Kingdom Lodge', 'Animal Kingdom Villas – Kidani Village': 'Animal Kingdom Lodge',
  'Beach Club Resort': 'Beach Club', 'Beach Club Villas': 'Beach Club', 'BoardWalk Inn': 'BoardWalk', 'BoardWalk Villas': 'BoardWalk',
  'Contemporary Resort': 'Contemporary', 'Bay Lake Tower at Contemporary Resort': 'Contemporary',
  'Grand Floridian Resort & Spa': 'Grand Floridian', 'Villas at Grand Floridian Resort': 'Grand Floridian',
  'Polynesian Village Resort': 'Polynesian', 'Polynesian Villas & Bungalows': 'Polynesian',
  'Wilderness Lodge': 'Wilderness Lodge', 'Boulder Ridge Villas at Wilderness Lodge': 'Wilderness Lodge',
  'Copper Creek Villas & Cabins at Wilderness Lodge': 'Wilderness Lodge', 'Yacht Club Resort': 'Yacht Club',
  'Swan Hotel': 'Swan and Dolphin', 'Dolphin Hotel': 'Swan and Dolphin', 'Swan Reserve': 'Swan and Dolphin',
  'Fort Wilderness – Cabins': 'Fort Wilderness', 'Fort Wilderness – Campsites': 'Fort Wilderness', 'Old Key West Resort': 'Old Key West',
  'Riviera Resort': 'Riviera', 'Saratoga Springs Resort & Spa': 'Saratoga Springs', 'Treehouse Villas at Saratoga Springs': 'Saratoga Springs',
};

const LB_PARKS = ['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom'];
const LB_DS = 'Disney Springs';

// Resort place -> [mode, minutes] to Magic Kingdom, EPCOT, Hollywood Studios, Animal Kingdom, Disney Springs (the same both ways).
const LB_TRAVEL = {
  'Polynesian':           [['Monorail', 20], ['Monorail', 30], ['Bus', 40], ['Bus', 40], ['Bus', 45]],
  'Grand Floridian':      [['Monorail', 15], ['Monorail', 35], ['Bus', 40], ['Bus', 40], ['Bus', 45]],
  'Contemporary':         [['Walk', 10], ['Monorail', 35], ['Bus', 40], ['Bus', 40], ['Bus', 45]],
  'Wilderness Lodge':     [['Boat', 25], ['Bus', 45], ['Bus', 40], ['Bus', 40], ['Bus', 45]],
  'Fort Wilderness':      [['Boat', 40], ['Bus', 50], ['Bus', 50], ['Bus', 50], ['Bus', 50]],
  'Swan and Dolphin':     [['Bus', 45], ['Walk', 15], ['Walk', 20], ['Bus', 40], ['Bus', 40]],
  'BoardWalk':            [['Bus', 45], ['Walk', 10], ['Walk', 20], ['Bus', 40], ['Bus', 40]],
  'Yacht Club':           [['Bus', 45], ['Walk', 10], ['Walk', 25], ['Bus', 40], ['Bus', 40]],
  'Beach Club':           [['Bus', 45], ['Walk', 5], ['Walk', 25], ['Bus', 40], ['Bus', 40]],
  'Caribbean Beach':      [['Bus', 45], ['Skyliner', 20], ['Skyliner', 15], ['Bus', 40], ['Bus', 40]],
  'Riviera':              [['Bus', 45], ['Skyliner', 15], ['Skyliner', 25], ['Bus', 40], ['Bus', 40]],
  'Pop Century':          [['Bus', 45], ['Skyliner', 30], ['Skyliner', 25], ['Bus', 35], ['Bus', 40]],
  'Art of Animation':     [['Bus', 45], ['Skyliner', 30], ['Skyliner', 25], ['Bus', 35], ['Bus', 40]],
  'Animal Kingdom Lodge': [['Bus', 45], ['Bus', 40], ['Bus', 40], ['Bus', 30], ['Bus', 45]],
  'Coronado Springs':     [['Bus', 45], ['Bus', 35], ['Bus', 35], ['Bus', 30], ['Bus', 40]],
  'Port Orleans':         [['Bus', 45], ['Bus', 45], ['Bus', 45], ['Bus', 50], ['Boat', 30]],
  'Old Key West':         [['Bus', 45], ['Bus', 40], ['Bus', 40], ['Bus', 45], ['Boat', 30]],
  'Saratoga Springs':     [['Bus', 45], ['Bus', 40], ['Bus', 40], ['Bus', 45], ['Walk', 15]],
  'All-Star Movies':      [['Bus', 45], ['Bus', 40], ['Bus', 35], ['Bus', 30], ['Bus', 40]],
  'All-Star Music':       [['Bus', 45], ['Bus', 40], ['Bus', 35], ['Bus', 30], ['Bus', 40]],
  'All-Star Sports':      [['Bus', 45], ['Bus', 40], ['Bus', 35], ['Bus', 30], ['Bus', 40]],
};

// Park to park (either way). Disney runs nothing between a park and Disney Springs, so those have no line.
const LB_PARK_TO_PARK = {
  'Magic Kingdom|EPCOT': ['Monorail', 40], 'EPCOT|Hollywood Studios': ['Skyliner', 30], 'Magic Kingdom|Hollywood Studios': ['Bus', 40],
  'Magic Kingdom|Animal Kingdom': ['Bus', 45], 'EPCOT|Animal Kingdom': ['Bus', 40], 'Hollywood Studios|Animal Kingdom': ['Bus', 40],
};

// Resort to resort, only where Disney connects them directly; any other pair has no line.
const LB_RESORT_GROUPS = [
  { mode: 'Walk', mins: 10, places: ['BoardWalk', 'Yacht Club', 'Beach Club', 'Swan and Dolphin'] },
  { mode: 'Monorail', mins: 20, places: ['Polynesian', 'Grand Floridian', 'Contemporary'] },
  { mode: 'Skyliner', mins: 20, places: ['Caribbean Beach', 'Riviera', 'Pop Century', 'Art of Animation'] },
];
const LB_RESORT_PAIRS = { 'Pop Century|Art of Animation': ['Walk', 10] };

// How early to get there: a dining reservation 10 minutes before its time; a Lightning Lane return at the window's start.
const LB_EARLY = { dining: 10, ll: 0 };

// Landing at the airport to the hotel, bags included, by the Getting around item kind: rough estimates of our own (owner's OK 2026-12-31), to tune
// from real trips. The first kind you have wins. Own car, parking and Other say nothing about the airport, so they give no line.
const LB_AIRPORT = [['mears', 'Mears', 120], ['rental', 'Rental car', 90], ['rideshare', 'Uber / Lyft', 75]];

// "1 hr 15 min", "2 hr".
const lbDuration = mins => [mins >= 60 ? `${Math.floor(mins / 60)} hr` : '', mins % 60 ? `${mins % 60} min` : ''].filter(Boolean).join(' ');

/** When you reach the hotel after landing at `landMin` -> { min, time, mode, mins }; null with no airport ride picked, or past midnight. */
function lbHotelArrival(landMin, transportItems) {
  const ride = LB_AIRPORT.find(([kind]) => (transportItems || []).some(t => t.kind === kind));
  if (!ride) return null;
  const [, mode, mins] = ride;
  const min = Math.ceil((landMin + mins) / 5) * 5;
  return min < 24 * 60 ? { min, time: lbClock(min), mode, mins } : null;
}

/** "At the hotel about 10:55 AM · Mears, ~2 hr" */
const lbArrivalText = eta => `At the hotel about ${eta.time} · ${eta.mode}, ~${lbDuration(eta.mins).replace(/ /g, '\u00a0')}`; // the duration never wraps

const lbLeg = (mode, mins) => ({ mode, mins });
const lbPair = (table, a, b) => table[`${a}|${b}`] || table[`${b}|${a}`] || null;

function lbResortToResort(a, b) {
  const pair = lbPair(LB_RESORT_PAIRS, a, b);
  if (pair) return lbLeg(...pair);
  const group = LB_RESORT_GROUPS.find(g => g.places.includes(a) && g.places.includes(b));
  return group ? lbLeg(group.mode, group.mins) : null;
}

// A resort place and a park or Disney Springs, either way round.
function lbResortToSpot(resort, spot) {
  const i = [...LB_PARKS, LB_DS].indexOf(spot);
  const cell = LB_TRAVEL[resort]?.[i];
  return cell ? lbLeg(...cell) : null;
}

/**
 * The Disney transport leg from one place to another -> { mode, mins }, or null when there is none we know. Staying in the same place (two rides in one
 * park, dinner at your own hotel) is null: a leave-by shows only when you change places (owner's call 2026-12-17).
 */
function lbTravel(from, to) {
  if (!from || !to || from === to) return null;
  const spot = p => LB_PARKS.includes(p) || p === LB_DS;
  if (spot(from) && spot(to)) { const leg = lbPair(LB_PARK_TO_PARK, from, to); return leg ? lbLeg(...leg) : null; }
  if (spot(to)) return lbResortToSpot(from, to);
  if (spot(from)) return lbResortToSpot(to, from);
  return lbResortToResort(from, to);
}

// The place you start the day: the hotel you slept in the night before (checked in before today, checking out today or later).
function lbStartPlace(date, hotels) {
  const h = (hotels || []).find(x => x.checkIn && x.checkOut && x.checkIn < date && x.checkOut >= date);
  return h ? LB_RESORT_PLACE[h.resort] || null : null;
}

// "9:15 AM" from minutes after midnight.
function lbClock(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

// One row's leave-by: target minutes less the early allowance and the leg, rounded down to 5 minutes. null before midnight would be needed.
function lbLeaveFor(leg, targetMin, early) {
  const min = Math.floor((targetMin - early - leg.mins) / 5) * 5;
  return min >= 0 ? { min, time: lbClock(min), mode: leg.mode, mins: leg.mins } : null;
}

/** "Leave 9:15 AM · Skyliner, ~25 min" */
const lbText = leave => `Leave ${leave.time} · ${leave.mode}, ~${leave.mins} min`;

/**
 * items: one day's sorted Itinerary rows; each may carry `place` (where it is) and `anchor` (true when it is a fixed point in time: a timed park opening,
 * a timed return, a timed reservation, a check-in, an event with a time), and `leaveKind` ('ll' | 'dining') on the rows that get a leave-by.
 * Walks the day from the hotel you woke up in; each anchored row moves you to its place. A flight puts you at the airport (no line until you are
 * somewhere we know). Adds `leave` ({ min, time, mode, mins }) to the rows it can; returns the same array.
 */
function lbAddLeaveTimes(items, startPlace) {
  let here = startPlace || null;
  for (const item of items) {
    if (item.kind === 'flight') { here = null; continue; }
    if (!item.anchor) continue;
    if (item.leaveKind && here) {
      const leg = lbTravel(here, item.place);
      const leave = leg ? lbLeaveFor(leg, Math.floor(item.min), LB_EARLY[item.leaveKind]) : null;
      if (leave) item.leave = leave;
    }
    if (item.place) here = item.place;
  }
  return items;
}

if (typeof module !== 'undefined') {
  module.exports = {
    lbAddLeaveTimes, lbTravel, lbStartPlace, lbText, lbHotelArrival, lbArrivalText, LB_RESORT_PLACE, LB_TRAVEL, LB_PARKS, LB_DS, LB_RESORT_GROUPS,
  };
}
