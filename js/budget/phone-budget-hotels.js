/**
 * The Hotels screen's DOM side, shared by the phone tab and the desktop editor (phone-budget.js runs both): which stays are open as a form
 * and which show as a saved card. Nothing here is saved with the trip.
 */

// Stays open as a form. Held by object, so a loaded or switched trip (new objects) starts with every finished stay as a card.
const pbStaysOpen = new WeakSet();

// An unfinished stay is a form, and stays one until Done: filling its last field doesn't swap it for a card mid-edit.
function pbStayView(h) {
  const complete = pbStayComplete(h);
  if (!complete) pbStaysOpen.add(h);
  return { complete, card: pbStaysOpen.has(h) ? null : pbStayCard(h) };
}

function pbHotelsScreen() {
  const [start, end] = pbTripDates();
  const overlaps = overlappingHotelIds(budget.hotels);
  const hotels = budget.hotels.map(h => ({
    id: h.id, checkIn: h.checkIn, checkOut: h.checkOut, min: start, max: end, rateMode: h.rateMode || 'night', rateValue: h.rateValue,
    overlap: overlaps.has(h.id), tier: hotelTier(h, resortTier), custom: Boolean(h.custom), name: h.custom ? h.resort || '' : '',
    earlyEntry: Boolean(h.earlyEntry), resortOptionsHtml: resortSelectHtml(h.resort || '', Boolean(h.custom)), ...pbStayView(h),
  }));
  return pbHotelsHtml({ head: pbHead('hotels'), coverage: pbNightCoverage(start, end, budget.hotels), hotels });
}

function pbHotelAdd() {
  addHotel();
  pbRender(`[data-field="resort"][data-id="${budget.hotels[budget.hotels.length - 1].id}"]`);
}

function pbHotelEdit(btn) {
  const hotel = pbHotel(btn);
  if (!hotel) return;
  pbStaysOpen.add(hotel);
  pbRender(`[data-field="resort"][data-id="${hotel.id}"]`);
}

function pbHotelDone(btn) {
  const hotel = pbHotel(btn);
  if (!hotel || !pbStayComplete(hotel)) return;
  pbStaysOpen.delete(hotel);
  pbRender(`[data-act="hotel-edit"][data-id="${hotel.id}"]`);
}
