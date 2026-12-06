import importlib.util
import io
import json
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

sys.dont_write_bytecode = True
_path = pathlib.Path(__file__).resolve().parent.parent / 'scraper' / 'dining' / 'check_dining_urls.py'
_spec = importlib.util.spec_from_file_location('check_dining_urls', _path)
cdu = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(cdu)

BASE = 'https://disneyworld.disney.go.com/dining/'


def menu_body(location, slug, meal='dinner'):
    return json.dumps({'seoMenu': [{'hasMenu': {'url': f'{BASE}{location}/{slug}/menus/{meal}/'}}]})


def fake_disney(known, errors=None):
    """A get() that answers the menu API: known = {slug: body}, errors = {slug: (status, body)}; anything else 404s."""
    calls = []

    def get(url):
        slug = url.split('searchTerm=', 1)[1]
        calls.append(slug)
        if errors and slug in errors:
            return errors[slug]
        return (200, known[slug]) if slug in known else (404, '{"statusCode":404}')

    get.calls = calls
    return get


class ShorterSlugs(unittest.TestCase):
    def test_end_first_then_front(self):
        self.assertEqual(cdu.shorter_slugs('the-edison'), ['the', 'edison'])
        self.assertEqual(cdu.shorter_slugs('a-b-c'), ['a-b', 'a', 'b-c', 'c'])

    def test_one_part_has_nothing_shorter(self):
        self.assertEqual(cdu.shorter_slugs('stk'), [])


class CheckUrl(unittest.TestCase):
    def test_found_at_same_url_is_ok(self):
        get = fake_disney({'ohana': menu_body('polynesian-resort', 'ohana')})
        self.assertEqual(cdu.check_url(BASE + 'polynesian-resort/ohana/menus/', get), {'status': 'ok', 'note': ''})

    def test_meal_suffix_on_our_url_is_still_ok(self):
        get = fake_disney({'hacienda': menu_body('epcot', 'hacienda')})
        self.assertEqual(cdu.check_url(BASE + 'epcot/hacienda/menus/dinner/', get)['status'], 'ok')

    def test_other_location_is_moved_with_suggestion(self):
        get = fake_disney({'flying-fish': menu_body('boardwalk', 'flying-fish')})
        result = cdu.check_url(BASE + 'boardwalk-resort/flying-fish/menus/', get)
        self.assertEqual(result['status'], 'moved')
        self.assertEqual(result['suggest'], BASE + 'boardwalk/flying-fish/menus/')

    def test_missing_slug_takes_part_off_the_end(self):
        get = fake_disney({'via-napoli': menu_body('epcot', 'via-napoli')})
        result = cdu.check_url(BASE + 'epcot/via-napoli-ristorante/menus/', get)
        self.assertEqual(result['status'], 'guess')
        self.assertEqual(result['suggest'], BASE + 'epcot/via-napoli/menus/')
        self.assertEqual(get.calls, ['via-napoli-ristorante', 'via-napoli'])

    def test_missing_slug_takes_part_off_the_front(self):
        get = fake_disney({'edison': menu_body('disney-springs', 'edison')})
        result = cdu.check_url(BASE + 'disney-springs/the-edison/menus/', get)
        self.assertEqual(result['status'], 'guess')
        self.assertEqual(result['suggest'], BASE + 'disney-springs/edison/menus/')
        self.assertEqual(get.calls, ['the-edison', 'the', 'edison'])

    def test_guess_without_menu_url_in_response_keeps_our_location(self):
        get = fake_disney({'toledo': '{}'})
        result = cdu.check_url(BASE + 'coronado-springs-resort/toledo-tapas/menus/', get)
        self.assertEqual(result['suggest'], BASE + 'coronado-springs-resort/toledo/menus/')

    def test_nothing_found_is_broken(self):
        get = fake_disney({})
        result = cdu.check_url(BASE + 'magic-kingdom/cinderellas-royal-table/menus/', get)
        self.assertEqual(result['status'], 'broken')
        self.assertEqual(len(get.calls), 1 + len(cdu.shorter_slugs('cinderellas-royal-table')))

    def test_server_error_is_error_not_broken(self):
        get = fake_disney({}, errors={'ohana': (503, '')})
        result = cdu.check_url(BASE + 'polynesian-resort/ohana/menus/', get)
        self.assertEqual(result, {'status': 'error', 'note': 'HTTP 503'})

    def test_network_failure_is_error(self):
        get = fake_disney({}, errors={'ohana': (None, 'timed out')})
        self.assertEqual(cdu.check_url(BASE + 'polynesian-resort/ohana/menus/', get), {'status': 'error', 'note': 'timed out'})

    def test_error_while_shortening_stops_with_error(self):
        get = fake_disney({}, errors={'via': (429, '')})
        result = cdu.check_url(BASE + 'epcot/via-napoli/menus/', get)
        self.assertEqual(result['status'], 'error')
        self.assertIn('HTTP 429', result['note'])

    def test_bad_json_or_missing_fields_is_ok_with_note(self):
        for body in ('not json', '[]', '{"seoMenu": []}', '{"seoMenu": [{"hasMenu": "x"}]}', '{"seoMenu": [{"hasMenu": {}}]}'):
            with self.subTest(body=body):
                result = cdu.check_url(BASE + 'epcot/akershus/menus/', fake_disney({'akershus': body}))
                self.assertEqual(result['status'], 'ok')
                self.assertIn('not confirmed', result['note'])

    def test_non_disney_url_is_skipped_without_a_request(self):
        get = fake_disney({})
        self.assertEqual(cdu.check_url('https://example.com/menu', get)['status'], 'skipped')
        self.assertEqual(get.calls, [])


