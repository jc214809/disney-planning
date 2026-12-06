import contextlib
import importlib.util
import io
import os
import pathlib
import sys
import unittest
from datetime import datetime
from unittest import mock

sys.dont_write_bytecode = True  # set before scrape-events.py is loaded below
os.environ.setdefault('EVENT_URL', 'https://example.invalid')
_root = pathlib.Path(__file__).resolve().parent.parent / 'scraper' / 'events'
sys.path.insert(0, str(_root))  # scrape-events.py imports its sibling scrape_events_data.py
_spec = importlib.util.spec_from_file_location('scrape_events', _root / 'scrape-events.py')
se = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(se)
report = importlib.import_module('scrape_events_report')  # sibling module, found via the sys.path entry above


class SectionYear(unittest.TestCase):
    def test_reads_year_from_text(self):
        self.assertEqual(se.section_year('The 2026 Epcot Food and Wine Festival will be held...'), 2026)
        self.assertEqual(se.section_year('In 2027, the Marathon will be held January 6-10. Registration opened March 17, 2026'), 2027)

    def test_missing_year(self):
        self.assertIsNone(se.section_year('No year here'))


class Dates(unittest.TestCase):
    def test_range_uses_stated_year_even_if_month_already_passed(self):
        # Regression: guess_year bumped Aug-Nov to next year once today's month passed August
        d = se.extract_date_range('held August 27 through November 21.', year=2026)
        self.assertEqual((d[0], d[-1]), ('2026-08-27', '2026-11-21'))

    def test_range_crossing_new_year(self):
        d = se.extract_date_range('held December 28 - January 3.', year=2026)
        self.assertEqual((d[0], d[-1]), ('2026-12-28', '2027-01-03'))

    def test_same_month_range(self):
        d = se.extract_date_range('held October 22-25.', year=2026)
        self.assertEqual((d[0], d[-1]), ('2026-10-22', '2026-10-25'))

    def test_phrase_uses_stated_year(self):
        self.assertEqual(se.parse_date_phrase('August 7, 11; September 1', 2026), ['2026-08-07', '2026-08-11', '2026-09-01'])

    def test_phrase_crossing_new_year_bumps_year(self):
        # Regression: Jollywood Nights lists "...; December 23; January 3 and 5" under "In 2026"
        self.assertEqual(
            se.parse_date_phrase('November 7; December 23; January 3 and 5', 2026), ['2026-11-07', '2026-12-23', '2027-01-03', '2027-01-05']
        )

    def test_price_line_uses_stated_year(self):
        r = se.parse_price_line('$126.74 (age 10+), $116.09 (age 3-9) for August 11, 14', 2026)
        self.assertEqual(r['dates'], ['2026-08-11', '2026-08-14'])
        self.assertEqual((r['priceAdult'], r['priceChild']), (126.74, 116.09))

    def test_price_line_unlabeled_child_price(self):
        # Regression: "$206.61 (age 10+), $195.96 for ..." had priceChild None
        r = se.parse_price_line('$206.61 (age 10+), $195.96 for November 23; December 5, 7; January 3', 2026)
        self.assertEqual((r['priceAdult'], r['priceChild']), (206.61, 195.96))
        self.assertEqual(r['dates'], ['2026-11-23', '2026-12-05', '2026-12-07', '2027-01-03'])

    def test_price_line_adult_only_unlabeled(self):
        r = se.parse_price_line('$150.00 for August 1', 2026)
        self.assertEqual((r['priceAdult'], r['priceChild']), (150.0, None))

    def test_price_line_all_ages_label(self):
        r = se.parse_price_line('$99.00 (ages 3 and up) for August 1', 2026)
        self.assertEqual((r['priceAdult'], r['priceChild']), (99.0, 99.0))


def _data(entries):
    """entries: {(date, name): extra_fields} -> minimal events-data dict"""
    by_date = {}
    for (date, name), extra in entries.items():
        by_date.setdefault(date, []).append({'name': name, 'park': 'EPCOT', **extra})
    return {'byDate': by_date, 'events': []}


