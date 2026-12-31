#!/usr/bin/env python3
"""Check data/dining-data.json against Disney's menu API, and optionally update it.

Uses the same API as check_dining_urls.py (/dining/dinemenu/api/menu?searchTerm=<term>), looking each restaurant up by its
disneyId (Disney's facility id) when it has one, else by its menuUrl slug, and compares:

- disneyId with the response's facility id (filled in when missing);
- menuUrl with Disney's canonical menu URL (pricing.sourceUrl follows when it pointed at the same page);
- every restaurant's priceRange with the API's ("$$$$ (over $60 per adult)" -> "$$$$"), and averageKey with it for sharedAverage;
- each fixed-price (pricing.mode "flatRate") restaurant's per-meal adult/child prices;
- characters with whether any meal is Disney "Character Dining" (in either experience or serviceStyle), and for character
  restaurants characterDining.meals (those meals) and characterDining.disneyText (the details page's sentences about
  characters). Once a lineup is curated (characterDining.characters), two things need a person: Disney's wording changed after
  characterDining.lastVerified (disneyTextChanged records when), or Disney's wording names a character (character_names.json)
  missing from our lineup;
- reservations and diningPlan from the restaurant's details page (disney_details.py), when the page is clear about them:
  diningPlan is {"credit": "table", "meals": {"breakfast": 1, "dinner": 2}} (table-service credits per meal), {"credit": "quick"}
  or {"credit": "none"}; a restaurant whose page says nothing keeps what it has; annualPassDiscount is {"percent": 10, "terms": "..."}
  (Disney's conditions, as plain text), or null once Disney drops it;
- kidsMenu for a restaurant that takes dining plan credits: false when no meal on Disney's menu has kids' food (a child on the plan can
  then order an adult meal); absent until Disney has none, true once it has some again;
- name, location, cuisine and type by following Disney's changes, not Disney's wording. Each restaurant keeps a `disney` block of what
  Disney said last time (name, location, cuisine, experiences, serviceStyles). Our values stay as written until Disney's value changes;
  then ours becomes Disney's new name/cuisine, the location another restaurant at Disney's new location already uses (else a short
  form of it), or the type Disney's experiences/serviceStyles map to. The first run only records the block.

Reading the two responses lives in disney_menu.py (menu API: the three ways Disney writes a fixed price) and disney_details.py.
A flatRate restaurant whose menu states no price is reported "unpriced", unless pricing.menuShowsPrice is false (Disney never lists
it there; the price is kept as entered).

    python3 scraper/dining/check_dining_data.py [--apply] [path/to/dining-data.json]
    python3 scraper/dining/check_dining_data.py --url ohana     # print the raw-response URL; open it in a browser

Every restaurant in the report also shows its raw-response URLs: the menu API (looked up by disneyId) and the details page.

Without --apply it only reports, and exits 1 when anything differs or could not be checked. With --apply it writes every change it
can make (stamping lastUpdated on each restaurant it changes), and exits 1 only when something is left for a
person: a "review" line (a meal or option on one side only), unpriced, missing or error.

    python3 scraper/dining/check_dining_data.py --out dining-data.json --previous old-dining-data.json \\
        --report dining-report.md --review dining-review.md

--out is what the scrape-dining workflow publishes to the `data` branch: it applies every change to a copy and writes that,
never the repo file (publish_dining.py: dates against the last published file, guardrails). It exits 1, writing nothing, when
a guardrail trips; needs-a-person items go to --review and do not block it.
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


urls = _sibling('check_dining_urls')
details = _sibling('disney_details')
menu = _sibling('disney_menu')
publish = _sibling('publish_dining')

DEFAULT_DATA = urls.DEFAULT_DATA
DELAY_SECONDS = urls.DELAY_SECONDS
NEEDS_PERSON = publish.NEEDS_PERSON
CHARACTER_DINING = 'Character Dining'
FOLLOWED = {'name': ('name',), 'location': ('location',), 'cuisine': ('cuisine',), 'type': ('experiences', 'serviceStyles')}


def disney_menu_url(data):
    """Disney's /menus/ URL for the restaurant (any meal suffix dropped), or None."""
    has_menu = menu.first_seo(data).get('hasMenu')
    m = urls.MENU_URL.match(has_menu.get('url') or '') if isinstance(has_menu, dict) else None
    return m.group(0) if m else None


