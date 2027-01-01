const test = require('node:test');
const assert = require('node:assert/strict');
const { itineraryHtml, itineraryNoteHtml, itineraryText, itinLlParts } = require('../js/planner/itinerary-render.js');

const item = (kind, time, title, detail = '', extra = {}) => ({ kind, min: 0, time, title, detail, ...extra });

const MODEL = {
  empty: false,
  days: [
    { date: '2027-01-06', heading: 'Wed, Jan 6', label: 'Arrival', today: false, items: [item('flight', '10:05 AM', 'Flight lands'), item('hotel', 'Check-in', 'Polynesian', '3 nights')] },
    {
      date: '2027-01-07', heading: 'Thu, Jan 7', label: 'Magic Kingdom', today: true, items: [
        item('park', '8:30 AM', 'Magic Kingdom', 'Early Entry · open 9:00 AM – 10:00 PM'),
        item('ll', '', 'Lightning Lane', '', { ll: { premier: false, multi: true, rides: [{ name: 'TRON', riders: 2 }] } }),
        item('event', '7:00 PM', "Mickey's <Party>"),
      ],
    },
    { date: '2027-01-08', heading: 'Fri, Jan 8', label: '', today: false, items: [] },
  ],
};

test('one card per day with its heading, label and Today mark', () => {
  const html = itineraryHtml(MODEL, { range: 'Jan 6 – 8' });
  assert.equal((html.match(/class="it-day[" ]/g) || []).length, 3);
  assert.match(html, /<span class="it-dt">Wed, Jan 6<\/span><span class="it-dl">Arrival<\/span>/);
  assert.match(html, /class="it-day is-today" data-date="2027-01-07"/);
  assert.equal((html.match(/class="it-today"/g) || []).length, 1);
  assert.match(html, /<p class="it-range">Jan 6 – 8 · 3 days<\/p>/);
});

test('rows: a time is a clock, a label like Check-in is marked, and each row has its kind', () => {
  const html = itineraryHtml(MODEL, {});
  assert.match(html, /<li class="it-row is-flight"><span class="it-time">10:05 AM<\/span>/);
  assert.match(html, /<li class="it-row is-hotel"><span class="it-time is-label">Check-in<\/span>/);
  assert.match(html, /<span class="it-detail">3 nights<\/span>/);
});

test('the Lightning Lane line shows the passes in their colours and a partial ride party', () => {
  const html = itineraryHtml(MODEL, {});
  assert.match(html, /<span class="it-mp">Multi Pass<\/span> · <span class="it-sp">TRON \(2 riders\)<\/span>/);
  assert.deepEqual(itinLlParts({ premier: true, multi: false, rides: [{ name: 'A', riders: 0 }, { name: 'B', riders: 1 }] }).map(p => p.text), ['Premier Pass', 'A', 'B (1 rider)']);
});

test('text from the data is escaped', () => {
  const html = itineraryHtml(MODEL, {});
  assert.match(html, /Mickey&#39;s &lt;Party&gt;/);
  assert.doesNotMatch(html, /<Party>/);
});

test('a day with nothing planned says so; Copy text shows when something is planned', () => {
  const html = itineraryHtml(MODEL, {});
  assert.match(html, /<p class="it-none">Nothing planned yet<\/p>/);
  assert.match(html, /data-act="copy-itin"/);
});

test('an empty trip shows one message and Go to Plan, with no Copy text', () => {
  const html = itineraryHtml({ empty: true, days: MODEL.days.map(d => ({ ...d, items: [] })) }, {});
  assert.match(html, /class="it-empty"/);
  assert.match(html, /data-act="itin-plan"/);
  assert.doesNotMatch(html, /copy-itin/);
  assert.doesNotMatch(html, /class="it-day[" ]/);
});

test('a note (loading, no trip, failed) with an optional button', () => {
  assert.match(itineraryNoteHtml('Loading your itinerary…'), /<p>Loading your itinerary…<\/p><\/div>$/);
  const html = itineraryNoteHtml('Failed', { act: 'retry-load', text: 'Try again' });
  assert.match(html, /<button type="button" class="it-btn" data-act="retry-load">Try again<\/button>/);
  assert.doesNotMatch(html, /copy-itin/);
});

const TIMED = [
  item('ll', '', 'Lightning Lane', '', { ll: { premier: false, multi: true, rides: [] }, llTap: { date: '2027-01-07', park: 'Magic Kingdom', ride: '', pass: '' } }),
  item('ll', '2:35 PM', 'TRON', 'Single Pass · 2 riders · 2:35 PM – 3:35 PM', { llPass: 'single', llWindow: '2:35 PM – 3:35 PM', llRiders: 2, llTap: { date: '2027-01-07', park: 'Magic Kingdom', ride: 'TRON', pass: 'single' } }),
  item('ll', '11:30 AM', 'Space <Mountain>', 'Multi Pass · 11:30 AM – 12:30 PM', { llPass: 'multi', llWindow: '11:30 AM – 12:30 PM', llRiders: 0, llTap: { date: '2027-01-07', park: 'Magic Kingdom', ride: 'Space <Mountain>', pass: 'multi' } }),
  item('park', '', 'EPCOT', 'Open 9:00 AM'),
];

