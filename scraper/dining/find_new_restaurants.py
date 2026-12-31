#!/usr/bin/env python3
"""Find Walt Disney World restaurants missing from data/dining-data.json, and optionally add them.

Disney's menu API has no list call, so the list comes from themeparks.wiki (already used for park hours): one call returns every
WDW entity, the RESTAURANT ones with externalId "<facility id>;entityType=restaurant". A facility id that is not any restaurant's
disneyId (closed ones included) and not in IGNORED_IDS is new. Each new one is described from the same two Disney endpoints
check_dining_data.py reads: the menu API (searchTerm = facility id: name, location, cuisine, type, price band, menu link,
character meals) and the details page (reservations, dining plan, Annual Pass discount; details_facts in disney_details.py).

    python3 scraper/dining/find_new_restaurants.py                     # report only
    python3 scraper/dining/find_new_restaurants.py --add               # also add them to data/dining-data.json (review the diff)
    python3 scraper/dining/find_new_restaurants.py --report new.md     # the Markdown report (written only when there is news)

The weekly workflow runs the report form, and propose_review.py opens a pull request with the rows for a person to merge.
Added rows are thin: no notes, character lineup, shortName or child prices. The report marks the ones that need a look:
"plan unknown" (Disney's page says nothing about the dining plan, so the app offers every Pay with choice) and "long name"
(may wrap on the phone's compact card: consider a shortName). Exits 1 when the list could not be fetched or a restaurant could
not be described (it stays out of the file and is listed); 0 otherwise, new restaurants or not.

API calls per run: 1 list call + 2 per new restaurant (menu + details), 0.5 s apart.
"""

import argparse
import datetime
import importlib.util
import json
import re
import sys
import time
from pathlib import Path


def _sibling(name):
    """Load a module from this folder by path (the scraper folders are not packages)."""
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parent / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


check = _sibling('check_dining_data')
details = _sibling('disney_details')
menu = check.menu
urls = check.urls

THEMEPARKS_URL = 'https://api.themeparks.wiki/v1/entity/e957da41-3552-4cf6-b636-5babc5cbc4e5/children'
LONG_NAME = 30  # characters; longer names may wrap on the phone's compact card (Akershus, 30, just fits)
TYPE_ORDER = ('Table Service', 'Buffet', 'Quick Service', 'Lounge', 'Snack')
NAME_TAG = re.compile(r'\s*[—–-]+\s*(?:Now Open|New)!?\s*$', re.I)  # "Hurly-Burly — Now Open!", "La Poutinerie—New!"
TO_GO = re.compile(r'\bto go$', re.I)  # mobile-order windows; Disney files them under the restaurant's own service style

# Facility ids themeparks.wiki lists that are not restaurants to add: {id: why}. Add one here when a person decides to skip it.
IGNORED_IDS = {
    '412457749': 'Kidani Village Breakfast at Sanaa: a breakfast offer of Sanaa, which we have',
    '412759581': 'Shiki-Sai Fireworks Dining Package: a package, booked as Shiki-Sai',
    '412514021': 'Wailulu Bar & Grill Breakfast: the breakfast menu of Wailulu Bar & Grill',
}


def listed_restaurants(data):
    """[(facility id, name)] for every RESTAURANT entity in the themeparks.wiki children response."""
    children = data.get('children') if isinstance(data, dict) else None
    found = []
    for entity in children if isinstance(children, list) else []:
        if not isinstance(entity, dict) or entity.get('entityType') != 'RESTAURANT':
            continue
        facility = str(entity.get('externalId') or '').split(';')[0].strip()
        if facility.isdigit():
            found.append((facility, entity.get('name') or facility))
    return found


def new_restaurants(listed, restaurants, ignored=None):
    """The listed (facility id, name) pairs that are neither a restaurant's disneyId nor ignored, first of each id kept."""
    known = {str(r.get('disneyId')) for r in restaurants if r.get('disneyId')} | set(ignored if ignored is not None else IGNORED_IDS)
    new = {}
    for facility, name in listed:
        if facility not in known:
            new.setdefault(facility, name)
    return list(new.items())