def place_names(restaurants):
    """{Disney location: our location}, learned from the restaurants whose `disney` block is recorded."""
    places = {}
    for r in restaurants:
        before = r.get('disney') if isinstance(r.get('disney'), dict) else {}
        if before.get('location') and r.get('location'):
            places.setdefault(before['location'], r['location'])
    return places


# ---- comparing: each change is {'text', 'sets': [(path, value)]}; no sets = left for a person ----------------------


def change(text, *sets):
    return {'text': text, 'sets': list(sets)}


def compare_amounts(label, ours, theirs, path):
    """A change per adult/child price Disney states that differs from ours."""
    return [
        change(f'{label}{who} {ours.get(who)} -> {theirs[who]}', (path + (who,), theirs[who]))
        for who in ('adult', 'child')
        if who in theirs and ours.get(who) != theirs[who]
    ]


def compare_options(meal, ours, theirs):
    mine = {o.get('name'): i for i, o in enumerate(ours.get('options') or []) if isinstance(o, dict)}
    changes = []
    for option in theirs['options']:
        if option['name'] not in mine:
            changes.append(change(f'{meal}: Disney has option "{option["name"]}", we do not'))
        else:
            i = mine[option['name']]
            changes += compare_amounts(f'{meal} {option["name"]} ', ours['options'][i], option, ('pricing', 'meals', meal, 'options', i))
    return changes


def meal_order(meal):
    return menu.MEALS.index(meal) if meal in menu.MEALS else len(menu.MEALS)


def compare_meals(ours, theirs):
    """Changes between our pricing.meals and Disney's."""
    changes = []
    for meal in sorted(set(ours) | set(theirs), key=meal_order):
        if meal not in theirs:
            changes.append(change(f"{meal}: no price on Disney's menu (we have {json.dumps(ours[meal])})"))
        elif meal not in ours:
            changes.append(
                change(f'{meal}: Disney lists {json.dumps(theirs[meal])}, we have none', (('pricing', 'meals', meal), theirs[meal]))
            )
        elif 'options' in theirs[meal]:
            changes += compare_options(meal, ours[meal], theirs[meal])
        else:
            changes += compare_amounts(f'{meal} ', ours[meal], theirs[meal], ('pricing', 'meals', meal))
    return changes


def compare_identity(restaurant, data):
    """disneyId and menuUrl (with sourceUrl when it pointed at the same page)."""
    changes = []
    facility = menu.disney_id(data)
    if facility and restaurant.get('disneyId') != facility:
        changes.append(change(f'disneyId {restaurant.get("disneyId")} -> {facility}', (('disneyId',), facility)))
    canonical = disney_menu_url(data)
    ours = urls.MENU_URL.match(restaurant.get('menuUrl') or '')
    if canonical and ours and ours.group(0) != canonical:
        sets = [(('menuUrl',), canonical)]
        if (restaurant.get('pricing') or {}).get('sourceUrl') == restaurant.get('menuUrl'):
            sets.append((('pricing', 'sourceUrl'), canonical))
        changes.append(change(f'menuUrl {restaurant.get("menuUrl")} -> {canonical}', *sets))
    return changes


def compare_price_range(restaurant, data):
    price_range = menu.disney_price_range(data)
    if not price_range or price_range == restaurant.get('priceRange'):
        return []
    sets = [(('priceRange',), price_range)]
    if (restaurant.get('pricing') or {}).get('mode') == 'sharedAverage':
        sets.append((('pricing', 'averageKey'), price_range))
    return [change(f'priceRange {restaurant.get("priceRange")} -> {price_range}', *sets)]


def character_meals(data):
    """The meals Disney labels "Character Dining", lowercase, in meal order. Disney uses either field: Ravello's breakfast is
    experience "Dining Event" with serviceStyle "Character Dining"."""
    meals = {
        p['name'].strip().lower()
        for p in data.get('mealPeriods') or []
        if isinstance(p, dict) and isinstance(p.get('name'), str) and CHARACTER_DINING in (p.get('experience'), p.get('serviceStyle'))
    }
    return sorted(meals, key=meal_order)