class Report(unittest.TestCase):
    TODAY = __import__('datetime').datetime(2026, 10, 13)

    def test_new_event_is_notable(self):
        old = _data({('2026-11-01', 'A'): {}})
        new = _data({('2026-11-01', 'A'): {}, ('2026-11-02', 'B'): {}, ('2026-11-03', 'B'): {}})
        md, notable = report.diff_events(old, new, self.TODAY)
        self.assertTrue(notable)
        self.assertIn('**New:** B (2 dates, 2026-11-02 to 2026-11-03)', md)

    def test_removed_event_is_notable(self):
        md, notable = report.diff_events(_data({('2026-11-01', 'A'): {}}), _data({('2026-11-01', 'B'): {}}), self.TODAY)
        self.assertTrue(notable)
        self.assertIn('**No longer listed:** A', md)

    def test_date_and_price_changes_reported_but_not_notable(self):
        old = _data({('2026-11-01', 'A'): {'priceAdult': 100}, ('2026-11-02', 'A'): {}})
        new = _data({('2026-11-01', 'A'): {'priceAdult': 120}, ('2026-11-03', 'A'): {}})
        md, notable = report.diff_events(old, new, self.TODAY)
        self.assertFalse(notable)
        self.assertIn('1 dates added', md)
        self.assertIn('1 dates removed', md)
        self.assertIn('1 dates changed', md)

    def test_no_changes(self):
        d = _data({('2026-11-01', 'A'): {}})
        md, notable = report.diff_events(d, d, self.TODAY)
        self.assertEqual((md, notable), ('', False))

    def test_ageing_out_is_not_a_change(self):
        # Old file still has a date that has since fallen out of the 60-day window
        old = _data({('2026-06-01', 'Gone'): {}, ('2026-11-01', 'A'): {}})
        new = _data({('2026-11-01', 'A'): {}})
        self.assertEqual(report.diff_events(old, new, self.TODAY), ('', False))

    def test_unrecognized_headings(self):
        heads = [
            'Epcot International Food and Wine Festival',
            'Valentine\u2019s Day',
            'Eat to the Beat Dining Package',
            'Star Wars Galactic Nights',
            'Mother\u2019s Day',
        ]
        self.assertEqual(se.unrecognized_headings(heads), ['Star Wars Galactic Nights'])

    def test_new_page_section_is_listed_but_never_alerts(self):
        # Text/heading changes on the page alone must not trigger an alert
        d = _data({('2026-11-01', 'A'): {}})
        md, notable = se.build_report(d, d, ['Star Wars Galactic Nights'], self.TODAY)
        self.assertFalse(notable)
        self.assertIn('Star Wars Galactic Nights', md)

    def test_report_without_baseline_is_not_notable(self):
        d = _data({('2026-11-01', 'A'): {}})
        md, notable = se.build_report(None, d, [], self.TODAY)
        self.assertFalse(notable)
        self.assertIn('No previous published data', md)

    def test_report_new_event_is_notable(self):
        old = _data({('2026-11-01', 'A'): {}})
        new = _data({('2026-11-01', 'A'): {}, ('2026-11-02', 'B'): {}})
        self.assertTrue(se.build_report(old, new, [], self.TODAY)[1])

    def test_report_unchanged_data(self):
        d = _data({('2026-11-01', 'A'): {}})
        md, notable = se.build_report(d, d, [], self.TODAY)
        self.assertFalse(notable)
        self.assertIn('No changes since the last scrape.', md)


class Prune(unittest.TestCase):
    def _data(self):
        return {
            'byDate': {'2026-06-01': [{'name': 'Old'}], '2026-09-01': [{'name': 'Recent'}], '2026-12-01': [{'name': 'New'}]},
            'events': [
                {'name': 'Old', 'dates': [{'date': '2026-06-01'}]},
                {'name': 'Spans', 'dates': [{'date': '2026-06-01'}, {'date': '2026-09-01'}, {'date': '2026-12-01'}]},
            ],
        }

    def test_drops_dates_older_than_grace(self):
        from datetime import datetime

        d = se.prune_past(self._data(), today=datetime(2026, 10, 13), grace_days=60)
        self.assertEqual(sorted(d['byDate']), ['2026-09-01', '2026-12-01'])  # Aug 14 cutoff
        self.assertEqual([e['name'] for e in d['events']], ['Spans'])
        self.assertEqual([x['date'] for x in d['events'][0]['dates']], ['2026-09-01', '2026-12-01'])

    def test_cutoff_day_is_kept(self):
        from datetime import datetime

        d = {'byDate': {'2026-08-14': [1], '2026-08-13': [1]}, 'events': []}
        self.assertEqual(sorted(se.prune_past(d, today=datetime(2026, 10, 13), grace_days=60)['byDate']), ['2026-08-14'])


