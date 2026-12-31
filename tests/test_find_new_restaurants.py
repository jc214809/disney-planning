import importlib.util
import io
import json
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

sys.dont_write_bytecode = True
_dir = pathlib.Path(__file__).resolve().parent.parent / 'scraper' / 'dining'


def _load(name):
    spec = importlib.util.spec_from_file_location(name, _dir / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


fnr = _load('find_new_restaurants')
cdu = _load('check_dining_urls')

TODAY = '2026-12-08'
MENU = 'https://disneyworld.disney.go.com/dining/'


def entity(facility, name, kind='RESTAURANT'):
    return {'name': name, 'entityType': kind, 'externalId': f'{facility};entityType=restaurant'}


def menu_body(facility, name, location='EPCOT, World Showcase', slug=None, experience='Bar/Lounge', style='Quick Service', **extra):
    data = {
        'name': name,
        'location': location,
        'analytics': {'facility': {'id': facility}},
        'seoMenu': [{'priceRange': '$$ ($15 to $34.99 per adult)', 'servesCuisine': 'American'}],
        'mealPeriods': [{'name': 'Lunch', 'experience': experience, 'serviceStyle': style, 'groups': []}],
    }
    if slug:
        data['seoMenu'][0]['hasMenu'] = {'url': f'{MENU}epcot/{slug}/menus/lunch/'}
    data['seoMenu'][0].update(extra)
    return json.dumps(data)


TABLE_PAGE = json.dumps(
    {
        'aagData': {
            'type': 'restaurant',
            'reserveCta': {'href': '/dine-res/restaurant/rose-crown/'},
            'discountsModal': {
                'sections': {
                    'diningPlan': {
                        'years': [2026],
                        'plans': [{'type': 'Table-Service Meals', 'entitlements': [[{'mealPeriod': 'Dinner', 'quantity': 1}]]}],
                    },
                    'annualPass': {'percentage': '10%', 'disclaimer': '<p>Lunch only.</p>'},
                }
            },
        }
    }
)
SILENT_PAGE = json.dumps({'aagData': {'type': 'restaurant'}})  # no plan section, no AP discount, no booking link


def fake_get(menus, pages=None, listed=None):
    """A get() for themeparks.wiki (listed), the menu API (menus by search term) and the details page (pages by slug/date)."""
    calls = []

    def get(url):
        calls.append(url)
        if url == fnr.THEMEPARKS_URL:
            return listed if isinstance(listed, tuple) else (200, json.dumps({'children': listed or []}))
        if '/details-entity-simple/wdw/' in url:
            slug, date = url.split('/wdw/', 1)[1].split('/')[:2]
            page = (pages or {}).get(f'{slug}/{date}', (pages or {}).get(slug, (200, SILENT_PAGE)))
            return page
        term = url.split('searchTerm=', 1)[1]
        return (200, menus[term]) if term in menus else (404, '{}')

    get.calls = calls
    return get


class Listing(unittest.TestCase):
    def test_reads_restaurant_entities_only(self):
        data = {
            'children': [entity('1', 'A'), entity('2', 'Ride', 'ATTRACTION'), {'entityType': 'RESTAURANT', 'externalId': 'x;y'}, 'junk']
        }
        self.assertEqual(fnr.listed_restaurants(data), [('1', 'A')])
        self.assertEqual(fnr.listed_restaurants({'children': None}), [])
        self.assertEqual(fnr.listed_restaurants([]), [])

    def test_new_skips_known_ids_ignored_ids_and_repeats(self):
        ours = [{'disneyId': '1'}, {'disneyId': '2', 'closed': True}, {'name': 'no id'}]
        listed = [('1', 'A'), ('2', 'B'), ('3', 'C'), ('3', 'C again'), ('4', 'D')]
        self.assertEqual(fnr.new_restaurants(listed, ours, {'4': 'a package'}), [('3', 'C')])

    def test_slug_id(self):
        self.assertEqual(fnr.slug_id('Cítricos Lounge', set()), 'citricos-lounge')
        self.assertEqual(fnr.slug_id('Rose & Crown', {'rose-and-crown'}), 'rose-and-crown-2')
        self.assertEqual(fnr.slug_id('™', set()), 'restaurant')


class BuildRow(unittest.TestCase):
    def row(self, body, facts=None, places=None):
        return fnr.build_row('42', json.loads(body), facts, places or {}, set(), TODAY)

    def test_thin_row_from_both_responses(self):
        facts = {'reservations': True, 'diningPlan': {'credit': 'table', 'meals': {'dinner': 1}}, 'annualPassDiscount': {'percent': 10}}
        row, why = self.row(menu_body('42', 'Rose & Crown Pub', slug='rose-crown'), facts)
        self.assertIsNone(why)
        self.assertEqual(row['id'], 'rose-and-crown-pub')
        self.assertEqual((row['type'], row['location'], row['cuisine'], row['priceRange']), ('Lounge', 'EPCOT', 'American', '$$'))
        self.assertEqual(row['menuUrl'], f'{MENU}epcot/rose-crown/menus/')
        self.assertEqual(row['pricing'], {'mode': 'sharedAverage', 'currency': 'USD', 'averageKey': '$$', 'sourceUrl': row['menuUrl']})
        self.assertEqual((row['disneyId'], row['reservations'], row['characters'], row['lastUpdated']), ('42', True, False, TODAY))
        self.assertEqual(row['diningPlan'], facts['diningPlan'])
        self.assertEqual(row['annualPassDiscount'], {'percent': 10})
        self.assertEqual(row['disney']['name'], 'Rose & Crown Pub')
        self.assertNotIn('shortName', row)
        self.assertNotIn('notes', row)

    def test_no_details_page_no_menu_link(self):
        row, _ = self.row(
            menu_body(
                '42',
                'Kona Café To Go',
                location="Disney's Polynesian Village Resort, Disney's Polynesian Villas",
                experience='Casual Dining',
                style='A la Carte',
            )
        )
        self.assertEqual(row['type'], 'Quick Service', 'a to-go window, whatever Disney files it under')
        self.assertEqual(row['reservations'], False)
        self.assertNotIn('menuUrl', row)
        self.assertNotIn('sourceUrl', row['pricing'])
        self.assertNotIn('diningPlan', row)
        self.assertNotIn('annualPassDiscount', row)

    def test_location_follows_ours_then_shortens(self):
        places = {"Disney's Polynesian Village Resort, Disney's Polynesian Village Resort": 'Polynesian'}
        poly = "Disney's Polynesian Village Resort, Disney's Polynesian Villas & Bungalows"
        self.assertEqual(self.row(menu_body('42', 'A', location=poly), places=places)[0]['location'], 'Polynesian')
        self.assertEqual(
            self.row(menu_body('42', 'A', location='Walt Disney World Swan and Dolphin Hotels'))[0]['location'], 'Swan and Dolphin'
        )

    def test_drops_disneys_new_tags_from_the_name(self):
        self.assertEqual(self.row(menu_body('42', 'Hurly-Burly — Now Open!'))[0]['name'], 'Hurly-Burly')
        self.assertEqual(self.row(menu_body('42', 'La Poutinerie—New!'))[0]['name'], 'La Poutinerie')

    def test_refuses_a_row_missing_required_fields(self):
        row, why = self.row(menu_body('42', 'A', priceRange='', servesCuisine=None))
        self.assertIsNone(row)
        self.assertEqual(why, 'Disney gives no cuisine, price range')


class Find(unittest.TestCase):
    def run_find(self, menus, pages=None, ours=None, listed=None):
        get = fake_get(menus, pages)
        listed = listed or [(k, k) for k in menus]
        return fnr.find(ours or [], listed, get, 0, TODAY), get

    def test_describes_each_new_one(self):
        found, get = self.run_find(
            {'1': menu_body('1', 'Rose & Crown Pub', slug='rose-crown'), '2': menu_body('2', 'Pool Bar', slug='pool-bar')},
            {'rose-crown': (200, TABLE_PAGE)},
        )
        rose, pool = found['rows']
        self.assertEqual(rose['diningPlan'], {'credit': 'table', 'meals': {'dinner': 1}})
        self.assertEqual(rose['annualPassDiscount'], {'percent': 10, 'terms': 'Lunch only.'})
        self.assertNotIn('diningPlan', pool, 'a page with no plan section: plan unknown')
        self.assertNotIn('annualPassDiscount', pool)
        self.assertEqual(len(get.calls), 4, '2 calls per new restaurant (the list call is made by main)')

    def test_details_500_falls_back_to_the_next_day(self):
        pages = {f'rose-crown/{TODAY}': (500, ''), 'rose-crown/2026-12-09': (200, TABLE_PAGE)}
        found, _ = self.run_find({'1': menu_body('1', 'Rose & Crown Pub', slug='rose-crown')}, pages)
        self.assertEqual(found['rows'][0]['reservations'], True)

    def test_failures_stay_out_and_are_listed(self):
        found, _ = self.run_find({'2': menu_body('2', 'B', slug='b')}, {'b': (500, '')}, listed=[('1', 'Gone'), ('2', 'B')])
        self.assertEqual(found['rows'], [])
        self.assertEqual(found['failed'], [('1', 'Gone', 'menu API: not found'), ('2', 'B', 'details page b: HTTP 500')])

    def test_same_name_as_ours_is_not_added(self):
        ours = [{'id': 'karamell-kuche', 'name': 'Karamell-Küche', 'closed': True}]
        found, _ = self.run_find({'9': menu_body('9', 'Karamell-Küche')}, ours=ours)
        self.assertEqual(found['rows'], [])
        self.assertIn('same name as our "karamell-kuche" (closed): give that row disneyId 9', found['failed'][0][2])

    def test_ids_stay_unique_within_a_run(self):
        found, _ = self.run_find(
            {'1': menu_body('1', 'Pool Bar'), '2': menu_body('2', 'Pool Bar!')}, ours=[{'id': 'pool-bar', 'name': 'x'}]
        )
        self.assertEqual([r['id'] for r in found['rows']], ['pool-bar-2', 'pool-bar-3'])


class Report(unittest.TestCase):
    def test_grouped_by_type_with_flags(self):
        rows = [
            {
                'name': 'Zed Bar',
                'type': 'Lounge',
                'location': 'EPCOT',
                'priceRange': '$',
                'disneyId': '1',
                'reservations': False,
                'characters': False,
            },
            {
                'name': 'A Very Long Restaurant Name Indeed',
                'type': 'Table Service',
                'location': 'EPCOT',
                'priceRange': '$$',
                'disneyId': '2',
                'reservations': True,
                'characters': True,
                'diningPlan': {'credit': 'table'},
                'annualPassDiscount': {'percent': 10},
            },
        ]
        text = fnr.report_markdown({'rows': rows, 'failed': [('3', 'Gone', 'menu API: not found')]}, added=False)
        self.assertIn('## New restaurants: 2 not in data/dining-data.json', text)
        self.assertIn('Approve them in the pull request', text)
        self.assertLess(text.index('### Table Service (1)'), text.index('### Lounge (1)'))
        self.assertIn(
            '- A Very Long Restaurant Name Indeed (2): EPCOT · $$ · plan: table · AP 10% · reservations · characters **[long name', text
        )
        self.assertIn('- Zed Bar (1): EPCOT · $ **[plan unknown]**', text)
        self.assertIn('- Gone (3): menu API: not found', text)


class Main(unittest.TestCase):
    def run_main(self, ours, get, *flags):
        with tempfile.TemporaryDirectory() as tmp:
            path, report = pathlib.Path(tmp) / 'd.json', pathlib.Path(tmp) / 'new.md'
            path.write_text(json.dumps(ours), encoding='utf-8')
            with mock.patch('sys.stdout', io.StringIO()), mock.patch('sys.stderr', io.StringIO()):
                code = fnr.main([str(path), '--report', str(report), *flags], get=get, delay=0, today=TODAY)
            return code, json.loads(path.read_text(encoding='utf-8')), report.read_text(encoding='utf-8') if report.exists() else None

    def test_report_only_never_writes_the_file(self):
        ours = [{'id': 'a', 'name': 'A', 'disneyId': '1'}]
        get = fake_get({'2': menu_body('2', 'B')}, listed=[entity('1', 'A'), entity('2', 'B')])
        code, data, report = self.run_main(ours, get)
        self.assertEqual((code, data), (0, ours))
        self.assertIn('### Lounge (1)', report)

    def test_add_appends_rows(self):
        get = fake_get({'2': menu_body('2', 'B')}, listed=[entity('2', 'B')])
        code, data, report = self.run_main([], get, '--add')
        self.assertEqual((code, [r['id'] for r in data]), (0, ['b']))
        self.assertIn('added to data/dining-data.json', report)

    def test_nothing_new_writes_no_report(self):
        get = fake_get({}, listed=[entity('1', 'A')])
        code, _, report = self.run_main([{'id': 'a', 'name': 'A', 'disneyId': '1'}], get)
        self.assertEqual((code, report), (0, None))

    def test_list_failure_exits_1_with_a_report(self):
        for listed in ((503, ''), (200, 'not json'), (200, json.dumps({'children': []}))):
            code, _, report = self.run_main([], fake_get({}, listed=listed))
            self.assertEqual(code, 1)
            self.assertIn("Couldn't check for new restaurants: themeparks.wiki", report)

    def test_a_failed_restaurant_exits_1(self):
        code, _, report = self.run_main([], fake_get({}, listed=[entity('9', 'Gone')]))
        self.assertEqual(code, 1)
        self.assertIn('### Could not describe (1)', report)


class Retry(unittest.TestCase):
    def test_retries_5xx_and_no_answer_not_404(self):
        for answers, calls in (([(500, ''), (None, 'timeout'), (200, 'ok')], 3), ([(404, '')], 1), ([(502, '')] * 3, 3)):
            fetch = mock.Mock(side_effect=answers)
            with mock.patch.object(cdu, 'fetch', fetch), mock.patch.object(cdu.time, 'sleep') as sleep:
                status, _ = cdu.fetch_retrying('u')
            self.assertEqual(fetch.call_count, calls)
            self.assertEqual(status, answers[-1][0])
            self.assertEqual(sleep.call_count, calls - 1)


if __name__ == '__main__':
    unittest.main()
