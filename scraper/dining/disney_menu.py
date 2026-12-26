"""Read Disney's menu API response (/dining/dinemenu/api/menu?searchTerm=<disneyId or slug>): fixed meal prices, the price band,
the facility id, and what Disney says about the restaurant (name, location, cuisine, experiences, service styles).

Pure functions over the parsed JSON; used by check_dining_data.py. Disney writes fixed prices three ways, all read here:
  an item titled "$59 per adult, plus tax and gratuity" (an option name may follow in brackets: "(Full Course)");
  a section heading ending "(Adult 59.00)" / "(... Child Ages 9 and Under 39.00)";
  an item titled "Adult Lunch Pricing" / "Children's Lunch Pricing" with a structured price.
"""

import re

MEALS = ('breakfast', 'brunch', 'lunch', 'dinner')
NUMBER = r'(\d+(?:\.\d+)?)'
PER_PERSON = re.compile(r'\$' + NUMBER + r' per (adult|child)\b', re.I)
HEADING_PRICE = re.compile(r'\b(adult|child)\b[^()]*?\s\$?' + NUMBER + r'\)', re.I)
PRICING_ITEM = re.compile(r"^(adult|child)(?:ren)?(?:'s)?\b.*\bpricing$", re.I)
AGE_NOTE = re.compile(r'\bages?\b|\d\s*-\s*\d|\bguests?\b', re.I)
SNACK_EXPERIENCES = {'Quick Service Kiosk', 'Snack', 'Cart/Kiosk', 'Festival Kiosk'}


def money(text):
    value = float(text)
    return int(value) if value.is_integer() else value


def option_name(title):
    """The bracketed option in a price line ("Full Course"), ignoring age notes like "(ages 3-9)"."""
    names = [p.strip() for p in re.findall(r'\(([^()]*)\)', title) if not AGE_NOTE.search(p)]
    return names[0] if names else None


def item_prices(item):
    """[(who, amount, option)] read from one menu item."""
    title = (item.get('title') or '').strip()
    found = [(who.lower(), money(n), option_name(title)) for n, who in PER_PERSON.findall(title)]
    m = PRICING_ITEM.match(title)
    prices = item.get('prices') if isinstance(item.get('prices'), list) else []
    if not found and m and prices and isinstance(prices[0], dict) and prices[0].get('withoutTax') is not None:
        found.append((m.group(1).lower(), money(str(prices[0]['withoutTax'])), None))
    return found


def group_prices(group):
    """[(who, amount, option)] from a section heading and its items."""
    found = [(who.lower(), money(n), None) for who, n in HEADING_PRICE.findall(group.get('name') or '')]
    for item in group.get('items') or []:
        if isinstance(item, dict):
            found += item_prices(item)
    return found


def add_price(meal, who, amount, option):
    if option is None:
        meal.setdefault(who, amount)
        return
    options = meal.setdefault('options', [])
    entry = next((o for o in options if o['name'] == option), None)
    if entry is None:
        entry = {'name': option}
        options.append(entry)
    entry.setdefault(who, amount)


def disney_meals(data):
    """{meal: {'adult': n, 'child': n} or {'options': [...]}} for the meal periods that state a fixed price."""
    meals = {}
    for period in data.get('mealPeriods') or []:
        name = (period.get('name') or '').strip().lower()
        if name not in MEALS:
            continue
        for group in period.get('groups') or []:
            for who, amount, option in group_prices(group):
                add_price(meals.setdefault(name, {}), who, amount, option)
    return meals


KIDS = re.compile(r'\b(?:kids?|child(?:ren)?)\b', re.I)


def has_kids_menu(data):
    """Whether any meal period lists kids' food: a group Disney types "Kids", or "kid" / "child" in a group's name or an item's title
    ("Kids' Meals", "$45 per child", "Turkey Sandwich Kid's Pack"). None when the menu lists nothing at all."""
    groups = [g for p in data.get('mealPeriods') or [] if isinstance(p, dict) for g in p.get('groups') or [] if isinstance(g, dict)]
    if not groups:
        return None
    titles = [i.get('title') for g in groups for i in g.get('items') or [] if isinstance(i, dict)]
    texts = [str(g.get(k) or '') for g in groups for k in ('type', 'name')] + [str(t or '') for t in titles]
    return any(KIDS.search(t) for t in texts)


def first_seo(data):
    seo = data.get('seoMenu')
    return seo[0] if isinstance(seo, list) and seo and isinstance(seo[0], dict) else {}


def disney_price_range(data):
    text = (first_seo(data).get('priceRange') or '').strip()
    return text.split()[0] if text.startswith('$') else None


def disney_id(data):
    facility = (data.get('analytics') or {}).get('facility') if isinstance(data.get('analytics'), dict) else None
    value = facility.get('id') if isinstance(facility, dict) else None
    return str(value) if value else None


def text_or_none(value):
    return value.strip() or None if isinstance(value, str) else None


def disney_profile(data):
    """What Disney says about the restaurant beyond prices: the `disney` block we keep."""
    periods = [p for p in data.get('mealPeriods') or [] if isinstance(p, dict)]
    return {
        'name': text_or_none(data.get('name')),
        'location': text_or_none(data.get('location')),
        'cuisine': text_or_none(first_seo(data).get('servesCuisine')),
        'experiences': sorted({p['experience'] for p in periods if isinstance(p.get('experience'), str)}),
        'serviceStyles': sorted({p['serviceStyle'] for p in periods if isinstance(p.get('serviceStyle'), str)}),
    }


def type_for(profile):
    """Our type for Disney's experiences/serviceStyles (Lounge, Buffet, Snack, Quick Service, Table Service)."""
    experiences, styles = set(profile['experiences']), set(profile['serviceStyles'])
    if 'Bar/Lounge' in experiences:
        return 'Lounge'
    if 'Buffet' in styles:
        return 'Buffet'
    if experiences & SNACK_EXPERIENCES:
        return 'Snack'
    if 'Quick Service Restaurant' in experiences or 'Quick Service' in styles:
        return 'Quick Service'
    return 'Table Service'


def short_location(location):
    """ "Disney's Riviera Resort" -> "Riviera"; "Magic Kingdom Park, Fantasyland" -> "Magic Kingdom";
    "Walt Disney World Swan and Dolphin Hotels" -> "Swan and Dolphin"."""
    first = re.sub(r"^(?:Disney's|Walt Disney World)\s+", '', (location or '').split(',')[0].strip())
    return re.sub(r'\s+(Theme Park|Water Park|Park|Resort(?: & Spa)?|Resorts|Hotels?)$', '', first) or None