def compare_characters(restaurant, data):
    if not data.get('mealPeriods'):
        return []
    has = bool(character_meals(data))
    if bool(restaurant.get('characters')) == has:
        return []
    return [change(f'characters {restaurant.get("characters")} -> {has}', (('characters',), has))]


def takes_credits(restaurant):
    return (restaurant.get('diningPlan') or {}).get('credit') in ('quick', 'table')


def compare_kids_menu(restaurant, data):
    """kidsMenu, for restaurants on the dining plan: only false says anything (no kids' food), so a missing one is not filled with true."""
    has = menu.has_kids_menu(data)
    if has is None or not takes_credits(restaurant) or restaurant.get('kidsMenu', True) == has:
        return []
    return [change(f'kidsMenu {restaurant.get("kidsMenu")} -> {has}', (('kidsMenu',), has))]


def known_names():
    """Character base names (from the emoji set: scraper/dining/character_names.json), for spotting names in Disney's text."""
    if not hasattr(known_names, 'cache'):
        known_names.cache = json.loads((Path(__file__).resolve().parent / 'character_names.json').read_text(encoding='utf-8'))
    return known_names.cache


def names_in(text):
    """Known character names in text, a longer name ("Mickey Mouse") standing for any shorter one inside it."""
    pattern = r'(?<![\w-]){}(?![\w-])(?! (?:Castle|Resort|Lodge))'
    found = [n for n in known_names() if re.search(pattern.format(re.escape(n)), text or '')]
    return [n for n in found if not any(o != n and re.search(rf'\b{re.escape(n)}\b', o) for o in found)]


def same_character(a, b):
    """'Mickey' and 'Mickey Mouse', 'Tiana' and 'Princess Tiana' are the same character."""
    return bool(re.search(rf'\b{re.escape(a)}\b', b) or re.search(rf'\b{re.escape(b)}\b', a))


def lineup_flags(block, text, changed_on):
    """Report-only changes while our curated lineup may be out of date (only once a lineup is curated)."""
    if not isinstance(block.get('characters'), list):
        return []
    ours = [c.get('name') for c in block['characters'] if isinstance(c, dict) and c.get('name')]
    flags = []
    if changed_on and (block.get('lastVerified') or '') < changed_on:
        flags.append(
            change(f"Disney's character text changed on {changed_on}: re-verify the lineup, then set characterDining.lastVerified")
        )
    for name in names_in(text):
        if not any(same_character(name, o) for o in ours):
            flags.append(change(f'Disney mentions {name}, who is not in our lineup'))
    return flags


def compare_character_dining(restaurant, meals, text, today):
    """characterDining.meals and .disneyText from Disney; flags for the curated lineup. Only for character restaurants."""
    block = restaurant.get('characterDining') if isinstance(restaurant.get('characterDining'), dict) else None
    if not meals and block is None:
        return []
    block = block or {}
    changes = []
    if block.get('meals') != meals:
        changes.append(change(f'characterDining.meals {block.get("meals")} -> {meals}', (('characterDining', 'meals'), meals)))
    changed_on = block.get('disneyTextChanged')
    if text and block.get('disneyText') != text:
        sets = [(('characterDining', 'disneyText'), text)]
        if block.get('disneyText'):
            changed_on = today
            sets.append((('characterDining', 'disneyTextChanged'), today))
        changes.append(
            change(
                "characterDining.disneyText: Disney's character wording " + ('changed' if block.get('disneyText') else 'recorded'), *sets
            )
        )
    return changes + lineup_flags(block, text or block.get('disneyText'), changed_on)


def ours_for(field, profile, places):
    if field == 'type':
        return menu.type_for(profile)
    if field == 'location':
        return places.get(profile['location']) or menu.short_location(profile['location'])
    return profile[field]


