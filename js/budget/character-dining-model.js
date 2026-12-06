/**
 * Pure model for character dining on the Dining cards: which faces a reservation or a search result shows, from a restaurant's curated
 * `characterDining` block in data/dining-data.json ({ meals, theme, rotatingLineup, seasonal, characters: [{ name, costume, emoji,
 * costumeMatch }] }). The reservation's meal decides what shows ('Ohana dinner: no characters, a one-line note instead). No DOM, so it is
 * Node-testable; character-dining-render.js turns the result into markup. Every top-level name starts with `cd`: one global scope.
 */

const CD_ICON_DIR = 'icons/characters/';
const CD_MEAL_ORDER = ['breakfast', 'brunch', 'lunch', 'dinner']; // 'special' (a ticketed meal) is left out of the words
const CD_EVERY_MEAL = ['breakfast', 'lunch', 'dinner'];

// A restaurant's lineup, or null when it has none (not a character restaurant, or no curated characters yet).
const cdInfo = restaurant => {
  const info = restaurant?.characterDining;
  return info && Array.isArray(info.characters) && info.characters.length ? info : null;
};

const cdMeals = info => CD_MEAL_ORDER.filter(m => (info.meals || []).includes(m));
const cdEveryMeal = meals => CD_EVERY_MEAL.every(m => meals.includes(m));

/** "breakfast only", "breakfast and dinner", "every meal" (breakfast, lunch and dinner). */
function cdMealWords(meals) {
  if (cdEveryMeal(meals)) return 'every meal';
  if (meals.length === 1) return `${meals[0]} only`;
  return `${meals.slice(0, -1).join(', ')} and ${meals[meals.length - 1]}`;
}

const cdFaces = info => info.characters.map(c => ({
  name: c.name, costume: c.costume || '', src: c.emoji ? CD_ICON_DIR + c.emoji : '', match: Boolean(c.costumeMatch),
}));

// The open panel's small print: Disney never promises a character; a rotating lineup says so more strongly.
function cdNote(info) {
  const lineup = info.rotatingLineup ? 'Rotating lineup: you may not meet everyone.' : "Characters aren't guaranteed.";
  return info.seasonal ? `${lineup} Costumes change with the season.` : lineup;
}

/**
 * What a booked reservation shows under its name; null for a restaurant without a lineup. `meal` is the reservation's ('Dinner').
 * A meal without characters: { none: "No characters at dinner. Characters are at breakfast only." }.
 * Otherwise { faces: [{ name, costume, src, match }], names: "Minnie, Mickey", lead: "Characters at dinner · <theme>", note }.
 */
function cdReservationView(restaurant, meal) {
  const info = cdInfo(restaurant);
  if (!info) return null;
  const meals = cdMeals(info);
  const at = (meal || '').toLowerCase();
  if (at && meals.length && !(info.meals || []).includes(at)) {
    return { none: `No characters at ${at}. Characters are at ${cdMealWords(meals)}.` };
  }
  const faces = cdFaces(info);
  const when = at || cdMealWords(meals);
  return {
    faces, names: faces.map(f => f.name).join(', '), lead: [`Characters at ${when}`, info.theme].filter(Boolean).join(' · '), note: cdNote(info),
  };
}

/** A search result's faces: { faces, names, meals } (meals: "breakfast only", '' when they are at every meal); null without a lineup. */
function cdSearchView(restaurant) {
  const info = cdInfo(restaurant);
  if (!info) return null;
  const meals = cdMeals(info);
  const faces = cdFaces(info);
  return { faces, names: faces.map(f => f.name).join(', '), meals: meals.length && !cdEveryMeal(meals) ? cdMealWords(meals) : '' };
}

if (typeof module !== 'undefined') {
  module.exports = { cdMealWords, cdReservationView, cdSearchView, CD_ICON_DIR };
}
