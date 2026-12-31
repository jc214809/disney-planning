# Disney's dining APIs

How `scraper/dining/check_dining_urls.py` and `scraper/dining/check_dining_data.py` get their data, what the responses look like, and
which fields of `data/dining-data.json` they confirm or update. Two Disney endpoints are used: the **menu API** (below) and the
**restaurant details endpoint** ([further down](#the-restaurant-details-endpoint)). Reading them lives in `scraper/dining/disney_menu.py`
and `scraper/dining/disney_details.py`; comparing and applying in `check_dining_data.py`. Examples are real responses from 2026-12-06,
trimmed (`"..."` marks cut items).

## What it is

Disney's restaurant menu pages (`https://disneyworld.disney.go.com/dining/<location>/<slug>/menus/`) are a JavaScript app. The page itself
returns `200` for **any** URL, even a made-up restaurant, so fetching the page tells us nothing. After it loads, the page asks Disney's own
JSON endpoint for the menu, and that endpoint is what both scripts call:

```
GET https://disneyworld.disney.go.com/dining/dinemenu/api/menu?searchTerm=<slug>
```

- `searchTerm` takes either Disney's **facility id** (`90001212`, stored as our `disneyId`) or a **slug**, the second-to-last part of a
  menu URL: `.../grand-floridian-resort-and-spa/1900-park-fare/menus/` → `1900-park-fare`. Only the slug matters; the location part is
  ignored. `check_dining_data.py` uses `disneyId` when a restaurant has one, because the id survives renames and URL changes and a slug
  does not (33 of our slugs had broken by December 2026). `check_dining_urls.py` uses the slug, since checking the link is its job.
- No API key, no cookies, no login. The scripts send a desktop browser `User-Agent` and `Accept: application/json`.
- It is **undocumented**. Disney can rename fields or move it without notice; both scripts report that as an error or "not found" rather
  than guessing.
- `check_dining_data.py` makes two calls per restaurant (menu, then details) and waits 0.5 s between restaurants: about 570 calls for
  the ~285 restaurants since December 2026, roughly six minutes a run.
- **Disney answers 500 now and then**, for a page that loads on the next try (45 of 290 details calls on 2026-12-08), and for some slug
  and date pairs every time (Belle Vue Lounge's details page failed for 2026-12-08 and loaded for 2027-01-15). So every call goes
  through `fetch_retrying` (`check_dining_urls.py`: up to 3 tries, 2 s apart, on a 5xx or no answer; a 404 is an answer), and a details
  page that still fails is asked for the next day (`fetch_details` in `check_dining_data.py`). That left none failing on 2026-12-08.

### See a raw response

Open the URL in a browser; it answers a normal browser request with JSON (Chrome and Firefox show it formatted):

| Restaurant | Raw response | Shows |
|---|---|---|
| 1900 Park Fare | <https://disneyworld.disney.go.com/dining/dinemenu/api/menu?searchTerm=90001212> | Fixed price as a sentence; character buffet |
| 'Ohana | <https://disneyworld.disney.go.com/dining/dinemenu/api/menu?searchTerm=90002606> | Characters at breakfast only |
| Topolino's Terrace | <https://disneyworld.disney.go.com/dining/dinemenu/api/menu?searchTerm=19233597> | Price in a section heading; Signature dinner |
| Space 220 Restaurant | <https://disneyworld.disney.go.com/dining/dinemenu/api/menu?searchTerm=19433706> | "Adult Dinner Pricing" item |
| Yak & Yeti | <https://disneyworld.disney.go.com/dining/dinemenu/api/menu?searchTerm=215686> | À la carte; "Not included in the Disney Dining Plan" notes |
| The Diamond Horseshoe | <https://disneyworld.disney.go.com/dining/dinemenu/api/menu?searchTerm=247904> | The limited-time lounge menu |

Any other restaurant: `python3 scraper/dining/check_dining_data.py --url <part of its name>` prints its link (no request is made), and
every restaurant in the checker's report shows a `raw:` link. From a terminal:

```sh
curl -s -A 'Mozilla/5.0' 'https://disneyworld.disney.go.com/dining/dinemenu/api/menu?searchTerm=90001212' | python3 -m json.tool | less
```

### Unknown slug → 404

```
GET /dining/dinemenu/api/menu?searchTerm=cinderellas-royal-table

HTTP/2 404
content-type: application/json

{"statusCode":404}
```

The real slug is `cinderella-royal-table` (no `s`). This 404 is how `check_dining_urls.py` tells a broken link from a good one.

## Response shape

| Field | What it holds |
|---|---|
| `name` | Disney's display name (`"Yak & Yeti™ Restaurant"`) |
| `location` | Long form, `"<area>, <sub-area>"`: `"Magic Kingdom Park, Fantasyland"`, `"Disney's Polynesian Village Resort, Disney's Polynesian Village Resort"` |
| `seoMenu[]` | One schema.org `Restaurant` per meal period, all with the same `name`, `servesCuisine`, `priceRange` and `makesOffer` |
| `seoMenu[].priceRange` | `"$$$$ (over $60 per adult)"`. Bands: `$` under $15, `$$` $15–34.99, `$$$` $35–59.99, `$$$$` over $60 |
| `seoMenu[].servesCuisine` | One coarse word or two (`"American"`, `"Modern American"`) |
| `seoMenu[].makesOffer.itemOffered[]` | Each meal period with today's `opens` / `closes` times |
| `seoMenu[].hasMenu.url` | Disney's canonical menu URL for that meal (`.../menus/breakfast/`) |
| `mealPeriods[]` | The menu itself: `name` (`Breakfast`, `Lunch`, `Dinner`, `Special`...), `experience`, `serviceStyle`, `groups` |
| `mealPeriods[].experience` | `Character Dining`, `Signature Dining`, `Casual Dining`, `Quick Service Restaurant`, `Bar/Lounge`, `Dinner Show`... |
| `mealPeriods[].serviceStyle` | `Buffet`, `Family-style`, `A la Carte`, `Prix Fixe Menu`, `Quick Service` |
| `mealPeriods[].groups[]` | Menu sections: `name` and `items[]` |
| `groups[].items[]` | `title`, `description`, `prices[]` (`{"withoutTax": 13.29, "type": "Per Serving", "currency": "USD"}`, or empty) |
| `analytics.facility.id` | Disney's facility id (`"90001212"`) |

There is **no** field for dining-plan credits, reservations, Signature/2-credit status, or whether a restaurant takes the plan.

## Examples

### 1900 Park Fare: fixed price written as a sentence

Most character buffets look like this. The price is the item **title**, and `prices` is empty.

```json
{
  "seoMenu": [
    {
      "@type": "Restaurant",
      "name": "1900 Park Fare",
      "servesCuisine": "American",
      "priceRange": "$$$$ (over $60 per adult)",
      "makesOffer": { "itemOffered": [
        { "name": "Breakfast", "hoursAvailable": [{ "opens": "08:00", "closes": "12:00" }] },
        { "name": "Dinner",    "hoursAvailable": [{ "opens": "16:00", "closes": "21:00" }] }
      ] },
      "hasMenu": { "name": "Breakfast", "url": "https://disneyworld.disney.go.com/dining/grand-floridian-resort-and-spa/1900-park-fare/menus/breakfast/" }
    },
    "... one entry per meal period"
  ],
  "name": "1900 Park Fare",
  "location": "Disney's Grand Floridian Resort & Spa, Disney's Grand Floridian Resort & Spa",
  "mealPeriods": [
    {
      "name": "Breakfast",
      "experience": "Character Dining",
      "serviceStyle": "Buffet",
      "groups": [
        { "name": "1900 Park Fare Breakfast Pricing", "items": [
          { "title": "$59 per adult, plus tax and gratuity", "prices": [], "description": "" },
          { "title": "$38 per child, plus tax and gratuity", "prices": [], "description": "" }
        ] },
        { "name": "Breakfast Buffet Offerings (Partial Listing)", "items": [
          { "title": "Bread Pudding with Vanilla Crème Anglaise", "prices": [], "description": "" },
          "..."
        ] }
      ]
    },
    {
      "name": "Dinner",
      "experience": "Character Dining",
      "serviceStyle": "Buffet",
      "groups": [
        { "name": "1900 Park Fare Dinner Pricing", "items": [
          { "title": "$69 per adult, plus tax and gratuity", "prices": [], "description": "" },
          { "title": "$45 per child, plus tax and gratuity", "prices": [], "description": "" }
        ] },
        "..."
      ]
    }
  ],
  "analytics": { "facility": { "name": "1900 Park Fare", "id": "90001212" } }
}
```

Read as `{"breakfast": {"adult": 59, "child": 38}, "dinner": {"adult": 69, "child": 45}}`. Ours had 58/37 and 69/44, and `priceRange` `$$$`.

Variations of the same sentence form that the script also reads: `$66 per adult (ages 10 and up)`, `$41 per Child (Ages 3-9)`, and options
in brackets, `$250 per adult, plus tax and gratuity (Full Course)` (Takumi-Tei).

### Topolino's Terrace: price in the section heading

Breakfast is prix fixe, and the price sits at the end of the **group name**. Dinner at the same restaurant is à la carte, with a price on
each item.

```json
{
  "seoMenu": [{ "name": "Topolino's Terrace – Flavors of the Riviera", "servesCuisine": "French", "priceRange": "$$$ ($35 to $59.99 per adult)", "...": "..." }],
  "location": "Disney's Riviera Resort",
  "mealPeriods": [
    {
      "name": "Breakfast",
      "experience": "Character Dining",
      "serviceStyle": "Prix Fixe Menu",
      "groups": [
        { "name": "Choice of Entrée (Adult 59.00)", "items": [
          { "title": "Quiche Gruyère", "prices": [], "description": "House-made Pancetta, Roasted Potatoes, Gruyère, Field Greens, Lemon Vinaigrette" },
          "..."
        ] },
        { "name": "Kids' Create-Your-Own Entrées (choose one / Child Ages 9 and Under 39.00)", "items": ["..."] },
        "..."
      ]
    },
    {
      "name": "Dinner",
      "experience": "Signature Dining",
      "serviceStyle": "A la Carte",
      "groups": [
        { "name": "Entrées", "items": [
          { "title": "Classic Sole Meunière", "prices": [{ "withoutTax": 59, "type": "Per Serving", "currency": "USD" }], "description": "Capers, Cauliflower, Romanesco, Petite Potatoes" },
          "..."
        ] },
        "..."
      ]
    }
  ]
}
```

Read as `{"breakfast": {"adult": 59, "child": 39}}`. Ours had 52/33. The Sole Meunière's $59 is **not** read as a meal price: à la carte
prices are ignored. Note `experience` differs by meal here: Character Dining at breakfast, Signature Dining at dinner.

### Space 220: a "Pricing" item with a structured price

The third form: an item titled `Adult ... Pricing` / `Children's ... Pricing`, with the amount in `prices[0].withoutTax`.

```json
{
  "seoMenu": [{ "name": "Space 220 Restaurant", "servesCuisine": "Modern American", "priceRange": "$$$ ($35 to $59.99 per adult)", "...": "..." }],
  "location": "EPCOT, World Discovery",
  "mealPeriods": [
    {
      "name": "Dinner",
      "experience": "Casual Dining",
      "serviceStyle": "Prix Fixe Menu",
      "groups": [
        { "name": "Space 220 Adult Pricing", "items": [
          { "title": "Adult Dinner Pricing", "prices": [{ "withoutTax": 84, "type": "Per Serving", "currency": "USD" }],
            "description": "Select one of each: Lift-Offs (Appetizer) + Star Course (Entrée) + Supernova Sweets (Dessert)" }
        ] },
        { "name": "Kids' Space 220 Pricing", "items": [
          { "title": "Children's Dinner Pricing", "prices": [{ "withoutTax": 35, "type": "Per Serving", "currency": "USD" }], "description": "..." }
        ] },
        "..."
      ]
    },
    "... Lunch: Adult 55, Children's 29"
  ]
}
```

Read as `{"lunch": {"adult": 55, "child": 29}, "dinner": {"adult": 84, "child": 35}}`. Ours had dinner adult 79, and `priceRange` `$$$$`.

### Yak & Yeti: à la carte, with the only dining-plan text you will find

Most of our restaurants (`pricing.mode: "sharedAverage"`) look like this: every item has its own price, and there is no per-person meal
price. For these, only `priceRange` is compared.

```json
{
  "seoMenu": [{ "name": "Yak & Yeti Restaurant", "servesCuisine": "American", "priceRange": "$$ ($15 to $34.99 per adult)", "...": "..." }],
  "name": "Yak & Yeti™ Restaurant",
  "location": "Disney's Animal Kingdom Theme Park, Asia",
  "mealPeriods": [
    {
      "name": "Lunch",
      "experience": "Casual Dining",
      "serviceStyle": "A la Carte",
      "groups": [
        { "name": "Small Plates", "items": [
          { "title": "Pork Pot Stickers", "prices": [{ "withoutTax": 13.29, "type": "Per Serving", "currency": "USD" }], "description": "Pan seared or steamed, soy lime dipping sauce" },
          "..."
        ] },
        { "name": "Specialties", "items": [
          { "title": "Bhaktapur Duck", "prices": [{ "withoutTax": 40.99, "type": "Per Serving", "currency": "USD" }],
            "description": "Roasted half duckling, honey Five-Spice glaze, Jasmine rice, stir-fried vegetables (**Not included in the Disney Dining Plan)" },
          "..."
        ] },
        "..."
      ]
    },
    "..."
  ]
}
```

"Not included in the Disney Dining Plan" appears in free text on about 22 items across 9 restaurants (premium entrées and the souvenir
character-cup drink). That is the only dining-plan information in the API, and it is not a complete list.

## The restaurant details endpoint

The data behind a restaurant's own page (`/dining/<location>/<slug>/`), found from the page's network requests:

```
GET https://disneyworld.disney.go.com/finder/api/v1/explorer-service/details-entity-simple/wdw/<slug>/<YYYY-MM-DD>/
```

It takes the menu-URL **slug** (not the facility id; the id gives 404) and a date, needs no login, and opens in a browser, e.g.
<https://disneyworld.disney.go.com/finder/api/v1/explorer-service/details-entity-simple/wdw/ohana/2026-12-06/>. The checker's report and
`--url` print it as `details:`. What the checker reads from it (all under `aagData` unless noted):

| Field | What it holds |
|---|---|
| `type` | `"restaurant"`; anything else is treated as a response the checker does not understand (an error) |
| `discountsModal.sections.diningPlan.plans[]` | Table-service plan only: `{"type": "Table-Service Meals", "entitlements": [[{"mealPeriod": "Breakfast", "quantity": 1}, ...], ...]}`, one entitlement list per entry of `years` (2026, 2027). `quantity` is the table-service credits for that meal: Akershus is 1 at breakfast and 2 at lunch and dinner |
| `qsrDiningPlan` | `"Some Dining Plans Accepted"`: takes quick-service credits (35 of ours) |
| `noDiningPlansAccepted` | `"Dining Plan Meals Not Accepted"` (21 of ours) |
| `reserveCta.href` | `/dine-res/restaurant/<slug>/` when Disney takes reservations; absent for walk-up places |
| `discountsModal.sections.annualPass` | `{"percentage": "10%", "disclaimer": "Discount applies to ... during lunch only ..."}` (75 of ours) |
| `storycards.data[].sections[].copy[]` (top level) | The page's HTML text. The sentences about characters are kept as `characterDining.disneyText`; 1900 Park Fare lists names ("may include: Aladdin, Cinderella, Mirabel, Princess Tiana"), most pages use a sentence ("Lilo and Stitch, along with other friends, ...") |

Seven of ours (Hoop-Dee-Doo's dinner-show page and six lounges) give no dining-plan answer and no booking link; the checker leaves their
`reservations` and `diningPlan` alone rather than reading silence as "no". Character names on the page are prose, so the checker does not
build the lineup from them; see `characterDining` below.

Ravello (Four Seasons Orlando, not a Disney hotel; added 2026-12-06, facility id 17564465 from themeparks.wiki) is in both APIs like
a Disney restaurant. Its character breakfast (Thursday and Saturday only) is priced as "Adult/Child Character Breakfast" items, a form
`disney_menu.py` does not read, so it carries `pricing.menuShowsPrice: false` with the $56/$36 typed in. Disney's page books no table
(`reservations: false`: book with the Four Seasons) and accepts no dining plan (`diningPlan.credit: "none"`).

## What we can update in `dining-data.json`

Checked against all 134 open restaurants on 2026-12-06.

| Our field | API source | Use it? | What the comparison showed |
|---|---|---|---|
| `disneyId` | `analytics.facility.id` | **Yes**, `--apply` fills it | Added to all 134 open restaurants on 2026-12-06 |
| `pricing.meals` (flatRate) | The three price forms above | **Yes**, `--apply` updates it | 18 of 25 had gone up, mostly $1–7 per person. Hoop-Dee-Doo and Victoria & Albert's never show a price on the page: they carry `pricing.menuShowsPrice: false`, so their prices are kept as entered. Diamond Horseshoe dropped its fixed meal for a lounge menu and is now a `sharedAverage` Lounge |
| `lastUpdated` | (the day of the run) | **Yes**, stamped by `--apply` on any restaurant it changes, so a run with no news writes nothing | Replaced `pricing.verifiedDate` on 2026-12-06 |
| `priceRange`, `pricing.averageKey` | `seoMenu[0].priceRange`, first token | **Yes**, `--apply` updates both | 40 differed, both directions. Our `PRICE_RANGE_MIDPOINT` (12/25/48/80) sits inside Disney's bands, so this changes estimates for `sharedAverage` restaurants |
| `menuUrl`, `pricing.sourceUrl` | `seoMenu[0].hasMenu.url` (meal suffix dropped) | **Yes**, `--apply` follows Disney's URL; `sourceUrl` follows only when it was the same page | `check_dining_urls.py` reports links; all resolve as of `058d5b6` |
| `characters` | Any meal with `"Character Dining"` in `mealPeriods[].experience` or `.serviceStyle` (Ravello at the Four Seasons uses the second) | **Yes**, `--apply` updates it | Matched ours for every restaurant |
| `characterDining.meals` | The same, per meal (`["breakfast"]`) | **Yes**, `--apply` keeps it | 'Ohana, Cape May and Topolino's have characters at breakfast only |
| `characterDining.disneyText`, `.disneyTextChanged` | Details page, the sentences about characters | **Yes**, `--apply` keeps the text and dates a change | Recorded for the 12 character restaurants on 2026-12-06 |
| `characterDining.characters[]`, `.theme`, `.rotatingLineup`, `.seasonal`, `.lastVerified` | — (curated: name, costume, emoji, costumeMatch per character) | **No**, a person keeps them | Once `characters[]` exists, the run needs a person when Disney's wording changed after `lastVerified`, or names a character (`scraper/dining/character_names.json`, the base names of the emoji set) missing from the lineup. Our names Disney doesn't mention are fine: Disney usually says "and other friends". Curated for all 13 character restaurants on 2026-12-06 (a check that day flagged none). Each `emoji` is a file in `icons/characters/` (128px heads from the Emoji Blitz set, Disney artwork); `tests/character-icons.test.js` fails on a missing file or an unused one. A costume is filled only when a source states it (empty otherwise); `costumeMatch` is true when the emoji's hat or accessory matches that costume. Hollywood & Vine is `seasonal: true` and carries the December set for now |
| `shortName` | — (curated, optional) | **No**, the checker never writes or flags it | The restaurant's name for the compact phone cards only (the full `name` shows in the open form, the edit screen and on desktop). Set on 17 restaurants whose names wrap badly at 390px (both Rainforest Cafes included); Akershus has none. A Disney rename of `name` leaves it alone, so recheck it then |
| `reservations` | Details page, `reserveCta` | **Yes**, `--apply` updates it when the page is clear | 3 changed on 2026-12-06: Space 220 Lounge and Nomad Lounge now take bookings; Trail's End (now quick service) does not |
| `diningPlan` | Details page | **Yes**, `--apply` updates it when the page is clear | `{"credit": "table", "meals": {"breakfast": 1, "dinner": 2}}`, `{"credit": "quick"}` or `{"credit": "none"}`; absent when Disney says nothing |
| `kidsMenu` | Any `mealPeriods[].groups[]` typed `Kids`, or "kid" / "child" in a group's name or an item's title | **Yes**, `--apply` keeps it, for restaurants that take credits | `false` when no meal has kids' food (33 on 2026-12-25), so the app can say a child on the plan may order an adult meal; absent otherwise (not checked, or it has some), `true` once Disney adds some. Its own field because `diningPlan` is replaced whole |
| `annualPassDiscount` | Details page, `annualPass` | **Yes**, `--apply` updates it | `{"percent": 10, "terms": "..."}` with Disney's conditions as plain text (lunch only, entrées only, guest limits); `null` once Disney drops it |
| `type` | `mealPeriods[].experience` + `serviceStyle` | **Follows Disney's changes** | Disney's wording differs from ours on 15 (our Harambe Market "Quick Service" is Disney's "Quick Service Kiosk"), so ours is kept until Disney's changes, then set to the mapped type (Bar/Lounge → Lounge, Buffet → Buffet, kiosk/snack → Snack, quick-service restaurant → Quick Service, else Table Service) |
| `cuisine` | `seoMenu[0].servesCuisine` | **Follows Disney's changes** | 28 differ and Disney's is coarser ('Ohana "American" vs our "Polynesian"), so ours is kept until Disney's changes, then becomes Disney's |
| `name` | `name` | **Follows Disney's changes** | 4 differ only in typography (`’` vs `'`, a non-breaking space, `™` spacing, The BOATHOUSE's tagline); a real Disney rename renames ours |
| `location` | `location` | **Follows Disney's changes** | Different format (`"Disney's Grand Floridian Resort & Spa, ..."` vs our `"Grand Floridian"`). On a move, ours becomes the location another restaurant at Disney's new place already uses, else a short form (`"Disney's Riviera Resort"` → `"Riviera"`) |
| `notes`, `id` | — | **No** | Not in either response |
| `closed` | A 404 on every slug form | **Hint only** | A 404 also means a renamed slug; check by hand before marking closed |

"Follows Disney's changes" works through a `disney` block on each restaurant: what Disney said at the last run (`name`, `location`,
`cuisine`, `experiences`, `serviceStyles`). The first run only records it. Afterwards, when one of Disney's values differs from the block,
`--apply` updates ours as above and the block with it, and the report line shows both (`Disney cuisine: American -> Italian; our cuisine
Polynesian -> Italian`). So our curated wording stays, but a real change at Disney is never missed.

### Not stored today, but available

- **Meal hours** (`makesOffer.itemOffered[].hoursAvailable`): today's opening times per meal.
- **"Not included in the Disney Dining Plan"** item notes, per restaurant.

## Finding restaurants we don't have

The menu API has no list call. themeparks.wiki (already used for park hours) does:
`GET https://api.themeparks.wiki/v1/entity/e957da41-3552-4cf6-b636-5babc5cbc4e5/children` returns every Walt Disney World entity, 285 of
them `RESTAURANT`, each with `externalId` `"<facility id>;entityType=restaurant"`. Matching those ids against our `disneyId`s gives the
restaurants we lack (151 on 2026-12-06, mostly lounges, kiosks, pool bars and to-go windows), and the menu API accepts each facility id as
`searchTerm` to describe it. No script did this until December 2026.

`scraper/dining/find_new_restaurants.py` does it. It imported 146 on 2026-12-08 (mostly lounges, kiosks, pool bars and to-go windows;
the app hides lounges and snacks that take no reservations until asked, see `docs/dev/redesign.md` "Lounges, snacks and bars").

```sh
python3 scraper/dining/find_new_restaurants.py                  # report only
python3 scraper/dining/find_new_restaurants.py --add            # also append them to data/dining-data.json: review the diff, commit
```

- A listed id is new when no restaurant (closed ones included) has it as `disneyId` and it is not in `IGNORED_IDS` (a breakfast offer
  or dining package of a restaurant we have; add an id there with the reason when a person decides to skip one).
- Each new one costs 2 calls (menu API by facility id, then the details page by the slug of Disney's menu URL), 0.5 s apart, read with
  the same functions the checker uses (`disney_profile`, `type_for`, `details_facts`). The row is thin: `id` (slug of the name), `name`
  (Disney's, without a trailing "— Now Open!" / "—New!"), `location` (ours for the same place, matched on the whole Disney location,
  then its first part, else `short_location`: "Walt Disney World Swan and Dolphin Hotels" → "Swan and Dolphin"), `type` (`type_for`,
  except a name ending "To Go" is Quick Service: Disney files mobile-order windows under the restaurant's own style), `cuisine`,
  `characters`, `reservations` (false when the page is silent), `priceRange`, `menuUrl`, `pricing` (`sharedAverage`), `disneyId`, the
  `disney` block, `lastUpdated`, and `diningPlan` / `annualPassDiscount` only when Disney states them. No `notes`, `shortName`,
  character lineup or child prices.
- 18 of them (to-go windows, some candy shops) have no menu URL in Disney's response (`hasMenu.url` is `"nullmenus/..."`), so no
  `menuUrl` and no details page: no plan or reservation data.
- The report groups them by type and marks **plan unknown** (no `diningPlan`: the app offers every Pay with choice) and **long name**
  (over 30 characters: may wrap on the phone's compact card; consider a `shortName`). A restaurant Disney cannot describe (404, still
  500, no name/location/cuisine/price band) stays out and is listed, as is one whose name matches one of ours (Karamell-Küche was
  closed with no `disneyId`; it got 19624456 and stays closed). Exits 1 when anything could not be described or the list failed.
- **Weekly**: `scrape-dining.yml` runs the report form after publishing (never blocking the publish) and appends new finds to the
  `dining-review` issue and the run summary. Its `propose` job then offers them for approval (next section).

### Approving changes: the review pull request

The `propose` job runs `scraper/dining/propose_review.py` on `main` and, when it changes the file, runs the tests and opens a pull
request from `dining/review`. **Merging it is the approval**; the merge (a push to `main` touching `data/dining-data.json`) publishes.

- It proposes new restaurants, and for a curated character restaurant left for a person: Disney's meals and wording with
  `characterDining.lastVerified` set to today. A name Disney mentions that the lineup lacks is marked **Edit needed**.
- Edit rows in the pull request (`shortName`, deletions). While one is open the job leaves it alone, so newer finds wait.
- Skipping a restaurant takes an `IGNORED_IDS` entry; deleting its row (or closing the pull request) only lasts until the next run.
- Needs the repo setting "Allow GitHub Actions to create and approve pull requests". The Checks workflow does not run on a pull
  request made with the workflow's token, which is why the job tests first.
- Calls per run: 2 per curated character restaurant (13), 1 list call, 2 per new restaurant; none while a pull request is open.

## Running the checks

```sh
python3 scraper/dining/check_dining_urls.py             # links: broken / guess / moved (report only)
python3 scraper/dining/check_dining_data.py           # everything in the table above (report only)
python3 scraper/dining/check_dining_data.py --apply   # the same, written to data/dining-data.json
python3 scraper/dining/check_dining_data.py --url ohana   # print a restaurant's raw-response URLs (menu and details)
```

Both take an optional path to a dining JSON file and print only what differs plus a tally. Report mode exits 1 when anything differs.
`--apply` writes what it can (two-space JSON, non-ASCII kept as is, so the diff shows only real changes) and exits 1 only when something is
left for a person: a line marked "needs a person" (a meal or option on one side only, or a character lineup to re-verify), `unpriced`,
`missing` or `error`. A second run straight after finds nothing.

`check_dining_urls.py` checks the menu links in `data/dining-data.json` against Disney's menu API (the menu pages themselves return 200 for any slug); on a 404 it takes a slug part off the end, then the front, and retries.

## Publishing

`.github/workflows/scrape-dining.yml` (Mondays 8:30 UTC, after the events scrape, by hand, and when the file changes on `main`) publishes the checked data the same way
events are published: to `dining-data.json` on the `data` branch. The repo's `data/dining-data.json` stays the **curated source** and is
never committed to `main` by the workflow; a person edits it (or merges the review pull request, or runs `--apply` locally and commits).

```sh
python3 scraper/dining/check_dining_data.py data/dining-data.json --out dining-data.json \
    --previous old-dining-data.json --report dining-report.md --review dining-review.md
```

- `--out` applies every change it can to a copy and writes that (`--apply` behaviour, never the repo file). The pure parts live in
  `scraper/dining/publish_dining.py`.
- **Dates** are set against `--previous` (the last published file, `git show origin/data:dining-data.json`), because the repo copy never
  takes the checker's changes and would otherwise re-date them every week: `lastUpdated` stays the published one unless something in the
  restaurant differs from it (then today); `characterDining.disneyTextChanged` stays the published one while Disney's wording is the
  one already published. A restaurant not in the previous file keeps what the checker gave it.
- **Guardrails** (`publish_dining.py`): nothing is written, and the run exits 1, when more than 10% of the checked restaurants are
  `missing`/`error` (Disney's API down or changed), fewer than 200 are open (281 since the December 2026 import), or any restaurant lacks `id`, `name`,
  `location`, `type`, `cuisine`, `priceRange` or `pricing`. The `data` branch then keeps last week's file.
- **Needs a person** (a "needs a person" line, `unpriced`, `missing`, `error`, character lineups to re-verify) does **not** block
  publishing. `--review` is written only then, and the workflow keeps **one** open issue labelled `dining-review`, rewriting its body each
  run and closing it once a run finds nothing. `--report` (every restaurant that changed, plus the tally) goes to the run summary.
- A failed run sends Pushover (same secrets as the events scrape); a needs-a-person run does not.
- `scraper/publish-data.sh <file>` commits the file on top of `origin/data`, leaving the other file there alone, and never force-pushes
  (retries when the other workflow pushed first). Both workflows use it and share the `publish-data` concurrency group.

The app (`js/app/app-core.js`, `diningDataSources`) loads the published copy on the live site and falls back to the repo copy; on
`localhost` / `file://` it loads the repo copy first, so curation shows at once. The weekly schedule only runs from `main` (GitHub runs
schedules on the default branch).