class Narrators(unittest.TestCase):
    def test_narrator_ranges(self):
        d, a = se.parse_lineup_item('November 29 - December 1: Gary Sinise', 2026)
        self.assertEqual((d[0], d[-1], len(d), a), ('2026-11-29', '2026-12-01', 3, 'Gary Sinise'))
        d, a = se.parse_lineup_item('December 28-30: Eva Longoria', 2026)
        self.assertEqual((d[0], d[-1], a), ('2026-12-28', '2026-12-30', 'Eva Longoria'))

    def test_tba_name(self):
        self.assertEqual(se.lineup_name('Candlelight Processional', 'TBA', narrators=True), 'Candlelight Processional: Narrator TBA')
        self.assertEqual(se.lineup_name('Eat to the Beat', 'TBA'), 'Eat to the Beat: TBA')
        self.assertEqual(se.lineup_name('Candlelight Processional', 'Gary Sinise', narrators=True), 'Candlelight Processional: Gary Sinise')


class Holidays(unittest.TestCase):
    def test_single_date(self):
        self.assertEqual(se.parse_single_date('In 2027, Easter Sunday will be March 28. In Epcot...', 2027), ['2027-03-28'])
        self.assertEqual(se.parse_single_date('In 2026, Thanksgiving will be November 26.', 2026), ['2026-11-26'])

    def test_single_date_missing(self):
        self.assertEqual(se.parse_single_date("Valentine's Day is February 14 every year."), [])

    def test_range_crossing_new_year_for_christmas_decor(self):
        d = se.extract_date_range('In 2026, Magic Kingdom will have holiday entertainment and décor November 13 through January 6.', 2026)
        self.assertEqual((d[0], d[-1], len(d)), ('2026-11-13', '2027-01-06', 55))

    def test_month_of(self):
        self.assertEqual(se.month_of('Throughout the month of April, Earth Month takes place'), 4)
        self.assertEqual(se.month_of('During the month of December, Disney offers'), 12)
        self.assertIsNone(se.month_of('no month here'))

    def test_fixed_dates_each_year(self):
        self.assertEqual(se.fixed_dates(7, [3, 4], [2026, 2027]), ['2026-07-03', '2026-07-04', '2027-07-03', '2027-07-04'])

    def test_fixed_dates_whole_month(self):
        d = se.fixed_dates(12, None, [2026])
        self.assertEqual((d[0], d[-1], len(d)), ('2026-12-01', '2026-12-31', 31))
        feb = se.fixed_dates(2, None, [2027])
        self.assertEqual(len(feb), 28)

    def test_find_section_ignores_apostrophe_style(self):
        secs = {'New Year\u2019s Eve': 'x', 'Christmas Eve & Christmas Day': 'y'}
        self.assertEqual(se.find_section(secs, 'New Years Eve')[1], 'x')


class Lineup(unittest.TestCase):
    def test_single_day(self):
        self.assertEqual(se.parse_lineup_item('November 1: Southbound', 2026), (['2026-11-01'], 'Southbound'))

    def test_day_range(self):
        dates, act = se.parse_lineup_item('March 5-7: The Music of ABBA', 2026)
        self.assertEqual((dates, act), (['2026-03-05', '2026-03-06', '2026-03-07'], 'The Music of ABBA'))

    def test_cross_month_range_with_dash_variants(self):
        d, a = se.parse_lineup_item('September 30 - October 1: Smash Mouth', 2026)
        self.assertEqual((d, a), (['2026-09-30', '2026-10-01'], 'Smash Mouth'))
        d, _ = se.parse_lineup_item('May 31-June 1: Maverick City Music', 2026)
        self.assertEqual((d[0], d[-1]), ('2026-05-31', '2026-06-01'))

    def test_act_name_may_contain_colon(self):
        _, act = se.parse_lineup_item('March 24-26: Evolution: Motown', 2026)
        self.assertEqual(act, 'Evolution: Motown')

    def test_month_typo_on_page(self):
        # The page really says "Mary 5-7: M-80's"
        dates, act = se.parse_lineup_item("Mary 5-7: M-80's", 2026)
        self.assertEqual((dates[0], dates[-1], act), ('2026-05-05', '2026-05-07', "M-80's"))

    def test_non_lineup_lines_ignored(self):
        self.assertIsNone(se.parse_lineup_item('Performances are at 5:30, 6:45 and 8:00 pm.', 2026))
        self.assertIsNone(se.parse_lineup_item('Note: tickets required', 2026))


