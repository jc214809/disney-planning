"""Read Disney's restaurant details endpoint: the data behind a restaurant's own page (reservations, dining-plan acceptance,
the Annual Passholder discount).

    GET https://disneyworld.disney.go.com/finder/api/v1/explorer-service/details-entity-simple/wdw/<slug>/<YYYY-MM-DD>/

It takes the menu-URL slug (not the facility id) and a date, and opens in a browser too. Used by check_dining_data.py.
"""

import html
import re

HOST = 'https://disneyworld.disney.go.com'
TABLE_SERVICE_PLAN = 'Table-Service Meals'
# A sentence on the restaurant page that talks about characters (the rest is food and decor).
CHARACTER_CUE = re.compile(
    r'\b(characters?|friends|pals|princess(?:es)?|meet|visit|appear|appearances|greet|autographs?|photos?|join|may include|hosts?)\b', re.I
)


def details_url(slug, date):
    return f'{HOST}/finder/api/v1/explorer-service/details-entity-simple/wdw/{slug}/{date}/'


def restaurant_page(data):
    """The response's aagData block when it describes a restaurant, else None (an odd or changed response)."""
    page = data.get('aagData') if isinstance(data, dict) else None
    return page if isinstance(page, dict) and page.get('type') == 'restaurant' else None


def _dict(value):
    return value if isinstance(value, dict) else {}


def entitlements_for_year(plan, years, year):
    """The plan's entitlement list for year (the lists line up with `years`), else the last one."""
    lists = plan.get('entitlements') if isinstance(plan.get('entitlements'), list) else []
    if year in years and years.index(year) < len(lists):
        return lists[years.index(year)]
    return lists[-1] if lists else []


def table_credits(page, year):
    """{meal: table-service credits} from the page's dining-plan table, or {} when it lists none."""
    section = _dict(_dict(_dict(page.get('discountsModal')).get('sections')).get('diningPlan'))
    years = section.get('years') if isinstance(section.get('years'), list) else []
    meals = {}
    for plan in section.get('plans') or []:
        if not isinstance(plan, dict) or plan.get('type') != TABLE_SERVICE_PLAN:
            continue
        for entry in entitlements_for_year(plan, years, year):
            if isinstance(entry, dict) and isinstance(entry.get('mealPeriod'), str) and isinstance(entry.get('quantity'), int):
                meals[entry['mealPeriod'].lower()] = entry['quantity']
    return meals


def dining_plan(page, year):
    """{'credit': 'table', 'meals': {...}} | {'credit': 'quick'} | {'credit': 'none'}, or None when the page says nothing."""
    meals = table_credits(page, year)
    if meals:
        return {'credit': 'table', 'meals': meals}
    if 'qsrDiningPlan' in page:
        return {'credit': 'quick'}
    if 'noDiningPlansAccepted' in page:
        return {'credit': 'none'}
    return None


def plain_text(value):
    """Disney's HTML snippet as one line of plain text."""
    text = html.unescape(re.sub(r'<[^>]+>', ' ', value if isinstance(value, str) else ''))
    return re.sub(r'\s+', ' ', text).strip()


def annual_pass_discount(page):
    """{'percent': 10, 'terms': '...'} from the page's Annual Passholder section, or None when it has none."""
    section = _dict(_dict(_dict(page.get('discountsModal')).get('sections')).get('annualPass'))
    m = re.match(r'\s*(\d+(?:\.\d+)?)\s*%', str(section.get('percentage') or ''))
    if not m:
        return None
    percent = float(m.group(1))
    discount = {'percent': int(percent) if percent.is_integer() else percent}
    terms = plain_text(section.get('disclaimer'))
    return discount | {'terms': terms} if terms else discount


def story_text(data):
    """The page's story-card copy as plain text, list items joined with commas and each paragraph ending a sentence."""
    cards = _dict(data.get('storycards')).get('data')
    copy = []
    for card in cards if isinstance(cards, list) else []:
        for section in _dict(card).get('sections') or []:
            copy += [c for c in _dict(section).get('copy') or [] if isinstance(c, str)]
    raw = re.sub(r'</li>\s*<li>', ', ', ' '.join(copy))
    text = plain_text(re.sub(r'</(?:p|li|ul)>', '. ', raw))
    return re.sub(r'([.!?:])(\s*\.)+', r'\1', text)


def character_text(data):
    """The page's sentences about characters, joined, or None. Disney's wording; the checker watches it for changes."""
    sentences = [s.strip() for s in re.split(r'(?<=[.!?])\s+', story_text(data)) if CHARACTER_CUE.search(s)]
    return ' '.join(sentences) or None


def takes_reservations(page):
    cta = page.get('reserveCta')
    return isinstance(cta, dict) and '/dine-res/' in (cta.get('href') or '')


def details_facts(data, year):
    """What the page tells us, or None when the response is not a restaurant page.

    {'reservations': bool, 'diningPlan': {...}} with each key only when the page is clear about it: a page with a booking link
    takes reservations; a page with a dining-plan answer but no booking link does not; a page with neither (a dinner show or
    lounge Disney books some other way) says nothing about those two. 'annualPassDiscount' is always there: the discount, or
    None when the page lists none. 'characterText' is always there too: character_text, or None.
    """
    page = restaurant_page(data)
    if page is None:
        return None
    facts = {'annualPassDiscount': annual_pass_discount(page), 'characterText': character_text(data)}
    plan = dining_plan(page, year)
    if plan is not None:
        facts['diningPlan'] = plan
    if plan is not None or takes_reservations(page):
        facts['reservations'] = takes_reservations(page)
    return facts
