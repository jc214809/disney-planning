/**
 * Pure model for the Getting around editor (ROADMAP #11): a card per item in `budget.transportItems` (kinds and costs: budget-costs.js), the
 * header and summary text, and the parking suggestions a car brings (priced from the hotel stays and park days). No DOM, so it is
 * Node-testable. The markup is transport-render.js; phone-budget.js wires the clicks. Every top-level name starts with `tm`: one global scope.
 */

const tmCosts = () => (typeof require === 'function' ? require('./budget-costs.js') : { transportItemCost, nightsBetween });

// Disney's parking prices (disneyworld.disney.go.com/guest-services/parking/, read 2026-12-07): theme park standard parking $35 a day (tax
// included); self-parking is free at every Disney resort; the Swan, Dolphin and Swan Reserve charge $40 a night (plus tax). Their guests, like
// Disney resort guests, park free at the theme parks (guides say so; Disney's page does not). Preferred parking and valet are left out (use Other).
const TM_PARK_PER_DAY = 35;
const TM_SWAN_DOLPHIN_PER_NIGHT = 40;
const TM_SWAN_DOLPHIN = ['Swan Hotel', 'Dolphin Hotel', 'Swan Reserve'];
const TM_PARKS_NAME = 'Theme parks';

const TM_KINDS = [
  { kind: 'mears', label: 'Mears Connect', chip: 'Mears' },
  { kind: 'rideshare', label: 'Uber / Lyft', chip: 'Uber / Lyft' },
  { kind: 'rental', label: 'Rental car', chip: 'Rental car' },
  { kind: 'car', label: 'Own car', chip: 'Own car' },
  { kind: 'parking', label: 'Parking', chip: 'Parking' },
  { kind: 'other', label: 'Other', chip: 'Other' },
];
const TM_CAR_KINDS = ['rental', 'car'];

const tmLabel = kind => (TM_KINDS.find(k => k.kind === kind) || TM_KINDS[TM_KINDS.length - 1]).label;
const tmPlural = (n, word, plural = `${word}s`) => `${n} ${n === 1 ? word : plural}`;
// "$62", "$62.50", "$1,240".
const tmMoney = n => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return `$${v.toLocaleString('en-US', Number.isInteger(v) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

// "2 adults, 1 child": who Mears charges (under 3 ride free).
function tmParty(guests) {
  const kids = guests?.ages3to9 || 0;
  return [tmPlural(guests?.ages10plus || 0, 'adult'), kids ? tmPlural(kids, 'child', 'children') : ''].filter(Boolean).join(', ');
}

// A card's name: the kind, or the typed name for Other, "Parking · <name>" for named parking.
function tmTitle(item) {
  if (item.kind === 'other') return item.name || 'Other';
  if (item.kind === 'parking') return item.name ? `Parking · ${item.name}` : 'Parking';
  return tmLabel(item.kind);
}

// A card's second line: its math.
const TM_MATH = {
  mears: (t, guests) => `${t.ways === 1 ? 'One way' : 'Round trip'} · ${tmParty(guests)}`,
  rideshare: t => `${tmMoney(t.rate)} a ride × ${tmPlural(t.count, 'ride')}`,
  rental: t => `${tmMoney(t.rate)} a day × ${tmPlural(t.count, 'day')}${t.amount ? ` + ${tmMoney(t.amount)} gas` : ''}`,
  car: () => 'Gas and tolls',
  parking: t => `${tmPlural(t.count, t.unit)} × ${tmMoney(t.rate)}`,
  other: () => 'Taxi, tips, one-offs',
};
const tmMath = (item, guests) => (TM_MATH[item.kind] || TM_MATH.other)(item, guests);

/** The editor's cards: each item with { title, math, cost, open } added (`cost`, not `amount`: that is the item's own gas / amount field). `open`: the open card's id, or null. */
function tmCards(items, guests, open) {
  return items.map(item => ({ ...item, title: tmTitle(item), math: tmMath(item, guests), cost: tmCosts().transportItemCost(item, guests), open: item.id === open }));
}

/** The editor header's math: "Nothing added yet", "1 item", "3 items". */
const tmHeaderMath = items => (items.length ? tmPlural(items.length, 'item') : 'Nothing added yet');

/** The Budget tile / budget column line: "Not added", "Mears Connect", "Mears Connect + Rental car", "Mears Connect + Rental car + 2 more". */
function tmSummary(items) {
  if (!items?.length) return 'Not added';
  const names = items.slice(0, 2).map(tmTitle).join(' + ');
  return items.length > 2 ? `${names} + ${items.length - 2} more` : names;
}

// ── Parking suggestions ───────────────────────────────────────────────────────
// A stay's paid parking: the Swan / Dolphin / Swan Reserve at their nightly rate, an off-site or typed-in hotel with the rate left to fill in
// (`rate` null), a Disney resort none (free). `tierOf(name)` is resortTier (app-core.js): '' for "Off-site / Day Guest" and unknown names.
function tmStayParking(h, tierOf) {
  const nights = tmCosts().nightsBetween(h.checkIn, h.checkOut);
  if (!nights) return null;
  if (!h.custom && TM_SWAN_DOLPHIN.includes(h.resort)) return { name: h.resort, rate: TM_SWAN_DOLPHIN_PER_NIGHT, nights };
  if (h.custom) return { name: h.resort || 'Your hotel', rate: null, nights };
  return tierOf(h.resort || '') ? null : { name: 'Off-site hotel', rate: null, nights };
}

// A park day spent at a Disney hotel (any listed resort with a tier, the Swan and Dolphin included): from check-in day to check-out day.
const tmFromDisneyHotel = (date, hotels, tierOf) => hotels.some(h => !h.custom && tierOf(h.resort || '') && h.checkIn && h.checkOut && h.checkIn <= date && date <= h.checkOut);

function tmHotelSuggestion(stay) {
  const known = stay.rate != null;
  return {
    name: stay.name, title: `Parking · ${stay.name}`, unit: 'night', count: stay.nights, rate: stay.rate || 0, amount: known ? stay.rate * stay.nights : null,
    math: known ? `${tmPlural(stay.nights, 'night')} × ${tmMoney(stay.rate)}` : `${tmPlural(stay.nights, 'night')} · add the hotel's rate`,
  };
}

