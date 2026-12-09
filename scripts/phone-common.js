// Shared by the phone harness files (screenshot-phone.js, screenshot-phone-feedback.js): the trip fixture, the assertion reporter and the
// helper that loads the trip on the Plan tab.

const PHONE_TRIP = {
  startDate: '2026-12-22', endDate: '2026-12-26', travelers: 2, guests: { ages10plus: 2, ages3to9: 0, under3: 0 }, flights: 0, flightsMode: 'person', arriveAt: '', departAt: '', transport: 0, otherTransport: 0,
  annualPass: false, ticketPerPersonPerDay: 120, ticketChildPerDay: 0, skippedParkDays: [], activeParkFilters: ['Magic Kingdom', 'EPCOT', 'Hollywood Studios', 'Animal Kingdom'],
  hotels: [{ id: 1, resort: 'Yacht Club Resort', checkIn: '2026-12-22', checkOut: '2026-12-26', ratePerNight: 600, rateMode: 'night', rateValue: 600 }],
  mears: { enabled: false, under3: 0, ages3to9: 0, ages10plus: 2, ways: 2 },
  cruise: { enabled: false, ship: '', sailDate: '', nights: 0, cabinCost: 0, portFees: 0, onboard: 0 },
  dining: [], showPremierPass: false,
  llspRiders: [['Seven Dwarfs Mine Train|2026-12-22', 2]], llmpIncluded: [['Magic Kingdom|2026-12-22', true]], llppIncluded: [],
};

// Phone assertions: [label, condition] pairs; prints each failure and sets the exit code.
function report(name, checks) {
  const failed = checks.filter(([, ok]) => !ok).map(([label]) => label);
  if (failed.length) { console.error(`FAIL: ${name}: ${failed.join('; ')}`); process.exitCode = 1; } else console.log(`PASS: ${name}`);
}

async function loadPhoneTrip(page, applyTripFixture) {
  await page.evaluate(() => { document.getElementById('trip-name-text').textContent = 'Christmas Week'; });
  await applyTripFixture(page, PHONE_TRIP);
  await page.waitForSelector('.phone-agenda .ph-day');
}

// The add-a-meal filter row: every chip and the Filters button sit on one line (same offsetTop) and inside the row.
async function chipRowReport(page, label) {
  const r = await page.evaluate(() => {
    const row = document.querySelector('.pb-chips'), items = [...row.children];
    return { n: items.length, tops: new Set(items.map((el) => el.offsetTop)).size, hasFilters: Boolean(row.querySelector('.df-open')), fits: row.scrollWidth <= row.clientWidth + 1,
      widths: items.map((el) => Math.round(el.getBoundingClientRect().width)), row: Math.round(row.clientWidth) };
  });
  report(`add-a-meal filters (${label}) stay on one line`, [[`all ${r.n} chips + Filters share one offsetTop, no overflow (widths ${r.widths.join('/')} in ${r.row}px)`, r.n > 1 && r.hasFilters && r.tops === 1 && r.fits]]);
}

module.exports = { chipRowReport, PHONE_TRIP, report, loadPhoneTrip };