class _FixedDateTime(datetime):
    """datetime whose today()/now() are pinned, so scrape() output is stable."""

    @classmethod
    def today(cls):
        return cls(2026, 10, 13)

    @classmethod
    def now(cls, tz=None):
        return cls(2026, 10, 13, 12, 0, 0, tzinfo=tz)


def _page(*sections):
    """sections: (heading, body_html) -> a minimal page of h2 sections."""
    return '<html><script>var x = "<h2>ignored</h2>";</script><style>h2 {}</style>' + ''.join(f'<h2>{h}</h2>{b}' for h, b in sections)


class Scrape(unittest.TestCase):
    """scrape() end to end on synthetic HTML (fetch and the event tables are patched)."""

    def run_scrape(self, html, per_date=None, date_range=None, single=None, fixed=None, lineup=None):
        patches = [
            mock.patch.object(se, 'fetch_html', return_value=html),
            mock.patch.object(se, 'datetime', _FixedDateTime),
            mock.patch.object(se, 'PER_DATE_EVENTS', per_date or {}),
            mock.patch.object(se, 'DATE_RANGE_EVENTS', date_range or []),
            mock.patch.object(se, 'SINGLE_DATE_EVENTS', single or []),
            mock.patch.object(se, 'FIXED_EVENTS', fixed or []),
            mock.patch.object(se, 'LINEUP_EVENTS', lineup or []),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        warn = mock.patch.object(se, 'warn')
        self.warn = warn.start()
        self.addCleanup(warn.stop)
        with contextlib.redirect_stderr(io.StringIO()):
            return se.scrape()

    def warnings(self):
        return [c.args[0] for c in self.warn.call_args_list]

    def test_script_and_style_are_stripped_and_output_shape(self):
        out = self.run_scrape(_page(('Zzz Unknown Event', '<p>hi</p>')))
        self.assertEqual(out['scrapedAt'], '2026-10-13T12:00:00Z')
        self.assertEqual(out['source'], se.URL)
        self.assertEqual((out['byDate'], out['events']), ({}, []))
        self.assertEqual(out['_unrecognized'], ['Zzz Unknown Event'])  # 'ignored' lived in the stripped <script>
        self.assertIn("unrecognised section on page: 'Zzz Unknown Event'", self.warnings())

    PER_DATE = {'Party': {'heading': 'Party', 'park': 'Magic Kingdom', 'requiresTicket': True}}

    def test_per_date_prices_from_list_items(self):
        html = _page(
            (
                'Party',
                '<p>In 2026 it runs.</p><ul><li>$126.74 (age 10+), $116.09 (age 3-9) for August 11, 14</li>'
                '<li>Just a note</li><li>$5 for nothing</li></ul>',
            )
        )
        out = self.run_scrape(html, per_date=self.PER_DATE)
        self.assertEqual(
            out['events'],
            [
                {
                    'name': 'Party',
                    'park': 'Magic Kingdom',
                    'requiresTicket': True,
                    'perDatePricing': True,
                    'dates': [
                        {'date': '2026-08-11', 'priceAdult': 126.74, 'priceChild': 116.09},
                        {'date': '2026-08-14', 'priceAdult': 126.74, 'priceChild': 116.09},
                    ],
                }
            ],
        )
        self.assertEqual(
            out['byDate']['2026-08-11'],
            [
                {
                    'name': 'Party',
                    'park': 'Magic Kingdom',
                    'requiresTicket': True,
                    'priceAdult': 126.74,
                    'priceChild': 116.09,
                    'priceNote': None,
                }
            ],
        )

    def test_per_date_missing_section_warns(self):
        out = self.run_scrape(_page(('Other', '<p>x</p>')), per_date=self.PER_DATE)
        self.assertEqual(out['events'], [])
        self.assertIn("no section for 'Party'", self.warnings())

    def test_per_date_without_prices_falls_back_to_dates_in_text(self):
        html = _page(('Party', '<p>Tickets will be offered on August 7, 11 and 31, 2026. Pricing soon.</p>'))
        out = self.run_scrape(html, per_date=self.PER_DATE)
        self.assertEqual(
            out['events'],
            [
                {
                    'name': 'Party',
                    'park': 'Magic Kingdom',
                    'requiresTicket': True,
                    'perDatePricing': False,
                    'dates': [{'date': '2026-08-07'}, {'date': '2026-08-11'}, {'date': '2026-08-31'}],
                }
            ],
        )
        self.assertEqual(
            out['byDate']['2026-08-07'],
            [
                {
                    'name': 'Party',
                    'park': 'Magic Kingdom',
                    'requiresTicket': True,
                    'priceAdult': None,
                    'priceChild': None,
                    'priceNote': 'Pricing TBD',
                }
            ],
        )

    def test_per_date_without_prices_or_dates_warns(self):
        out = self.run_scrape(_page(('Party', '<p>Coming soon.</p>')), per_date=self.PER_DATE)
        self.assertEqual(out['events'], [])
        self.assertIn("no dates/prices for 'Party'", self.warnings())

    def test_per_date_fallback_phrase_with_no_parsable_dates_adds_nothing_silently(self):
        out = self.run_scrape(_page(('Party', '<p>Tickets will be offered on request.</p>')), per_date=self.PER_DATE)
        self.assertEqual((out['events'], out['byDate']), ([], {}))
        self.assertNotIn("no dates/prices for 'Party'", self.warnings())

    RANGE = {'heading': 'Fest', 'name': 'The Fest', 'park': 'EPCOT', 'requiresTicket': False, 'priceNote': 'Included'}

    def test_date_range_event(self):
        out = self.run_scrape(_page(('Fest', '<p>The 2026 Fest will be held October 22-24.</p>')), date_range=[self.RANGE])
        self.assertEqual(
            out['events'],
            [
                {
                    'name': 'The Fest',
                    'park': 'EPCOT',
                    'requiresTicket': False,
                    'perDatePricing': False,
                    'priceNote': 'Included',
                    'dates': [{'date': '2026-10-22'}, {'date': '2026-10-23'}, {'date': '2026-10-24'}],
                }
            ],
        )
        self.assertEqual(
            out['byDate']['2026-10-23'],
            [
                {
                    'name': 'The Fest',
                    'park': 'EPCOT',
                    'requiresTicket': False,
                    'priceAdult': None,
                    'priceChild': None,
                    'priceNote': 'Included',
                }
            ],
        )

    def test_date_range_falls_back_to_a_single_date(self):
        out = self.run_scrape(_page(('Fest', '<p>In 2026 the Fest will take place on October 17 only.</p>')), date_range=[self.RANGE])
        self.assertEqual([d['date'] for d in out['events'][0]['dates']], ['2026-10-17'])

    def test_date_range_missing_section_and_missing_dates_warn(self):
        out = self.run_scrape(_page(('Other', '<p>x</p>')), date_range=[self.RANGE])
        self.assertEqual(out['events'], [])
        self.assertIn("no section for 'Fest'", self.warnings())
        out = self.run_scrape(_page(('Fest', '<p>Dates to be announced.</p>')), date_range=[self.RANGE])
        self.assertEqual(out['events'], [])
        self.assertIn("no dates for 'Fest': Dates to be announced.", self.warnings())

    def test_single_date_events(self):
        single = [{'heading': 'Easter', 'name': 'Easter Sunday', 'park': None}, {'heading': 'Mother', 'name': "Mother's Day", 'park': None}]
        html = _page(('Easter', '<p>In 2027, Easter Sunday will be March 28.</p>'), ('Mother’s Day', '<p>Nothing dated.</p>'))
        out = self.run_scrape(html, single=single)
        self.assertEqual([e['name'] for e in out['events']], ['Easter Sunday'])
        self.assertEqual(
            out['events'][0],
            {
                'name': 'Easter Sunday',
                'park': None,
                'requiresTicket': False,
                'perDatePricing': False,
                'priceNote': None,
                'dates': [{'date': '2027-03-28'}],
            },
        )
        self.assertIn("no date found for 'Mother's Day'", self.warnings())

    def test_single_date_missing_section_warns(self):
        self.run_scrape(_page(('Other', '<p>x</p>')), single=[{'heading': 'Easter', 'name': 'Easter Sunday', 'park': None}])
        self.assertIn("no date found for 'Easter Sunday'", self.warnings())

    def test_fixed_events_cover_this_year_and_next(self):
        fixed = [
            {'heading': 'Bastille', 'name': 'Bastille Day', 'park': 'EPCOT', 'month': 7, 'days': [14]},
            {'heading': 'Earth', 'name': 'Earth Month', 'park': 'Animal Kingdom', 'month': None, 'days': None},
            {'heading': 'Nomonth', 'name': 'No Month', 'park': None, 'month': None, 'days': None},
            {'heading': 'Missing', 'name': 'Missing', 'park': None, 'month': 1, 'days': [1]},
        ]
        html = _page(
            ('Bastille', '<p>Party.</p>'),
            ('Earth', '<p>Throughout the month of April, ...</p>'),
            ('Nomonth', '<p>Sometime.</p>'),
        )
        out = self.run_scrape(html, fixed=fixed)
        self.assertEqual([e['name'] for e in out['events']], ['Bastille Day', 'Earth Month'])
        self.assertEqual([d['date'] for d in out['events'][0]['dates']], ['2026-07-14', '2027-07-14'])
        earth = out['events'][1]['dates']
        self.assertEqual((earth[0]['date'], earth[-1]['date'], len(earth)), ('2026-04-01', '2027-04-30', 60))
        self.assertIn("no month found for 'No Month'", self.warnings())
        self.assertIn("no section for 'Missing'", self.warnings())

    LINEUP = {
        'heading': 'Concerts',
        'series': 'Concert Series',
        'park': 'EPCOT',
        'requiresTicket': False,
        'priceNote': 'Included',
    }

    def test_lineup_one_entry_per_night(self):
        html = _page(
            ('Concerts', '<p>The 2026 lineup:</p><ul><li>November 1: Southbound</li><li>March 5-6: ABBA</li><li>Not an act</li></ul>')
        )
        out = self.run_scrape(html, lineup=[self.LINEUP])
        self.assertEqual(
            out['events'],
            [
                {
                    'name': 'Concert Series',
                    'park': 'EPCOT',
                    'requiresTicket': False,
                    'perDatePricing': False,
                    'priceNote': 'Included',
                    'dates': [
                        {'date': '2026-03-05', 'act': 'ABBA'},
                        {'date': '2026-03-06', 'act': 'ABBA'},
                        {'date': '2026-11-01', 'act': 'Southbound'},
                    ],
                }
            ],
        )
        self.assertEqual(out['byDate']['2026-11-01'][0]['name'], 'Concert Series: Southbound')

    def test_lineup_narrators_name(self):
        html = _page(('Concerts', '<p>2026</p><ul><li>November 29 - December 1: Gary Sinise</li></ul>'))
        out = self.run_scrape(html, lineup=[{**self.LINEUP, 'narrators': True}])
        self.assertEqual(out['byDate']['2026-11-29'][0]['name'], 'Concert Series: Gary Sinise')
        self.assertEqual(len(out['events'][0]['dates']), 3)

    def test_lineup_missing_section_warns(self):
        out = self.run_scrape(_page(('Other', '<p>x</p>')), lineup=[self.LINEUP])
        self.assertEqual(out['events'], [])
        self.assertIn("no section for 'Concerts'", self.warnings())

    def test_lineup_without_items_warns_and_skips_by_default(self):
        out = self.run_scrape(_page(('Concerts', '<p>2026 concerts run October 22-24.</p>')), lineup=[self.LINEUP])
        self.assertEqual(out['events'], [])
        self.assertIn("no lineup found for 'Concerts'", self.warnings())

    def test_lineup_fallback_range_shows_event_without_nights(self):
        out = self.run_scrape(
            _page(('Concerts', '<p>2026 concerts run October 22-24.</p>')), lineup=[{**self.LINEUP, 'fallback_range': True}]
        )
        self.assertEqual(out['events'][0]['name'], 'Concert Series')
        self.assertEqual([d['date'] for d in out['events'][0]['dates']], ['2026-10-22', '2026-10-23', '2026-10-24'])
        self.assertEqual(out['byDate']['2026-10-22'][0]['name'], 'Concert Series')
        self.assertIn("no lineup found for 'Concerts'", self.warnings())

    def test_lineup_fallback_range_without_dates_adds_nothing(self):
        out = self.run_scrape(_page(('Concerts', '<p>Soon.</p>')), lineup=[{**self.LINEUP, 'fallback_range': True}])
        self.assertEqual(out['events'], [])


if __name__ == '__main__':
    unittest.main()
