#!/usr/bin/env python3
"""
Scrapes Walt Disney World special event pricing and dates from mousesavers.com
and writes events-data.json.

Run manually: EVENT_URL=<url> python3 scraper/events/scrape-events.py
Or via GitHub Actions weekly.
"""

import difflib
import json
import os
import re
import sys
import urllib.request
from datetime import UTC, datetime, timedelta

from scrape_events_data import (
    DATE_RANGE_EVENTS,
    FIXED_EVENTS,
    IGNORED_HEADINGS,
    LINEUP_EVENTS,
    MONTH_NUMS,
    PER_DATE_EVENTS,
    SINGLE_DATE_EVENTS,
)
from scrape_events_report import build_report, prune_past

URL = os.environ['EVENT_URL']

MIN_EVENTS = 8  # a healthy scrape yields ~11; far fewer means the page layout changed


def warn(msg):
    print(f'  WARN: {msg}', file=sys.stderr)
    if os.environ.get('GITHUB_ACTIONS'):
        print(f'::warning::{msg}')


def month_number(word):
    """'May' -> 5; tolerates the page's typos ('Mary 5-7' -> 5)."""
    w = word.lower()
    if w in MONTH_NUMS:
        return MONTH_NUMS[w]
    close = difflib.get_close_matches(w, MONTH_NUMS, n=1, cutoff=0.8)
    return MONTH_NUMS[close[0]] if close else None


LINEUP_RE = re.compile(r'^([A-Za-z]+)\s+(\d+)(?:\s*-\s*(?:([A-Za-z]+)\s+)?(\d+))?\s*:\s*(.+)$')


def parse_lineup_item(line, year=None):
    """'March 5-7: The Music of ABBA' / 'May 31-June 1: X' / 'November 1: X'
    -> (['2026-03-05', ...], 'The Music of ABBA'), or None if the line isn't a lineup entry."""
    m = LINEUP_RE.match(line)
    if not m:
        return None
    m1 = month_number(m.group(1))
    if not m1:
        return None
    d1 = int(m.group(2))
    m2 = month_number(m.group(3)) if m.group(3) else m1
    d2 = int(m.group(4)) if m.group(4) else d1
    if not m2:
        return None
    y1 = year or guess_year(m1)
    y2 = y1 + 1 if m2 < m1 else y1
    try:
        dates = expand_date_range(datetime(y1, m1, d1), datetime(y2, m2, d2))
    except ValueError:
        return None
    return dates, m.group(5).strip()


def parse_single_date(text, year=None):
    """'In 2027, Easter Sunday will be March 28.' -> ['2027-03-28']"""
    m = re.search(r'will be\s+([A-Za-z]+\s+\d+)', text)
    return parse_date_phrase(m.group(1), year) if m else []


def month_of(text):
    """'Throughout the month of April, ...' -> 4"""
    m = re.search(r'month of ([A-Za-z]+)', text, re.IGNORECASE)
    return MONTH_NUMS.get(m.group(1).lower()) if m else None


def fixed_dates(month, days, years):
    """Dates for an annual observance in each year; days=None means the whole month."""
    out = []
    for y in years:
        if days is None:
            first = datetime(y, month, 1)
            nxt = datetime(y + (month == 12), month % 12 + 1, 1)
            out += expand_date_range(first, nxt - timedelta(days=1))
        else:
            out += [datetime(y, month, d).strftime('%Y-%m-%d') for d in days]
    return out


def lineup_name(series, act, narrators=False):
    """'Eat to the Beat' + 'Hanson' -> 'Eat to the Beat: Hanson'; unannounced narrators read 'Narrator TBA'."""
    if narrators and act.strip().upper() in ('TBA', 'TBD'):
        return f'{series}: Narrator TBA'
    return f'{series}: {act}'


def fetch_html(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'disney-planning-scraper/1.0'})
    with urllib.request.urlopen(req, timeout=15) as r:
        return r.read().decode('utf-8', errors='replace')