def follow_disney(restaurant, profile, places):
    """A change per followed field whose Disney value moved since the `disney` block was recorded."""
    before = restaurant.get('disney')
    if not isinstance(before, dict):
        return [change('recorded what Disney says (name, location, cuisine, service)', (('disney',), profile))]
    changes = []
    for field, keys in FOLLOWED.items():
        if all(before.get(k) == profile[k] for k in keys):
            continue
        ours = ours_for(field, profile, places)
        was, now = ' / '.join(str(before.get(k)) for k in keys), ' / '.join(str(profile[k]) for k in keys)
        sets = [(('disney', k), profile[k]) for k in keys]
        if ours and ours != restaurant.get(field):
            sets.insert(0, ((field,), ours))
            text = f'Disney {field}: {was} -> {now}; our {field} {restaurant.get(field)} -> {ours}'
        else:
            text = f'Disney {field}: {was} -> {now}; our {field} stays {restaurant.get(field)}'
        changes.append(change(text, *sets))
    return changes


def result(changes, status=None, note=''):
    status = status or ('same' if not changes else 'review' if any(not c['sets'] for c in changes) else 'changed')
    return {'status': status, 'changes': changes, 'note': note}


def compare_restaurant(restaurant, data, places=None):
    profile = menu.disney_profile(data)
    changes = compare_identity(restaurant, data) + compare_characters(restaurant, data) + follow_disney(restaurant, profile, places or {})
    changes += compare_price_range(restaurant, data) + compare_kids_menu(restaurant, data)
    pricing = restaurant.get('pricing') or {}
    if pricing.get('mode') != 'flatRate':
        return result(changes)
    theirs = menu.disney_meals(data)
    if not theirs:
        if pricing.get('menuShowsPrice') is False:
            return result(changes)
        return result(changes, 'unpriced', "no fixed price found on Disney's menu; set pricing.menuShowsPrice false to keep ours")
    return result(changes + compare_meals(pricing.get('meals') or {}, theirs))


def search_term(restaurant):
    if restaurant.get('disneyId'):
        return str(restaurant['disneyId'])
    parsed = urls.parse_menu_url(restaurant.get('menuUrl'))
    return parsed[1] if parsed else None


def fetch_json(get, url):
    """(data, None) for a JSON object, else (None, (status, note))."""
    status, body = get(url)
    if status == 404:
        return None, ('missing', 'not found')
    if status != 200:
        return None, ('error', f'HTTP {status}' if status else body)
    try:
        data = json.loads(body)
    except ValueError:
        data = None
    return (data, None) if isinstance(data, dict) else (None, ('error', 'response is not a JSON object'))


def fetch_details(get, slug, today):
    """(page, None) or (None, problem) for the details page: today's, else the next day's. Disney answers 500 for some slug and date
    pairs (Belle Vue Lounge's page failed for one date and loaded for another), and the page is the same restaurant either way."""
    page, problem = fetch_json(get, details.details_url(slug, today))
    if problem and problem[0] == 'error':
        tomorrow = (datetime.date.fromisoformat(today) + datetime.timedelta(days=1)).isoformat()
        page, problem = fetch_json(get, details.details_url(slug, tomorrow))
    return page, problem


def details_slug(restaurant, data=None):
    """The slug for the details page: from Disney's current menu URL when the menu response has one, else from ours."""
    parsed = urls.parse_menu_url((disney_menu_url(data) if data else None) or restaurant.get('menuUrl'))
    return parsed[1] if parsed else None


def compare_details(restaurant, facts):
    """reservations and diningPlan, for whichever of them the details page is clear about."""
    changes = []
    if 'reservations' in facts and bool(restaurant.get('reservations')) != facts['reservations']:
        changes.append(
            change(f'reservations {restaurant.get("reservations")} -> {facts["reservations"]}', (('reservations',), facts['reservations']))
        )
    plan = facts.get('diningPlan')
    if plan is not None and restaurant.get('diningPlan') != plan:
        changes.append(change(f'diningPlan {json.dumps(restaurant.get("diningPlan"))} -> {json.dumps(plan)}', (('diningPlan',), plan)))
    discount = facts.get('annualPassDiscount')
    if 'annualPassDiscount' in facts and restaurant.get('annualPassDiscount') != discount:
        was, now = (f'{d["percent"]}%' if d else None for d in (restaurant.get('annualPassDiscount'), discount))
        text = f'annualPassDiscount {was} -> {now}' if was != now else 'annualPassDiscount terms changed'
        changes.append(change(text, (('annualPassDiscount',), discount)))
    return changes


