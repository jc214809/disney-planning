const test = require('node:test');
const assert = require('node:assert/strict');
const m = require('../js/sheets/trips-model.js');
const r = require('../js/sheets/trips-render.js');

test('initials come from the email name part; nothing usable gives ?', () => {
  assert.equal(m.tripInitials('joel.clark@example.com'), 'JC');
  assert.equal(m.tripInitials('joel@example.com'), 'JO');
  assert.equal(m.tripInitials('a_b-c@x.com'), 'AB');
  assert.equal(m.tripInitials(''), '?');
  assert.equal(m.tripInitials(undefined), '?');
  assert.equal(m.tripInitials('@x.com'), '?');
});

test('phase: signed in wins, then a remembered session to reconnect, else signed out', () => {
  assert.equal(m.tripsPhase({ signedIn: true, reconnect: true }), 'signed-in');
  assert.equal(m.tripsPhase({ signedIn: false, reconnect: true }), 'reconnect');
  assert.equal(m.tripsPhase({ signedIn: false, reconnect: false }), 'signed-out');
});

test('save state: none when signed out or no open trip; saved / unsaved / saving otherwise', () => {
  const s = over => m.tripSaveState({ signedIn: true, hasTrip: true, dirty: false, saving: false, ...over });
  assert.equal(s({ signedIn: false, dirty: true }), 'none');
  assert.equal(s({ hasTrip: false, dirty: true }), 'none');
  assert.equal(s({}), 'saved');
  assert.equal(s({ dirty: true }), 'unsaved');
  assert.equal(s({ dirty: true, saving: true }), 'saving');
});

test('the Save bar shows only for unsaved and saving', () => {
  assert.deepEqual(['none', 'saved', 'unsaved', 'saving'].map(m.tripSaveBarShown), [false, false, true, true]);
});

test('steppers stay inside their range and survive a non-number', () => {
  assert.equal(m.tripStep(2, 1, 1), 3);
  assert.equal(m.tripStep(1, -1, 1), 1);
  assert.equal(m.tripStep(0, -1, 0), 0);
  assert.equal(m.tripStep(m.TR_GUESTS_MAX, 1, 1), m.TR_GUESTS_MAX);
  assert.equal(m.tripStep(NaN, 1, 1), 2);
});

const view = (over = {}) => ({
  phase: 'signed-in', ready: true, email: 'joel@example.com', initials: 'JO',
  groups: { years: [{ year: 2026, names: ['Dec <b>', 'Jan'] }, { year: 2027, names: ['Spring'] }], undated: ['Misc'] },
  current: 'Jan', datesText: n => (n === 'Spring' ? 'Mar 14–18' : ''), ...over,
});

test('signed-in account card: email, sync note, Sign out; no sign-in button', () => {
  const html = r.phoneAccountHtml(view());
  assert.match(html, /joel@example\.com/);
  assert.match(html, /trips sync to Sheets/);
  assert.match(html, /data-tr="sign-out"/);
  assert.ok(!html.includes('data-tr="sign-in"'));
});

test('signed-out card says not signed in and offers Google sign-in; it shows nothing saved', () => {
  const html = r.phoneAccountHtml(view({ phase: 'signed-out' }));
  assert.match(html, /Not signed in/);
  assert.match(html, /Sign in to create and save trips/);
  assert.match(html, /data-tr="sign-in"/);
  assert.match(html, /Sign in with Google/);
  assert.ok(!html.includes('data-tr="sign-out"') && !html.includes('Sheets'));
  assert.equal(r.phoneTripListHtml(view({ phase: 'signed-out' })), '');
});

test('the Google button stays hidden until the Google scripts are ready, and says Reconnect for a remembered session', () => {
  assert.match(r.phoneAccountHtml(view({ phase: 'signed-out', ready: false })), /data-tr="sign-in" hidden>/);
  assert.match(r.phoneAccountHtml(view({ phase: 'reconnect', email: 'a@b.c' })), /Reconnect · a@b\.c/);
});

