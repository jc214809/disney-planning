const test = require('node:test');
const assert = require('node:assert/strict');
const { escHtml, agendaHtml, tripWideHtml, emptyAgendaHtml, noDataHtml, loadErrorHtml, eventsNoteHtml, skeletonHtml } = require('../js/planner/phone-render.js');

const park = (over = {}) => ({
  name: 'Magic Kingdom', slug: 'mk', hours: '9 AM – 9 PM', notes: [], singles: [], multi: null, premier: [], chip: '', hasLl: true, picks: false, ...over,
});
const day = (over = {}) => ({ date: '2026-12-22', number: 1, heading: 'Tuesday, Dec 22', llTotal: 0, parks: [park()], featured: null, ticketed: [], notes: [], ...over });
const ctx = (over = {}) => ({ travelers: 2, today: '2026-12-22', ...over });

test('escHtml escapes markup and quotes', () => {
  assert.equal(escHtml('<b>"A" & \'B\'</b>'), '&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;');
  assert.equal(escHtml(null), '');
});

test('ride and event names are escaped, so scraped or API text cannot inject markup', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const html = agendaHtml([day({ featured: { name: evil, park: 'EPCOT', price: '' }, parks: [park({ singles: [{ name: evil, key: `${evil}|2026-12-22`, price: '$10', available: true, riders: 0 }] })] })], ctx());
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;img'));
});

test('stepper: buttons carry the pick key and delta; the ends are disabled', () => {
  const single = { name: 'Ride', key: 'Ride|2026-12-22', price: '$17', available: true, riders: 0 };
  let html = agendaHtml([day({ parks: [park({ singles: [single] })] })], ctx());
  assert.match(html, /data-act="riders" data-key="Ride\|2026-12-22" data-delta="-1"[^>]* disabled/);
  assert.match(html, /data-delta="1" aria-label="More riders for Ride">\+/);
  html = agendaHtml([day({ parks: [park({ singles: [{ ...single, riders: 2 }] })] })], ctx());
  assert.match(html, /data-delta="1" aria-label="More riders for Ride" disabled/);
});

test('single pass row is the two-line layout: name first, then price chip and stepper', () => {
  const single = { name: 'Ride', key: 'Ride|2026-12-22', price: '$17', available: true, riders: 0 };
  const html = agendaHtml([day({ parks: [park({ singles: [single] })] })], ctx());
  assert.match(html, /<div class="ph-lr ph-lr-single"><span class="ph-lr-name">Ride<\/span><button[^>]*class="ph-price"[\s\S]*?<span class="ph-step"/);
  const multi = { key: 'Magic Kingdom|2026-12-22', date: '2026-12-22', price: '$26', available: true, included: false };
  assert.ok(!agendaHtml([day({ parks: [park({ multi })] })], ctx()).includes('ph-lr-single'));
});

test('multi pass checkbox reflects the pick and shows price x travelers', () => {
  const multi = { key: 'Magic Kingdom|2026-12-22', date: '2026-12-22', price: '$26', available: true, included: true };
  const html = agendaHtml([day({ parks: [park({ multi })] })], ctx());
  assert.match(html, /data-act="multi" data-key="Magic Kingdom\|2026-12-22" data-date="2026-12-22" checked/);
  assert.ok(html.includes('$26 × 2'));
});

