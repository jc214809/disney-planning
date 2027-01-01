// Lint config. See docs/CODE-HEALTH-PLAN.md. The app is plain <script> tags sharing globals,
// so the cross-file names are declared below (not turned off), and the structural rules are a
// ratchet: existing offenders carry `// eslint-disable-next-line <rule>`, new code may not.
import js from '@eslint/js';
import globals from 'globals';

// Names one script defines at top level and another script (or the screenshot helper) uses.
const apiGlobals = {
  loadSpecialEvents: 'readonly', getEventsForDate: 'readonly', loadPlannerData: 'readonly', specialEventsReady: 'readonly', specialEventsFailed: 'readonly',
};
const appGlobals = {
  applyAppState: 'readonly', blankAppState: 'readonly', getAppState: 'readonly', resortSelectHtml: 'readonly',
  budget: 'readonly', addDining: 'readonly', diningData: 'readonly', renderDining: 'readonly',
  recalcTotals: 'readonly', diningMealPrice: 'readonly',
};
const plannerDataGlobals = { processParkSchedules: 'readonly' };
// Phone layout: agenda-model.js / phone-render.js are pure and phone.js is the DOM side (docs/dev/redesign.md).
const phoneGlobals = {
  renderPhoneAgenda: 'readonly', renderPhoneSummary: 'readonly', renderPhoneBudget: 'readonly', setPhoneLoading: 'readonly', setPhoneLoadResult: 'readonly', setPhoneLoadError: 'readonly',
};
// feedback-model.js (pure) names used by calendar.js's load().
const feedbackGlobals = { createScheduleCache: 'readonly', resolveSchedule: 'readonly', rangeKey: 'readonly', loadErrorCopy: 'readonly' };
// Desktop layout: desk-model.js / desk-render.js are pure; desk.js and desk-settings.js are the DOM side.
const deskGlobals = { renderDesktop: 'readonly', renderDeskBudget: 'readonly', renderItinerary: 'readonly' };
const sheetsGlobals = { markDirty: 'readonly', refreshSheetsTabName: 'readonly' };
const sheetsModelGlobals = {
  stateToRows: 'readonly', rowsToState: 'readonly', staleRowsRange: 'readonly', sheetRange: 'readonly',
  starterState: 'readonly', canSaveTo: 'readonly', savedAllEdits: 'readonly', stateFingerprint: 'readonly', sheetsErrorMessage: 'readonly', migrateState: 'readonly',
};
const tripSortGlobals = {
  tripStartDate: 'readonly', startDateFromRows: 'readonly', endDateFromRows: 'readonly', START_DATE_ROWS: 'readonly', tripStartDates: 'readonly',
  tripEndDates: 'readonly', setTripDates: 'readonly', renameTripDates: 'readonly', formatTripDates: 'readonly',
  tripOptionsHtml: 'readonly', tripGroups: 'readonly', tripDatesText: 'readonly', sortSheetNames: 'readonly', tripTabName: 'readonly', newTripFormName: 'readonly',
  chooseDefaultTab: 'readonly',
};
// From the gitignored config.js and the Google scripts loaded in index.html.
const externalGlobals = { GOOGLE_CLIENT_ID: 'readonly', GOOGLE_API_KEY: 'readonly', gapi: 'readonly', google: 'readonly' };

// Top-level `let`s that other app files reassign.
const appWritable = new Set(['activeParkFilters', 'nextHotelId', 'nextDiningId', 'showPremierPass', 'lastPlannerData']);
const fromApp = (...names) => Object.fromEntries(names.map((n) => [n, appWritable.has(n) ? 'writable' : 'readonly']));

const readonly = (...names) => Object.fromEntries(names.map((n) => [n, 'readonly']));

const scriptFile = (file, extra) => ({
  files: [file],
  languageOptions: { sourceType: 'script', globals: { ...globals.browser, ...extra } },
});

