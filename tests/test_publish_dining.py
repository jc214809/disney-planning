import io
import json
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

sys.dont_write_bytecode = True
_tests = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(_tests))
from test_check_dining_data import body, cdp, fake_disney, flat, item  # noqa: E402

pub = cdp.publish

LUNCH_50 = body({'Lunch': [('P', [item('$50 per adult')])]})
LUNCH_52 = body({'Lunch': [('P', [item('$52 per adult')])]})


def restaurant(rid, slug, adult=50, **extra):
    """A complete (publishable) flat-rate restaurant."""
    r = flat(rid.title(), slug, {'lunch': {'adult': adult}})
    return r | {'id': rid, 'location': 'EPCOT', 'type': 'Table Service', 'cuisine': 'American', 'lastUpdated': '2026-01-01'} | extra


class Guardrails(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch.object(pub, 'MIN_OPEN', 2)
        patcher.start()
        self.addCleanup(patcher.stop)

    def good(self):
        return [restaurant('a', 'a'), restaurant('b', 'b')]

    def test_good_data_passes(self):
        self.assertEqual(pub.guardrail_problems(self.good(), {'same': 2}), [])

    def test_too_few_open(self):
        data = self.good()
        data[1]['closed'] = True
        self.assertEqual(pub.guardrail_problems(data, {'same': 1}), ['only 1 open restaurants (minimum 2)'])

    def test_missing_required_field(self):
        data = self.good()
        data[0]['name'] = ''
        del data[1]['pricing']
        problems = pub.guardrail_problems(data, {'same': 2})
        self.assertEqual(problems, ['a: missing name', 'B: missing pricing'])

    def test_too_many_failures(self):
        self.assertEqual(pub.guardrail_problems(self.good(), {'same': 9, 'error': 1}), [])
        problems = pub.guardrail_problems(self.good(), {'same': 1, 'missing': 1, 'skipped': 40})
        self.assertEqual(problems, ['1 of 2 restaurants could not be checked (missing/error; limit 10%)'])  # skipped are not checked
        problems = pub.guardrail_problems(self.good(), {'same': 7, 'missing': 2, 'error': 1})
        self.assertEqual(problems, ['3 of 10 restaurants could not be checked (missing/error; limit 10%)'])

    def test_not_a_list(self):
        self.assertEqual(pub.guardrail_problems({'a': 1}, {}), ['the data is not a list of restaurants'])
        self.assertIn('None: missing', pub.guardrail_problems([None, *self.good()], {})[0])


class StampDates(unittest.TestCase):
    def test_unchanged_keeps_the_published_date(self):
        now, before = [restaurant('a', 'a', lastUpdated='2026-12-06')], [restaurant('a', 'a', lastUpdated='2026-03-01')]
        pub.stamp_dates(now, before, '2026-12-06')
        self.assertEqual(now[0]['lastUpdated'], '2026-03-01')

    def test_changed_since_published_is_today(self):
        now, before = [restaurant('a', 'a', adult=52)], [restaurant('a', 'a', lastUpdated='2026-03-01')]
        pub.stamp_dates(now, before, '2026-12-06')
        self.assertEqual(now[0]['lastUpdated'], '2026-12-06')

    def test_new_restaurant_or_no_previous_keeps_its_own(self):
        now = [restaurant('a', 'a', lastUpdated='2026-02-02'), restaurant('b', 'b', lastUpdated='2026-12-06')]
        pub.stamp_dates(now, [restaurant('c', 'c')], '2026-12-06')
        pub.stamp_dates(now, None, '2026-12-06')
        self.assertEqual([r['lastUpdated'] for r in now], ['2026-02-02', '2026-12-06'])

    def test_disney_text_changed_keeps_the_published_date_while_the_wording_is_the_same(self):
        block = {'meals': ['dinner'], 'disneyText': 'Meet Mickey.', 'disneyTextChanged': '2026-12-06'}
        now = [restaurant('a', 'a', characterDining=dict(block))]
        before = [restaurant('a', 'a', characterDining=block | {'disneyTextChanged': '2026-11-02'}, lastUpdated='2026-11-02')]
        pub.stamp_dates(now, before, '2026-12-06')
        self.assertEqual(now[0]['characterDining']['disneyTextChanged'], '2026-11-02')
        self.assertEqual(now[0]['lastUpdated'], '2026-11-02')

    def test_disney_text_changed_dropped_when_never_published(self):
        block = {'meals': ['dinner'], 'disneyText': 'Meet Mickey.'}
        now = [restaurant('a', 'a', characterDining=block | {'disneyTextChanged': '2026-12-06'})]
        pub.stamp_dates(now, [restaurant('a', 'a', characterDining=dict(block))], '2026-12-06')
        self.assertNotIn('disneyTextChanged', now[0]['characterDining'])

    def test_new_wording_keeps_todays_date(self):
        now = [restaurant('a', 'a', characterDining={'disneyText': 'Meet Minnie.', 'disneyTextChanged': '2026-12-06'})]
        before = [restaurant('a', 'a', characterDining={'disneyText': 'Meet Mickey.'})]
        pub.stamp_dates(now, before, '2026-12-06')
        self.assertEqual(now[0]['characterDining']['disneyTextChanged'], '2026-12-06')
        self.assertEqual(now[0]['lastUpdated'], '2026-12-06')


class LoadPrevious(unittest.TestCase):
    def test_missing_bad_or_not_a_list(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / 'old.json'
            self.assertIsNone(pub.load_previous(None))
            self.assertIsNone(pub.load_previous(path))
            for text, want in (('not json', None), ('{"a": 1}', None), ('', None), ('[{"id": "a"}]', [{'id': 'a'}])):
                with self.subTest(text=text):
                    path.write_text(text, encoding='utf-8')
                    self.assertEqual(pub.load_previous(path), want)


class PublishMain(unittest.TestCase):
    KNOWN = {'same': LUNCH_50, 'up': LUNCH_52}

    def setUp(self):
        for target, name, value in ((pub, 'MIN_OPEN', 2), (cdp, 'DELAY_SECONDS', 0)):
            patcher = mock.patch.object(target, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def restaurants(self):
        return [restaurant('same', 'same'), restaurant('up', 'up')]

    def publish(self, restaurants, previous=None, known=None, errors=None):
        """Run main --out; return (exit code, repo file JSON after, published JSON or None, report, review or None)."""
        with tempfile.TemporaryDirectory() as tmp:
            tmp = pathlib.Path(tmp)
            repo, out, old = tmp / 'repo.json', tmp / 'out.json', tmp / 'old.json'
            repo.write_text(json.dumps(restaurants), encoding='utf-8')
            if previous is not None:
                old.write_text(json.dumps(previous), encoding='utf-8')
            flags = ['--out', str(out), '--previous', str(old), '--report', str(tmp / 'r.md'), '--review', str(tmp / 'v.md')]
            with (
                mock.patch.object(cdp.urls, 'fetch', fake_disney(self.KNOWN if known is None else known, errors)),
                mock.patch('sys.stdout', io.StringIO()),
                mock.patch('sys.stderr', io.StringIO()),
            ):
                code = cdp.main([*flags, str(repo)])

            def read(p):
                return p.read_text(encoding='utf-8') if p.exists() else None

            published = json.loads(read(out)) if out.exists() else None
            return code, json.loads(read(repo)), published, read(tmp / 'r.md'), read(tmp / 'v.md')

    def test_publishes_a_copy_and_never_writes_the_repo_file(self):
        code, repo, published, report, review = self.publish(self.restaurants())
        self.assertEqual(code, 0)
        self.assertEqual(repo, self.restaurants())
        self.assertEqual(published[1]['pricing']['meals'], {'lunch': {'adult': 52}})
        self.assertNotEqual(published[1]['lastUpdated'], '2026-01-01')
        self.assertEqual(published[0]['lastUpdated'], '2026-01-01')
        self.assertIn('1 changed, 1 same; 1 changes applied', report)
        self.assertIn('lunch adult 50 -> 52', report)
        self.assertIsNone(review)

    def test_same_as_published_keeps_its_date(self):
        previous = self.restaurants()
        previous[1]['pricing']['meals']['lunch']['adult'] = 52
        previous[1]['lastUpdated'] = '2026-06-01'
        _, _, published, _, _ = self.publish(self.restaurants(), previous)
        self.assertEqual(published[1]['lastUpdated'], '2026-06-01')

    def test_needs_a_person_still_publishes_and_writes_the_review(self):
        restaurants = [*self.restaurants(), restaurant('dinner', 'dinner')]
        known = self.KNOWN | {'dinner': body({'Dinner': [('P', [item('$60 per adult')])]})}
        code, _, published, report, review = self.publish(restaurants, known=known)
        self.assertEqual(code, 0)
        self.assertEqual(len(published), 3)
        self.assertIn('REVIEW   Dinner', review)
        self.assertIn("lunch: no price on Disney's menu", review)
        self.assertNotIn('CHANGED  Up', review)
        self.assertTrue(review.startswith('## Dining data: 1 restaurant(s) need a person\n'))
        self.assertIn('CHANGED  Up', report)

    def test_guardrail_refuses_and_writes_nothing(self):
        errors = {'same': (500, ''), 'up': (0, 'timed out')}
        code, _, published, report, review = self.publish(self.restaurants(), known={}, errors=errors)
        self.assertEqual(code, 1)
        self.assertIsNone(published)
        self.assertIn('**Not published:** 2 of 2 restaurants could not be checked', report)
        self.assertIn('need a person', review)


if __name__ == '__main__':
    unittest.main()
