/**
 * The add-a-meal filters (phone add sheet and desktop add panel): kind of place, where, "only show" switches and price. Pure, no DOM,
 * so it is Node-testable. The filter lives in pbState.filter beside the search text, the meal and the Characters chip; it lasts until the
 * page reloads (not saved with the trip). The default shows sit-down and quick-service places: bars and snacks (pool bars, kiosks; most
 * of the ~120 lounges and snacks the December 2026 import added) come in when picked, or when a name is typed. Every top-level name starts
 * with `df`: the scripts share one global scope.
 */

const DF_KINDS = [
  { id: 'sit', label: 'Sit-down' },
  { id: 'quick', label: 'Quick service' },
  { id: 'bars', label: 'Bars & snacks' },
];
const DF_DEFAULT_KINDS = ['sit', 'quick'];
const DF_AREAS = [
  { id: 'parks', label: 'Parks' },
  { id: 'resorts', label: 'Resorts' },
  { id: 'springs', label: 'Disney Springs' },
  { id: 'water', label: 'Water parks' },
];
const DF_PARKS = ['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom'];
const DF_WATER_PARKS = ['Typhoon Lagoon', 'Blizzard Beach'];
const DF_PRICES = ['$', '$$', '$$$', '$$$$'];

/** The filter's own fields at their defaults (pbState.filter also holds query, meal and characters). */
const dfBlank = () => ({ kinds: [...DF_DEFAULT_KINDS], area: '', resort: '', bookable: false, planCredit: false, ap: false, prices: [] });

/** 'bars' for a lounge or snack that takes no reservations (a bookable lounge such as Space 220 Lounge is a sit-down place), 'quick', or 'sit'. */
function dfKind(r) {
  if ((r.type === 'Lounge' || r.type === 'Snack') && !r.reservations) return 'bars';
  return r.type === 'Quick Service' ? 'quick' : 'sit';
}

/** 'parks' | 'springs' | 'water' | 'resorts' for one of our locations (every other location is a hotel). */
function dfArea(location) {
  if (DF_PARKS.includes(location)) return 'parks';
  if (location === 'Disney Springs') return 'springs';
  return DF_WATER_PARKS.includes(location) ? 'water' : 'resorts';
}

// The kinds in force: none picked means the default.
const dfKinds = f => (f.kinds && f.kinds.length ? f.kinds : DF_DEFAULT_KINDS);
const dfKindsChanged = f => dfKinds(f).slice().sort().join() !== DF_DEFAULT_KINDS.slice().sort().join();

/** Whether a restaurant takes the trip's plan credits: a quick-service plan takes quick credits only; the standard plan both kinds. */
function dfTakesPlan(r, plan) {
  const credit = r.diningPlan?.credit;
  return plan.type === 'quick' ? credit === 'quick' : credit === 'table' || credit === 'quick';
}

// One check per filter field; each is true when the field lets the restaurant through. `ctx`: { plan, annualPass, searching }.
const DF_CHECKS = [
  (r, f, ctx) => (ctx.searching && !dfKindsChanged(f)) || dfKinds(f).includes(dfKind(r)),
  (r, f) => !f.area || dfArea(r.location) === f.area,
  (r, f) => !f.resort || r.location === f.resort,
  (r, f) => !f.bookable || Boolean(r.reservations),
  (r, f, ctx) => !f.planCredit || !ctx.plan || dfTakesPlan(r, ctx.plan),
  (r, f, ctx) => !f.ap || !ctx.annualPass || Boolean(r.annualPassDiscount),
  (r, f) => !f.prices?.length || f.prices.includes(r.priceRange),
];

/**
 * Whether restaurant r passes filter f. ctx: { plan (budget.diningPlan or null), annualPass, searching (a name is typed) }. While a name
 * is typed the default kinds don't hide anything, so a bar is found by name; kinds the person picked still apply. The plan and Annual Pass
 * switches only count while the trip has a plan / an Annual Pass (the sheet hides them otherwise).
 */
const dfMatches = (r, f, ctx = {}) => DF_CHECKS.every(check => check(r, f, ctx));

// The kinds pill: "Sit-down", "Quick service + Bars & snacks", or "All places" with every kind picked.
const dfKindsLabel = kinds => (kinds.length === DF_KINDS.length ? 'All places' : DF_KINDS.filter(k => kinds.includes(k.id)).map(k => k.label).join(' + '));

// "Price: $, $$"
const dfPriceLabel = prices => `Price: ${DF_PRICES.filter(p => prices.includes(p)).join(', ')}`;

// One pill per filter field, in the order they show: [key, label or '' when the field is at its default].
const DF_PILLS = [
  (f) => ['kinds', dfKindsChanged(f) ? dfKindsLabel(dfKinds(f)) : ''],
  (f) => (f.resort ? ['resort', f.resort] : ['area', f.area ? DF_AREAS.find(a => a.id === f.area)?.label || f.area : '']),
  (f) => ['bookable', f.bookable ? 'Takes reservations' : ''],
  (f, ctx) => ['planCredit', f.planCredit && ctx.plan ? 'Takes my plan credit' : ''],
  (f, ctx) => ['ap', f.ap && ctx.annualPass ? 'Annual Pass discount' : ''],
  (f) => ['prices', f.prices?.length ? dfPriceLabel(f.prices) : ''],
];

/** The filters set away from their defaults, as removable pills: [{ key, label }]. Their count is the Filters button's badge. */
const dfPills = (f, ctx = {}) => DF_PILLS.map(pill => pill(f, ctx)).filter(([, label]) => label).map(([key, label]) => ({ key, label }));

/** The filter with one pill's field back at its default ('all': every field; a resort pill also clears its area). */
function dfClear(f, key) {
  const blank = dfBlank();
  if (key === 'all') return { ...f, ...blank };
  if (key === 'resort') return { ...f, resort: '', area: '' };
  return { ...f, [key]: blank[key] };
}

// A list with `item` added, or taken out when it is there.
const dfToggle = (list, item) => (list.includes(item) ? list.filter(x => x !== item) : [...list, item]);

/** The filter after a kind chip is pressed: none left means the default again. */
function dfToggleKind(f, id) {
  const kinds = dfToggle(dfKinds(f), id);
  return { ...f, kinds: kinds.length ? DF_KINDS.map(k => k.id).filter(k => kinds.includes(k)) : [...DF_DEFAULT_KINDS] };
}

/** The filter after an area chip is pressed ('' = Anywhere); the resort pick is cleared. */
const dfSetArea = (f, area) => ({ ...f, area, resort: '' });

/** The filter after a price chip is pressed. */
const dfTogglePrice = (f, price) => ({ ...f, prices: dfToggle(f.prices || [], price) });

/** The open restaurants per kind, for the sheet's chips: { sit, quick, bars }. */
function dfKindCounts(restaurants) {
  const counts = { sit: 0, quick: 0, bars: 0 };
  restaurants.filter(r => !r.closed).forEach(r => { counts[dfKind(r)] += 1; });
  return counts;
}

/** The hotel locations of the open restaurants, sorted: the Resort picker's choices. */
const dfResorts = restaurants => [...new Set(restaurants.filter(r => !r.closed && r.location && dfArea(r.location) === 'resorts').map(r => r.location))].sort();

if (typeof module !== 'undefined') {
  module.exports = {
    DF_KINDS, DF_AREAS, DF_PRICES, DF_DEFAULT_KINDS, dfBlank, dfKind, dfArea, dfTakesPlan, dfMatches, dfPills, dfClear, dfToggleKind, dfSetArea, dfTogglePrice,
    dfKindCounts, dfResorts,
  };
}