def slug_id(name, taken):
    """Our id for a new restaurant: its name as a slug ("Cítricos Lounge" -> "citricos-lounge"), made unique against taken."""
    plain = name.lower().translate(str.maketrans('áàâäãéèêëíìîïóòôöõúùûüñç', 'aaaaaeeeeiiiiooooouuuunc'))
    base = re.sub(r'[^a-z0-9]+', '-', plain.replace('&', ' and ')).strip('-') or 'restaurant'
    slug, n = base, 2
    while slug in taken:
        slug, n = f'{base}-{n}', n + 1
    return slug


def place_for(location, places):
    """Our location for Disney's: the one a restaurant at the same place uses (the whole string, else its first part, so
    "Disney's Polynesian Village Resort, Disney's Polynesian Villas & Bungalows" finds "Polynesian"), else a short form."""
    if location in places:
        return places[location]
    first = location.split(',')[0].strip()
    same = [ours for theirs, ours in places.items() if theirs.split(',')[0].strip() == first]
    return same[0] if same else menu.short_location(location)


def our_type(name, profile):
    return 'Quick Service' if TO_GO.search(name) else menu.type_for(profile)


def build_row(facility, data, facts, places, taken, today):
    """Our dining-data.json row from the menu response and the details facts (None when there was no page), or (None, why)."""
    profile = menu.disney_profile(data)
    price_range, menu_url = menu.disney_price_range(data), check.disney_menu_url(data)
    wanted = (('name', profile['name']), ('location', profile['location']), ('cuisine', profile['cuisine']), ('price range', price_range))
    missing = [k for k, v in wanted if not v]
    if missing:
        return None, f'Disney gives no {", ".join(missing)}'
    facts, name = facts or {}, NAME_TAG.sub('', profile['name'])
    row = {
        'id': slug_id(name, taken),
        'name': name,
        'location': place_for(profile['location'], places),
        'type': our_type(name, profile),
        'cuisine': profile['cuisine'],
        'characters': bool(check.character_meals(data)),
        'reservations': bool(facts.get('reservations')),
        'priceRange': price_range,
        'menuUrl': menu_url,
        'pricing': {'mode': 'sharedAverage', 'currency': 'USD', 'averageKey': price_range, 'sourceUrl': menu_url},
        'disneyId': menu.disney_id(data) or facility,
        'disney': profile,
        'lastUpdated': today,
    }
    if menu_url is None:
        del row['menuUrl'], row['pricing']['sourceUrl']
    if facts.get('diningPlan'):
        row['diningPlan'] = facts['diningPlan']
    if check.compare_kids_menu(row, data):
        row['kidsMenu'] = False
    if facts.get('annualPassDiscount'):
        row['annualPassDiscount'] = facts['annualPassDiscount']
    return row, None


def describe(facility, get, places, taken, today):
    """(row, None) for a new restaurant, or (None, why) when Disney could not describe it."""
    data, problem = check.fetch_json(get, urls.API + facility)
    if problem:
        return None, f'menu API: {problem[1]}'
    slug = check.details_slug({}, data)
    facts = None
    if slug:
        page, problem = check.fetch_details(get, slug, today)
        if problem:
            return None, f'details page {slug}: {problem[1]}'
        facts = details.details_facts(page, int(today[:4]))
    return build_row(facility, data, facts, places, taken, today)


def same_name(row, restaurants):
    """Why not to add row when we already have a restaurant of that name (one closed before Disney gave us its id), else None."""
    key = row['name'].casefold()
    match = next((r for r in restaurants if (r.get('name') or '').casefold() == key), None)
    if match is None:
        return None
    state = 'closed' if match.get('closed') else 'open'
    return f'same name as our "{match.get("id")}" ({state}): give that row disneyId {row["disneyId"]} instead of adding one'


def find(restaurants, listed, get, delay, today):
    """({'rows': [...], 'failed': [(facility, name, why)]}) for every new listed restaurant."""
    places, taken = check.place_names(restaurants), {r.get('id') for r in restaurants}
    found = {'rows': [], 'failed': []}
    for i, (facility, name) in enumerate(new_restaurants(listed, restaurants)):
        if i and delay:
            time.sleep(delay)
        row, why = describe(facility, get, places, taken, today)
        why = why or same_name(row, restaurants)
        if why:
            found['failed'].append((facility, name, why))
            continue
        taken.add(row['id'])
        found['rows'].append(row)
    return found