def decode_entities(s):
    return (
        s.replace('&#8211;', '-')
        .replace('&#8212;', '-')
        .replace('&#8217;', "'")
        .replace('&#8216;', "'")
        .replace('&#8220;', '"')
        .replace('&#8221;', '"')
        .replace('&amp;', '&')
        .replace('&nbsp;', ' ')
        .replace('–', '-')
        .replace('—', '-')
    )


def clean(s):
    s = re.sub(r'<[^>]+>', '', s)
    return re.sub(r'\s+', ' ', decode_entities(s)).strip()


def guess_year(month_num):
    today = datetime.today()
    return today.year + 1 if month_num < today.month else today.year


def section_year(text):
    """The page states the season's year ('In 2027, ...' / 'The 2026 ...'); use it
    rather than guessing from today's month, which mis-dates in-progress and past events."""
    m = re.search(r'\b(20\d{2})\b', text)
    return int(m.group(1)) if m else None


def expand_date_range(start_dt, end_dt):
    dates, cur = [], start_dt
    while cur <= end_dt:
        dates.append(cur.strftime('%Y-%m-%d'))
        cur += timedelta(days=1)
    return dates


def parse_date_phrase(phrase, year=None):
    """'August 11, 14; September 1' -> ['2026-08-11', '2026-08-14', '2026-09-01']"""
    dates = []
    prev_month = 0
    for group in re.split(r'[;,]\s*(?=[A-Za-z])', phrase):
        group = group.strip()
        m = re.match(r'([A-Za-z]+)\s+((?:\d+|,|\s+|and\b)+)', group)
        if not m:
            continue
        month_num = MONTH_NUMS.get(m.group(1).lower())
        if not month_num:
            continue
        # A list that runs 'November ...; December ...; January 3' crosses New Year
        if year and month_num < prev_month:
            year += 1
        prev_month = month_num
        yr = year or guess_year(month_num)
        for day in re.findall(r'\d+', m.group(2)):
            try:
                dates.append(datetime(yr, month_num, int(day)).strftime('%Y-%m-%d'))
            except ValueError:
                pass
    return dates


def extract_date_range(text, year=None):
    """Extract a continuous date range from text, returns list of YYYY-MM-DD strings."""
    # Cross-month: 'Month D - Month D' or 'Month D through Month D'
    m = re.search(r'([A-Za-z]+)\s+(\d+)\s*(?:-|through)\s*([A-Za-z]+)\s+(\d+)', text, re.IGNORECASE)
    if m:
        m1 = MONTH_NUMS.get(m.group(1).lower())
        m2 = MONTH_NUMS.get(m.group(3).lower())
        if m1 and m2:
            y1 = year or guess_year(m1)
            # If end month is earlier than start month, end is next year
            y2 = y1 + 1 if m2 < m1 else y1
            try:
                return expand_date_range(datetime(y1, m1, int(m.group(2))), datetime(y2, m2, int(m.group(4))))
            except ValueError:
                pass

    # Same-month: 'Month D-D'
    m = re.search(r'([A-Za-z]+)\s+(\d+)-(\d+)', text, re.IGNORECASE)
    if m:
        month_num = MONTH_NUMS.get(m.group(1).lower())
        if month_num:
            yr = year or guess_year(month_num)
            try:
                return expand_date_range(datetime(yr, month_num, int(m.group(2))), datetime(yr, month_num, int(m.group(3))))
            except ValueError:
                pass
    return []


def parse_price(s):
    m = re.search(r'\$\s*([\d,]+\.?\d*)', s)
    return float(m.group(1).replace(',', '')) if m else None


