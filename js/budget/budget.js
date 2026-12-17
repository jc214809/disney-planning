// ── Hotel helpers ─────────────────────────────────────────────────────────────
// (nightsBetween, overlappingHotelIds, hotelEffectiveRate and the other cost arithmetic live in budget-costs.js)
// The Resort picker. `custom` (the phone and desktop Hotels editor only) adds "Other hotel…" at the bottom, selected for a typed-in hotel;
// its value is 'other' (the listed options' values are their tiers, and the handlers read the option text).
const OTHER_HOTEL_OPTION = 'Other hotel…';

function resortSelectHtml(selectedName, custom) {
  const groups = RESORT_GROUPS.map(g => {
    const opts = g.options.map(o => {
      const sel = !custom && o.name === selectedName ? ' selected' : '';
      return `<option value="${o.tier}"${sel}>${o.name}</option>`;
    }).join('');
    return g.label ? `<optgroup label="${g.label}">${opts}</optgroup>` : opts;
  }).join('');
  return custom === undefined ? groups : `${groups}<option value="other"${custom ? ' selected' : ''}>${OTHER_HOTEL_OPTION}</option>`;
}

function renderHotels() {
  const list = document.getElementById('budget-hotels-list');
  if (!list) return;
  const tripStart = document.getElementById('start-date').value;
  const tripEnd   = document.getElementById('end-date').value;
  const overlaps  = overlappingHotelIds(budget.hotels);
  if (!budget.hotels.length) { list.innerHTML = ''; return; }
  list.innerHTML = budget.hotels.map(h => {
    const rateMode    = h.rateMode || 'night';
    const isOverlap   = overlaps.has(h.id);
    return `
      <div class="hotel-row${isOverlap ? ' overlap-error' : ''}" data-hotel-id="${h.id}">
        <button class="hotel-remove-btn" data-hotel-id="${h.id}" title="Remove hotel">✕</button>
        <div class="hotel-row-fields">
          <div class="hotel-field hotel-field-resort">
            <label class="hotel-field-label">Resort</label>
            <select class="hotel-resort-select" data-hotel-id="${h.id}">
              ${resortSelectHtml(h.resort || '')}
            </select>
          </div>
          <div class="hotel-field">
            <label class="hotel-field-label">Check-in</label>
            <input class="hotel-checkin" type="date" value="${h.checkIn}" min="${tripStart}" max="${tripEnd}">
          </div>
          <div class="hotel-field">
            <label class="hotel-field-label">Check-out</label>
            <input class="hotel-checkout" type="date" value="${h.checkOut}" min="${tripStart}" max="${tripEnd}">
          </div>
          <div class="hotel-field">
            <div class="budget-field-header">
              <label class="hotel-field-label">Rate</label>
              <div class="mode-toggle hotel-rate-mode" data-hotel-id="${h.id}">
                <button class="mode-toggle-btn${rateMode === 'night' ? ' active' : ''}" data-mode="night">/ Night</button>
                <button class="mode-toggle-btn${rateMode === 'total' ? ' active' : ''}" data-mode="total">Total</button>
              </div>
            </div>
            <div class="budget-dollar-wrap"><span>$</span><input class="hotel-rate-input" type="number" min="0" step="1" placeholder="0" value="${h.rateValue || ''}"></div>
          </div>
          ${isOverlap ? `<span class="hotel-nights-note overlap-note">⚠ Overlaps another hotel</span>` : ''}
        </div>
      </div>`;
  }).join('');
}

function updateHotelNoteInPlace(hotel, rowEl) {
  const noteEl = rowEl.querySelector('.hotel-nights-note');
  if (!noteEl) return;
  const overlaps  = overlappingHotelIds(budget.hotels);
  const isOverlap = overlaps.has(hotel.id);
  noteEl.textContent = isOverlap ? '⚠ Overlaps another hotel' : '';
  noteEl.classList.toggle('overlap-note', isOverlap);
}