export default [
  // assets/** is git-excluded local material (.git/info/exclude), e.g. a throwaway prototype; never app code.
  { ignores: ['node_modules/**', 'config.js', 'events-data.json', '.claude/**', 'assets/**'] },
  js.configs.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      complexity: ['error', 10],
      'max-statements': ['error', 50],
      'max-params': ['error', 7],
      'max-depth': ['error', 4],
      // Top-level declarations are globals shared with other scripts and index.html handlers, so
      // they are not "unused" (vars: local); unused locals, parameters and catch bindings still are.
      'no-unused-vars': ['error', { vars: 'local', caughtErrorsIgnorePattern: '^_' }],
    },
  },
  scriptFile('js/planner/api.js', { ...appGlobals, ...sheetsGlobals, ...plannerDataGlobals }),
  // app.js was split by area (docs/CODE-HEALTH-PLAN.md 2c); each file declares the names it takes from the others.
  scriptFile('js/app/app-constants.js', { ...apiGlobals, ...sheetsGlobals }),
  // app-core.js also runs under Node's require (tests/dining-data-load.test.js: where dining data loads from), hence `module`.
  scriptFile('js/app/app-core.js', { module: 'writable', ...apiGlobals, ...sheetsGlobals, ...fromApp('RESORT_GROUPS', 'hotelTier') }),
  scriptFile('js/budget/budget.js', { ...readonly('payingGuests', 'parkDayCount'), ...apiGlobals, ...sheetsGlobals, ...fromApp('RESORT_GROUPS', 'budget', 'computeCosts', 'diningMealPrice', 'diningSubtotal', 'overlappingHotelIds', 'diningData', 'filteredDiningData', 'fmtMoney', 'lastPlannerData', 'llmpIncluded', 'llppIncluded', 'llspRiders', 'nextDiningId', 'nextHotelId', 'renderPlanner', 'showPremierPass', 'toDateTimeInputValue', 'updateResortTier'), ...phoneGlobals, ...deskGlobals }),
  // budget-costs.js is pure and also runs under Node's require (tests), hence `module`.
  scriptFile('js/budget/budget-costs.js', { module: 'writable' }),
  scriptFile('js/planner/calendar.js', { ...readonly('payingGuests', 'escHtml'), ...apiGlobals, ...sheetsGlobals, ...fromApp('PARK_ICONS', 'activeParkFilters', 'budget', 'escAttr', 'formatTime', 'hotelTierOnDate', 'lastPlannerData', 'llmpIncluded', 'llppIncluded', 'llspRiders', 'localDate', 'recalcTotals', 'showPremierPass'), ...phoneGlobals, ...feedbackGlobals, ...deskGlobals }),
  scriptFile('js/budget/budget-events.js', { ...readonly('setGuests'), ...apiGlobals, ...sheetsGlobals, ...readonly('setHotelRateMode', 'setHotelResort', 'setHotelRate', 'setHotelDate', 'selectDiningRestaurant', 'refreshDining', 'changeDiningMeal', 'setDiningField', 'CRUISE_FIELDS', 'setCruiseField', 'setFlights', 'setFlightsMode', 'applyFlightsMode', 'setFlightTime', 'setTicketPrice', 'setAnnualPass', 'setInputValue', 'applyAnnualPass', 'phoneMode', 'openDeskBudget', 'dbItemForTarget'), ...fromApp('addDining', 'addHotel', 'budget', 'diningData', 'diningFilter', 'diningMealPrice', 'diningSubtotal', 'fmtMoney', 'hotelEffectiveRate', 'lastPlannerData', 'llmpIncluded', 'llppIncluded', 'llspRiders', 'recalcTotals', 'removeDining', 'removeHotel', 'renderDining', 'renderHotels', 'renderPlanner', 'updateHotelNoteInPlace', 'updateResortTier') }),
  // budget-setters.js: the one path that writes budget state (the old panel's listeners and the phone Budget editors both call it).
  scriptFile('js/budget/budget-setters.js', { ...readonly('restaurantCredit', 'normalizeGuests', 'guestTotal', 'steppedGuests', 'toggledParkDays', 'findEventExtra', 'normalizeTransportItem', 'nextTransportId', 'TRANSPORT_NAME_MAX', 'normalizeExtra', 'nextExtraId', 'normalizeDiningPlan', 'nightsBetween', 'CREDIT_KINDS', 'eventExtraAmount', 'getEventsForDate'),
    ...sheetsGlobals, ...fromApp('budget', 'lastPlannerData', 'diningData', 'diningMealPrice', 'hotelEffectiveRate', 'recalcTotals', 'renderPlanner', 'renderHotels', 'renderDining',
      'updateResortTier', 'toDateTimeInputValue', 'newDiningReservation'),
    ...readonly('updateCruiseNote', 'setChecked', 'setHidden', 'setInputValue', 'applyFlightsMode', 'applyAnnualPass'),
  }),
  // phone-budget-model.js and phone-budget-render.js are pure and also run under Node's require (tests), hence `module`; the model's
  // budget-costs functions are browser globals there and a require() under Node (render: escHtml from phone-render.js).
  scriptFile('js/budget/phone-budget-model.js', { ...readonly('payingGuests', 'steppedGuests', 'ticketHeads', 'eventExtraAmount', 'findEventExtra', 'priceText'),
    module: 'writable', require: 'readonly', ...readonly('tmHeaderMath', 'llspCost', 'llmpCost', 'llppCost', 'splitLlKey', 'nightsBetween', 'overlappingHotelIds', 'hotelEffectiveRate', 'diningMealPrice', 'diningSubtotal', 'diningCashCost', 'isPlanPaid', 'reservationCredit', 'reservationCredits', 'dpDiningMath', 'dpSearchBadge', 'cdReservationView', 'cdSearchView', 'dfKind', 'dfMatches', 'dfBlank'),
  }),
  scriptFile('js/budget/phone-budget-render.js', { module: 'writable', require: 'readonly', ...readonly('escHtml', 'fmtCentsText', 'apLogoHtml', 'dpResPlanHtml', 'dpDiningViewHtml', 'cdReservationHtml', 'cdCompactHtml', 'cdSearchHtml', 'kdBadgeHtml', 'kdTileHtml', 'pbIsMinorStop', 'dfButtonHtml', 'dfPillsHtml', 'dfFiltersHtml') }),
  // dining-filter-model.js and dining-filter-render.js (the add-a-meal Filters) are pure and also run under Node's require (tests).
  scriptFile('js/budget/dining-filter-model.js', { module: 'writable' }),
  scriptFile('js/budget/dining-filter-render.js', { module: 'writable', require: 'readonly', ...readonly('prEsc', 'prOption', 'DF_KINDS', 'DF_AREAS', 'DF_PRICES') }),
  // transport-model.js and transport-render.js (Getting around, ROADMAP #11) are pure and also run under Node's require (tests).
  scriptFile('js/budget/transport-model.js', { module: 'writable', require: 'readonly', ...readonly('transportItemCost', 'nightsBetween') }),
  scriptFile('js/budget/transport-render.js', { module: 'writable', require: 'readonly', ...readonly('prEsc', 'prMoney', 'prEditor', 'prCard', 'prField', 'prMoneyIn', 'prSeg', 'prChevronButton', 'PR_CHEVRON', 'TM_KINDS') }),
  // character-dining-model.js and character-dining-render.js (the character faces on the Dining cards) are pure and also run under Node's require (tests).
  scriptFile('js/budget/character-dining-model.js', { module: 'writable' }),
  scriptFile('js/budget/character-dining-render.js', { module: 'writable', require: 'readonly', ...readonly('escHtml') }),
  // dining-plan-model.js and dining-plan-render.js (the Dining plan) are pure and also run under Node's require (tests), hence `module` / `require`;
  // the model's budget-costs functions and the render's shared pieces are browser globals there and a require() under Node.
  scriptFile('js/budget/dining-plan-model.js', { module: 'writable', require: 'readonly', ...readonly('diningPlanBalance', 'diningPlanCost', 'diningSubtotal', 'isPlanPaid', 'reservationCredit', 'reservationCredits', 'reservationHeads', 'reservationRestaurant', 'restaurantPlanData', 'planHasCredit', 'DINING_PLAN_PEOPLE_MAX', 'DINING_PLAN_NIGHTS_MAX') }),
  scriptFile('js/budget/dining-plan-render.js', { module: 'writable', require: 'readonly', ...readonly('prEsc', 'prMoney', 'prCard', 'prField', 'prMoneyIn', 'prOption', 'prSeg') }),
  // receipt-model.js (pure, Node-tested) and receipt-scan.js (Scan a receipt in Events & extras: camera, Google Drive OCR).
  scriptFile('js/budget/receipt-model.js', { module: 'writable' }),
  scriptFile('js/budget/receipt-scan.js', { ...readonly('parseReceipt', 'receiptMessage', 'addExtra', 'renderPhoneBudget', 'pbRender', 'pbActive', 'pbState', 'dbIsOpen', 'dbItem', 'gapi', 'signedIn', 'loadedSheetName', 'tokenExpired', 'ensureToken'), tokenExpiresAt: 'writable' }),
  // phone-budget.js: the phone Budget tab's DOM side; it calls the pure model/render files and the shared setters.
  scriptFile('js/budget/phone-budget.js', { ...readonly('scanReceipt', 'rcView', 'keyDatesBadge', 'dbSelect', 'pbGuestsText', 'pbGuestsHtml', 'pbGuestRows', 'pbGuestUses', 'payingGuests', 'stepGuests'),
    ...readonly('addExtra', 'addEventExtra', 'updateExtra', 'removeExtra', 'getEventsForDate', 'openDeskBudget', 'pbExtrasHtml', 'pbEventParty', 'pbExtraGroups', 'pbExtraSuggestions'),
    ...readonly('trapDialogTab', 'phoneMode', 'PHONE_QUERY', 'setPhoneTab', 'openTripSettings', 'getParkDays', 'deskBudgetLines', 'budget', 'lastPlannerData', 'llspRiders', 'llmpIncluded', 'llppIncluded', 'showPremierPass',
      'diningData', 'diningSubtotal', 'resortTier', 'toDateTimeInputValue', 'removeHotel', 'removeDining',
      'setCruiseEnabled', 'setChecked', 'setHotelRateMode', 'setHotelRate', 'setHotelResort', 'setHotelCustom', 'setHotelName', 'setHotelEarlyEntry', 'setHotelDate', 'setTicketPrice', 'setChildTicketPrice', 'setParkDay', 'pbParkDays', 'setFlights', 'setFlightsMode', 'setFlightTime',
      'setAnnualPass', 'setParkHopper', 'setDiningField', 'addDiningPlan', 'updateDiningPlan', 'stepDiningPlan', 'removeDiningPlan', 'setReservationPlan', 'dpReservationView', 'dpPlanView', 'dpTabs', 'dpCreditChips', 'diningCashCost', 'setCruiseField', 'selectDiningRestaurant', 'changeDiningMeal',
      'refreshDining', 'addDiningFor', 'budgetChanged', 'syncBudgetPanelFromState', 'pbHeader', 'pbOverviewRows', 'pbPickCount', 'pbBarSegments', 'pbBarLabel', 
      'pbLlGroups', 'pbDiningDays', 'pbDatesBetween', 'pbDiningSearch', 'pbDiningMatches', 'pbPickableRestaurants', 'pbMearsRows', 'dfBlank', 'dfPills', 'dfKindCounts', 'dfResorts', 'dfToggleKind', 'dfSetArea', 'dfTogglePrice', 'dfClear', 'prPricedHtml', 'pbDayLabel', 'pbTimeText', 'pbReservationWhen', 'pbPartyText', 'pbReservationParty', 'pbCheckTimesUrl', 'pbMenuUrl', 'pbPlural', 'PB_MEALS', 'pbOverviewHtml', 'pbHotelsScreen', 'pbHotelAdd', 'pbHotelEdit', 'pbHotelDone',
      'pbTicketsHtml', 'pbFlightsHtml', 'pbLlHtml', 'pbDiningHtml', 'pbDiningEditHtml', 'pbDiningAddHtml', 'pbDiningResultsHtml', 'pbCruiseHtml',
      'txTransportHtml', 'tmCards', 'tmParkingSuggestions', 'tmNewItem', 'isoDatesBetween', 'addTransportItem', 'updateTransportItem', 'removeTransportItem', 'dbNextOpen',
      'dbIsOpen', 'dbRender', 'dbRefresh', 'dbClose', 'dbAddOpen', 'openDeskSettings'),
  }),
  // phone-budget-hotels.js: the Hotels screen (forms and saved-stay cards), split from phone-budget.js.
  scriptFile('js/budget/phone-budget-hotels.js', { ...readonly('budget', 'overlappingHotelIds', 'hotelTier', 'resortTier', 'resortSelectHtml', 'addHotel', 'pbRender', 'pbHead', 'pbTripDates', 'pbStayComplete', 'pbStayCard', 'pbNightCoverage', 'pbHotelsHtml', 'pbHotel') }),
  // swipe-model.js (pure, Node-tested) and swipe-delete.js (swipe to delete on the phone Dining cards, the DOM side).
  scriptFile('js/budget/swipe-model.js', { module: 'writable' }),
  scriptFile('js/budget/swipe-delete.js', { ...readonly('swAxis', 'swOffset', 'swSettleOpen', 'pbActive', 'pbScreenEl', 'pbRender', 'removeDining', 'budget') }),
  // desk-budget-model.js and desk-budget-render.js (the desktop budget editor, step 7b) are pure and also run under Node's require (tests), hence
  // `module` / `require`; the render's shared pieces come from phone-budget-render.js (browser globals there, a require() under Node).
  scriptFile('js/budget/desk-budget-model.js', { module: 'writable' }),
  scriptFile('js/budget/desk-budget-render.js', {
    module: 'writable', require: 'readonly', ...readonly('prEsc', 'prMoney', 'prAmount', 'prRestaurantName', 'prBadges', 'prApHtml', 'prChars', 'prChevronButton', 'prResLine1Html', 'prResLine2Html', 'prEditor', 'prCard', 'prField', 'prMoneyIn', 'prChip', 'prOption', 'prRestaurantOptions', 'prAddFiltersHtml', 'prPricedHtml', 'prFiltersHtml', 'prCheckTimesHtml', 'pbDiningResultsHtml', 'dpResPlanHtml', 'dpDiningViewHtml'),
  }),
  // desk-budget.js: the desktop budget editor's DOM side. It reuses the phone Budget screens and handlers (phone-budget.js) and the pure files above.
  scriptFile('js/budget/desk-budget.js', {
    ...readonly('PB_SCREENS', 'PB_CLICKS', 'PB_MEALS', 'pbState', 'pbLastCosts', 'pbHead', 'pbTripDates', 'pbAddView', 'pbFocusTarget', 'pbFocusAfter', 'pbRefreshLive', 'onBudgetInput', 'onBudgetChange', 'onDateFocusOut',
      'pbDatesBetween', 'pbDiningDays', 'pbDiningSearch', 'pbPickableRestaurants', 'pbDiningResultsHtml', 'addDiningFor', 'setCruiseEnabled', 'setChecked', 'toDateTimeInputValue', 'diningData', 'budget',
      'deskBudgetLines', 'getParkDays', 'trapDialogTab', 'PHONE_QUERY', 'phoneMode', 'DB_ITEMS', 'dbRailRows', 'dbShownItem', 'dbDiningGroups', 'dbNextOpen', 'dbRailHtml', 'dbReservationHtml',
      'dbAddHtml', 'dbDiningHtml', 'pbResPlanView', 'pbSearchTrip', 'pbRefreshResults', 'PB_FILTER_ACTS', 'pbFilterField', 'pbFieldSelector', 'pbDiningChrome', 'dpPlanView', 'onDiningTabKey'),
  }),
  scriptFile('js/app/app-state.js', { ...readonly('normalizeGuests', 'guestTotal', 'guestsFromTravelers', 'transportCost', 'normalizeTransportItems', 'normalizeExtras', 'normalizeDiningPlan', 'lltNormalize'), llTimes: 'writable', ...apiGlobals, ...sheetsGlobals, STATE_VERSION: 'readonly', ...fromApp('activeParkFilters', 'budget', 'llmpIncluded', 'llppIncluded', 'llspRiders', 'load', 'nextDiningId', 'nextHotelId', 'recalcTotals', 'renderDining', 'renderHotels', 'showPremierPass', 'updateCruiseNote', 'updateResortTier') }),
  scriptFile('js/app/app-init.js', { ...apiGlobals, ...sheetsGlobals, ...fromApp('recalcTotals') }),
  // sheets.js was split by area (docs/CODE-HEALTH-PLAN.md 2e); each file declares the names it takes from the others.
  scriptFile('js/sheets/sheets-model.js', { module: 'writable' }),
  scriptFile('js/sheets/sheets-auth.js', { ...appGlobals, ...externalGlobals, ...apiGlobals, ...readonly('clearDirty', 'hideSheetsControls', 'loadSheetTabs', 'setSheetsStatus', 'refreshTripsUi', 'tokenCacheEntry', 'tokenFromCache', 'tokenExpired') }),
  scriptFile('js/sheets/sheets-data.js', {
    ...appGlobals, ...tripSortGlobals, ...sheetsModelGlobals, ...externalGlobals,
    ...readonly('currentSpreadsheetId', 'ensureToken', 'hideSaveFailedToast', 'resortTripSelects', 'setSheetsStatus', 'setTripNameDisplay', 'showSaveFailedToast', 'signedIn', 'tripSelects', 'refreshTripsUi'),
    currentSheetName: 'writable', stateDirty: 'writable', loadedSheetName: 'writable',
  }),
  scriptFile('js/sheets/sheets-trips.js', {
    ...appGlobals, ...tripSortGlobals, ...sheetsModelGlobals, ...externalGlobals,
    ...readonly('clearDirty', 'currentSpreadsheetId', 'ensureToken', 'fetchSheetProperties', 'findOpenTab', 'loadFromSheet', 'phoneMode', 'refreshTripsUi'),
    currentSheetName: 'writable',
  }),
  scriptFile('js/sheets/sheets-ui.js', {
    ...readonly('clearDirty', 'closeDeleteTripModal', 'deleteCurrentTab', 'loadFromSheet', 'phoneMode', 'showPhoneUnsavedSheet', 'saveToSheet', 'showTripName',
      'showUnsavedBanner', 'refreshTripsUi', 'tripSelects', 'setPhoneTab'),
    currentSheetName: 'writable', stateDirty: 'writable', savedFingerprint: 'writable',
  }),
  // trips-model.js and trips-render.js (the trips and account UI, step 14) are pure and also run under Node's require (tests), hence `module` / `require`.
  scriptFile('js/sheets/trips-model.js', { module: 'writable' }),
  scriptFile('js/sheets/trips-render.js', { module: 'writable', require: 'readonly', ...readonly('escHtml') }),
  // new-trip.js: the New Trip sheet; trips-ui.js (DOM side) calls it and it uses the sheet helpers there.
  scriptFile('js/sheets/new-trip.js', { ...tripSortGlobals, ...sheetsModelGlobals, ...externalGlobals,
    ...readonly('validateTripRange', 'tripStep', 'currentSpreadsheetId', 'ensureToken', 'saveToSheet', 'setSheetsStatus', 'showTripName', 'resortTripSelects', 'tripSelects', 'stateDirty', 'showTrSheet', 'hideTrSheet'),
    getAppState: 'readonly', applyAppState: 'readonly', blankAppState: 'readonly', currentSheetName: 'writable', loadedSheetName: 'writable',
  }),
  // trips-ui.js: the trips and account UI's DOM side. It owns no Google logic: every button calls the existing Sheets flows.
  scriptFile('js/sheets/trips-ui.js', { ...tripSortGlobals,
    ...readonly('tripInitials', 'tripAccountView', 'trAvatarInner', 'dbIsOpen', 'dbHide', 'tripsPhase', 'tripSaveState', 'tripSaveBarShown', 'phoneAccountHtml', 'phoneTripListHtml', 'deskTripMenuHtml', 'deskSaveHtml', 'saveBarHtml', 'trSignInLabel',
      'signedIn', 'currentSheetName', 'currentSpreadsheetId', 'stateDirty', 'saveInFlight', 'accountInfo', 'reconnectPending', 'gapiReady', 'gisReady', 'tripSelects', 'trapDialogTab',
      'signIn', 'signOut', 'saveToSheet', 'renameCurrentTab', 'openDeleteTripModal', 'onTripSelectChange', 'openNewTripModal', 'closeNewTripModal', 'ntStepGuests', 'createNewTab',
      'openDeskSettings', 'renderPhoneSummary', 'renderDeskBar'),
  }),
  // agenda-model.js and phone-render.js are pure and also run under Node's require (tests), hence `module`; the model's budget-costs
  // functions are browser globals there and a require() under Node.
  scriptFile('js/planner/agenda-model.js', { module: 'writable', require: 'readonly', ...readonly('tmHeaderMath', 'llspCost', 'llmpCost', 'llppCost', 'splitLlKey', 'eventExtraAmount', 'findEventExtra') }),
  scriptFile('js/planner/phone-render.js', { module: 'writable' }),
  // feedback-model.js is pure and also runs under Node's require (tests), hence `module`.
  scriptFile('js/planner/feedback-model.js', { module: 'writable' }),
  // phone-load.js: the Plan agenda's loading / error state (phone.js renders from it); it calls the pure builders in phone-render.js and feedback-model.js.
  scriptFile('js/planner/phone-load.js', {
    ...apiGlobals, ...readonly('phoneMode', 'recalcTotals', 'renderPhoneAgenda', 'renderPlanner', 'lastPlannerData', 'datesInRange', 'formatDayHeading', 'skeletonHtml', 'loadErrorHtml', 'eventsNoteHtml',
      'loadErrorCopy', 'LOADING_COPY', 'EVENTS_FAILED_COPY'),
  }),
  // Itinerary (phone tab, desktop view): itinerary-model.js / itinerary-render.js are pure (Node tests, hence `module`); itinerary.js is the DOM side,
  // loaded before phone.js (which calls renderItinerary) and reading phone.js's names only when called.
  scriptFile('js/planner/itinerary-model.js', {
    module: 'writable', require: 'readonly', ...readonly('lltToMin', 'lltClock', 'lltWindow', 'lbAddLeaveTimes', 'lbStartPlace', 'lbHotelArrival', 'LB_RESORT_PLACE'),
  }),
  scriptFile('js/planner/itinerary-render.js', { module: 'writable', require: 'readonly', ...readonly('lbText', 'lbArrivalText') }),
  // leave-by-model.js: leave-by times on the Itinerary (Disney transport table), pure (Node tests).
  scriptFile('js/planner/leave-by-model.js', { module: 'writable' }),
  // ll-times-model.js / ll-times-render.js (manual return times) are pure (Node tests); ll-times.js is the DOM side of the "Return time" sheet.
  scriptFile('js/planner/ll-times-model.js', { module: 'writable' }),
  scriptFile('js/planner/ll-times-render.js', { module: 'writable' }),
  scriptFile('js/planner/ll-times.js', {
    ...readonly('lltCreateAutosave', 'lltNormalize', 'lltFind', 'lltSet', 'lltClear', 'lltToMin', 'lltToTime', 'lltClock', 'lltBounds', 'lltDefaultMin', 'lltClamp', 'lltTicks', 'lltRideOptions',
      'lltParseReturnRides', 'LLT_STEP', 'LLT_WINDOW', 'lltSheetHtml', 'lltStatusText', 'LLT_TYPED', 'itinDayHeading', 'agendaDays', 'lastPlannerData', 'PARKS', 'BASE', 'PHONE_QUERY',
      'markDirty', 'renderItinerary', 'saveToSheet', 'signedIn', 'currentSpreadsheetId', 'currentSheetName', 'saveInFlight', 'trapDialogTab'),
  }),
  scriptFile('js/planner/itinerary.js', {
    ...readonly('openLlTime', 'buildItinerary', 'itineraryHtml', 'itineraryNoteHtml', 'itineraryText', 'agendaDays', 'phoneMode', 'setPhoneTab', 'phoneLoad', 'load', 'budget', 'diningData',
      'lastPlannerData', 'payingGuests', 'localDate', 'formatTripRange', 'llTimes'),
  }),
  scriptFile('js/planner/phone.js', { ...readonly('payingGuests', 'renderKeyDates', 'renderItinerary', 'revealItineraryToday'),
    ...apiGlobals, ...readonly('openTripSettings', 'phoneLoad', 'loadingHtml', 'phoneNoticesHtml', 'retryEvents', 'load'), ...readonly('buildAgenda', 'phoneStrip', 'keepParkName', 'keepSelectedDate', 'adjacentDate', 'tripWideEvents', 'tripWideHtml', 'countdownInfo', 'formatTripRange', 'agendaHtml', 'emptyAgendaHtml', 'noDataHtml', 'openBudgetPanel', 'closeBudgetPanel', 'showPhoneBudget',
      'setLlspRiders', 'setLlmpIncluded', 'setLlppIncluded', 'renderPlanner', 'budget', 'llspRiders', 'llmpIncluded', 'llppIncluded', 'showPremierPass', 'activeParkFilters', 'lastPlannerData', 'hotelTierOnDate',
      'addEventExtra', 'removeExtra', 'openExtrasEditor',
      'formatTime', 'localDate', 'fmtMoney', 'openPriceCompare'),
  }),
  // settings-model.js is pure and also runs under Node's require (tests), hence `module`.
  scriptFile('js/planner/settings-model.js', { module: 'writable' }),
  // settings-controller.js is the one settings controller (fields, validation, writes) for the phone sheet and the desktop panel;
  // it calls the same setters the old controls use.
  scriptFile('js/planner/settings-controller.js', { ...readonly('pbGuestsText'),
    ...readonly('validateTripRange', 'steppedTravelers', 'debounce', 'RELOAD_DELAY_MS', 'load', 'onTripDatesChange', 'setTravelers', 'toggleParkFilter',
      'setPremierPass', 'setCruiseEnabled', 'renameCurrentTab', 'budget', 'activeParkFilters', 'showPremierPass', 'signedIn', 'currentSheetName', 'trapDialogTab'),
  }),
  // phone-settings.js: the phone sheet's backdrop and scroll lock, and the Trips-tab theme picker.
  scriptFile('js/planner/phone-settings.js', { ...readonly('setPhoneTab', 'pbPush'),
    ...readonly('createSettingsController', 'themeOptionsHtml', 'THEMES', 'setTheme', 'PHONE_QUERY', 'phoneMode', 'renderPhoneSummary'),
    ...readonly('SHEET_DRAG', 'sheetDragOffset', 'sheetDragCloses'),
  }),
  // desk-model.js and desk-render.js are pure and also run under Node's require (tests), hence `module` (render also `require`s phone-render).
  scriptFile('js/planner/desk-model.js', { module: 'writable', require: 'readonly', ...readonly('ticketsMath', 'tmSummary') }),
  scriptFile('js/planner/desk-render.js', { module: 'writable', require: 'readonly', ...readonly('escHtml', 'fmtMoneyText', 'fmtCentsText', 'apLogoHtml', 'paidPillHtml', 'tripWideHtml', 'PH_EV_ICONS', 'PH_CLOCK') }),
  scriptFile('js/planner/desk.js', { ...readonly('renderKeyDates', 'payingGuests', 'addEventExtra', 'removeExtra', 'openExtrasEditor', 'focusEventControl'),
    ...readonly('agendaDays', 'countdownInfo', 'formatTripRange', 'localDate', 'getParkDays', 'budget', 'lastPlannerData', 'llspRiders', 'showPremierPass',
      'setLlspRiders', 'setLlmpIncluded', 'setLlppIncluded', 'renderPlanner', 'openDeskBudget', 'openDeskSettings', 'openPriceCompare', 'cheapestByRide', 'cheapestLlDay', 'rideHint',
      'DESK_WEEK_SIZE', 'keepSelectedDate', 'weekOffsetFor', 'pagedOffset', 'adjacentDate', 'deskDayCard', 'deskDayHeader', 'deskDayEvents', 'deskBudgetLines',
      'weekStripHtml', 'dayDetailHtml', 'deskTripWideHtml', 'budgetColumnHtml', 'deskEmptyHtml', 'deskNoDataHtml'),
  }),
  // desk-settings.js: the desktop panel's scrim and the Theme menu; the fields are the shared settings controller.
  scriptFile('js/planner/desk-settings.js', { ...readonly('openDeskBudget'),
    ...readonly('createSettingsController', 'deskEl', 'renderDeskBar', 'renderThemePicker', 'themeOptionsHtml', 'THEMES', 'setTheme', 'PHONE_QUERY', 'phoneMode'),
  }),
  // price-model.js and price-render.js (price by day, step 6) are pure and also run under Node's require (tests), hence `module` / `require`;
  // the model's formatDayHeading and the render's escHtml / pbdMoney are browser globals there. dialog-focus.js is shared by the dialogs.
  scriptFile('js/planner/price-model.js', { module: 'writable', require: 'readonly', ...readonly('formatDayHeading') }),
  scriptFile('js/planner/price-render.js', { module: 'writable', require: 'readonly', ...readonly('escHtml', 'pbdMoney') }),
  scriptFile('js/planner/dialog-focus.js', { module: 'writable' }),
  // Key booking dates: key-dates-model.js / key-dates-render.js are pure (Node tests; the render's escHtml is a browser global from
  // phone-render.js there, a require() under Node); key-dates.js is the DOM side (banner, pill, dialog, the editor badge).
  scriptFile('js/planner/key-dates-model.js', { module: 'writable' }),
  scriptFile('js/planner/key-dates-render.js', { module: 'writable', require: 'readonly', ...readonly('escHtml') }),
  scriptFile('js/planner/key-dates.js', { ...readonly('keyDates', 'kdBanner', 'kdPillText', 'kdBadge', 'kdSourceText', 'kdIcs', 'kdCountdown', 'kdShort', 'kdDayLabel',
    'kdBannerHtml', 'kdListHtml', 'budget', 'lastPlannerData', 'hotelTier', 'resortTier', 'localDate', 'phoneMode', 'PHONE_QUERY', 'trapDialogTab') }),
  // price-compare.js: the price-by-day dialog (DOM side); picks go through the same setters as every other control.
  scriptFile('js/planner/price-compare.js', { ...readonly('payingGuests'),
    ...readonly('priceByDay', 'priceCompareHtml', 'trapDialogTab', 'deskGoToDay', 'AGENDA_PARKS', 'getEventsForDate', 'phoneLoad', 'phoneMode', 'PHONE_QUERY', 'budget', 'llspRiders', 'llmpIncluded', 'llppIncluded',
      'setLlspRiders', 'setLlmpIncluded', 'setLlppIncluded', 'renderPlanner', 'lastPlannerData'),
  }),
  // phone-unsaved.js: the save-failed toast and the phone unsaved-changes sheet; Retry calls the Sheets save.
  scriptFile('js/planner/phone-unsaved.js', { ...readonly('SAVE_FAILED_COPY', 'unsavedCopy', 'PHONE_QUERY', 'phoneMode', 'saveToSheet') }),
  // viewport-model.js (pure, Node-tested) and viewport-nudge.js (re-pins a shifted iOS page so the tab bar sits at the bottom, the DOM side).
  scriptFile('js/planner/viewport-model.js', { module: 'writable' }),
  scriptFile('js/planner/viewport-nudge.js', { ...readonly('vnShifted', 'vnEditing', 'phoneMode') }),
  // trip-sort.js also runs under Node's require (tests), hence `module`.
  scriptFile('js/sheets/trip-sort.js', { module: 'writable' }),
  // planner-data.js also runs under Node's require (tests), hence `module`.
  scriptFile('js/planner/planner-data.js', { module: 'writable' }),
  // theme.js also runs under Node's require (tests), hence `module`.
  scriptFile('js/app/theme.js', { module: 'writable' }),
  scriptFile('js/app/version.js', { module: 'writable', stateDirty: 'readonly', saveInFlight: 'readonly', signedIn: 'readonly' }),
  scriptFile('config.example.js', {}),
  {
    // Playwright's page.evaluate callbacks run in the page, so they see the browser and app globals.
    files: ['scripts/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { ...globals.node, ...globals.browser, ...apiGlobals, ...appGlobals, ...sheetsGlobals, renameCurrentTab: 'readonly', setTripNameDisplay: 'readonly', setSheetsStatus: 'readonly', signedIn: 'writable', currentSheetName: 'writable', loadedSheetName: 'readonly', saveToSheet: 'readonly', gapiReady: 'readonly', gisReady: 'readonly', load: 'readonly', stateDirty: 'readonly', openDeskBudget: 'readonly', setMearsEnabled: 'readonly', payingGuests: 'readonly', setGuests: 'readonly', saveInFlight: 'readonly', setPremierPass: 'readonly', setOtherTransport: 'readonly', STATE_VERSION: 'readonly', renderPlanner: 'readonly', lastPlannerData: 'readonly', addEventExtra: 'readonly', addExtra: 'readonly', diningPlanBalance: 'readonly', diningSubtotal: 'readonly', addDiningFor: 'readonly', setDiningField: 'readonly', setReservationPlan: 'readonly' },
    },
  },
  // The fake gapi/GIS injected into the page by scripts/sheets-fake.js runs in the browser as a plain script.
  scriptFile('scripts/sheets-fake-page.js', {}),
  {
    files: ['tests/**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
  },
];