def check_details(restaurant, data, get, today):
    """(changes, problem): problem is a note when the details page could not be read."""
    slug = details_slug(restaurant, data)
    if not slug:
        return [], None
    page, problem = fetch_details(get, slug, today)
    if problem:
        return [], f'details page {slug}: {problem[1]}'
    facts = details.details_facts(page, int(today[:4]))
    if facts is None:
        return [], f'details page {slug}: not a restaurant page'
    characters = compare_character_dining(restaurant, character_meals(data), facts.get('characterText'), today)
    return compare_details(restaurant, facts) + characters, None


def check_restaurant(restaurant, get, places=None, today=None):
    """{'status': same|changed|review|unpriced|missing|error|skipped, 'changes': [...], 'note': str}."""
    term = search_term(restaurant)
    if not term:
        return result([], 'skipped', 'no disneyId or Disney menu URL')
    data, problem = fetch_json(get, urls.API + term)
    if problem:
        status, note = problem
        return result([], status, f'{term} not found (see check_dining_urls.py)' if status == 'missing' else note)
    res = compare_restaurant(restaurant, data, places)
    more, problem = check_details(restaurant, data, get, today or datetime.date.today().isoformat())
    changes = res['changes'] + more
    if problem:
        return result(changes, 'error', problem)
    return (
        result(changes, note=res['note']) if res['status'] in ('same', 'changed', 'review') else result(changes, res['status'], res['note'])
    )


# ---- applying ------------------------------------------------------------------------------------------------------


def set_path(obj, path, value):
    for key in path[:-1]:
        obj = obj[key] if isinstance(key, int) else obj.setdefault(key, {})
    obj[path[-1]] = value


def apply_changes(restaurant, changes, today):
    """Write every change that has sets; stamp lastUpdated when any was. Returns how many were applied."""
    applied = [c for c in changes if c['sets']]
    for c in applied:
        for path, value in c['sets']:
            set_path(restaurant, path, value)
    if applied:
        restaurant['lastUpdated'] = today
    return len(applied)


# ---- running -------------------------------------------------------------------------------------------------------


def raw_url(restaurant):
    """The menu API URL for the restaurant: open it in a browser to see Disney's raw response."""
    term = search_term(restaurant)
    return urls.API + term if term else None


def raw_details_url(restaurant, today=None):
    """The details endpoint URL for the restaurant (today's date), for a browser."""
    slug = details_slug(restaurant)
    return details.details_url(slug, today or datetime.date.today().isoformat()) if slug else None


def raw_lines(restaurant, indent):
    lines = [f'{indent}raw: {raw_url(restaurant)}'] if raw_url(restaurant) else []
    return lines + ([f'{indent}details: {raw_details_url(restaurant)}'] if raw_details_url(restaurant) else [])


def format_result(restaurant, res):
    lines = [f'{res["status"].upper():9}{restaurant.get("name")}'] + raw_lines(restaurant, ' ' * 9)
    lines += [f'         {c["text"]}' + ('' if c['sets'] else '  (needs a person)') for c in res['changes']]
    if res['note']:
        lines.append(f'         ({res["note"]})')
    return '\n'.join(lines)


def summary_line(tally, applied=None):
    return ', '.join(f'{n} {s}' for s, n in sorted(tally.items())) + ('' if applied is None else f'; {applied} changes applied')


def run(restaurants, get, delay, out=None, apply=False, today=None, collect=None):
    """Check every open restaurant, print what differs and a summary; with apply, change the restaurants in place.
    collect, a list, receives (restaurant, result) for every restaurant checked.

    Returns ({status: count}, number of changes applied)."""
    out = out or sys.stdout
    tally, applied, places = {}, 0, place_names(restaurants)
    for i, restaurant in enumerate(r for r in restaurants if not r.get('closed')):
        if i and delay:
            time.sleep(delay)
        res = check_restaurant(restaurant, get, places, today)
        tally[res['status']] = tally.get(res['status'], 0) + 1
        if res['status'] != 'same':
            print(format_result(restaurant, res), file=out)
        if collect is not None:
            collect.append((restaurant, res))
        if apply:
            applied += apply_changes(restaurant, res['changes'], today)
    print('\n' + summary_line(tally, applied if apply else None), file=out)
    return tally, applied


