"""Publishing the checked dining data (check_dining_data.py --out): guardrails, dates and the review report.

The repo's data/dining-data.json is the curated source and is never written here. The checker applies what it can to a copy,
and the copy is published (the scrape-dining workflow commits it to the `data` branch). Two dates must not drift because the
repo copy never takes the checker's changes: lastUpdated (moved only when the restaurant differs from the last published file)
and characterDining.disneyTextChanged (kept from the last published file while Disney's wording is the same).
"""

import copy
import json

REQUIRED = ('id', 'name', 'location', 'type', 'cuisine', 'priceRange', 'pricing')
MIN_OPEN = 200  # 281 open restaurants since the December 2026 import (134 before); fewer than this means the data went wrong
MAX_FAILED_SHARE = 0.10  # more than this share missing/error means Disney's API is down or changed
FAILED = ('missing', 'error')
NEEDS_PERSON = ('review', 'unpriced', 'missing', 'error')
DATES = ('lastUpdated',)


def guardrail_problems(restaurants, tally):
    """Reasons not to publish (empty list = safe to publish)."""
    if not isinstance(restaurants, list):
        return ['the data is not a list of restaurants']
    problems = []
    open_count = sum(1 for r in restaurants if isinstance(r, dict) and not r.get('closed'))
    if open_count < MIN_OPEN:
        problems.append(f'only {open_count} open restaurants (minimum {MIN_OPEN})')
    for r in restaurants:
        missing = [k for k in REQUIRED if not isinstance(r, dict) or r.get(k) in (None, '')]
        if missing:
            name = r.get('name') or r.get('id') if isinstance(r, dict) else repr(r)
            problems.append(f'{name}: missing {", ".join(missing)}')
    checked = sum(n for s, n in tally.items() if s != 'skipped')
    failed = sum(tally.get(s, 0) for s in FAILED)
    if checked and failed / checked > MAX_FAILED_SHARE:
        problems.append(f'{failed} of {checked} restaurants could not be checked (missing/error; limit {MAX_FAILED_SHARE:.0%})')
    return problems


def _key(restaurant):
    return restaurant.get('id') if isinstance(restaurant, dict) else None


def _comparable(restaurant):
    """The restaurant without its dates, for "did anything change?"."""
    same = copy.deepcopy(restaurant)
    for k in DATES:
        same.pop(k, None)
    if isinstance(same.get('characterDining'), dict):
        same['characterDining'].pop('disneyTextChanged', None)
    return same


def keep_text_changed(restaurant, before):
    """Keep the published disneyTextChanged while Disney's character wording is the one already published."""
    ours, theirs = restaurant.get('characterDining'), before.get('characterDining')
    if not (isinstance(ours, dict) and isinstance(theirs, dict)) or ours.get('disneyText') != theirs.get('disneyText'):
        return
    if theirs.get('disneyTextChanged'):
        ours['disneyTextChanged'] = theirs['disneyTextChanged']
    else:
        ours.pop('disneyTextChanged', None)


def stamp_dates(restaurants, previous, today):
    """Set dates against the last published file: lastUpdated is the published one when nothing else differs, else today.

    A restaurant not in the previous file keeps what the checker gave it (today when it changed something, else the repo's)."""
    before = {_key(r): r for r in previous or [] if _key(r)}
    for restaurant in restaurants:
        old = before.get(_key(restaurant))
        if old is None:
            continue
        keep_text_changed(restaurant, old)
        if _comparable(restaurant) == _comparable(old):
            if old.get('lastUpdated'):
                restaurant['lastUpdated'] = old['lastUpdated']
        else:
            restaurant['lastUpdated'] = today


def needs_person(res):
    return res['status'] in NEEDS_PERSON or any(not c['sets'] for c in res['changes'])


def load_previous(path):
    """The last published list, or None when there is none (first run) or it is unreadable."""
    if not path or not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
    except ValueError:
        return None
    return data if isinstance(data, list) else None


def report_markdown(title, summary, blocks):
    """A Markdown report: a title, the summary line, then each restaurant's lines in a code block."""
    lines = [f'## {title}', '', summary]
    if blocks:
        lines += ['', '```', '\n\n'.join(blocks), '```']
    return '\n'.join(lines) + '\n'
