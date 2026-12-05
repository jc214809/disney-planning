// The budget states of scripts/screenshot.js (dev-only): `budget`, `budget:cruise|mears|dining`, `trip-state`, `trip-state:pass` and `budget-interactions`.
// Below 1000px (@phone, @tablet) they open the old dark budget panel as before. At desktop width that panel is no longer shown (the budget opens in the
// desktop editor, js/budget/desk-budget.js), so there they open the editor on the item the old panel's section covered and drive its controls instead:
// `budget` -> Flights (the Air section), `budget:cruise` -> Cruise, `budget:mears` -> Getting around with Mears on, `budget:dining` -> Dining.

const OLD_INTERACTIONS = [
  ['.hotel-row[data-hotel-id="5"] .hotel-resort-select', 'selectedIndex', 3, 'input'],
  ['.hotel-row[data-hotel-id="5"] .hotel-rate-input', 'value', '310', 'input'],
  ['.hotel-row[data-hotel-id="5"] .hotel-checkin', 'value', '2026-08-01', 'input'], // before the trip: clamps to the start
  ['.hotel-row[data-hotel-id="1"] .hotel-checkout', 'value', '2030-01-01', 'input'], // after the trip: clamps to the end
  ['.hotel-row[data-hotel-id="2"] .hotel-checkout', 'value', '2026-09-07', 'input'],
  ['.dining-row[data-dining-id="4"] .dining-meal-select', 'value', 'Lunch', 'input'], // no restaurant yet: no re-price
  ['.dining-row[data-dining-id="4"] .dining-name-select', 'value', 'dd39f200-6465-42e6-bff1-6a8b25512e6e', 'input'],
  ['.dining-row[data-dining-id="4"] .dining-meal-select', 'value', 'Breakfast', 'input'], // restaurant set: re-prices
  ['.dining-row[data-dining-id="4"] .dining-adults-input', 'value', '3', 'input'],
  ['.dining-row[data-dining-id="4"] .dining-children-input', 'value', '1', 'input'],
  ['.dining-row[data-dining-id="4"] .dining-cost-input', 'value', '55', 'input'],
  ['.dining-row[data-dining-id="4"] .dining-child-cost-input', 'value', '22', 'input'],
  ['.dining-row[data-dining-id="3"] .dining-date-input', 'value', '2026-09-06T09:30', 'input'],
];

// The Lightning Lane steps drive the hidden planner grid's controls, which exist at every width.
const GRID_INTERACTIONS = [
  ['.llsp-riders-select[data-key="Seven Dwarfs Mine Train|2026-09-08"]', 'value', '2', 'change'],
  ['.llmp-include-check[data-key="Magic Kingdom|2026-09-06"]', 'checked', true, 'change'], // clears EPCOT|2026-09-06
  ['.llmp-include-check[data-key="Magic Kingdom|2026-09-05"]', 'checked', false, 'change'],
];

// The same hotel and dining edits through the desktop editor's controls (`click` steps press a button: the rail's Dining).
const DESK_INTERACTIONS = [
  ['[data-field="resort"][data-id="5"]', 'selectedIndex', 3, 'change'],
  ['[data-field="rate"][data-id="5"]', 'value', '310', 'input'],
  ['[data-field="checkin"][data-id="5"]', 'value', '2026-08-01', 'change'],
  ['[data-field="checkout"][data-id="1"]', 'value', '2030-01-01', 'change'],
  ['[data-field="checkout"][data-id="2"]', 'value', '2026-09-07', 'change'],
  ['.db-nav[data-item="dining"]', 'click'],
  ['[data-field="meal"][data-id="4"]', 'value', 'Lunch', 'change'],
  ['[data-field="restaurant"][data-id="4"]', 'value', 'dd39f200-6465-42e6-bff1-6a8b25512e6e', 'change'],
  ['[data-field="meal"][data-id="4"]', 'value', 'Breakfast', 'change'],
  ['[data-field="adults"][data-id="4"]', 'value', '3', 'input'],
  ['[data-field="children"][data-id="4"]', 'value', '1', 'input'],
  ['[data-field="cost"][data-id="4"]', 'value', '55', 'input'],
  ['[data-field="child-cost"][data-id="4"]', 'value', '22', 'input'],
  ['[data-field="date"][data-id="3"]', 'value', '2026-09-06T09:30', 'change'],
];

// Scripted user input: [selector, property to set, value, event to dispatch], run in order. Rows are re-rendered by some events, so each step
// looks its element up afresh.
async function runSteps(page, steps) {
  await page.evaluate((list) => {
    for (const [selector, prop, value, eventType] of list) {
      const el = document.querySelector(selector);
      if (!el) throw new Error(`no element for ${selector}`);
      if (prop === 'click') { el.click(); continue; }
      el[prop] = value;
      el.dispatchEvent(new Event(eventType, { bubbles: true }));
    }
  }, steps);
}

const isDesktop = page => page.viewportSize().width >= 1000;

function budgetPanelStates({ applyTripFixture, openBudgetPanel, toggleCheckbox }) {
  // Shows the budget: the old panel below 1000px, the desktop editor (on `item`) at desktop width.
  const show = async (page, item) => {
    if (isDesktop(page)) await page.evaluate(i => openDeskBudget(i), item);
    else await openBudgetPanel(page);
  };
  return {
    async budget(page) { await show(page, 'flights'); },
    async 'budget:cruise'(page) {
      if (!isDesktop(page)) await openBudgetPanel(page);
      await toggleCheckbox(page, 'toggle-cruise');
      if (isDesktop(page)) await show(page, 'cruise');
    },
    async 'budget:mears'(page) {
      if (isDesktop(page)) { await page.evaluate(() => setMearsEnabled(true)); await show(page, 'transport'); return; }
      await openBudgetPanel(page);
      await toggleCheckbox(page, 'b-mears-toggle');
    },
    async 'budget:dining'(page) {
      if (!isDesktop(page)) await openBudgetPanel(page);
      await page.evaluate(() => {
        addDining();
        const res = budget.dining[budget.dining.length - 1];
        res.restaurantId = 'dd39f200-6465-42e6-bff1-6a8b25512e6e'; // 1900 Park Fare (flatRate pricing)
        res.meal = 'Breakfast';
        res.children = 2;
        const match = diningData.find(d => d.id === res.restaurantId);
        const price = diningMealPrice(match, res.meal);
        res.costPerPerson = price.adult;
        res.childCostPerPerson = price.child;
        renderDining();
        recalcTotals();
      });
      if (isDesktop(page)) await show(page, 'dining');
    },
    async 'trip-state'(page) {
      if (!isDesktop(page)) await openBudgetPanel(page);
      await applyTripFixture(page, 'rich');
      if (isDesktop(page)) await show(page, 'hotels');
    },
    async 'trip-state:pass'(page) {
      if (!isDesktop(page)) await openBudgetPanel(page);
      await applyTripFixture(page, 'pass');
      if (isDesktop(page)) await show(page, 'hotels');
    },
    async 'budget-interactions'(page) {
      if (!isDesktop(page)) await openBudgetPanel(page);
      await applyTripFixture(page, 'rich');
      if (!isDesktop(page)) { await runSteps(page, [...OLD_INTERACTIONS, ...GRID_INTERACTIONS]); return; }
      await show(page, 'hotels');
      await runSteps(page, [...DESK_INTERACTIONS, ...GRID_INTERACTIONS]);
    },
  };
}

module.exports = { budgetPanelStates };
