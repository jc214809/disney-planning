const test = require('node:test');
const assert = require('node:assert/strict');
const df = require('../js/budget/dining-filter-model.js');
const dr = require('../js/budget/dining-filter-render.js');

const place = over => ({ id: 'x', name: 'X', type: 'Table Service', location: 'EPCOT', priceRange: '$$', ...over });
const STANDARD = { type: 'standard' };

test('kind of place: bars and snacks without reservations, quick service, else sit-down', () => {
  assert.equal(df.dfKind(place({ type: 'Lounge' })), 'bars');
  assert.equal(df.dfKind(place({ type: 'Snack' })), 'bars');
  assert.equal(df.dfKind(place({ type: 'Lounge', reservations: true })), 'sit', 'a bookable lounge (Space 220 Lounge) is a sit-down place');
  assert.equal(df.dfKind(place({ type: 'Quick Service' })), 'quick');
  assert.equal(df.dfKind(place({ type: 'Buffet' })), 'sit');
  assert.deepEqual(df.dfKindCounts([place({ type: 'Snack' }), place({}), place({ type: 'Quick Service', closed: true })]), { sit: 1, quick: 0, bars: 1 }, 'closed ones not counted');
});

test('where: parks, Disney Springs, water parks, else a resort; the resort list', () => {
  assert.deepEqual(['Magic Kingdom', 'Disney Springs', 'Blizzard Beach', 'Polynesian', 'Swan and Dolphin'].map(df.dfArea), ['parks', 'springs', 'water', 'resorts', 'resorts']);
  assert.deepEqual(df.dfResorts([place({ location: 'Polynesian' }), place({ location: 'EPCOT' }), place({ location: 'Beach Club' }), place({ location: 'Polynesian' }), place({ location: 'Gone', closed: true })]), ['Beach Club', 'Polynesian']);
});

test('matches: default kinds hide bars unless a name is typed; picked kinds always apply; each field narrows', () => {
  const f = over => ({ ...df.dfBlank(), ...over });
  const bar = place({ type: 'Lounge', location: 'Polynesian', priceRange: '$' });
  assert.equal(df.dfMatches(bar, f()), false);
  assert.equal(df.dfMatches(bar, f(), { searching: true }), true);
  assert.equal(df.dfMatches(bar, f({ kinds: ['sit'] }), { searching: true }), false);
  assert.equal(df.dfMatches(bar, f({ kinds: [] })), false, 'none picked means the default');
  assert.equal(df.dfMatches(bar, f({ kinds: ['bars'], area: 'resorts', resort: 'Polynesian', prices: ['$'] })), true);
  assert.equal(df.dfMatches(bar, f({ kinds: ['bars'], area: 'parks' })), false);
  assert.equal(df.dfMatches(bar, f({ kinds: ['bars'], resort: 'Beach Club' })), false);
  assert.equal(df.dfMatches(bar, f({ kinds: ['bars'], bookable: true })), false);
  assert.equal(df.dfMatches(bar, f({ kinds: ['bars'], prices: ['$$', '$$$'] })), false);
});

test('plan and Annual Pass switches only count while the trip has them', () => {
  const f = over => ({ ...df.dfBlank(), ...over });
  const table = place({ diningPlan: { credit: 'table' } });
  const quick = place({ type: 'Quick Service', diningPlan: { credit: 'quick' } });
  const none = place({ diningPlan: { credit: 'none' } });
  assert.deepEqual([table, quick, none, place({})].map(r => df.dfMatches(r, f({ planCredit: true }), { plan: STANDARD })), [true, true, false, false], 'standard plan: table or quick; unknown counts as no');
  assert.deepEqual([table, quick].map(r => df.dfMatches(r, f({ planCredit: true }), { plan: { type: 'quick' } })), [false, true]);
  assert.equal(df.dfMatches(none, f({ planCredit: true }), {}), true, 'no plan on the trip: the switch does nothing');
  const ap = place({ annualPassDiscount: { percent: 10 } });
  assert.deepEqual([ap, table].map(r => df.dfMatches(r, f({ ap: true }), { annualPass: true })), [true, false]);
  assert.equal(df.dfMatches(table, f({ ap: true }), { annualPass: false }), true);
});

test('pills: one per field away from its default, and clearing puts it back', () => {
  const f = { ...df.dfBlank(), query: 'x', characters: true, kinds: ['sit'], area: 'resorts', resort: 'Polynesian', bookable: true, planCredit: true, ap: true, prices: ['$$$', '$'] };
  assert.deepEqual(df.dfPills(df.dfBlank()), []);
  assert.deepEqual(df.dfPills(f, { plan: STANDARD, annualPass: true }).map(p => p.label), ['Sit-down', 'Polynesian', 'Takes reservations', 'Takes my plan credit', 'Annual Pass discount', 'Price: $, $$$']);
  assert.deepEqual(df.dfPills(f).map(p => p.key), ['kinds', 'resort', 'bookable', 'prices'], 'no plan / Annual Pass on the trip: those pills hide');
  assert.deepEqual(df.dfPills({ ...df.dfBlank(), area: 'water' }), [{ key: 'area', label: 'Water parks' }]);
  assert.deepEqual(df.dfPills({ ...df.dfBlank(), kinds: ['sit', 'quick', 'bars'] }), [{ key: 'kinds', label: 'All places' }]);
  assert.deepEqual(df.dfPills({ ...df.dfBlank(), kinds: ['quick', 'bars'] }).map(p => p.label), ['Quick service + Bars & snacks']);
  assert.deepEqual(df.dfClear(f, 'resort'), { ...f, area: '', resort: '' }, 'a resort pill clears its area too');
  assert.deepEqual(df.dfClear(f, 'kinds').kinds, ['sit', 'quick']);
  const all = df.dfClear(f, 'all');
  assert.deepEqual([all.query, all.characters, df.dfPills(all)], ['x', true, []], 'search text and the Characters chip are not Filters fields');
});