def parse_price_line(line, year=None):
    """'$126.74 (age 10+), $116.09 (age 3-9) for August 11, 14' -> {priceAdult, priceChild, dates}"""
    parts = re.split(r'\s+for\s+', line, maxsplit=1)
    if len(parts) != 2:
        return None
    price_part, date_part = parts
    price_adult = price_child = None
    # Each price may carry an "(age ...)" label; the page sometimes omits the label on
    # the second price ("$206.61 (age 10+), $195.96 for ..."), which is then the child price.
    for m in re.finditer(r'\$\s*([\d,]+\.?\d*)\s*(?:\(([^)]*)\))?', price_part):
        price = float(m.group(1).replace(',', ''))
        label = (m.group(2) or '').lower()
        if not label:
            if price_adult is None:
                price_adult = price
            elif price_child is None:
                price_child = price
        elif '10' in label or 'adult' in label:
            price_adult = price
        elif '3' in label and 'up' in label:
            price_adult = price_child = price
        else:
            price_child = price
    if price_adult is None:
        return None
    dates = parse_date_phrase(date_part.strip(), year)
    return {'priceAdult': price_adult, 'priceChild': price_child, 'dates': dates} if dates else None


def _norm(text):
    return re.sub(r"[\u2019']", '', text.lower())


def unrecognized_headings(headings):
    """Headings that no scraper list handles and that aren't deliberately ignored."""
    known = [
        _norm(h)
        for h in (
            [m['heading'] for m in PER_DATE_EVENTS.values()]
            + [e['heading'] for e in DATE_RANGE_EVENTS + SINGLE_DATE_EVENTS + FIXED_EVENTS + LINEUP_EVENTS]
            + IGNORED_HEADINGS
        )
    ]
    return [h for h in headings if not any(k in _norm(h) for k in known)]


SECTION_RE = r'<h[23][^>]*>(.*?)</h[23]>(.*?)(?=<h[23]|$)'  # heading, body of an h2/h3 section


def get_sections(html):
    """Return dict of heading_text -> body_text for all h2/h3 sections."""
    sections = {}
    for heading_raw, body_raw in re.findall(SECTION_RE, html, re.DOTALL):
        h = clean(heading_raw)
        b = clean(body_raw)
        if h:
            sections[h] = b
    return sections


def find_section(sections, heading_substr):
    """Find a section whose heading contains heading_substr (case-insensitive)."""

    def norm(t):  # curly vs straight apostrophes
        return re.sub(r"[\u2019']", '', t.lower())

    hl = norm(heading_substr)
    for h, b in sections.items():
        if hl in norm(h):
            return h, b
    return None, None


def section_html(html, heading):
    """Raw HTML of the first h2/h3 section whose heading contains `heading` (case-insensitive); '' if none."""
    for heading_raw, body_raw in re.findall(SECTION_RE, html, re.DOTALL):
        if heading.lower() in clean(heading_raw).lower():
            return body_raw
    return ''


class EventIndex:
    """What scrape() builds: `by_date` (date -> entries, for calendar lookups) and `events` (one record per event)."""

    def __init__(self):
        self.by_date = {}
        self.events = []

    def add_entry(self, date, name, park, requires_ticket, price=(None, None), price_note=None):
        price_adult, price_child = price
        self.by_date.setdefault(date, []).append(
            {
                'name': name,
                'park': park,
                'requiresTicket': requires_ticket,
                'priceAdult': price_adult,
                'priceChild': price_child,
                'priceNote': price_note,
            }
        )

    def add_simple(self, name, park, requires_ticket, price_note, dates):
        """An event with the same info on every date (no per-date price)."""
        for date in dates:
            self.add_entry(date, name, park, requires_ticket, price_note=price_note)
        self.events.append(
            {
                'name': name,
                'park': park,
                'requiresTicket': requires_ticket,
                'perDatePricing': False,
                'priceNote': price_note,
                'dates': [{'date': d} for d in dates],
            }
        )
        print(f'  {name}: {len(dates)} dates ({dates[0]} – {dates[-1]})', file=sys.stderr)


def fetch_page():
    """The page HTML with scripts and styles removed."""
    print(f'Fetching {URL} ...', file=sys.stderr)
    html = fetch_html(URL)
    html = re.sub(r'<script[^>]*>.*?</script>', '', html, flags=re.DOTALL)
    return re.sub(r'<style[^>]*>.*?</style>', '', html, flags=re.DOTALL)


# ── Per-date events (price varies by date) ────────────────────────────────────


