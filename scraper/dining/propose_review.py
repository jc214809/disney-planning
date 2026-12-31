#!/usr/bin/env python3
"""Write the changes a person has to approve into data/dining-data.json, for the scrape-dining workflow's review pull request.

Two kinds: restaurants Disney has that we lack (find_new_restaurants.py), and character restaurants whose curated lineup needs
re-verifying (Disney's wording changed): Disney's meals and wording, with characterDining.lastVerified set to today. Merging the
pull request is the person's approval. Nothing else check_dining_data.py finds is written here (the published copy has it already).

    python3 scraper/dining/propose_review.py --body pr-body.md

--body (the pull request's text) is written only when the file changed. Exits 1 when the restaurant list could not be fetched;
a restaurant that could not be read is listed in the body instead.

API calls per run: 2 per curated character restaurant, 1 list call, 2 per new restaurant.
"""

import argparse
import datetime
import importlib.util
import json
import sys
import time
from pathlib import Path


def _sibling(name):
    """Load a module from this folder by path (the scraper folders are not packages)."""
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parent / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


new = _sibling('find_new_restaurants')
check = new.check


def curated(restaurant):
    block = restaurant.get('characterDining')
    return not restaurant.get('closed') and isinstance(block, dict) and isinstance(block.get('characters'), list)


def confirm_lineup(restaurant, res, today):
    """Apply Disney's character changes and set lastVerified, when something was left for a person. Returns the body lines."""
    if all(c['sets'] for c in res['changes']):
        return []
    block = restaurant['characterDining']
    before = block.get('disneyText')
    mine = [c for c in res['changes'] if c['sets'] and c['sets'][0][0][0] == 'characterDining']
    check.apply_changes(restaurant, mine, today)
    block['lastVerified'] = restaurant['lastUpdated'] = today
    lines = [f'### {restaurant["name"]}', ''] + [f'- {c["text"]}' for c in mine]
    lines += [f'- **Edit needed:** {c["text"]}' for c in res['changes'] if not c['sets'] and 'mentions' in c['text']]
    lines += ['', '**Lineup:** ' + ', '.join(c.get('name', '?') for c in block['characters']), '']
    if before != block.get('disneyText'):
        lines += [f'**Was:** {before}', '', f'**Now:** {block.get("disneyText")}', '']
    return lines


def confirm_lineups(restaurants, get, delay, today):
    places, lines = check.place_names(restaurants), []
    for restaurant in filter(curated, restaurants):
        res = check.check_restaurant(restaurant, get, places, today)
        lines += confirm_lineup(restaurant, res, today)
        if delay:
            time.sleep(delay)
    return lines


def body_markdown(lineups, found):
    lines = ['**Merging this is your approval.** Edit the file here first if something is wrong.', '']
    if lineups:
        lines += ['## Character lineups to confirm', '', 'Merging marks each lineup below as verified today.', ''] + lineups
    if found['rows'] or found['failed']:
        lines += [new.report_markdown(found, added=True)]
    if found['rows']:
        lines += ['', 'A row you delete comes back next week unless its id is added to `IGNORED_IDS`.']
    lines += ['', 'Tests ran in the workflow before this was opened (a workflow-made pull request does not start the Checks run).']
    return '\n'.join(lines) + '\n'


def parse_args(argv):
    parser = argparse.ArgumentParser(description='Write the dining changes that need approval into the dining file.')
    parser.add_argument('path', nargs='?', type=Path, default=new.urls.DEFAULT_DATA, help='default: data/dining-data.json')
    parser.add_argument('--body', type=Path, required=True, help='write the pull request text here (only when the file changed)')
    return parser.parse_args(argv)


def main(argv=None, get=None, delay=check.DELAY_SECONDS, today=None):
    args = parse_args(sys.argv[1:] if argv is None else argv)
    get, today = get or new.urls.fetch_retrying, today or datetime.date.today().isoformat()
    restaurants = json.loads(args.path.read_text(encoding='utf-8'))
    listed, problem = new.fetch_listed(get)
    if problem:
        print(f"Couldn't check for new restaurants: {problem}", file=sys.stderr)
        return 1
    lineups = confirm_lineups(restaurants, get, delay, today)
    found = new.find(restaurants, listed, get, delay, today)
    if not (lineups or found['rows']):
        print('Nothing to propose')
        return 0
    args.path.write_text(json.dumps(restaurants + found['rows'], indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    args.body.write_text(body_markdown(lineups, found), encoding='utf-8')
    print(f'Proposed {len(found["rows"])} new restaurants')
    return 0


if __name__ == '__main__':
    sys.exit(main())
