const test = require('node:test');
const assert = require('node:assert/strict');
const { escHtml, agendaHtml, tripWideHtml, emptyAgendaHtml, noDataHtml, loadErrorHtml, eventsNoteHtml, skeletonHtml } = require('../js/planner/phone-render.js');

const park = (over = {}) => ({
  name: 'Magic Kingdom', slug: 'mk', hours: '9 AM – 9 PM', notes: [], singles: [], multi: null, premier: [], chip: '', hasLl: true, picks: false, ...over,
});
const day = (over = {}) => ({ date: '2026-12-22', number: 1, heading: 'Tuesday, Dec 22', llTotal: 0, parks: [park()], featured: null, ticketed: [], notes: [], ...over });
const ctx = (over = {}) => ({ travelers: 2, today: '2026-12-22', isOpen: () => true, ...over });

test('escHtml escapes markup and quotes', () => {
  assert.equal(escHtml('<b>"A" & \'B\'</b>'), '&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;');
  assert.equal(escHtml(null), '');
});

test('ride and event names are escaped, so scraped or API text cannot inject markup', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const html = agendaHtml([day({ featured: { name: evil, park: 'EPCOT', price: '' }, parks: [park({ singles: [{ name: evil, key: `${evil}|2026-12-22`, price: '$10', available: true, riders: 0 }] })] })], ctx());
  assert.ok(!html.includes('<img'));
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

test('multi pass checkbox reflects the pick and shows price x travelers', () => {
  const multi = { key: 'Magic Kingdom|2026-12-22', date: '2026-12-22', price: '$26', available: true, included: true };
  const html = agendaHtml([day({ parks: [park({ multi })] })], ctx());
  assert.match(html, /data-act="multi" data-key="Magic Kingdom\|2026-12-22" data-date="2026-12-22" checked/);
  assert.ok(html.includes('$26 × 2'));
});

test('park row: expandable button only with LL data; collapsed body is hidden; chip shows', () => {
  const closed = agendaHtml([day({ parks: [park({ chip: 'Multi Pass' })] })], ctx({ isOpen: () => false }));
  assert.match(closed, /aria-expanded="false"/);
  assert.match(closed, /class="ph-ll" hidden/);
  assert.ok(closed.includes('Multi Pass</span>'));
  const noLl = agendaHtml([day({ parks: [park({ hasLl: false })] })], ctx());
  assert.ok(!noLl.includes('<button'));
});

test('featured event says TONIGHT only on its own date; with no price it has no budget button', () => {
  const featured = { name: 'Party', park: 'Magic Kingdom', price: '$10.00 adult' };
  assert.ok(agendaHtml([day({ featured })], ctx()).includes('TONIGHT · MAGIC KINGDOM'));
  assert.ok(agendaHtml([day({ featured })], ctx({ today: '2026-12-01' })).includes('EVENT · MAGIC KINGDOM'));
  assert.ok(!agendaHtml([day({ featured })], ctx()).includes('Add to budget'));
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

test('a park row puts the hours beside the name (full and short forms) and the notes on the line below', () => {
  const html = agendaHtml([day({ parks: [park({ hours: '9:00 AM – 9:00 PM', notes: ['Extended Hours 9:00 PM – 11:00 PM'] })] })], ctx());
  assert.ok(html.includes('<span class="ph-ptop"><span class="ph-pn">Magic Kingdom</span><span class="ph-hours">'
    + '<span class="ph-hours-full">9:00 AM – 9:00 PM</span><span class="ph-hours-short" aria-hidden="true">9a–9p</span></span></span>'));
  assert.ok(html.includes('</span><span class="ph-ph">Extended Hours 9:00 PM – 11:00 PM</span>'));
  // No notes: no empty second line. Hours that are not clock times have no short form.
  const plain = agendaHtml([day({ parks: [park()] })], ctx({ lastSeen: true }));
  assert.ok(!plain.includes('ph-ph"'));
  assert.ok(plain.includes('<span class="ph-hours">Hours unavailable</span>'));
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

test('flight lines render under the day heading, escaped, and a day without any renders none', () => {
  const html = agendaHtml([day({ flights: ['Lands 10:05 AM', 'Flight <home>'] })], ctx());
  assert.match(html, /<\/h2><div class="ph-flight">Lands 10:05 AM<\/div><div class="ph-flight">Flight &lt;home&gt;<\/div>/);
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

const party = (over = {}) => ({ name: 'Party <b>', park: 'Magic Kingdom', price: '$10.00 adult', date: '2026-12-22', addAmount: 487.78, added: null, ...over });

test('the featured event offers "Add to budget" with the amount, carrying its date and name', () => {
  const html = agendaHtml([day({ featured: party() })], ctx());
  assert.match(html, /<button type="button" class="ph-add" data-act="extra-add" data-date="2026-12-22" data-name="Party &lt;b&gt;"/);
  assert.ok(html.includes('Add to budget<b>$487.78</b>'));
  assert.ok(!html.includes('In budget'));
  assert.ok(!agendaHtml([day({ featured: party({ addAmount: null }) })], ctx()).includes('extra-add'));
});

test('an event already in the budget says so with the amount, and offers Open and Remove (not Add)', () => {
  const html = agendaHtml([day({ featured: party({ added: { id: 7, amount: 487.78 } }) })], ctx());
  assert.ok(html.includes('In budget · $487.78'));
  assert.match(html, /data-act="extra-open" data-date="2026-12-22" data-name="Party &lt;b&gt;"/);
  assert.match(html, /data-act="extra-remove" data-id="7" data-date="2026-12-22"/);
  assert.ok(!html.includes('data-act="extra-add"'));
  assert.ok(agendaHtml([day({ featured: party({ addAmount: null, added: { id: 7, amount: 1000 } }) })], ctx()).includes('In budget · $1,000.00'), 'an added event stays removable even if its price vanished');
});

test('a park row shows its decorative icon, or the colour dot when the park has none', () => {
  const withIcon = agendaHtml([day({ parks: [park({ icon: 'icons/magic-kingdom.svg' })] })], ctx());
  assert.match(withIcon, /<img class="ph-icon" src="icons\/magic-kingdom.svg" alt="">/);
  assert.ok(!withIcon.includes('ph-dot'));
  assert.ok(agendaHtml([day()], ctx()).includes('<span class="ph-dot"></span>'));
});

test('a day lists its events above the parks: featured, ticketed, then notes like "Christmas Eve"', () => {
  const html = agendaHtml([day({
    featured: { name: 'Very Merriest After Hours', park: 'Magic Kingdom' },
    ticketed: [{ name: 'Candlelight Dinner', park: 'EPCOT' }],
    notes: [{ name: 'Christmas Eve' }],
  })], ctx());
  const at = (needle) => html.indexOf(needle);
  assert.ok(at('ph-feature') < at('ph-event') && at('ph-event') < at('Christmas Eve') && at('Christmas Eve') < at('ph-parks'), html);
});

test('tripWideHtml lists every-day events once under a heading (name and park, no price or note), escaped; nothing when there are none', () => {
  assert.equal(tripWideHtml([]), '');
  const html = tripWideHtml([{ name: 'Marathon <Weekend>', park: '' }, { name: 'Festival', park: 'EPCOT' }]);
  assert.match(html, /Every day of your trip/);
  assert.match(html, /Marathon &lt;Weekend&gt;/);
  assert.doesNotMatch(html, /ph-event-price/);
  assert.match(html, /Festival · EPCOT/);
});
