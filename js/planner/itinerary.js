/**
 * The Itinerary's DOM side: the phone Itinerary tab (`.phone-itin`) and the desktop view (`.dk-itin`, picked with the "Day by day |
 * Itinerary" switch above the week strip). Model: itinerary-model.js; HTML and Copy text: itinerary-render.js. See docs/dev/redesign.md "Itinerary".
 * It renders only while shown: renderPhoneAgenda (every schedule load and loading state) and recalcTotals (every budget edit) call
 * renderItinerary, so dining, hotels, flights and extras edited elsewhere are current when the view is opened again.
 * Loaded before phone.js (whose first render calls renderItinerary); it reads phone.js's names (agendaDays, phoneMode, setPhoneTab) only when called.
 */

let itinDeskView = 'days'; // the desktop's view: 'days' (week strip + day detail) or 'itinerary'

const itinEl = selector => document.querySelector(selector);

function itinContext() {
  return {
    dining: budget.dining, restaurantFor: id => diningData.find(d => d.id === id) || null, hotels: budget.hotels, extras: budget.extras,
    arriveAt: budget.arriveAt, departAt: budget.departAt, transportItems: budget.transportItems, travelers: payingGuests(budget), llTimes, today: localDate(new Date()),
  };
}

function itinRange() {
  return formatTripRange(document.getElementById('start-date').value, document.getElementById('end-date').value);
}

// The model for the loaded trip, or null when there are no days to show.
function itinModel() {
  if (!lastPlannerData) return null;
  const { days } = agendaDays(lastPlannerData); // phone.js
  return days.length ? buildItinerary(days, lastPlannerData, itinContext()) : null;
}

// What the view shows: loading, a failed load, no trip yet, no schedule, or the days. phone: the "Go to Trips" button (the desktop has no Trips tab).
function itinBodyHtml(phone) {
  if (phoneLoad.status === 'loading') return itineraryNoteHtml('Loading your itinerary…');
  if (phoneLoad.status === 'error' && !lastPlannerData) return itineraryNoteHtml("Couldn't load your trip's park hours.", { act: 'retry-load', text: 'Try again' });
  if (!lastPlannerData) return itineraryNoteHtml('Open a trip to see its itinerary.', phone ? { act: 'itin-trips', text: 'Go to Trips' } : null);
  const model = itinModel();
  if (!model) return itineraryNoteHtml('There is no park schedule for these dates yet.');
  return itineraryHtml(model, { range: itinRange() });
}

function paintItinerary(el, phone) {
  if (phoneLoad.status === 'loading') el.setAttribute('aria-busy', 'true');
  else el.removeAttribute('aria-busy');
  el.innerHTML = itinBodyHtml(phone);
}

// Re-renders whichever itinerary is on screen (none: nothing to do; opening it renders it).
function renderItinerary() {
  const phone = phoneMode(); // phone.js
  const phoneBox = itinEl('.phone-itin');
  const deskBox = itinEl('.dk-itin');
  if (phone && phoneBox && document.body.dataset.phoneTab === 'itinerary') paintItinerary(phoneBox, true);
  if (!phone && deskBox && itinDeskView === 'itinerary') paintItinerary(deskBox, false);
}

// Opening the view during the trip: scroll today's card to the top (before or after the trip the view stays at the top).
function revealItineraryToday() {
  const box = itinEl(phoneMode() ? '.phone-itin' : '.dk-itin');
  box?.querySelector('.it-day.is-today')?.scrollIntoView({ block: 'start' });
}

// The desktop switch: show the week strip + day detail, or the itinerary in their place.
function setDeskView(view) {
  itinDeskView = view === 'itinerary' ? 'itinerary' : 'days';
  document.body.dataset.deskView = itinDeskView;
  for (const btn of document.querySelectorAll('.dk-viewsw [data-view]')) btn.setAttribute('aria-pressed', String(btn.dataset.view === itinDeskView));
  renderItinerary();
  if (itinDeskView === 'itinerary') revealItineraryToday();
}

// Copy text: the whole itinerary as plain text on the clipboard; the status line says whether it worked.
async function copyItinerary(root) {
  const model = itinModel();
  const status = root.querySelector('.it-status');
  if (!model || !status) return;
  const name = document.getElementById('trip-name-text')?.textContent.trim() || '';
  try {
    await navigator.clipboard.writeText(itineraryText(model, { name, range: itinRange() }));
    status.textContent = 'Copied';
  } catch (err) {
    console.warn('itinerary: copy failed', err);
    status.textContent = "Couldn't copy: the browser blocked it.";
  }
}

const ITIN_CLICKS = {
  'copy-itin': (btn, root) => copyItinerary(root),
  'itin-plan': () => (phoneMode() ? setPhoneTab('plan') : setDeskView('days')),
  'itin-trips': () => setPhoneTab('trips'),
  'll-time': btn => openLlTime(btn), // ll-times.js
  'retry-load': () => load(), // calendar.js
  'desk-view': btn => setDeskView(btn.dataset.view),
};

function onItinClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.disabled || !ITIN_CLICKS[btn.dataset.act]) return;
  ITIN_CLICKS[btn.dataset.act](btn, e.currentTarget);
}

function wireItinerary() {
  itinEl('.phone-itin')?.addEventListener('click', onItinClick);
  itinEl('.dk-itin')?.addEventListener('click', onItinClick);
  itinEl('.dk-viewsw')?.addEventListener('click', onItinClick);
  document.body.dataset.deskView = itinDeskView;
}

wireItinerary();