def parse_price_items(raw_section, year):
    """Parsed '$X for Month D' lines from the section's <li> items."""
    price_entries = []
    for item in re.findall(r'<li>(.*?)</li>', raw_section, re.DOTALL):
        line = clean(item)
        if '$' in line and ' for ' in line.lower():
            parsed = parse_price_line(line, year)
            if parsed:
                price_entries.append(parsed)
    return price_entries


def add_unpriced_dates(index, name, meta, body, year):
    """No price lines yet: take the discrete dates from the body text ("will be offered on August 7, 11, ... and 31")."""
    m = re.search(r'(?:offered|held)\s+(?:on\s+)?(.+?)(?:\.|$)', body, re.IGNORECASE)
    if not m:
        warn(f"no dates/prices for '{name}'")
        return
    dates = parse_date_phrase(m.group(1), year)
    if not dates:
        return
    for date in dates:
        index.add_entry(date, name, meta['park'], meta['requiresTicket'], price_note='Pricing TBD')
    index.events.append(
        {
            'name': name,
            'park': meta['park'],
            'requiresTicket': meta['requiresTicket'],
            'perDatePricing': False,
            'dates': [{'date': d} for d in sorted(dates)],
        }
    )
    print(f'  {name}: {len(dates)} dates (no pricing yet)', file=sys.stderr)


def add_priced_dates(index, name, meta, price_entries):
    event_dates = []
    for entry in price_entries:
        for date in entry['dates']:
            event_dates.append({'date': date, 'priceAdult': entry['priceAdult'], 'priceChild': entry['priceChild']})
            index.add_entry(date, name, meta['park'], meta['requiresTicket'], price=(entry['priceAdult'], entry['priceChild']))
    if event_dates:
        index.events.append(
            {
                'name': name,
                'park': meta['park'],
                'requiresTicket': meta['requiresTicket'],
                'perDatePricing': True,
                'dates': sorted(event_dates, key=lambda x: x['date']),
            }
        )
        print(f'  {name}: {len(event_dates)} dated prices', file=sys.stderr)


def scrape_per_date(index, sections, html, name, meta):
    _, body = find_section(sections, meta['heading'])
    if not body:
        warn(f"no section for '{name}'")
        return
    year = section_year(body)
    price_entries = parse_price_items(section_html(html, meta['heading']), year)
    if price_entries:
        add_priced_dates(index, name, meta, price_entries)
    else:
        add_unpriced_dates(index, name, meta, body, year)


# ── Date-range events ─────────────────────────────────────────────────────────


def scrape_date_range(index, sections, ev):
    _, body = find_section(sections, ev['heading'])
    if not body:
        warn(f"no section for '{ev['heading']}'")
        return
    year = section_year(body)
    dates = extract_date_range(body, year)
    if not dates:
        # Try parsing discrete dates (e.g. Puzzlehop "will take place on October 17")
        m = re.search(r'(?:took place|will take place|take place|held|will be held)\s+(?:on\s+)?([A-Za-z]+ \d+)', body, re.IGNORECASE)
        if m:
            dates = parse_date_phrase(m.group(1), year)
    if not dates:
        warn(f"no dates for '{ev['heading']}': {body[:120]}")
        return
    index.add_simple(ev['name'], ev['park'], ev['requiresTicket'], ev['priceNote'], dates)


# ── Single dated days ─────────────────────────────────────────────────────────


def scrape_single_date(index, sections, ev):
    _, body = find_section(sections, ev['heading'])
    dates = parse_single_date(body, section_year(body)) if body else []
    if not dates:
        warn(f"no date found for '{ev['name']}'")
        return
    index.add_simple(ev['name'], ev['park'], False, None, dates)


# ── Annual observances (fixed month/day, or a whole month) ────────────────────


def scrape_fixed(index, sections, ev, years):
    _, body = find_section(sections, ev['heading'])
    if not body:
        warn(f"no section for '{ev['heading']}'")
        return
    month = ev['month'] or month_of(body)
    if not month:
        warn(f"no month found for '{ev['name']}'")
        return
    index.add_simple(ev['name'], ev['park'], False, None, fixed_dates(month, ev['days'], years))


# ── Concert lineups (one act per night) ───────────────────────────────────────