test('park tabs: a tile per park with its hours and Multi Pass price, one park shown at a time', () => {
  const single = { name: 'Ride', key: 'Ride|2026-12-22', price: '$17', available: true, riders: 2 };
  const multi = { key: 'Magic Kingdom|2026-12-22', date: '2026-12-22', price: '$39', available: true, included: false };
  const parks = [park({ icon: 'icons/magic-kingdom.svg', hours: '8:30 AM – 12:00 AM', multi, singles: [single] }), park({ name: 'EPCOT', slug: 'epcot', hours: '10:00 AM – 9:00 PM' })];
  const html = agendaHtml([day({ parks })], ctx({ park: 'EPCOT' }));
  assert.match(html, /<div class="ph-tiles" role="group" aria-label="Parks">/);
  assert.match(html, /<button type="button" class="ph-tile" data-act="park" data-date="2026-12-22" data-name="Magic Kingdom" aria-pressed="false" aria-label="Magic Kingdom, Multi Pass \$39, 8:30 AM – 12:00 AM"><img class="ph-icon" src="icons\/magic-kingdom.svg" alt="">/);
  assert.match(html, /<span class="ph-tile-mp"><img src="icons\/ll-multi-source.png" alt="">\$39<\/span><span class="ph-tile-hours">8:30 AM – 12:00 AM<\/span>/);
  assert.match(html, /class="ph-tile is-on" data-act="park" data-date="2026-12-22" data-name="EPCOT" aria-pressed="true" aria-label="EPCOT, 10:00 AM – 9:00 PM">(?:(?!<\/button>).)*>—<\/span>(?:(?!<\/button>).)*>10:00 AM – 9:00 PM<\/span><\/button>/);
  // Only EPCOT's panel: its hours, not Magic Kingdom's ride.
  assert.match(html, /<section class="ph-park" data-park="epcot" aria-label="EPCOT">/);
  assert.ok(html.includes('10:00 AM – 9:00 PM') && !html.includes('data-act="riders"'));
  // No park asked for (or one not on the day): the first park.
  assert.match(agendaHtml([day({ parks })], ctx({ park: 'Animal Kingdom' })), /data-park="mk" aria-label="Magic Kingdom"/);
  // A park with no Lightning Lane data shows its hours and no rows (the not-available message instead: its own test below).
  assert.ok(!agendaHtml([day({ parks: [park({ hasLl: false })] })], ctx()).includes('class="ph-ll"'));
});