def print_urls(restaurants, text, out=None):
    """Print the raw-response URL of every restaurant whose name contains text (no requests made). Returns how many matched."""
    out = out or sys.stdout
    found = [r for r in restaurants if text.casefold() in (r.get('name') or '').casefold()]
    for r in found:
        print('\n'.join([r.get('name') or '?'] + (raw_lines(r, '  ') or ['  (no disneyId or Disney menu URL)'])), file=out)
    if not found:
        print(f'No restaurant name contains "{text}"', file=out)
    return len(found)


def parse_args(argv):
    parser = argparse.ArgumentParser(description="Check data/dining-data.json against Disney's menu API.")
    parser.add_argument('path', nargs='?', type=Path, default=DEFAULT_DATA, help='dining JSON file (default: data/dining-data.json)')
    parser.add_argument('--apply', action='store_true', help='write the changes it can make')
    parser.add_argument('--url', metavar='NAME', help='print the raw-response URL of restaurants whose name contains NAME, then stop')
    parser.add_argument('--out', type=Path, help='write the updated data here instead (the repo file is not written); implies --apply')
    parser.add_argument('--previous', type=Path, help='with --out: the last published file (dates only move when a restaurant differs)')
    parser.add_argument('--report', type=Path, help='with --out: write a Markdown run report here')
    parser.add_argument('--review', type=Path, help='with --out: write the needs-a-person report here, only when something needs one')
    return parser.parse_args(argv)


def write_publish_reports(args, tally, applied, results, problems):
    """The run report (always) and the review report (only when a restaurant needs a person)."""
    summary = summary_line(tally, applied)
    if problems:
        summary += '\n\n**Not published:** ' + '; '.join(problems)
    changed = [format_result(r, res) for r, res in results if res['status'] != 'same']
    if args.report:
        args.report.write_text(publish.report_markdown('Dining data check', summary, changed), encoding='utf-8')
    review = [format_result(r, res) for r, res in results if publish.needs_person(res)]
    if args.review and review:
        title = f'Dining data: {len(review)} restaurant(s) need a person'
        args.review.write_text(publish.report_markdown(title, summary, review), encoding='utf-8')


def publish_main(args, restaurants, today):
    """--out: check and apply to a copy, set dates against the last published file, write it unless a guardrail trips.

    Exits 0 when written (needs-a-person items do not block publishing), 1 when a guardrail refused it."""
    results = []
    tally, applied = run(restaurants, urls.fetch_retrying, DELAY_SECONDS, apply=True, today=today, collect=results)
    publish.stamp_dates(restaurants, publish.load_previous(args.previous), today)
    problems = publish.guardrail_problems(restaurants, tally)
    write_publish_reports(args, tally, applied, results, problems)
    if problems:
        print('Not published: ' + '; '.join(problems), file=sys.stderr)
        return 1
    args.out.write_text(json.dumps(restaurants, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    return 0


def main(argv=None):
    args = parse_args(sys.argv[1:] if argv is None else argv)
    path, apply = args.path, args.apply
    restaurants = json.loads(path.read_text(encoding='utf-8'))
    if args.url is not None:
        return 0 if print_urls(restaurants, args.url) else 1
    if args.out:
        return publish_main(args, restaurants, datetime.date.today().isoformat())
    tally, applied = run(restaurants, urls.fetch_retrying, DELAY_SECONDS, apply=apply, today=datetime.date.today().isoformat())
    if applied:
        path.write_text(json.dumps(restaurants, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    blocking = NEEDS_PERSON if apply else tuple(s for s in tally if s not in ('same', 'skipped'))
    return 1 if any(tally.get(s) for s in blocking) else 0


if __name__ == '__main__':
    sys.exit(main())