# ---- reporting -----------------------------------------------------------------------------------------------------


def flags(row):
    """What a person should look at for an added row."""
    marks = [] if row.get('diningPlan') else ['plan unknown']
    return marks + (['long name: consider a shortName'] if len(row['name']) > LONG_NAME else [])


def row_line(row):
    plan = (row.get('diningPlan') or {}).get('credit')
    ap = row.get('annualPassDiscount')
    facts = [row['location'], row['priceRange'], f'plan: {plan}' if plan else '', f'AP {ap["percent"]}%' if ap else '']
    facts += ['reservations' if row['reservations'] else '', 'characters' if row['characters'] else '']
    marks = flags(row)
    return f'- {row["name"]} ({row["disneyId"]}): ' + ' · '.join(f for f in facts if f) + (f' **[{"; ".join(marks)}]**' if marks else '')


def type_rank(kind):
    return TYPE_ORDER.index(kind) if kind in TYPE_ORDER else len(TYPE_ORDER)


def report_markdown(found, added):
    """The Markdown report: new restaurants grouped by type, then the ones Disney could not describe."""
    rows, failed = found['rows'], found['failed']
    verb = 'added to data/dining-data.json' if added else 'not in data/dining-data.json'
    lines = [f'## New restaurants: {len(rows)} {verb}', '']
    if not added and rows:
        lines += ['Approve them in the pull request labelled "Dining data: changes to approve" (opened by the same workflow run).', '']
    for kind in sorted({r['type'] for r in rows}, key=type_rank):
        group = sorted((r for r in rows if r['type'] == kind), key=lambda r: r['name'])
        lines += [f'### {kind} ({len(group)})', ''] + [row_line(r) for r in group] + ['']
    if failed:
        lines += [f'### Could not describe ({len(failed)})', ''] + [f'- {name} ({facility}): {why}' for facility, name, why in failed]
        lines += ['', 'A restaurant that is not one to add goes in `IGNORED_IDS` in `scraper/dining/find_new_restaurants.py`.', '']
    return '\n'.join(lines)


# ---- running -------------------------------------------------------------------------------------------------------


def fetch_listed(get):
    """(listed, None) from themeparks.wiki, or (None, why)."""
    data, problem = check.fetch_json(get, THEMEPARKS_URL)
    if problem:
        return None, f'themeparks.wiki: {problem[1]}'
    listed = listed_restaurants(data)
    return (listed, None) if listed else (None, 'themeparks.wiki listed no restaurants')


def parse_args(argv):
    parser = argparse.ArgumentParser(description='Find WDW restaurants missing from data/dining-data.json.')
    parser.add_argument('path', nargs='?', type=Path, default=urls.DEFAULT_DATA, help='dining JSON file (default: data/dining-data.json)')
    parser.add_argument('--add', action='store_true', help='add the new restaurants to the file')
    parser.add_argument('--report', type=Path, help='write the Markdown report here (only when something is new or failed)')
    return parser.parse_args(argv)


def main(argv=None, get=None, delay=check.DELAY_SECONDS, today=None):
    args = parse_args(sys.argv[1:] if argv is None else argv)
    get, today = get or urls.fetch_retrying, today or datetime.date.today().isoformat()
    restaurants = json.loads(args.path.read_text(encoding='utf-8'))
    listed, problem = fetch_listed(get)
    if problem:
        print(f"Couldn't check for new restaurants: {problem}", file=sys.stderr)
        if args.report:
            args.report.write_text(f"## New restaurants\n\nCouldn't check for new restaurants: {problem}\n", encoding='utf-8')
        return 1
    found = find(restaurants, listed, get, delay, today)
    text = report_markdown(found, args.add)
    print(text)
    if args.add and found['rows']:
        args.path.write_text(json.dumps(restaurants + found['rows'], indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    if args.report and (found['rows'] or found['failed']):
        args.report.write_text(text, encoding='utf-8')
    return 1 if found['failed'] else 0


if __name__ == '__main__':
    sys.exit(main())