class Run(unittest.TestCase):
    RESTAURANTS = [
        {
            'name': 'Ohana',
            'menuUrl': BASE + 'polynesian-resort/ohana/menus/',
            'pricing': {'sourceUrl': BASE + 'polynesian-resort/ohana/menus/'},
        },
        {'name': 'Gone', 'menuUrl': BASE + 'epcot/gone/menus/'},
        {'name': 'No link'},
        {'name': 'Closed', 'closed': True, 'menuUrl': BASE + 'epcot/closed/menus/'},
    ]

    def test_collect_urls_dedupes_menu_and_source(self):
        urls = cdu.collect_urls(self.RESTAURANTS)
        self.assertEqual(urls, {BASE + 'polynesian-resort/ohana/menus/': ['Ohana'], BASE + 'epcot/gone/menus/': ['Gone']})

    def test_prints_only_problems_and_a_tally(self):
        out = io.StringIO()
        tally = cdu.run(self.RESTAURANTS, fake_disney({'ohana': menu_body('polynesian-resort', 'ohana')}), delay=0, out=out)
        self.assertEqual(tally, {'ok': 1, 'broken': 1})
        self.assertIn('BROKEN   Gone', out.getvalue())
        self.assertNotIn('Ohana', out.getvalue())
        self.assertTrue(out.getvalue().rstrip().endswith('1 broken, 1 ok'))

    def test_main_exit_code(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / 'dining.json'
            path.write_text(json.dumps(self.RESTAURANTS), encoding='utf-8')
            for known, code in (({'ohana': menu_body('polynesian-resort', 'ohana')}, 1), ({'ohana': '{}', 'gone': '{}'}, 0)):
                with (
                    self.subTest(code=code),
                    mock.patch.object(cdu, 'fetch', fake_disney(known)),
                    mock.patch.object(cdu, 'DELAY_SECONDS', 0),
                ):
                    with mock.patch('sys.stdout', io.StringIO()):
                        self.assertEqual(cdu.main([str(path)]), code)


if __name__ == '__main__':
    unittest.main()