test('chip presses: kinds toggle (none left = default, kept in order), area clears the resort, prices toggle', () => {
  const blank = df.dfBlank();
  assert.deepEqual(df.dfToggleKind(blank, 'bars').kinds, ['sit', 'quick', 'bars']);
  assert.deepEqual(df.dfToggleKind({ ...blank, kinds: ['bars'] }, 'sit').kinds, ['sit', 'bars']);
  assert.deepEqual(df.dfToggleKind({ ...blank, kinds: ['bars'] }, 'bars').kinds, ['sit', 'quick']);
  assert.deepEqual(df.dfSetArea({ ...blank, area: 'resorts', resort: 'Polynesian' }, 'parks'), { ...blank, area: 'parks', resort: '' });
  assert.deepEqual(df.dfTogglePrice(df.dfTogglePrice(blank, '$'), '$$').prices, ['$', '$$']);
  assert.deepEqual(df.dfTogglePrice({ ...blank, prices: ['$'] }, '$').prices, []);
});

test('the Filters view: kinds with counts, where with the resort picker, switches for the trip, prices, Show N places', () => {
  const view = trip => ({ filter: { ...df.dfBlank(), characters: true, area: 'resorts', resort: 'Polynesian', prices: ['$$'] }, kindCounts: { sit: 101, quick: 59, bars: 121 }, resorts: ['Beach Club', 'Polynesian'], trip, shown: 3 });
  const html = dr.dfFiltersHtml(view({ plan: STANDARD, annualPass: true }));
  assert.match(html, /data-act="filters-close" aria-label="Back to the results">‹<\/button><h2 class="pb-sheet-title df-title" tabindex="-1">Filters<\/h2><button type="button" class="df-clear" data-act="filter-clear" data-value="all">Clear all/);
  assert.match(html, /data-act="filter-kind" data-value="sit" aria-pressed="true">Sit-down <span class="df-n">101<\/span>/);
  assert.match(html, /data-act="filter-kind" data-value="bars" aria-pressed="false">Bars &amp; snacks <span class="df-n">121<\/span>/);
  assert.match(html, /data-act="filter-area" data-value="" aria-pressed="false">Anywhere/);
  assert.match(html, /data-act="filter-area" data-value="resorts" aria-pressed="true">Resorts/);
  assert.match(html, /<select class="pb-in" data-field="filter-resort"><option value="">Any resort<\/option><option value="Beach Club">Beach Club<\/option><option value="Polynesian" selected>/);
  assert.match(html, /<input type="checkbox" data-field="filter-toggle" data-value="characters" checked>/);
  assert.match(html, /Takes my plan credit<small>Table-service or quick-service credits<\/small><\/span><input type="checkbox" data-field="filter-toggle" data-value="planCredit">/);
  assert.match(html, /data-value="ap">/);
  assert.match(html, /data-act="filter-price" data-value="\$\$" aria-pressed="true"/);
  assert.match(html, /<button type="button" class="df-show" data-act="filters-close">Show 3 places<\/button>$/);
  const bare = dr.dfFiltersHtml({ ...view({}), shown: 1, filter: df.dfBlank() });
  assert.doesNotMatch(bare, /planCredit|data-value="ap"|filter-resort/, 'no plan, no Annual Pass, no resort picker until Resorts is picked');
  assert.match(bare, /Show 1 place</);
  assert.match(dr.dfFiltersHtml(view({ plan: { type: 'quick' } })), /Quick-service credits/);
});

test('the Filters button and pills', () => {
  assert.equal(dr.dfPillsHtml([]), '');
  assert.match(dr.dfPillsHtml([{ key: 'area', label: 'Parks & <x>' }]), /aria-label="Remove filter: Parks &amp; &lt;x&gt;">Parks &amp; &lt;x&gt;<span aria-hidden="true">✕<\/span><\/button><button type="button" class="df-clear" data-act="filter-clear" data-value="all">Clear<\/button><\/div>$/);
  assert.match(dr.dfButtonHtml(0), /^<button type="button" class="pb-chip df-open" data-act="filters-open" aria-label="Filters">/);
  assert.match(dr.dfButtonHtml(2), /class="pb-chip df-open is-set" data-act="filters-open" aria-label="Filters, 2 set">[^]*<span class="df-count" aria-hidden="true">2<\/span><\/button>$/);
});