def parse_lineup(raw_section, year):
    """[(dates, act)] from the section's <li> items."""
    lineup = []
    for item in re.findall(r'<li[^>]*>(.*?)</li>', raw_section, re.DOTALL):
        parsed = parse_lineup_item(clean(item), year)
        if parsed:
            lineup.append(parsed)
    return lineup


def add_lineup(index, ev, lineup):
    event_dates = []
    for dates, act in lineup:
        for date in dates:
            event_dates.append({'date': date, 'act': act})
            index.add_entry(
                date,
                lineup_name(ev['series'], act, ev.get('narrators', False)),
                ev['park'],
                ev['requiresTicket'],
                price_note=ev['priceNote'],
            )
    index.events.append(
        {
            'name': ev['series'],
            'park': ev['park'],
            'requiresTicket': ev['requiresTicket'],
            'perDatePricing': False,
            'priceNote': ev['priceNote'],
            'dates': sorted(event_dates, key=lambda x: x['date']),
        }
    )
    print(f'  {ev["series"]}: {len(event_dates)} nights ({event_dates[0]["date"]} – {event_dates[-1]["date"]})', file=sys.stderr)


def scrape_lineup(index, sections, html, ev):
    _, body = find_section(sections, ev['heading'])
    if not body:
        warn(f"no section for '{ev['heading']}'")
        return
    year = section_year(body)
    lineup = parse_lineup(section_html(html, ev['heading']), year)
    if lineup:
        add_lineup(index, ev, lineup)
        return
    warn(f"no lineup found for '{ev['heading']}'")
    dates = extract_date_range(body, year) if ev.get('fallback_range') else []
    if dates:  # still show the event itself, without per-night names
        index.add_simple(ev['series'], ev['park'], ev['requiresTicket'], ev['priceNote'], dates)


def scrape():
    html = fetch_page()
    sections = get_sections(html)
    index = EventIndex()

    for name, meta in PER_DATE_EVENTS.items():
        scrape_per_date(index, sections, html, name, meta)
    for ev in DATE_RANGE_EVENTS:
        scrape_date_range(index, sections, ev)
    for ev in SINGLE_DATE_EVENTS:
        scrape_single_date(index, sections, ev)
    this_year = datetime.today().year
    for ev in FIXED_EVENTS:
        scrape_fixed(index, sections, ev, [this_year, this_year + 1])
    for ev in LINEUP_EVENTS:
        scrape_lineup(index, sections, html, ev)

    unknown = unrecognized_headings(list(sections))
    for h in unknown:
        warn(f"unrecognised section on page: '{h}'")

    output = {
        'scrapedAt': datetime.now(UTC).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'source': URL,
        'byDate': index.by_date,
        'events': index.events,
    }
    output['_unrecognized'] = unknown  # popped by main(); not published
    return output


if __name__ == '__main__':
    data = scrape()
    unknown = data.pop('_unrecognized', [])
    if len(data['events']) < MIN_EVENTS:
        # Fail before writing so the workflow stops and the last good data branch stays published
        sys.exit(f'ERROR: only {len(data["events"])} events scraped (< {MIN_EVENTS}); page layout likely changed')
    data = prune_past(data)

    # Compare with the previously published file (OLD_EVENTS=path) and write a report for the workflow
    old = None
    old_path = os.environ.get('OLD_EVENTS')
    if old_path and os.path.exists(old_path):
        try:
            with open(old_path) as f:
                old = json.load(f)
        except (OSError, ValueError) as e:
            warn(f'could not read previous data at {old_path}: {e}')
    report, notable = build_report(old, data, unknown)
    with open('scrape-report.md', 'w') as f:
        f.write(report)
    if notable:
        open('scrape-notable.flag', 'w').close()
    print(report, file=sys.stderr)

    with open('events-data.json', 'w') as f:
        json.dump(data, f, indent=2)
    total_dates = sum(len(e['dates']) for e in data['events'])
    print(f'Wrote events-data.json: {len(data["events"])} events, {total_dates} date entries', file=sys.stderr)
