// ── Hotel helpers ─────────────────────────────────────────────────────────────
function nightsBetween(checkIn, checkOut) {
  if (!checkIn || !checkOut) return 0;
  const a = new Date(checkIn  + 'T12:00:00');
  const b = new Date(checkOut + 'T12:00:00');
  const n = Math.round((b - a) / 86400000);
  return n > 0 ? n : 0;
}

function overlappingHotelIds(hotels) {
  const overlaps = new Set();
  for (let i = 0; i < hotels.length; i++) {
    for (let j = i + 1; j < hotels.length; j++) {
      const a = hotels[i], b = hotels[j];
      if (!a.checkIn || !a.checkOut || !b.checkIn || !b.checkOut) continue;
      if (a.checkIn < b.checkOut && b.checkIn < a.checkOut) {
        overlaps.add(a.id);
        overlaps.add(b.id);
      }
    }
  }
  return overlaps;
}

function resortSelectHtml(selectedName) {
  return RESORT_GROUPS.map(g => {
    const opts = g.options.map(o => {
      const sel = o.name === selectedName ? ' selected' : '';
      return `<option value="${o.tier}"${sel}>${o.name}</option>`;
    }).join('');
    return g.label ? `<optgroup label="${g.label}">${opts}</optgroup>` : opts;
  }).join('');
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

function hotelEffectiveRate(h) {
  // Always returns rate per night regardless of rateMode
  if (h.rateMode === 'total') {
    const nights = nightsBetween(h.checkIn, h.checkOut);
    return nights > 0 ? (h.rateValue || 0) / nights : 0;
  }
  return h.rateValue || 0;
}

function addHotel() {
  budget.hotels.push({ id: nextHotelId++, resort: '', checkIn: '', checkOut: '', ratePerNight: 0, rateMode: 'night', rateValue: 0 });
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
const PRICE_RANGE_MIDPOINT = { '$': 12, '$$': 25, '$$$': 48, '$$$$': 80 };

// Returns { adult, child } estimated per-person prices for a restaurant + meal.
// eslint-disable-next-line complexity
function diningMealPrice(restaurant, meal) {
  const fallback = restaurant ? (PRICE_RANGE_MIDPOINT[restaurant.priceRange] || 0) : 0;
  const pricing  = restaurant?.pricing;
  if (pricing?.mode === 'flatRate' && meal) {
    const mealPrice = pricing.meals?.[meal.toLowerCase()];
    if (mealPrice) return { adult: mealPrice.adult ?? fallback, child: mealPrice.child ?? fallback };
  }
  return { adult: fallback, child: fallback };
}

function diningSubtotal(res) {
  const adults   = res.adults ?? res.partySize ?? 1;
  const children = res.children || 0;
  return (res.costPerPerson || 0) * adults + (res.childCostPerPerson || 0) * children;
}

function renderDining() {
  const list = document.getElementById('budget-dining-list');
  if (!list) return;
  if (!budget.dining.length) { list.innerHTML = ''; return; }

  const tripStart = document.getElementById('start-date').value;
  const tripEnd   = document.getElementById('end-date').value;

  // eslint-disable-next-line complexity
  list.innerHTML = budget.dining.map(res => {
    const restaurant = diningData.find(d => d.id === res.restaurantId) || null;
    const subtotal   = diningSubtotal(res);
    const diningDateValue = toDateTimeInputValue(res.date || '', '18:00');
    const charBadge  = restaurant?.characters
      ? `<span class="dining-badge dining-badge-char" title="Character dining">🎭</span>`
      : '';
    const resBadge   = restaurant?.reservations
      ? `<span class="dining-badge dining-badge-adr" title="Reservations recommended">ADR</span>`
      : '';
    const menuLink   = restaurant?.menuUrl
      ? `<a class="dining-menu-link" href="${restaurant.menuUrl}" target="_blank" rel="noopener" title="View menu">↗</a>`
      : '';
    const noteText   = restaurant?.notes || '';
    const autoPrice  = diningMealPrice(restaurant, res.meal);
    const adults     = res.adults ?? res.partySize ?? budget.travelers;
    const children   = res.children || 0;

    const options = filteredDiningData().map(d =>
      `<option value="${d.id}" ${d.id === res.restaurantId ? 'selected' : ''}>${d.name} — ${d.location}</option>`
    ).join('');

    return `
      <div class="dining-row" data-dining-id="${res.id}">
        ${noteText ? `<div class="dining-note">${noteText}</div>` : ''}
        <div class="dining-row-fields">
          <div class="dining-field dining-field-name">
            <label class="dining-field-label">Restaurant ${charBadge}${resBadge}${menuLink}</label>
            <select class="dining-name-select">
              <option value="">— Select restaurant —</option>
              ${options}
            </select>
          </div>
          <div class="dining-field dining-field-date">
            <label class="dining-field-label">Date &amp; Time</label>
            <input class="dining-date-input" type="datetime-local" value="${diningDateValue}"
              min="${toDateTimeInputValue(tripStart, '00:00')}" max="${toDateTimeInputValue(tripEnd, '23:59')}">
          </div>
          <div class="dining-field dining-field-meal">
            <label class="dining-field-label">Meal</label>
            <select class="dining-meal-select">
              <option value="Breakfast" ${res.meal === 'Breakfast' ? 'selected' : ''}>Breakfast</option>
              <option value="Lunch"     ${res.meal === 'Lunch'     ? 'selected' : ''}>Lunch</option>
              <option value="Dinner"    ${res.meal === 'Dinner'    ? 'selected' : ''}>Dinner</option>
            </select>
          </div>
          <div class="dining-field dining-field-adults">
            <label class="dining-field-label">Adults</label>
            <input class="dining-adults-input" type="number" min="0" max="20" step="1"
              value="${adults}" placeholder="${budget.travelers}">
          </div>
          <div class="dining-field dining-field-children">
            <label class="dining-field-label">Children</label>
            <input class="dining-children-input" type="number" min="0" max="20" step="1"
              value="${children}" placeholder="0">
          </div>
          <div class="dining-field dining-field-cost">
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
          </div>
          <div class="dining-field dining-field-subtotal">
            <label class="dining-field-label">Total</label>
            <span class="dining-subtotal">${subtotal > 0 ? fmtMoney(subtotal) : '—'}</span>
          </div>
          <button class="hotel-remove-btn dining-remove-btn" data-dining-id="${res.id}" title="Remove">✕</button>
        </div>
      </div>`;
  }).join('');
}

function addDining() {
  budget.dining.push({
    id: nextDiningId++,
    restaurantId: null,
    _nameInput: '',
    date: toDateTimeInputValue(document.getElementById('start-date').value || '', '18:00'),
    meal: 'Dinner',
    adults: budget.travelers,
    children: 0,
    costPerPerson: 0,
    childCostPerPerson: 0,
  });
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
function getTripDays() {
  const start = document.getElementById('start-date').value;
  const end   = document.getElementById('end-date').value;
  if (!start || !end) return 0;
  const s = new Date(start + 'T12:00:00');
  const e = new Date(end   + 'T12:00:00');
  const diff = Math.round((e - s) / 86400000);
  return diff >= 0 ? diff + 1 : 0;
}

// ── recalcTotals ──────────────────────────────────────────────────────────────
// eslint-disable-next-line complexity, max-statements
function recalcTotals() {
  const { travelers, hotels, flights, transport, ticketPerPersonPerDay, annualPass, cruise, dining } = budget;
  const days = getTripDays();

  const overlaps   = overlappingHotelIds(hotels);
  const hotelTotal = hotels.reduce((sum, h) => {
    if (overlaps.has(h.id)) return sum;
    return sum + nightsBetween(h.checkIn, h.checkOut) * hotelEffectiveRate(h);
  }, 0);

  const flightsTotal   = budget.flightsMode === 'total' ? flights : flights * travelers;
  const transportTotal = transport;
  const ticketsTotal   = annualPass ? 0 : ticketPerPersonPerDay * travelers * days;

  let llspTotal = 0;
  if (lastPlannerData) {
    for (const [key, riders] of llspRiders.entries()) {
      if (riders === 0) continue;
      const lastPipe = key.lastIndexOf('|');
      const rideName = key.slice(0, lastPipe);
      const date     = key.slice(lastPipe + 1);
      const dayData  = lastPlannerData[date];
      if (!dayData) continue;
      for (const parkData of Object.values(dayData)) {
        const ride = parkData.llsp.find(r => r.name === rideName);
        if (ride && ride.priceAmount) llspTotal += (ride.priceAmount / 100) * riders;
      }
    }
  }

  let llmpTotal = 0;
  if (lastPlannerData) {
    for (const [key, included] of llmpIncluded.entries()) {
      if (!included) continue;
      const lastPipe = key.lastIndexOf('|');
      const parkName = key.slice(0, lastPipe);
      const date     = key.slice(lastPipe + 1);
      const dayData  = lastPlannerData[date];
      if (!dayData) continue;
      const parkData = dayData[parkName];
      if (!parkData || !parkData.llmp.length) continue;
      const mp = parkData.llmp[0];
      if (mp && mp.priceAmount) llmpTotal += (mp.priceAmount / 100) * travelers;
    }
  }

  const cruiseTotal  = cruise.enabled ? (cruise.cabinCost || 0) + (cruise.portFees || 0) + (cruise.onboard || 0) : 0;
  const diningTotal  = dining.reduce((sum, r) => sum + diningSubtotal(r), 0);

  const diningValEl = document.getElementById('cs-dining-val');
  if (diningValEl) diningValEl.textContent = fmtMoney(diningTotal);

  const total     = hotelTotal + flightsTotal + transportTotal + ticketsTotal + llspTotal + llmpTotal + cruiseTotal + diningTotal;
  const perPerson = travelers > 0 ? total / travelers : 0;

  const cruiseValEl = document.getElementById('cs-cruise-val');
  if (cruiseValEl) cruiseValEl.textContent = fmtMoney(cruiseTotal);

  document.getElementById('cs-hotel-val').textContent     = fmtMoney(hotelTotal);
  document.getElementById('cs-flights-val').textContent   = fmtMoney(flightsTotal);
  document.getElementById('cs-transport-val').textContent = fmtMoney(transportTotal);

  const ticketsValEl = document.getElementById('cs-tickets-val');
  if (annualPass) {
    ticketsValEl.innerHTML = '<img src="icons/annual-pass.png" class="cs-ap-logo" alt="Annual Pass">';
  } else {
    ticketsValEl.textContent = fmtMoney(ticketsTotal);
  }

  document.getElementById('cs-llsp-val').textContent      = fmtMoney(llspTotal);
  document.getElementById('cs-llmp-val').textContent      = fmtMoney(llmpTotal);
  document.getElementById('cs-total-val').textContent     = fmtMoney(total);
  document.getElementById('cs-perperson-val').textContent = fmtMoney(perPerson);

  const ticketNote = document.getElementById('b-ticket-days');
  if (ticketNote) {
    ticketNote.textContent = days > 0
      ? `× ${travelers} traveler${travelers !== 1 ? 's' : ''} × ${days} day${days !== 1 ? 's' : ''}`
      : '';
  }
}