function addHotel() {
  budget.hotels.push({ id: nextHotelId++, resort: '', custom: false, earlyEntry: false, checkIn: '', checkOut: '', ratePerNight: 0, rateMode: 'night', rateValue: 0 });
  renderHotels();
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

function removeHotel(id) {
  budget.hotels = budget.hotels.filter(h => h.id !== id);
  updateResortTier();
  renderHotels();
  if (lastPlannerData) renderPlanner(lastPlannerData);
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

// ── Dining helpers ────────────────────────────────────────────────────────────
function diningNameField(res, restaurant) {
  const charBadge  = restaurant?.characters
    ? `<span class="dining-badge dining-badge-char" title="Character dining">🎭</span>`
    : '';
  const resBadge   = restaurant?.reservations
    ? `<span class="dining-badge dining-badge-adr" title="Reservations recommended">ADR</span>`
    : '';
  const menuLink   = restaurant?.menuUrl
    ? `<a class="dining-menu-link" href="${restaurant.menuUrl}" target="_blank" rel="noopener" title="View menu">↗</a>`
    : '';
  const options = filteredDiningData(res.restaurantId).map(d =>
    `<option value="${d.id}" ${d.id === res.restaurantId ? 'selected' : ''}>${d.name} — ${d.location}</option>`
  ).join('');
  return `<div class="dining-field dining-field-name">
            <label class="dining-field-label">Restaurant ${charBadge}${resBadge}${menuLink}</label>
            <select class="dining-name-select">
              <option value="">— Select restaurant —</option>
              ${options}
            </select>
          </div>`;
}

function diningDateField(res, tripStart, tripEnd) {
  const diningDateValue = toDateTimeInputValue(res.date || '', '18:00');
  return `<div class="dining-field dining-field-date">
            <label class="dining-field-label">Date &amp; Time</label>
            <input class="dining-date-input" type="datetime-local" value="${diningDateValue}"
              min="${toDateTimeInputValue(tripStart, '00:00')}" max="${toDateTimeInputValue(tripEnd, '23:59')}">
          </div>`;
}

function diningMealField(res) {
  return `<div class="dining-field dining-field-meal">
            <label class="dining-field-label">Meal</label>
            <select class="dining-meal-select">
              <option value="Breakfast" ${res.meal === 'Breakfast' ? 'selected' : ''}>Breakfast</option>
              <option value="Lunch"     ${res.meal === 'Lunch'     ? 'selected' : ''}>Lunch</option>
              <option value="Dinner"    ${res.meal === 'Dinner'    ? 'selected' : ''}>Dinner</option>
            </select>
          </div>`;
}

function diningPartyFields(adults, children) {
  return `<div class="dining-field dining-field-adults">
            <label class="dining-field-label">Adults</label>
            <input class="dining-adults-input" type="number" min="0" max="20" step="1"
              value="${adults}" placeholder="${budget.guests.ages10plus}">
          </div>
          <div class="dining-field dining-field-children">
            <label class="dining-field-label">Children</label>
            <input class="dining-children-input" type="number" min="0" max="20" step="1"
              value="${children}" placeholder="0">
          </div>`;
}

function diningCostFields(res, autoPrice, children) {
  return `<div class="dining-field dining-field-cost">
            <label class="dining-field-label">Adult $</label>
            <div class="budget-dollar-wrap">
              <span>$</span>
              <input class="dining-cost-input" type="number" min="0" step="1"
                value="${res.costPerPerson || autoPrice.adult || ''}"
                placeholder="${autoPrice.adult || 0}">
            </div>
          </div>
          <div class="dining-field dining-field-child-cost">
            <label class="dining-field-label">Child $</label>
            <div class="budget-dollar-wrap">
              <span>$</span>
              <input class="dining-child-cost-input" type="number" min="0" step="1"
                value="${res.childCostPerPerson || (children ? autoPrice.child : '') || ''}"
                placeholder="${autoPrice.child || 0}">
            </div>
          </div>`;
}

function diningRowHtml(res, tripStart, tripEnd) {
  const restaurant = diningData.find(d => d.id === res.restaurantId) || null;
  const subtotal   = diningSubtotal(res);
  const noteText   = restaurant?.notes || '';
  const autoPrice  = diningMealPrice(restaurant, res.meal);
  const adults     = res.adults ?? res.partySize ?? budget.travelers;
  const children   = res.children || 0;

  return `
      <div class="dining-row" data-dining-id="${res.id}">
        ${noteText ? `<div class="dining-note">${noteText}</div>` : ''}
        <div class="dining-row-fields">
          ${diningNameField(res, restaurant)}
          ${diningDateField(res, tripStart, tripEnd)}
          ${diningMealField(res)}
          ${diningPartyFields(adults, children)}
          ${diningCostFields(res, autoPrice, children)}
          <div class="dining-field dining-field-subtotal">
            <label class="dining-field-label">Total</label>
            <span class="dining-subtotal">${subtotal > 0 ? fmtMoney(subtotal) : '—'}</span>
          </div>
          <button class="hotel-remove-btn dining-remove-btn" data-dining-id="${res.id}" title="Remove">✕</button>
        </div>
      </div>`;
}

function renderDining() {
  const list = document.getElementById('budget-dining-list');
  if (!list) return;
  if (!budget.dining.length) { list.innerHTML = ''; return; }

  const tripStart = document.getElementById('start-date').value;
  const tripEnd   = document.getElementById('end-date').value;

  list.innerHTML = budget.dining.map(res => diningRowHtml(res, tripStart, tripEnd)).join('');
}

// A blank reservation (dinner for the whole party); the caller adds it to budget.dining.
function newDiningReservation(date) {
  return {
    id: nextDiningId++,
    restaurantId: null,
    _nameInput: '',
    date,
    meal: 'Dinner',
    adults: budget.guests.ages10plus,
    children: budget.guests.ages3to9,
    costPerPerson: 0,
    childCostPerPerson: 0,
  };
}

function addDining() {
  budget.dining.push(newDiningReservation(toDateTimeInputValue(document.getElementById('start-date').value || '', '18:00')));
  renderDining();
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

function removeDining(id) {
  budget.dining = budget.dining.filter(r => r.id !== id);
  renderDining();
  recalcTotals();
  if (typeof markDirty === 'function') markDirty();
}

// ── Budget date calculations ──────────────────────────────────────────────────
// Trip days that are park days (the ones tickets are charged for); 0 without dates.
function getParkDays() {
  return parkDayCount(document.getElementById('start-date').value, document.getElementById('end-date').value, budget.skippedParkDays);
}

// ── recalcTotals ──────────────────────────────────────────────────────────────
// The arithmetic is computeCosts (budget-costs.js); this writes each line into the cost bar.
function setCostText(id, amount) {
  document.getElementById(id).textContent = fmtMoney(amount);
}

function renderTicketsCost(annualPass, amount) {
  const el = document.getElementById('cs-tickets-val');
  if (annualPass) el.innerHTML = '<img src="icons/annual-pass.png" class="cs-ap-logo" alt="Annual Pass">';
  else el.textContent = fmtMoney(amount);
}

function renderTicketNote(travelers, days) {
  const el = document.getElementById('b-ticket-days');
  if (!el) return;
  el.textContent = days > 0
    ? `× ${travelers} traveler${travelers !== 1 ? 's' : ''} × ${days} park day${days !== 1 ? 's' : ''}`
    : '';
}

function renderCostBar(costs) {
  // The dining and cruise lines may be absent from the page; the rest always exist.
  if (document.getElementById('cs-dining-val')) setCostText('cs-dining-val', costs.dining);
  if (document.getElementById('cs-cruise-val')) setCostText('cs-cruise-val', costs.cruise);
  if (document.getElementById('cs-extras-val')) setCostText('cs-extras-val', costs.extras);
  setCostText('cs-hotel-val',     costs.hotels);
  setCostText('cs-flights-val',   costs.flights);
  setCostText('cs-transport-val', costs.transport);
  renderTicketsCost(budget.annualPass, costs.tickets);
  setCostText('cs-llsp-val',      costs.llsp);
  setCostText('cs-llmp-val',      costs.llmp);
  const premierWrap = document.getElementById('cs-llpp-wrap');
  if (premierWrap) premierWrap.hidden = !showPremierPass;
  if (document.getElementById('cs-llpp-val')) setCostText('cs-llpp-val', costs.llpp);
  setCostText('cs-total-val',     costs.total);
  setCostText('cs-perperson-val', costs.perPerson);
}

function recalcTotals() {
  const days  = getParkDays();
  const costs = computeCosts(budget, days, { riders: llspRiders, included: llmpIncluded, plannerData: lastPlannerData, premier: llppIncluded, showPremier: showPremierPass, restaurants: diningData });
  renderCostBar(costs);
  renderTicketNote(payingGuests(budget), days);
  renderPhoneSummary(costs);
  renderPhoneBudget(costs);
  renderDeskBudget(costs);
  renderItinerary(); // itinerary.js: dining, hotels, flights and extras show there
}