test('day strip: a pill per day (weekday, date, LL total, event dot), arrows disabled at the ends; only the selected day renders', () => {
  const strip = [
    { date: '2026-12-22', dow: 'TUE', num: 22, ll: 130, event: true, label: 'Tuesday, Dec 22', selected: false },
    { date: '2026-12-23', dow: 'WED', num: 23, ll: 0, event: false, label: 'Wednesday, Dec 23', selected: true },
  ];
  const days = [day(), day({ date: '2026-12-23', number: 2, heading: 'Wednesday, Dec 23' })];
  const html = agendaHtml(days, ctx({ strip, selected: '2026-12-23' }));
  assert.match(html, /<nav class="ph-strip" aria-label="Trip days"><button type="button" class="ph-sarrow" data-act="step-day" data-dir="-1" aria-label="Previous day">/);
  assert.match(html, /data-act="step-day" data-dir="1" aria-label="Next day" disabled>/);
  assert.match(html, /data-act="day" data-date="2026-12-22" aria-pressed="false" aria-label="Tuesday, Dec 22, Lightning Lane \$130, has an event">/);
  assert.match(html, /<span class="ph-sdow" aria-hidden="true">TUE<svg class="ph-sev"[^>]*>.*?<\/svg><\/span>/);
  assert.ok(html.includes('<span class="ph-sll" aria-hidden="true">$130</span></button>'));
  assert.ok(html.includes('<span class="ph-sdow" aria-hidden="true">WED</span>'), 'no star on a day without events');
  assert.match(html, /data-date="2026-12-23" aria-pressed="true" aria-label="Wednesday, Dec 23">(?:(?!<\/button>).)*ph-sll is-zero" aria-hidden="true">—</);
  assert.equal((html.match(/class="ph-day"/g) || []).length, 1);
  assert.ok(html.includes('<section class="ph-day" data-date="2026-12-23">'));
  // No strip in the context: none drawn; an unknown selection falls back to the first day.
  const plain = agendaHtml(days, ctx({ selected: '2027-01-01' }));
  assert.ok(!plain.includes('ph-strip') && plain.includes('data-date="2026-12-22"'));
  assert.equal(agendaHtml([], ctx()), '');
});

test('a paid event is a row: ticket badge, name, park and price on the muted line; with no price it has no budget button', () => {
  const featured = { name: 'Party', park: 'Magic Kingdom', price: '$10.00 adult', date: '2026-12-22' };
  const html = agendaHtml([day({ featured })], ctx());
  assert.match(html, /<div class="ph-ev is-paid"><span class="ph-ev-ic"><svg class="ph-ev-svg"[^>]*>.*?<\/svg><\/span><span class="ph-ev-t"><b>Party<\/b><small>Magic Kingdom · \$10\.00 adult<\/small><\/span><\/div>/);
  assert.ok(!html.includes('Add to budget'));
});

test('a day with LL picks shows its total; a day with none does not', () => {
  assert.ok(agendaHtml([day({ llTotal: 52 })], ctx()).includes('Day 1 · LL $52'));
  assert.ok(!agendaHtml([day()], ctx()).includes('LL $'));
});

test('a day with no parks says so; empty states render', () => {
  assert.ok(agendaHtml([day({ parks: [] })], ctx()).includes('No park hours for this day.'));
  assert.ok(emptyAgendaHtml().includes('Go to Trips'));
  assert.ok(noDataHtml().includes('No data found'));
});

test('last-seen prices are marked and the hours say unavailable', () => {
  const single = { name: 'Ride', key: 'Ride|2026-12-22', price: '$17', available: true, riders: 0 };
  const html = agendaHtml([day({ parks: [park({ singles: [single] })] })], ctx({ lastSeen: true }));
  assert.ok(html.includes('$17<small>last seen</small>'));
  assert.ok(html.includes('aria-label="Ride: $17, last seen. Compare prices by day"'));
  assert.ok(html.includes('Hours unavailable'));
  assert.ok(!html.includes('9 AM'));
  const fresh = agendaHtml([day({ parks: [park({ singles: [single] })] })], ctx());
  assert.ok(!fresh.includes('last seen') && fresh.includes('9 AM – 9 PM'));
});

test('the shown park leads with its hours (clock, no park name), Early Entry beside them, then its events as rows', () => {
  const events = [{ kind: 'show', name: 'Candlelight <b>', detail: '' }, { kind: 'evening', name: 'Extended Evening', detail: 'Deluxe & DVC guests · 9:00 PM – 11:00 PM' }];
  const html = agendaHtml([day({ parks: [park({ hours: '8:30 AM – 9:00 PM', earlyEntry: true, events })] })], ctx());
  assert.ok(/<div class="ph-ptext"><span class="ph-hours"><svg class="ph-clock"[^>]*aria-hidden="true">.*?<\/svg>/.test(html));
  assert.ok(html.includes('<span class="ph-hours-text">8:30 AM – 9:00 PM</span><span class="ph-early">Early Entry</span></span></div><div class="ph-pevs">'));
  assert.ok(html.includes('<div class="ph-ev is-show">') && html.includes('<b>Candlelight &lt;b&gt;</b></span></div>'));
  assert.ok(html.includes('<div class="ph-ev is-evening">') && html.includes('<small>Deluxe &amp; DVC guests · 9:00 PM – 11:00 PM</small>'));
  assert.ok(html.indexOf('ph-pevs') < html.indexOf('class="ph-ll"') || !html.includes('class="ph-ll"'));
  const panel = html.slice(html.indexOf('<section class="ph-park"'));
  assert.ok(panel.startsWith('<section class="ph-park" data-park="mk" aria-label="Magic Kingdom">'));
  assert.ok(!panel.slice(panel.indexOf('>')).includes('Magic Kingdom'), 'the panel does not repeat the park name');
  // The tile of a park with events has a sparkle and says so; a park without has neither.
  assert.match(html, /aria-label="Magic Kingdom, [^"]*, has events"><span class="ph-tile-ev">/);
  const plain = agendaHtml([day({ parks: [park({ earlyEntry: true })] })], ctx({ lastSeen: true }));
  assert.ok(!plain.includes('ph-pevs') && !plain.includes('ph-tile-ev') && !plain.includes('has events'));
  assert.ok(plain.includes('<span class="ph-hours-text">Hours unavailable</span></span>'));
  assert.ok(!plain.includes('Early Entry'));
  assert.ok(!agendaHtml([day({ parks: [park()] })], ctx()).includes('Early Entry'));
});

test('a park with no Lightning Lane data says the prices are not available yet (or could not load), not an empty panel', () => {
  const html = agendaHtml([day({ parks: [park({ hasLl: false })] })], ctx());
  assert.ok(html.includes(`<p class="ph-ll-none">Lightning Lane prices aren't available yet. Check back closer to your trip.</p>`));
  assert.ok(!html.includes('class="ph-ll"'));
  assert.ok(agendaHtml([day({ parks: [park({ hasLl: false })] })], ctx({ failed: true })).includes('Lightning Lane prices couldn'));
  const single = { name: 'Ride', key: 'Ride|2026-12-22', price: '$17', available: true, riders: 0 };
  assert.ok(!agendaHtml([day({ parks: [park({ singles: [single] })] })], ctx()).includes('ph-ll-none'), 'a park with prices shows its rows only');
});

test('a failed load with no days of park data says so instead of "No park hours"', () => {
  assert.ok(agendaHtml([day({ parks: [] })], ctx({ failed: true })).includes('Park hours unavailable right now.'));
});

test('the error banner is an alert with a Retry button, and escapes its text', () => {
  const html = loadErrorHtml({ title: 'T <b>', body: 'B & C' });
  assert.match(html, /role="alert"/);
  assert.match(html, /data-act="retry-load">Retry</);
  assert.ok(html.includes('T &lt;b&gt;') && html.includes('B &amp; C'));
});

test('the events note is quiet (status, not alert) and offers Try again', () => {
  const html = eventsNoteHtml("Special events couldn't load right now.");
  assert.match(html, /role="status"/);
  assert.ok(!html.includes('role="alert"'));
  assert.match(html, /data-act="retry-events">Try again</);
});

test('the skeleton has a status line, a card per day heading and the saved-data note, with no interactive controls', () => {
  const html = skeletonHtml(['Tuesday, Dec 22', 'Wednesday, Dec 23'], { banner: 'Loading…', foot: 'Saved picks are loaded.' });
  assert.match(html, /role="status"[^>]*>.*Loading…/);
  assert.equal((html.match(/ph-sk-card/g) || []).length, 2);
  assert.ok(html.includes('Tuesday, Dec 22') && html.includes('Saved picks are loaded.'));
  assert.ok(!html.includes('<button') && !html.includes('data-act'));
});

test('the price chips are buttons that open the price-by-day sheet, for a ride and for the Multi Pass', () => {
  const single = { name: 'Ride', key: 'Ride|2026-12-22', park: 'Magic Kingdom', date: '2026-12-22', price: '$17', available: true, riders: 0 };
  const multi = { key: 'Magic Kingdom|2026-12-22', park: 'Magic Kingdom', date: '2026-12-22', price: '$26', available: true, included: false };
  const html = agendaHtml([day({ parks: [park({ singles: [single], multi })] })], ctx());
  assert.match(html, /<button type="button" class="ph-price" data-act="compare" data-kind="ride" data-park="Magic Kingdom" data-name="Ride" data-date="2026-12-22" aria-haspopup="dialog" aria-label="Ride: \$17\. Compare prices by day">\$17<\/button>/);
  assert.match(html, /data-act="compare" data-kind="multi" data-park="Magic Kingdom" data-name="" data-date="2026-12-22" aria-haspopup="dialog" aria-label="Multi Pass \$26 per guest\. Compare prices by day">\$26 × 2<\/button>/);
  // the Multi Pass checkbox keeps its own label (a button cannot sit inside it)
  assert.match(html, /<label class="ph-lr-pick"><input type="checkbox" data-act="multi"/);
  assert.ok(!/<label[^>]*>(?:(?!<\/label>).)*<button/.test(html));
});

test('last-seen prices mark the Multi Pass chip too', () => {
  const multi = { key: 'Magic Kingdom|2026-12-22', park: 'Magic Kingdom', date: '2026-12-22', price: '$26', available: true, included: false };
  const html = agendaHtml([day({ parks: [park({ multi })] })], ctx({ lastSeen: true }));
  assert.ok(html.includes('$26 × 2<small>last seen</small>'));
  assert.ok(html.includes('per guest, last seen. Compare prices by day'));
});

test('a ride with no price still opens the sheet (the chip says so)', () => {
  const single = { name: 'Ride', key: 'Ride|d', park: 'EPCOT', date: 'd', price: null, available: true, riders: 0 };
  const html = agendaHtml([day({ parks: [park({ singles: [single] })] })], ctx());
  assert.match(html, /aria-label="Ride: no price\. Compare prices by day">—<\/button>/);
});

test('flight lines render under the day heading with a plane, escaped, and a day without any renders none', () => {
  const html = agendaHtml([day({ flights: ['Lands 10:05 AM', 'Flight <home>'] })], ctx());
  assert.match(html, /<\/h2><div class="ph-flight"><svg class="ph-ev-svg"[^>]*>.*?<\/svg>Lands 10:05 AM<\/div><div class="ph-flight"><svg[^>]*>.*?<\/svg>Flight &lt;home&gt;<\/div>/);
  assert.ok(!agendaHtml([day({ flights: [] })], ctx()).includes('ph-flight'));
});

test('Premier Pass row is a checkbox with price x travelers, and a warning shows under the picks', () => {
  const premier = [{ key: 'Magic Kingdom|2026-12-22', date: '2026-12-22', price: '$189', available: true, included: true }];
  const html = agendaHtml([day({ parks: [park({ premier, warning: 'Premier Pass already covers this park today. Multi Pass would be paying twice.' })] })], ctx());
  assert.match(html, /data-act="premier" data-key="Magic Kingdom\|2026-12-22" data-date="2026-12-22" checked/);
  assert.match(html, /\$189 × /);
  assert.match(html, /class="ph-warn" role="status">Premier Pass already covers/);
  const plain = agendaHtml([day({ parks: [park({ premier: [{ ...premier[0], included: false }] })] })], ctx());
  assert.ok(!/ph-warn/.test(plain));
  assert.ok(!/data-act="premier"[^>]*checked/.test(plain));
});

const party = (over = {}) => ({ name: 'Party <b>', park: 'Magic Kingdom', price: '$10.00 adult', date: '2026-12-22', addAmount: 487.78, guestCount: 2, added: null, ...over });

test('a paid event shows what it costs the party and a small "+ Add" pill carrying its date and name', () => {
  const html = agendaHtml([day({ featured: party() })], ctx());
  assert.ok(html.includes('<small>Magic Kingdom · $487.78 for 2 guests</small>'), 'the party total, not per-person prices');
  assert.match(html, /<button type="button" class="ph-pill" data-act="extra-add" data-date="2026-12-22" data-name="Party &lt;b&gt;" aria-label="Add Party &lt;b&gt; to budget, \$487\.78"><svg[^>]*>.*?<\/svg>Add<\/button>/);
  assert.ok(!html.includes('In budget') && !html.includes('Add to budget'));
  assert.ok(agendaHtml([day({ featured: party({ guestCount: 1 }) })], ctx()).includes('for 1 guest<'));
  // No adult price yet: Disney's price text, and no pill.
  const tbd = agendaHtml([day({ featured: party({ addAmount: null, price: 'TBD' }) })], ctx());
  assert.ok(tbd.includes('<small>Magic Kingdom · TBD</small>') && !tbd.includes('ph-pill'));
});

test('an event already in the budget shows a green "In budget" pill that opens Events & extras (Remove lives there), with the saved amount', () => {
  const html = agendaHtml([day({ featured: party({ addAmount: 500, added: { id: 7, amount: 487.78 } }) })], ctx());
  assert.match(html, /<button type="button" class="ph-pill is-in" data-act="extra-open" data-date="2026-12-22" data-name="Party &lt;b&gt;" aria-label="Party &lt;b&gt; is in your budget, \$487\.78\. Open in Events &amp; extras"><svg[^>]*>.*?<\/svg>In budget<\/button>/);
  assert.ok(html.includes('$487.78 for 2 guests'), 'the amount in the budget, not today\'s price');
  assert.ok(!html.includes('data-act="extra-add"') && !html.includes('data-act="extra-remove"'));
  assert.ok(agendaHtml([day({ featured: party({ addAmount: null, added: { id: 7, amount: 1000 } }) })], ctx()).includes('data-act="extra-open"'), 'an added event stays reachable even if its price vanished');
});

test('a paid event puts the events sparkle on its park\'s tile', () => {
  const parks = [park(), park({ name: 'EPCOT', slug: 'epcot' })];
  const html = agendaHtml([day({ parks, featured: party() })], ctx());
  assert.match(html, /data-name="Magic Kingdom" aria-pressed="true" aria-label="Magic Kingdom, [^"]*, has events"><span class="ph-tile-ev">/);
  assert.match(html, /data-name="EPCOT" aria-pressed="false" aria-label="EPCOT, [^"]*">/);
});

test('above the parks a day lists only paid events, then events at no park (holidays); none means no list', () => {
  const html = agendaHtml([day({
    featured: { name: 'Very Merriest After Hours', park: 'Magic Kingdom' },
    ticketed: [{ name: 'Candlelight Dinner', park: 'EPCOT' }],
    notes: [{ name: 'Christmas Eve', detail: '' }],
  })], ctx());
  const at = (needle) => html.indexOf(needle);
  assert.ok(at('<div class="ph-evs">') < at('Very Merriest') && at('Very Merriest') < at('Candlelight Dinner') && at('Candlelight Dinner') < at('Christmas Eve') && at('Christmas Eve') < at('ph-parks'), html);
  assert.equal((html.match(/is-paid/g) || []).length, 2);
  assert.ok(html.includes('<div class="ph-ev is-holiday">') && html.includes('<b>Christmas Eve</b></span></div>'), 'no empty muted line');
  assert.ok(!agendaHtml([day()], ctx()).includes('ph-evs'));
});

test('tripWideHtml lists every-day events once as rows (name, then park · Every day of your trip), escaped; nothing when there are none', () => {
  assert.equal(tripWideHtml([]), '');
  const html = tripWideHtml([{ name: 'Marathon <Weekend>', park: '' }, { name: 'Festival', park: 'EPCOT' }]);
  assert.match(html, /^<section class="ph-trip-wide ph-evs" aria-label="Every day of your trip">/);
  assert.ok(html.includes('<b>Marathon &lt;Weekend&gt;</b><small>Every day of your trip</small>'));
  assert.ok(html.includes('<b>Festival</b><small>EPCOT · Every day of your trip</small>'));
  assert.equal((html.match(/class="ph-ev is-trip"/g) || []).length, 2);
});

test('a park tile says "Sold out" for a sold-out Multi Pass and drops the hours on stale data', () => {
  const multi = { key: 'k', date: '2026-12-22', price: '$39', available: false, included: false };
  assert.ok(agendaHtml([day({ parks: [park({ multi })] })], ctx()).includes('alt="">Sold out</span><span class="ph-tile-hours">'));
  assert.ok(!agendaHtml([day()], ctx({ lastSeen: true })).includes('ph-tile-hours'));
});
