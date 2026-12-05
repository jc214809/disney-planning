// Who's going assertions shared by the phone Budget tab (`pb:edit-guests`, scripts/screenshot-phone-budget.js) and the desktop budget editor
// (`db:edit-guests`, scripts/screenshot-desktop-budget.js). Dev-only. Both run the same flow over the same trip (PB_TRIP: 2 adults, flights $420
// a seat, tickets $150 a day, Mears round trip, a Multi Pass and two Single Pass riders on Dec 22), with the editor already open on Who's going:
//   + Under 3     -> 3 travelers: flights x3, tickets and Mears unchanged (under 3 are free), riders cap unchanged
//   + Ages 3-9    -> 4 travelers: tickets x3 paying guests, Mears $90, riders cap 3, Seats and the summary card say 4
//   - Ages 10+    -> 3 travelers: tickets x2, Mears $58
//   down to one   -> 1 adult: every minus is disabled (a trip needs one guest aged 10+), state and saved `mears` ages mirror the guests
// Every step checks getAppState() (guests + travelers + mears ages), the cost bar cells, the editor's own rows and the summary card.

const { report } = require('./phone-common');

const num = value => Number(String(value).replace(/[^0-9.]/g, ''));
const all = (...conditions) => conditions.every(Boolean);

// Everything compared after a step: saved state, cost bar cells, the paying-guest cap, the editor's counts and the summary card.
const read = page => page.evaluate(() => {
  const app = getAppState();
  const cell = id => document.getElementById(id).textContent;
  const root = document.querySelector('.desk-budget:not([hidden])') || document.querySelector('.phone-budget');
  const rows = [...root.querySelectorAll('[data-screen="guests"] .pb-rr')].filter(r => r.querySelector('.pb-step'));
  return {
    guests: `${app.guests.ages10plus}/${app.guests.ages3to9}/${app.guests.under3}`, travelers: app.travelers, mears: `${app.mears.ages10plus}/${app.mears.ages3to9}/${app.mears.under3}`,
    transport: app.transport, flights: cell('cs-flights-val'), tickets: cell('cs-tickets-val'), total: cell('cs-total-val'), cap: payingGuests(budget),
    counts: rows.map(r => r.querySelector('output').textContent).join('/'), disabled: rows.map(r => [...r.querySelectorAll('button')].map(b => b.disabled ? 1 : 0).join('')).join(','),
    used: Object.fromEntries([...root.querySelectorAll('.pb-use')].map(r => [r.querySelector('span').textContent, r.querySelector('b').textContent])),
    summary: document.querySelector('.phone-summary').textContent, version: app.stateVersion,
  };
});

const step = (page, field, dir) => page.click(`[data-screen="guests"] [data-act="guest-step"][data-field="${field}"][data-dir="${dir}"]`);

async function guestsEdit(page) {
  const s = { start: await read(page) };
  await step(page, 'under3', 1);
  s.baby = await read(page);
  await step(page, 'ages3to9', 1);
  s.kid = await read(page);
  await step(page, 'ages10plus', -1);
  s.oneAdult = await read(page);
  await step(page, 'ages3to9', -1);
  await step(page, 'under3', -1);
  s.alone = await read(page);
  return s;
}

function guestsReport(label, s) {
  const { start, baby, kid, oneAdult, alone } = s;
  report(`${label}: Who's going edits reach state, the totals, Seats, Mears and the riders cap`, [
    ['start: 2 adults, travelers 2, cap 2, steppers show 2/0/0', all(start.guests === '2/0/0', start.travelers === 2, start.cap === 2, start.counts === '2/0/0')],
    ['+ under 3: travelers 3, flights x3 ($1,260), tickets and Mears unchanged, cap 2', all(baby.guests === '2/0/1', baby.travelers === 3, num(baby.flights) === 1260, baby.tickets === start.tickets, baby.transport === 64, baby.cap === 2)],
    ['+ ages 3-9: travelers 4, tickets x3 paying ($2,250), Mears $90, cap 3, summary says 4 guests', all(kid.guests === '2/1/1', kid.travelers === 4, num(kid.tickets) === 2250, kid.transport === 90, kid.cap === 3, /4 guests/.test(kid.summary))],
    ['the saved Mears ages mirror the guests', all(start.mears === '2/0/0', baby.mears === '2/0/1', kid.mears === '2/1/1', oneAdult.mears === '1/1/1')],
    ['the editor lists the new numbers (seats, riders, Mears, per-person divisor)', all(kid.used.Flights === '× 4 seats', kid.used['Lightning Lane'] === '3 riders', kid.used['Mears Connect'] === '$45 / way', kid.used['Per-person total'] === '÷ 4', /1 child/.test(kid.used['Dining defaults']))],
    ['one adult can go: 1/1/1, travelers 3, tickets x2 ($1,500), Mears $58', all(oneAdult.guests === '1/1/1', oneAdult.travelers === 3, num(oneAdult.tickets) === 1500, oneAdult.transport === 58)],
    ['the last adult cannot be removed: 1/0/0, every minus disabled, plus stays enabled, cap 1', all(alone.guests === '1/0/0', alone.travelers === 1, alone.disabled === '10,10,10', alone.cap === 1, alone.version === 4)],
    ['the 10+ minus is disabled as soon as it is the only adult (1/1/1)', oneAdult.disabled.split(',')[0] === '10'],
  ]);
}

module.exports = { guestsEdit, guestsReport };