test('trip list: a heading per year, the open trip highlighted with the only menu, names escaped, dates when known', () => {
  const html = r.phoneTripListHtml(view());
  assert.deepEqual([...html.matchAll(/<h3 class="tr-year">([^<]*)<\/h3>/g)].map(x => x[1]), ['2026', '2027', 'Other']);
  assert.equal((html.match(/class="tr-trip is-open"/g) || []).length, 1);
  assert.equal((html.match(/data-tr="trip-menu"/g) || []).length, 1);
  assert.match(html, /aria-current="true"><small class="tr-when"><\/small><b>Jan<\/b>/);
  assert.ok(html.includes('Dec &lt;b&gt;'));
  assert.ok(html.includes('<small class="tr-when">Mar 14–18</small><b>Spring</b>'));
  assert.match(html, /data-name="Misc"><b>Misc<\/b>/); // no date column under Other
  assert.match(html, /data-tr="rename"[^>]*>Rename<.*data-tr="delete"[^>]*>Delete trip</);
});

test('an empty trip list says so', () => {
  assert.match(r.phoneTripListHtml(view({ groups: { years: [], undated: [] } })), /No trips yet/);
});

test('desktop switcher: grouped by year, the open trip checked, New trip, Rename and Delete only with an open trip', () => {
  const html = r.deskTripMenuHtml(view());
  assert.match(html, /<p class="dk-menu-h dk-year">2026<\/p>/);
  assert.ok(html.includes('<small class="dk-when">Mar 14–18</small><span class="dk-name">Spring</span>'));
  assert.match(html, /data-name="Misc"><span class="dk-name">Misc<\/span>/); // no date column under Other
  assert.equal((html.match(/aria-checked="true"/g) || []).length, 1);
  assert.match(html, /data-tr="new-trip"/);
  assert.match(html, /data-tr="rename"/);
  assert.match(html, /data-tr="delete"/);
  const none = r.deskTripMenuHtml(view({ current: '' }));
  assert.ok(!none.includes('data-tr="rename"') && !none.includes('data-tr="delete"'));
});

test('desktop save pill: Saved, a Save button when unsaved, Saving, nothing when signed out', () => {
  assert.match(r.deskSaveHtml('saved'), /Saved/);
  assert.match(r.deskSaveHtml('unsaved'), /<button[^>]*data-tr="save"[^>]*>Unsaved · Save/);
  assert.match(r.deskSaveHtml('saving'), /Saving…/);
  assert.equal(r.deskSaveHtml('none'), '');
});

test('phone Save bar: trip name (escaped) and a Save button; while saving the button is disabled', () => {
  const idle = r.saveBarHtml('unsaved', 'A & B');
  assert.match(idle, /A &amp; B/);
  assert.match(idle, /Unsaved changes/);
  assert.match(idle, /<button type="button" class="psb-btn" data-tr="save">Save</);
  const busy = r.saveBarHtml('saving', 'A');
  assert.match(busy, /data-tr="save" disabled>Saving…/);
});

test('account view: name, first name and photo from Google; the remembered email until it arrives; initials from the name', () => {
  const info = { email: 'a@b.c', name: 'Test User', given_name: 'Test', picture: 'https://lh3.googleusercontent.com/x' };
  assert.deepEqual(m.tripAccountView(info, ''), { email: 'a@b.c', name: 'Test User', firstName: 'Test', picture: info.picture, initials: 'TU' });
  assert.deepEqual(m.tripAccountView(null, 'joel.clark@example.com'), { email: 'joel.clark@example.com', name: '', firstName: '', picture: '', initials: 'JC' });
  assert.equal(m.tripAccountView({ name: 'Cher' }, '').initials, 'CH'); // no email scope: the name still gives the avatar
  assert.equal(m.tripAccountView({ name: 'Cher' }, '').firstName, 'Cher');
  assert.equal(m.tripAccountView({ name: 'A B', picture: 'javascript:alert(1)' }, '').picture, '');
  assert.equal(m.tripAccountView(undefined, '').initials, '?');
});

test('the avatar shows the photo over the initials, and the phone card shows name and email', () => {
  const v = m.tripAccountView({ email: 'a@b.c', name: 'Test User', picture: 'https://x.test/p.png' }, '');
  assert.match(r.trAvatarInner(v), /^TU<img class="tr-av-img" src="https:\/\/x.test\/p.png" alt=""/);
  assert.equal(r.trAvatarInner(m.tripAccountView({ email: 'ab@b.c' }, '')), 'AB'); // no photo: initials only
  const card = r.phoneAccountHtml({ ...view(), ...v });
  assert.match(card, /<img class="tr-av-img"/);
  assert.match(card, /<b>Test User<\/b><small>a@b\.c<\/small>/);
});