// Theme park parking for the park days not spent at a Disney hotel; `free` when every park day is.
function tmParksSuggestion(parkDates, hotels, tierOf, annualPass) {
  const days = parkDates.filter(d => !tmFromDisneyHotel(d, hotels, tierOf)).length;
  const base = { name: TM_PARKS_NAME, title: `Parking · ${TM_PARKS_NAME}`, unit: 'day', count: days, rate: TM_PARK_PER_DAY };
  if (!days) return { ...base, amount: 0, free: true, math: 'Free: your park days are from Disney hotels' };
  return { ...base, amount: days * TM_PARK_PER_DAY, math: `${tmPlural(days, 'day')} × ${tmMoney(TM_PARK_PER_DAY)}`, note: annualPass ? 'Some Annual Passes include parking' : '' };
}

/**
 * The parking a car in the list implies, not added yet: one per stay with paid parking, then theme park parking. [] without a rental or own car.
 * s: { items, hotels, parkDates (the park days, 'YYYY-MM-DD'), tierOf, annualPass }. Each: { name, title, math, unit, count, rate, amount
 * (null while the rate is unknown), free?, note? }. A suggestion whose name a parking item already has is left out (added once).
 */
function tmParkingSuggestions(s) {
  if (!s.items.some(t => TM_CAR_KINDS.includes(t.kind))) return [];
  const added = new Set(s.items.filter(t => t.kind === 'parking').map(t => t.name));
  const stays = (s.hotels || []).map(h => tmStayParking(h, s.tierOf)).filter(Boolean).map(tmHotelSuggestion);
  const parks = s.parkDates.length ? [tmParksSuggestion(s.parkDates, s.hotels || [], s.tierOf, s.annualPass)] : [];
  const seen = new Set();
  return [...stays, ...parks].filter(x => !added.has(x.name) && !seen.has(x.name) && seen.add(x.name));
}

/** A new item's starting fields for `kind`: Mears round trip, Uber / Lyft 2 rides, a rental car for the trip's `tripDays`, parking 1 day. */
function tmNewItem(kind, tripDays) {
  const start = { mears: { ways: 2 }, rideshare: { count: 2 }, rental: { count: tripDays || 1 }, parking: { count: 1, unit: 'day' } };
  return { kind, ...(start[kind] || {}) };
}

if (typeof module !== 'undefined') {
  module.exports = {
    TM_KINDS, TM_PARK_PER_DAY, TM_SWAN_DOLPHIN_PER_NIGHT, TM_PARKS_NAME, tmTitle, tmMath, tmCards, tmHeaderMath, tmSummary, tmParkingSuggestions, tmNewItem, tmMoney,
  };
}