test('Lightning Lane rows are buttons carrying their day, park, ride and pass; other rows are not', () => {
  const html = itineraryHtml({ empty: false, days: [{ date: '2027-01-07', heading: 'Thu, Jan 7', label: '', today: false, items: TIMED }] });
  assert.equal((html.match(/data-act="ll-time"/g) || []).length, 3);
  assert.match(html, /<button type="button" class="it-what it-tap" data-act="ll-time" data-date="2027-01-07" data-park="Magic Kingdom" data-ride="" data-pass="">/);
  // Owner's pick 2026-12-17: the pass logo and the window in full on one line (no "back"); riders under the time.
  assert.match(html, /data-ride="TRON" data-pass="single"><span class="it-name it-sp">TRON<\/span><span class="it-detail"><span class="it-when"><img class="it-logo" src="icons\/ll-single-source.png" alt="Single Pass" width="16" height="16">2:35 PM – 3:35 PM<\/span><\/span>/);
  assert.match(html, /<img class="it-logo" src="icons\/ll-multi-source.png" alt="Multi Pass" width="16" height="16">11:30 AM – 12:30 PM/);
  assert.match(html, /<span class="it-time">2:35 PM<small class="it-riders">2 riders<\/small><\/span>/);
  assert.match(html, /<span class="it-time">11:30 AM<\/span>/);
  assert.doesNotMatch(html, /back /);
  assert.match(html, /<span class="it-name it-mp">Space &lt;Mountain&gt;<\/span>/);
  assert.match(html, /data-ride="Space &lt;Mountain&gt;"/);
  // Owner request 2026-12-17: the park's logo before its name (decorative, alt="").
  assert.match(html, /<span class="it-what"><span class="it-name"><img class="it-picon" src="icons\/epcot.svg" alt="" width="20" height="20">EPCOT<\/span>/);
  assert.doesNotMatch(html, /it-picon[^>]*>TRON/, 'only park rows get a park logo');
});

test('Copy text includes a timed ride at its time', () => {
  const text = itineraryText({ empty: false, days: [{ date: '2027-01-07', heading: 'Thu, Jan 7', label: '', today: false, items: TIMED }] });
  assert.match(text, /\n2:35 PM {2}TRON · Single Pass · 2 riders · 2:35 PM – 3:35 PM\n/);
  assert.match(text, /\nLightning Lane: Multi Pass\n/);
});

test('Copy text: trip name and dates, then each day with its rows', () => {
  assert.equal(itineraryText(MODEL, { name: 'Jan trip', range: 'Jan 6 – 8' }), [
    'Jan trip · Jan 6 – 8',
    'Wed, Jan 6 · Arrival\n10:05 AM  Flight lands\nCheck-in  Polynesian · 3 nights',
    "Thu, Jan 7 · Magic Kingdom\n8:30 AM  Magic Kingdom · Early Entry · open 9:00 AM – 10:00 PM\nLightning Lane: Multi Pass, TRON (2 riders)\n7:00 PM  Mickey's <Party>",
    'Fri, Jan 8\nNothing planned yet',
  ].join('\n\n'));
});

test('a row with a leave-by time shows it on its own line, and Copy text adds it', () => {
  const leave = { min: 555, time: '9:15 AM', mode: 'Skyliner', mins: 25 };
  const model = { empty: false, days: [{ date: '2027-01-07', heading: 'Thu, Jan 7', label: 'EPCOT', today: false, items: [
    item('dining', '9:50 AM', 'Topolino’s <Terrace>', 'Breakfast · Riviera', { leave }),
    item('dining', '6:00 PM', 'Space 220', 'Dinner · EPCOT'),
  ] }] };
  const html = itineraryHtml(model);
  assert.match(html, /<span class="it-detail">Breakfast · Riviera<\/span><span class="it-leave">Leave 9:15 AM · Skyliner, ~25 min<\/span>/);
  assert.equal((html.match(/class="it-leave"/g) || []).length, 1);
  const text = itineraryText(model);
  assert.match(text, /9:50 AM {2}Topolino’s <Terrace> · Breakfast · Riviera · Leave 9:15 AM · Skyliner, ~25 min/);
  assert.match(text, /6:00 PM {2}Space 220 · Dinner · EPCOT$/m);
});

test('the check-in row and Copy text say when you reach the hotel', () => {
  const eta = { min: 655, time: '10:55 AM', mode: 'Mears', mins: 120 };
  const item = { kind: 'hotel', time: 'Check-in', title: 'Polynesian', detail: '2 nights', eta };
  const model = { empty: false, days: [{ date: '2027-01-06', heading: 'Wed, Jan 6', label: 'Arrival', items: [item] }] };
  assert.match(itineraryHtml(model), /<span class="it-leave">At the hotel about 10:55 AM · Mears, ~2\shr<\/span>/);
  assert.match(itineraryText(model), /Check-in {2}Polynesian · 2 nights · At the hotel about 10:55 AM · Mears, ~2\shr/);
});
