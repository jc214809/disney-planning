#!/usr/bin/env python3
"""Check the Disney menu links in data/dining-data.json.

Disney's menu pages are a JavaScript app: every /dining/<location>/<slug>/menus/ URL returns the same
200 page, even for a restaurant that doesn't exist. So this asks the API that page calls
(/dining/dinemenu/api/menu?searchTerm=<slug>), which returns 404 for an unknown slug and, for a known
one, the restaurant's real menu URL.

When a slug fails, a part is taken off and it tries again: first from the end
(via-napoli-ristorante-e-pizzeria -> via-napoli-ristorante-e -> ... -> via-napoli), then from the front
(the-edison -> edison). A hit that way is
reported as a guess to check, not a sure fix.

A link whose restaurant is found but whose location differs from Disney's (boardwalk-resort vs boardwalk)
still opens, because the page looks the restaurant up by slug alone; it is reported as moved, not as a failure.

    python3 scraper/dining/check_dining_urls.py [path/to/dining-data.json]

Exits 1 when any link is broken, a guess, or could not be checked.
"""

import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HOST = 'https://disneyworld.disney.go.com'
API = HOST + '/dining/dinemenu/api/menu?searchTerm='
USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
MENU_URL = re.compile(r'^https://disneyworld\.disney\.go\.com/dining/([^/]+)/([^/]+)/menus/')
DELAY_SECONDS = 0.5
RETRY_SECONDS = 2  # Disney's endpoints answer 500 now and then, for a page that loads on the next try
DEFAULT_DATA = Path(__file__).resolve().parents[2] / 'data' / 'dining-data.json'


def fetch(url):
    """GET url; return (status, body). Network failures come back as status None with the error text."""
    req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT, 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, r.read().decode('utf-8', errors='replace')
    except urllib.error.HTTPError as e:
        return e.code, ''
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        return None, str(getattr(e, 'reason', e))


def fetch_retrying(url, tries=3, wait=RETRY_SECONDS):
    """fetch, tried again (wait seconds apart, up to tries times) while the answer is a 5xx or no answer at all."""
    for attempt in range(tries):
        if attempt:
            time.sleep(wait)
        status, body = fetch(url)
        if status is not None and status < 500:
            break
    return status, body


def parse_menu_url(url):
    """(location, slug) for a Disney menu URL, else None."""
    m = MENU_URL.match(url or '')
    return (m.group(1), m.group(2)) if m else None


def shorter_slugs(slug):
    """The slug with parts taken off: one more from the end each time, then one more from the front."""
    parts = slug.split('-')
    from_end = ['-'.join(parts[:n]) for n in range(len(parts) - 1, 0, -1)]
    from_front = ['-'.join(parts[n:]) for n in range(1, len(parts))]
    return list(dict.fromkeys(from_end + from_front))


def canonical_url(body):
    """The restaurant's /menus/ URL from an API response, or None if the response has none."""
    try:
        data = json.loads(body)
    except ValueError:
        return None
    seo = data.get('seoMenu') if isinstance(data, dict) else None
    entry = seo[0] if isinstance(seo, list) and seo and isinstance(seo[0], dict) else {}
    url = (entry.get('hasMenu') or {}).get('url') if isinstance(entry.get('hasMenu'), dict) else None
    m = MENU_URL.match(url or '')
    return m.group(0) if m else None


def lookup(slug, get):
    """('found', canonical-or-None) | ('missing', None) | ('error', message)."""
    status, body = get(API + slug)
    if status == 200:
        return 'found', canonical_url(body)
    if status == 404:
        return 'missing', None
    return 'error', f'HTTP {status}' if status else body


def check_url(url, get=fetch):
    """Check one menu URL. Returns {'status': ok|moved|guess|broken|error|skipped, 'suggest': url?, 'note': str}."""
    parsed = parse_menu_url(url)
    if not parsed:
        return {'status': 'skipped', 'note': 'not a Disney menu URL'}
    kind, value = lookup(parsed[1], get)
    if kind == 'error':
        return {'status': 'error', 'note': value}
    if kind == 'found':
        if value and value != MENU_URL.match(url).group(0):
            return {'status': 'moved', 'suggest': value, 'note': 'opens, but Disney lists it under another location'}
        return {'status': 'ok', 'note': '' if value else 'location not confirmed (no menu URL in response)'}
    return try_shorter(parsed, get)


def try_shorter(parsed, get):
    """The slug 404'd: take parts off the end until one is found."""
    location, slug = parsed
    for short in shorter_slugs(slug):
        kind, value = lookup(short, get)
        if kind == 'error':
            return {'status': 'error', 'note': f'{slug} not found; {short}: {value}'}
        if kind == 'found':
            suggest = value or f'{HOST}/dining/{location}/{short}/menus/'
            return {'status': 'guess', 'suggest': suggest, 'note': f'{slug} not found; {short} was — check it is the same place'}
    return {'status': 'broken', 'note': f'{slug} not found, nor any shorter form'}


def collect_urls(restaurants):
    """{url: [restaurant names]} for every menuUrl and pricing.sourceUrl, in file order; closed restaurants are skipped."""
    urls = {}
    for r in restaurants:
        if r.get('closed'):
            continue
        for url in (r.get('menuUrl'), (r.get('pricing') or {}).get('sourceUrl')):
            if url and r.get('name') not in urls.setdefault(url, []):
                urls[url].append(r.get('name'))
    return urls


def format_line(url, names, result):
    line = f'{result["status"].upper():8} {", ".join(names)}\n         {url}'
    if result.get('suggest'):
        line += f'\n      -> {result["suggest"]}'
    if result.get('note'):
        line += f'\n         ({result["note"]})'
    return line


def run(restaurants, get, delay, out=None):
    """Check every URL, print problems and a summary; return the {status: count} tally."""
    out = out or sys.stdout
    tally = {}
    for i, (url, names) in enumerate(collect_urls(restaurants).items()):
        if i and delay:
            time.sleep(delay)
        result = check_url(url, get)
        tally[result['status']] = tally.get(result['status'], 0) + 1
        if result['status'] != 'ok' or result.get('note'):
            print(format_line(url, names, result), file=out)
    print('\n' + ', '.join(f'{n} {s}' for s, n in sorted(tally.items())), file=out)
    return tally


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    path = Path(argv[0]) if argv else DEFAULT_DATA
    restaurants = json.loads(path.read_text(encoding='utf-8'))
    tally = run(restaurants, fetch, DELAY_SECONDS)
    bad = sum(n for s, n in tally.items() if s not in ('ok', 'moved', 'skipped'))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
