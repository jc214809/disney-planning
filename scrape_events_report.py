"""Change tracking for scrape-events.py: prune old dates, diff against the previously published data, build the report."""

from datetime import datetime, timedelta

PAST_GRACE_DAYS = 60  # keep recently-finished events (a trip you just took still shows them)


def prune_past(data, today=None, grace_days=PAST_GRACE_DAYS):
    """Drop dates older than `grace_days` before today from byDate and events[]; drop emptied events."""
    cutoff = ((today or datetime.today()) - timedelta(days=grace_days)).strftime('%Y-%m-%d')
    data['byDate'] = {d: v for d, v in data['byDate'].items() if d >= cutoff}
    kept = []
    for ev in data['events']:
        ev['dates'] = [x for x in ev['dates'] if x['date'] >= cutoff]
        if ev['dates']:
            kept.append(ev)
    data['events'] = kept
    return data


def diff_events(old, new, today=None):
    """Compare two events-data dicts. Returns (markdown, notable); notable = new/removed events
    (worth an issue). Dates older than the prune cutoff are ignored so ageing out isn't a 'change'."""
    import copy

    old = prune_past(copy.deepcopy(old), today)
    new = prune_past(copy.deepcopy(new), today)

    def index(d):
        return {(date, e['name']): e for date, evs in d['byDate'].items() for e in evs}

    o, n = index(old), index(new)
    old_names = {k[1] for k in o}
    new_names = {k[1] for k in n}
    lines = []

    added = sorted(new_names - old_names)
    removed = sorted(old_names - new_names)
    for name in added:
        ds = sorted(k[0] for k in n if k[1] == name)
        lines.append(f'- **New:** {name} ({len(ds)} dates, {ds[0]} to {ds[-1]})')
    for name in removed:
        ds = sorted(k[0] for k in o if k[1] == name)
        lines.append(f'- **No longer listed:** {name} (was {len(ds)} dates, {ds[0]} to {ds[-1]})')

    for name in sorted(old_names & new_names):
        plus = sorted(k[0] for k in n if k[1] == name and k not in o)
        minus = sorted(k[0] for k in o if k[1] == name and k not in n)
        changed = sorted(k[0] for k in n if k[1] == name and k in o and n[k] != o[k])
        parts = []
        if plus:
            parts.append(f'{len(plus)} dates added ({plus[0]} to {plus[-1]})')
        if minus:
            parts.append(f'{len(minus)} dates removed ({minus[0]} to {minus[-1]})')
        if changed:
            parts.append(f'{len(changed)} dates changed price/details ({changed[0]} to {changed[-1]})')
        if parts:
            lines.append(f'- {name}: ' + '; '.join(parts))

    return '\n'.join(lines), bool(added or removed)


def build_report(old, new, unknown, today=None):
    """Markdown change report + whether it's worth an alert.

    Alert-worthy ("notable") only when an event we actually publish is added or removed — the diff is
    on the parsed data, so reworded page text can't trigger it. Unrecognised page sections are listed
    for information but never trigger an alert on their own."""
    stamp = (today or datetime.today()).strftime('%Y-%m-%d')
    out = [f'## Events data changes ({stamp})', '']
    notable = False
    if old is None:
        out.append('No previous published data to compare against.')
    else:
        body, notable = diff_events(old, new, today)
        out.append(body or 'No changes since the last scrape.')
    if unknown:
        out += ['', "### FYI: sections on the page the scraper doesn't handle (no alert)", '']
        out += [f'- {h}' for h in unknown]
        out += ['', "Add them to the scraper, or to `IGNORED_HEADINGS` if they don't belong on the calendar."]
    return '\n'.join(out) + '\n', notable
