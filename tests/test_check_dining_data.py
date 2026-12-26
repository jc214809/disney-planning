import importlib.util
import io
import json
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

sys.dont_write_bytecode = True
_path = pathlib.Path(__file__).resolve().parent.parent / 'scraper' / 'dining' / 'check_dining_data.py'
_spec = importlib.util.spec_from_file_location('check_dining_data', _path)
cdp = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(cdp)

BASE = 'https://disneyworld.disney.go.com/dining/'


def item(title, price=None, description=''):
    prices = [{'withoutTax': price, 'type': 'Per Serving', 'currency': 'USD'}] if price is not None else []
    return {'title': title, 'prices': prices, 'pricesRange': False, 'description': description}


def body(periods, price_range='$$$$ (over $60 per adult)'):
    """A menu API response: periods = {'Breakfast': [(group name, [items])]}."""
    return json.dumps(
        {
            'seoMenu': [{'priceRange': price_range}],
            'mealPeriods': [
                {'name': name, 'groups': [{'name': g, 'items': items} for g, items in groups]} for name, groups in periods.items()
            ],
        }
    )


QUIET = {'name': None, 'location': None, 'cuisine': None, 'experiences': [], 'serviceStyles': []}


def flat(name, slug, meals, price_range='$$$$'):
    return {
        'disney': dict(QUIET),
        'name': name,
        'priceRange': price_range,
        'menuUrl': f'{BASE}epcot/{slug}/menus/',
        'pricing': {'mode': 'flatRate', 'meals': meals},
    }


SILENT_PAGE = json.dumps({'aagData': {'type': 'restaurant'}})  # a details page that says nothing about reservations or the plan


def fake_disney(known, errors=None, pages=None):
    """A get() for both endpoints: known/errors answer the menu API by search term; pages answer the details page by slug
    ({slug: (status, body)}, default SILENT_PAGE)."""

    def get(url):
        if '/details-entity-simple/wdw/' in url:
            return (pages or {}).get(url.split('/wdw/', 1)[1].split('/', 1)[0], (200, SILENT_PAGE))
        slug = url.split('searchTerm=', 1)[1]
        if errors and slug in errors:
            return errors[slug]
        return (200, known[slug]) if slug in known else (404, '{"statusCode":404}')

    return get


class DisneyMeals(unittest.TestCase):
    def meals(self, periods):
        return cdp.menu.disney_meals(json.loads(body(periods)))

    def test_per_adult_and_child_lines(self):
        periods = {
            'Breakfast': [
                ('Pricing', [item('$59 per adult, plus tax and gratuity'), item('$38 per Child (Ages 3-9), plus tax and gratuity')])
            ],
            'Dinner': [('Pricing', [item('$69 per adult (ages 10 and up), plus tax'), item('$45 per child (3-9), plus tax')])],
        }
        self.assertEqual(self.meals(periods), {'breakfast': {'adult': 59, 'child': 38}, 'dinner': {'adult': 69, 'child': 45}})

    def test_options_in_brackets(self):
        lines = [item('$250 per adult, plus tax and gratuity (Full Course)'), item('$150 per adult, plus tax and gratuity (Semi Course)')]
        self.assertEqual(
            self.meals({'Dinner': [('Pricing', lines)]}),
            {'dinner': {'options': [{'name': 'Full Course', 'adult': 250}, {'name': 'Semi Course', 'adult': 150}]}},
        )

    def test_price_in_section_heading(self):
        groups = [('Choice of Entrée (Adult 59.00)', [item('Quiche')]), ("Kids' Entrées (choose one / Child Ages 9 and Under 39.00)", [])]
        self.assertEqual(self.meals({'Breakfast': groups}), {'breakfast': {'adult': 59, 'child': 39}})

    def test_pricing_item_with_structured_price(self):
        groups = [('Adult Pricing', [item('Adult Lunch Pricing', 55)]), ("Kids' Pricing", [item("Children's Lunch Pricing", 29)])]
        self.assertEqual(self.meals({'Lunch': groups}), {'lunch': {'adult': 55, 'child': 29}})

    def test_a_la_carte_prices_and_other_periods_are_ignored(self):
        periods = {
            'Dinner': [('Entrées', [item('Sole Meunière', 59), item('Local Craft Beer - $12.50')])],
            'Special': [('Pricing', [item('$20 per adult')])],
        }
        self.assertEqual(self.meals(periods), {})

    def test_cents_are_kept(self):
        self.assertEqual(self.meals({'Lunch': [('P', [item('$45.50 per adult')])]}), {'lunch': {'adult': 45.5}})

    def test_missing_fields(self):
        for data in (
            {},
            {'mealPeriods': None},
            {'mealPeriods': [{'name': None}]},
            {'mealPeriods': [{'name': 'Lunch', 'groups': [{'items': [None, {}]}]}]},
        ):
            with self.subTest(data=data):
                self.assertEqual(cdp.menu.disney_meals(data), {})


class PriceRange(unittest.TestCase):
    def test_takes_the_dollar_signs(self):
        self.assertEqual(cdp.menu.disney_price_range({'seoMenu': [{'priceRange': '$$ ($15 to $34.99 per adult)'}]}), '$$')

    def test_missing_or_odd(self):
        for data in ({}, {'seoMenu': []}, {'seoMenu': ['x']}, {'seoMenu': [{'priceRange': 'Varies'}]}):
            with self.subTest(data=data):
                self.assertIsNone(cdp.menu.disney_price_range(data))


def texts(result):
    return [c['text'] for c in result['changes']]


class CheckRestaurant(unittest.TestCase):
    PARK_FARE = body({'Breakfast': [('Pricing', [item('$59 per adult'), item('$38 per child')])]})

    def test_same_prices(self):
        r = flat('Park Fare', 'park-fare', {'breakfast': {'adult': 59, 'child': 38}})
        self.assertEqual(cdp.check_restaurant(r, fake_disney({'park-fare': self.PARK_FARE}))['status'], 'same')

    def test_changed_prices_and_range(self):
        r = flat('Park Fare', 'park-fare', {'breakfast': {'adult': 58, 'child': 38}}, price_range='$$$')
        result = cdp.check_restaurant(r, fake_disney({'park-fare': self.PARK_FARE}))
        self.assertEqual(result['status'], 'changed')
        self.assertEqual(texts(result), ['priceRange $$$ -> $$$$', 'breakfast adult 58 -> 59'])

    def test_meal_only_on_one_side(self):
        r = flat('Park Fare', 'park-fare', {'dinner': {'adult': 69, 'child': 44}})
        result = cdp.check_restaurant(r, fake_disney({'park-fare': self.PARK_FARE}))
        self.assertEqual(result['status'], 'review')
        new, gone = result['changes']
        self.assertTrue(new['text'].startswith('breakfast: Disney lists'))
        self.assertEqual(new['sets'], [(('pricing', 'meals', 'breakfast'), {'adult': 59, 'child': 38})])
        self.assertTrue(gone['text'].startswith("dinner: no price on Disney's menu"))
        self.assertEqual(gone['sets'], [])

    def test_option_prices(self):
        theirs = body(
            {'Dinner': [('P', [item('$250 per adult (Full Course)'), item('$160 per adult (Semi Course)'), item('$99 per adult (Bar)')])]}
        )
        r = flat(
            'Takumi',
            'takumi',
            {'dinner': {'child': None, 'options': [{'name': 'Full Course', 'adult': 250}, {'name': 'Semi Course', 'adult': 150}]}},
        )
        result = cdp.check_restaurant(r, fake_disney({'takumi': theirs}))
        self.assertEqual(texts(result), ['dinner Semi Course adult 150 -> 160', 'dinner: Disney has option "Bar", we do not'])
        self.assertEqual(result['changes'][0]['sets'], [(('pricing', 'meals', 'dinner', 'options', 1, 'adult'), 160)])

    def test_flat_rate_with_no_price_on_page_is_unpriced(self):
        r = flat('V&A', 'va', {'dinner': {'adult': 295, 'child': None}})
        result = cdp.check_restaurant(r, fake_disney({'va': body({'Dinner': [('Tasting Menu', [item('Chef’s Tasting Menu')])]})}))
        self.assertEqual(result['status'], 'unpriced')

    def test_menu_shows_price_false_keeps_ours_but_still_checks_range(self):
        r = flat('V&A', 'va', {'dinner': {'adult': 295, 'child': None}}, price_range='$$$')
        r['pricing']['menuShowsPrice'] = False
        theirs = body({'Dinner': [('Tasting Menu', [item('Chef’s Tasting Menu')])]})
        self.assertEqual(texts(cdp.check_restaurant(r, fake_disney({'va': theirs}))), ['priceRange $$$ -> $$$$'])

    def test_menu_shows_price_false_still_compares_when_disney_lists_one(self):
        r = flat('Park Fare', 'park-fare', {'breakfast': {'adult': 58, 'child': 38}})
        r['pricing']['menuShowsPrice'] = False
        self.assertEqual(texts(cdp.check_restaurant(r, fake_disney({'park-fare': self.PARK_FARE}))), ['breakfast adult 58 -> 59'])

    def test_shared_average_checks_range_and_keeps_average_key_in_step(self):
        r = {
            'name': 'Cafe',
            'priceRange': '$$',
            'menuUrl': BASE + 'epcot/cafe/menus/',
            'pricing': {'mode': 'sharedAverage'},
            'disney': QUIET,
        }
        result = cdp.check_restaurant(r, fake_disney({'cafe': body({}, price_range='$ (under $14.99 per adult)')}))
        self.assertEqual(result['status'], 'changed')
        self.assertEqual(result['changes'][0]['sets'], [(('priceRange',), '$'), (('pricing', 'averageKey'), '$')])

    def test_not_found_error_bad_json_and_no_url(self):
        r = flat('X', 'x', {})
        self.assertEqual(cdp.check_restaurant(r, fake_disney({}))['status'], 'missing')
        self.assertEqual(cdp.check_restaurant(r, fake_disney({}, errors={'x': (503, '')}))['note'], 'HTTP 503')
        self.assertEqual(cdp.check_restaurant(r, fake_disney({}, errors={'x': (None, 'timed out')}))['note'], 'timed out')
        for bad in ('not json', '[]'):
            with self.subTest(bad=bad):
                self.assertEqual(cdp.check_restaurant(r, fake_disney({'x': bad}))['status'], 'error')
        self.assertEqual(cdp.check_restaurant({'name': 'Y'}, fake_disney({}))['status'], 'skipped')


class Identity(unittest.TestCase):
    def response(self, url, facility='90001212'):
        data = json.loads(body({}, price_range='$$$$ (over $60 per adult)'))
        data['seoMenu'][0]['hasMenu'] = {'url': url}
        data['analytics'] = {'facility': {'name': 'x', 'id': facility}}
        return json.dumps(data)

    def test_fills_disney_id_and_looks_up_by_it_next_time(self):
        r = flat('Park Fare', 'park-fare', {})
        r['pricing']['mode'] = 'sharedAverage'
        result = cdp.check_restaurant(r, fake_disney({'park-fare': self.response(r['menuUrl'] + 'dinner/')}))
        self.assertEqual(texts(result), ['disneyId None -> 90001212'])
        cdp.apply_changes(r, result['changes'], '2026-12-06')
        calls = []
        get = fake_disney({'90001212': self.response(r['menuUrl'])})
        cdp.check_restaurant(r, lambda url: calls.append(url) or get(url))
        self.assertTrue(calls[0].endswith('searchTerm=90001212'))

    def test_moved_menu_url_follows_disney_and_takes_source_url_along(self):
        r = flat('Fish', 'flying-fish', {}) | {'disneyId': '1'}
        r['pricing'].update(mode='sharedAverage', sourceUrl=r['menuUrl'])
        new = BASE + 'boardwalk/flying-fish/menus/'
        result = cdp.check_restaurant(r, fake_disney({'1': self.response(new + 'dinner/', '1')}))
        cdp.apply_changes(r, result['changes'], '2026-12-06')
        self.assertEqual((r['menuUrl'], r['pricing']['sourceUrl']), (new, new))

    def test_source_url_pointing_elsewhere_is_left_alone(self):
        r = flat('Fish', 'flying-fish', {}) | {'disneyId': '1'}
        r['pricing'].update(mode='sharedAverage', sourceUrl='https://example.com/prices')
        result = cdp.check_restaurant(r, fake_disney({'1': self.response(BASE + 'boardwalk/flying-fish/menus/', '1')}))
        cdp.apply_changes(r, result['changes'], '2026-12-06')
        self.assertEqual(r['pricing']['sourceUrl'], 'https://example.com/prices')

    def test_missing_analytics_or_menu_changes_nothing(self):
        for data in ({'analytics': None}, {'analytics': {'facility': 'x'}}, {'seoMenu': [{'hasMenu': 'x'}]}):
            with self.subTest(data=data):
                self.assertEqual(cdp.compare_identity(flat('X', 'x', {}), data), [])


class KidsMenu(unittest.TestCase):
    ADULT = ('Entrées', [item('All-Beef Hot Dog', 11.79, 'Not for a child under 3')])

    def menu(self, *groups):
        return json.loads(body({'Lunch': [self.ADULT], 'Dinner': list(groups) or [self.ADULT]}))

    def test_kids_food_by_group_type_group_name_or_item_title(self):
        self.assertIs(cdp.menu.has_kids_menu(self.menu()), False)
        self.assertIs(cdp.menu.has_kids_menu(self.menu(("Kids' Meals", [item('Nuggets')]))), True)
        self.assertIs(cdp.menu.has_kids_menu(self.menu(('Buffet', [item('$45 per child, plus tax and gratuity')]))), True)
        self.assertIs(cdp.menu.has_kids_menu(self.menu(('Bites', [item("Turkey Sandwich Kid's Pack")]))), True)
        typed = {'mealPeriods': [{'name': 'Lunch', 'groups': [{'name': 'Little ones', 'type': 'Entree|Kids', 'items': []}]}]}
        self.assertIs(cdp.menu.has_kids_menu(typed), True)

    def test_an_empty_or_odd_menu_says_nothing(self):
        for data in ({}, {'mealPeriods': None}, {'mealPeriods': ['x', {'groups': None}]}, {'mealPeriods': [{'groups': ['x']}]}):
            self.assertIsNone(cdp.menu.has_kids_menu(data))

    def test_only_restaurants_on_the_plan_and_only_a_change_is_written(self):
        def sets(restaurant, data):
            return [s for c in cdp.compare_kids_menu(restaurant, data) for s in c['sets']]

        quick, kids = {'diningPlan': {'credit': 'quick'}}, self.menu(("Kids' Meals", []))
        self.assertEqual(sets(quick, self.menu()), [(('kidsMenu',), False)])
        self.assertEqual(sets(quick, kids), [], 'a kids menu is the normal case: nothing recorded')
        self.assertEqual(sets({**quick, 'kidsMenu': False}, self.menu()), [])
        self.assertEqual(sets({**quick, 'kidsMenu': False}, kids), [(('kidsMenu',), True)])
        self.assertEqual(sets({**quick, 'kidsMenu': False}, {}), [])
        for other in ({}, {'diningPlan': None}, {'diningPlan': {'credit': 'none'}}):
            self.assertEqual(sets(other, self.menu()), [])


class Apply(unittest.TestCase):
    def test_applies_prices_options_and_new_meals_and_stamps_last_updated(self):
        r = flat('T', 't', {'dinner': {'adult': 1, 'options': [{'name': 'A', 'adult': 1}]}}) | {'lastUpdated': '2026-07-21'}
        changes = [
            cdp.change('x', (('pricing', 'meals', 'dinner', 'options', 0, 'adult'), 2)),
            cdp.change('y', (('pricing', 'meals', 'lunch'), {'adult': 3})),
            cdp.change('needs a person'),
        ]
        self.assertEqual(cdp.apply_changes(r, changes, '2026-12-06'), 2)
        self.assertEqual(r['pricing']['meals'], {'dinner': {'adult': 1, 'options': [{'name': 'A', 'adult': 2}]}, 'lunch': {'adult': 3}})
        self.assertEqual(r['lastUpdated'], '2026-12-06')

    def test_any_applied_change_stamps_last_updated(self):
        r = flat('T', 't', {}) | {'priceRange': '$$'}
        cdp.apply_changes(r, [cdp.change('x', (('priceRange',), '$'))], '2026-12-06')
        self.assertEqual((r['priceRange'], r['lastUpdated']), ('$', '2026-12-06'))

    def test_nothing_applied_leaves_last_updated(self):
        r = flat('T', 't', {}) | {'lastUpdated': '2026-07-21'}
        self.assertEqual(cdp.apply_changes(r, [cdp.change('needs a person')], '2026-12-06'), 0)
        self.assertEqual(r['lastUpdated'], '2026-07-21')


def profile_body(name='Cafe', location='EPCOT, World Showcase', cuisine='French', periods=(('Dinner', 'Casual Dining', 'A la Carte'),)):
    data = json.loads(body({}))
    data.update(name=name, location=location)
    data['seoMenu'][0]['servesCuisine'] = cuisine
    data['mealPeriods'] = [{'name': n, 'experience': e, 'serviceStyle': s, 'groups': []} for n, e, s in periods]
    return data


def ours(**fields):
    base = {'name': 'Cafe', 'location': 'EPCOT', 'type': 'Table Service', 'cuisine': 'Crêpes', 'characters': False, 'priceRange': '$$$$'}
    return base | {'menuUrl': BASE + 'epcot/cafe/menus/', 'pricing': {'mode': 'sharedAverage', 'averageKey': '$$$$'}} | fields


class FollowDisney(unittest.TestCase):
    def changes(self, restaurant, data, places=None):
        return cdp.compare_restaurant(restaurant, data, places)['changes']

    def recorded(self, data):
        return ours(disney=cdp.menu.disney_profile(data))

    def test_first_run_only_records_the_disney_block(self):
        data = profile_body()
        (c,) = self.changes(ours(), data)
        self.assertEqual(c['sets'], [(('disney',), cdp.menu.disney_profile(data))])

    def test_our_wording_is_kept_while_disney_is_unchanged(self):
        data = profile_body()
        self.assertEqual(self.changes(self.recorded(data), data), [])

    def test_disney_rename_renames_ours(self):
        r = self.recorded(profile_body())
        (c,) = self.changes(r, profile_body(name='Café Paris'))
        self.assertEqual(c['sets'], [(('name',), 'Café Paris'), (('disney', 'name'), 'Café Paris')])

    def test_short_name_is_curated_never_flagged_or_overwritten(self):
        r = self.recorded(profile_body()) | {'shortName': 'Cafe'}
        result = cdp.compare_restaurant(r, profile_body(name='Café Paris'), None)
        self.assertNotIn('shortName', json.dumps(result['changes'], default=str))
        cdp.apply_changes(r, result['changes'], '2026-12-06')
        self.assertEqual((r['name'], r['shortName']), ('Café Paris', 'Cafe'), 'a Disney rename renames ours, the short name stays')

    def test_disney_cuisine_change_replaces_ours(self):
        r = self.recorded(profile_body())
        (c,) = self.changes(r, profile_body(cuisine='Italian'))
        self.assertEqual(c['sets'][0], (('cuisine',), 'Italian'))

    def test_move_uses_the_name_we_already_use_for_that_place(self):
        r = self.recorded(profile_body())
        new = "Disney's Yacht and Beach Club Resorts, Disney's Beach Club Resort"
        (c,) = self.changes(r, profile_body(location=new), places={new: 'Beach Club'})
        self.assertEqual(c['sets'][0], (('location',), 'Beach Club'))

    def test_move_to_a_new_place_uses_a_short_form(self):
        r = self.recorded(profile_body())
        (c,) = self.changes(r, profile_body(location="Disney's Riviera Resort"))
        self.assertEqual(c['sets'][0], (('location',), 'Riviera'))

    def test_service_change_maps_to_our_type(self):
        r = self.recorded(profile_body())
        (c,) = self.changes(r, profile_body(periods=(('Special', 'Bar/Lounge', 'A la Carte'),)))
        self.assertEqual(c['sets'][0], (('type',), 'Lounge'))
        self.assertIn('our type Table Service -> Lounge', c['text'])

    def test_service_change_with_same_type_only_updates_the_block(self):
        r = self.recorded(profile_body())
        (c,) = self.changes(r, profile_body(periods=(('Dinner', 'Signature Dining', 'A la Carte'),)))
        self.assertEqual([path for path, _ in c['sets']], [('disney', 'experiences'), ('disney', 'serviceStyles')])
        self.assertIn('our type stays Table Service', c['text'])

    def test_characters_follow_character_dining(self):
        data = profile_body(periods=(('Breakfast', 'Character Dining', 'Buffet'), ('Dinner', 'Casual Dining', 'A la Carte')))
        r = ours(disney=cdp.menu.disney_profile(data))
        (c,) = self.changes(r, data)
        self.assertEqual(c['sets'], [(('characters',), True)])

    def test_no_meal_periods_leaves_characters_alone(self):
        data = profile_body(periods=())
        self.assertEqual(self.changes(ours(characters=True, disney=cdp.menu.disney_profile(data)), data), [])


class Profile(unittest.TestCase):
    def test_types(self):
        for experiences, styles, expected in (
            (['Bar/Lounge', 'Signature Dining'], ['A la Carte'], 'Lounge'),
            (['Character Dining'], ['Buffet'], 'Buffet'),
            (['Quick Service Kiosk'], ['Quick Service'], 'Snack'),
            (['Quick Service Restaurant'], ['Quick Service'], 'Quick Service'),
            (['Casual Dining'], ['Family-style'], 'Table Service'),
        ):
            with self.subTest(expected=expected):
                self.assertEqual(cdp.menu.type_for({'experiences': experiences, 'serviceStyles': styles}), expected)

    def test_short_location(self):
        for text, expected in (
            ('Magic Kingdom Park, Fantasyland', 'Magic Kingdom'),
            ("Disney's Grand Floridian Resort & Spa, Disney's Grand Floridian Resort & Spa", 'Grand Floridian'),
            ("Disney's Typhoon Lagoon Water Park", 'Typhoon Lagoon'),
            ('Disney Springs, The Landing', 'Disney Springs'),
            ('', None),
            (None, None),
        ):
            with self.subTest(text=text):
                self.assertEqual(cdp.menu.short_location(text), expected)

    def test_place_names_come_from_recorded_blocks(self):
        restaurants = [ours(disney={'location': 'EPCOT, World Showcase'}), ours(location='Polynesian'), ours(disney='odd')]
        self.assertEqual(cdp.place_names(restaurants), {'EPCOT, World Showcase': 'EPCOT'})

    def test_profile_survives_odd_fields(self):
        data = {'name': 7, 'location': '  ', 'seoMenu': [{'servesCuisine': None}], 'mealPeriods': [None, {'experience': 3}]}
        self.assertEqual(
            cdp.menu.disney_profile(data), {'name': None, 'location': None, 'cuisine': None, 'experiences': [], 'serviceStyles': []}
        )


class Run(unittest.TestCase):
    KNOWN = {'same': body({'Lunch': [('P', [item('$50 per adult')])]}), 'up': body({'Lunch': [('P', [item('$52 per adult')])]})}

    def restaurants(self):
        return [
            flat('Same', 'same', {'lunch': {'adult': 50}}),
            flat('Up', 'up', {'lunch': {'adult': 50}}),
            flat('Closed', 'closed', {}) | {'closed': True},
        ]

    def test_prints_only_differences_and_a_tally(self):
        out = io.StringIO()
        tally, applied = cdp.run(self.restaurants(), fake_disney(self.KNOWN), delay=0, out=out)
        self.assertEqual((tally, applied), ({'same': 1, 'changed': 1}, 0))
        self.assertIn('CHANGED  Up\n         raw: ' + cdp.urls.API + 'up\n         details: ', out.getvalue())
        self.assertIn('/wdw/up/', out.getvalue())
        self.assertIn('\n         lunch adult 50 -> 52\n', out.getvalue())
        self.assertNotIn('Same', out.getvalue().split('\n\n')[0])
        self.assertNotIn('Closed', out.getvalue())

    def main(self, restaurants, *flags, known=None):
        """Run main on a temp file; return (exit code, the file's JSON afterwards, its text)."""
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / 'dining.json'
            path.write_text(json.dumps(restaurants), encoding='utf-8')
            with (
                mock.patch.object(cdp.urls, 'fetch', fake_disney(known or self.KNOWN)),
                mock.patch.object(cdp, 'DELAY_SECONDS', 0),
                mock.patch('sys.stdout', io.StringIO()),
            ):
                code = cdp.main([*flags, str(path)])
            text = path.read_text(encoding='utf-8')
            return code, json.loads(text), text

    def test_report_mode_exit_code_and_no_write(self):
        code, after, _ = self.main(self.restaurants())
        self.assertEqual(code, 1)
        self.assertEqual(after, self.restaurants())
        self.assertEqual(self.main(self.restaurants()[:1])[0], 0)

    def test_apply_writes_changes_and_exits_0(self):
        code, after, text = self.main(self.restaurants(), '--apply')
        self.assertEqual(code, 0)
        self.assertEqual(after[1]['pricing']['meals'], {'lunch': {'adult': 52}})
        self.assertTrue(text.startswith('[\n  {\n    "disney"') and text.endswith('}\n]\n'))

    def test_apply_exits_1_when_something_needs_a_person(self):
        restaurants = self.restaurants() + [flat('Gone', 'gone', {})]
        self.assertEqual(self.main(restaurants, '--apply')[0], 1)

    def test_report_lines_carry_the_raw_url(self):
        out = io.StringIO()
        cdp.run([flat('Up', 'up', {'lunch': {'adult': 50}}) | {'disneyId': '42'}], fake_disney({'42': self.KNOWN['up']}), delay=0, out=out)
        self.assertIn('raw: https://disneyworld.disney.go.com/dining/dinemenu/api/menu?searchTerm=42', out.getvalue())

    def test_url_prints_matches_without_requests(self):
        restaurants = [flat("'Ohana", 'ohana', {}) | {'disneyId': '90002606'}, flat('Other', 'other', {}), {'name': 'No link'}]
        out = io.StringIO()
        self.assertEqual(cdp.print_urls(restaurants, 'OHANA', out), 1)
        lines = out.getvalue().splitlines()
        self.assertEqual(lines[:2], ["'Ohana", '  raw: ' + cdp.urls.API + '90002606'])
        self.assertRegex(lines[2], r'^  details: .*/details-entity-simple/wdw/ohana/\d{4}-\d\d-\d\d/$')
        self.assertEqual(cdp.print_urls(restaurants, 'link', io.StringIO()), 1)
        self.assertEqual(cdp.print_urls(restaurants, 'zzz', io.StringIO()), 0)

    def test_main_url_exit_code(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / 'dining.json'
            path.write_text(json.dumps(self.restaurants()), encoding='utf-8')
            fetch = mock.Mock()
            with mock.patch.object(cdp.urls, 'fetch', fetch), mock.patch('sys.stdout', io.StringIO()):
                self.assertEqual(cdp.main(['--url', 'up', str(path)]), 0)
                self.assertEqual(cdp.main(['--url', 'zzz', str(path)]), 1)
            fetch.assert_not_called()

    def test_apply_keeps_non_ascii_as_is(self):
        code, _, text = self.main([flat('Café', 'same', {'lunch': {'adult': 49}})], '--apply')
        self.assertEqual(code, 0)
        self.assertIn('"Café"', text)


if __name__ == '__main__':
    unittest.main()


def page(**fields):
    return (200, json.dumps({'aagData': {'type': 'restaurant'} | fields}))


TABLE_PAGE = page(
    reserveCta={'href': '/dine-res/restaurant/ohana/'},
    discountsModal={
        'sections': {
            'diningPlan': {
                'years': [2026, 2027],
                'plans': [
                    {
                        'type': 'Table-Service Meals',
                        'entitlements': [[{'mealPeriod': 'Breakfast', 'quantity': 1}], [{'mealPeriod': 'Breakfast', 'quantity': 2}]],
                    }
                ],
            }
        }
    },
)


class Details(unittest.TestCase):
    MENU = {'ohana': body({})}

    def check(self, restaurant, pages=None, errors=None, today='2026-12-06'):
        return cdp.check_restaurant(restaurant, fake_disney(self.MENU, errors=errors, pages=pages), today=today)

    def test_table_service_credits_and_reservations(self):
        res = self.check(ours(menuUrl=BASE + 'polynesian-resort/ohana/menus/', disney=QUIET, reservations=False), {'ohana': TABLE_PAGE})
        self.assertEqual(
            [s for c in res['changes'] for s in c['sets']],
            [(('reservations',), True), (('diningPlan',), {'credit': 'table', 'meals': {'breakfast': 1}})],
        )

    def test_credits_follow_the_year_of_the_run(self):
        res = self.check(ours(menuUrl=BASE + 'x/ohana/menus/', disney=QUIET, reservations=True), {'ohana': TABLE_PAGE}, today='2027-01-02')
        self.assertEqual(res['changes'][0]['sets'], [(('diningPlan',), {'credit': 'table', 'meals': {'breakfast': 2}})])

    def test_quick_service_and_no_plan_pages_also_settle_reservations(self):
        for flag, credit in (('qsrDiningPlan', 'quick'), ('noDiningPlansAccepted', 'none')):
            with self.subTest(flag=flag):
                res = self.check(ours(menuUrl=BASE + 'x/ohana/menus/', disney=QUIET, reservations=True), {'ohana': page(**{flag: 'x'})})
                self.assertEqual(
                    [s for c in res['changes'] for s in c['sets']], [(('reservations',), False), (('diningPlan',), {'credit': credit})]
                )

    def test_a_silent_page_changes_nothing(self):
        r = ours(menuUrl=BASE + 'x/ohana/menus/', disney=QUIET, reservations=True, diningPlan={'credit': 'quick'})
        self.assertEqual(self.check(r)['status'], 'same')

    def test_unchanged_plan_is_same(self):
        r = ours(
            menuUrl=BASE + 'x/ohana/menus/', disney=QUIET, reservations=True, diningPlan={'credit': 'table', 'meals': {'breakfast': 1}}
        )
        self.assertEqual(self.check(r, {'ohana': TABLE_PAGE})['status'], 'same')

    def test_details_slug_follows_disneys_menu_url(self):
        menu = json.loads(body({}))
        menu['seoMenu'][0]['hasMenu'] = {'url': BASE + 'polynesian-resort/ohana-new/menus/breakfast/'}
        self.assertEqual(cdp.details_slug(ours(menuUrl=BASE + 'x/ohana/menus/'), menu), 'ohana-new')

    def test_unreadable_details_page_is_an_error_but_keeps_menu_changes(self):
        r = ours(menuUrl=BASE + 'x/ohana/menus/', disney=QUIET, priceRange='$')
        for pages, note in (
            ({'ohana': (503, '')}, 'HTTP 503'),
            ({'ohana': (404, '')}, 'not found'),
            ({'ohana': (200, 'nope')}, 'not a JSON object'),
            ({'ohana': (200, '{"aagData": {"type": "attraction"}}')}, 'not a restaurant page'),
        ):
            with self.subTest(note=note):
                res = self.check(r, pages)
                self.assertEqual(res['status'], 'error')
                self.assertIn(note, res['note'])
                self.assertEqual(res['changes'][0]['text'], 'priceRange $ -> $$$$')

    def test_unpriced_status_survives_the_details_check(self):
        r = flat('V&A', 'ohana', {'dinner': {'adult': 295}})
        self.assertEqual(self.check(r)['status'], 'unpriced')


class DetailsParsing(unittest.TestCase):
    def test_odd_shapes(self):
        dd = cdp.details
        self.assertIsNone(dd.details_facts([], 2026))
        self.assertIsNone(dd.details_facts({'aagData': 'x'}, 2026))
        odd_page = {'aagData': {'type': 'restaurant', 'discountsModal': 'x', 'reserveCta': 'x'}}
        self.assertEqual(dd.details_facts(odd_page, 2026), {'annualPassDiscount': None, 'characterText': None})
        odd_plan = {'type': 'Table-Service Meals', 'entitlements': [[None, {'mealPeriod': 'Lunch', 'quantity': '2'}]]}
        self.assertEqual(dd.table_credits({'discountsModal': {'sections': {'diningPlan': {'plans': [odd_plan, 'x']}}}}, 2026), {})

    def test_year_not_listed_uses_the_last_list(self):
        plan = {'entitlements': [[{'a': 1}], [{'b': 2}]]}
        self.assertEqual(cdp.details.entitlements_for_year(plan, [2026, 2027], 2030), [{'b': 2}])
        self.assertEqual(cdp.details.entitlements_for_year({}, [], 2026), [])


class AnnualPass(unittest.TestCase):
    TERMS = '<p>Discount applies to food &amp; nonalcoholic beverages\n during <b>lunch</b> only.</p>'

    def facts(self, section):
        return cdp.details.details_facts({'aagData': {'type': 'restaurant', 'discountsModal': {'sections': {'annualPass': section}}}}, 2026)

    def test_percent_and_plain_text_terms(self):
        self.assertEqual(
            self.facts({'percentage': '10%', 'disclaimer': self.TERMS})['annualPassDiscount'],
            {'percent': 10, 'terms': 'Discount applies to food & nonalcoholic beverages during lunch only.'},
        )

    def test_odd_or_missing_percentage(self):
        self.assertEqual(self.facts({'percentage': '12.5 %'})['annualPassDiscount'], {'percent': 12.5})
        for section in ({}, {'percentage': 'varies'}, {'percentage': None}, 'x'):
            with self.subTest(section=section):
                self.assertIsNone(self.facts(section)['annualPassDiscount'])

    def changes(self, restaurant, discount):
        return cdp.compare_details(restaurant, {'annualPassDiscount': discount})

    def test_new_changed_dropped_and_same(self):
        ten = {'percent': 10, 'terms': 'Lunch only.'}
        (c,) = self.changes({}, ten)
        self.assertEqual((c['text'], c['sets']), ('annualPassDiscount None -> 10%', [(('annualPassDiscount',), ten)]))
        (c,) = self.changes({'annualPassDiscount': ten}, ten | {'terms': 'Dinner only.'})
        self.assertEqual(c['text'], 'annualPassDiscount terms changed')
        (c,) = self.changes({'annualPassDiscount': ten}, None)
        self.assertEqual(c['sets'], [(('annualPassDiscount',), None)])
        self.assertEqual(self.changes({'annualPassDiscount': ten}, ten), [])
        self.assertEqual(self.changes({}, None), [])


def periods(*rows):
    return {'mealPeriods': [{'name': n, 'experience': e, 'serviceStyle': s} for n, e, s in rows]}


class CharacterMeals(unittest.TestCase):
    def test_either_field_counts_and_meals_come_out_in_order(self):
        data = periods(
            ('Dinner', 'Character Dining', 'Buffet'),
            ('Special', 'Character Dining', 'x'),
            ('Breakfast', 'Dining Event', 'Character Dining'),
        )
        self.assertEqual(cdp.character_meals(data), ['breakfast', 'dinner', 'special'])

    def test_ravello_keeps_its_characters_flag(self):
        data = periods(('Breakfast', 'Dining Event', 'Character Dining'))
        self.assertEqual(cdp.compare_characters({'characters': True}, data), [])

    def test_no_meal_periods_or_odd_rows(self):
        self.assertEqual(cdp.compare_characters({'characters': True}, {}), [])
        self.assertEqual(cdp.character_meals({'mealPeriods': [None, {'name': 3, 'experience': 'Character Dining'}]}), [])


class CharacterDining(unittest.TestCase):
    TEXT = 'Lilo and Stitch, along with other friends, invite you to breakfast. Mickey Mouse waves from Cinderella Castle.'
    LINEUP = [{'name': 'Lilo'}, {'name': 'Stitch'}, {'name': 'Mickey'}]

    def run_it(self, restaurant, meals=('breakfast',), text=TEXT):
        return cdp.compare_character_dining(restaurant, list(meals), text, '2026-12-20')

    def test_not_a_character_restaurant(self):
        self.assertEqual(self.run_it({}, meals=()), [])

    def test_first_run_records_meals_and_wording_without_a_change_date(self):
        changes = self.run_it({})
        self.assertEqual(
            [s for c in changes for s in c['sets']],
            [(('characterDining', 'meals'), ['breakfast']), (('characterDining', 'disneyText'), self.TEXT)],
        )

    def test_changed_wording_is_dated_but_needs_no_one_before_a_lineup_exists(self):
        block = {'meals': ['breakfast'], 'disneyText': 'old words'}
        (c,) = self.run_it({'characterDining': block})
        self.assertEqual(c['sets'][1], (('characterDining', 'disneyTextChanged'), '2026-12-20'))

    def test_changed_wording_flags_a_curated_lineup_until_it_is_verified(self):
        block = {'meals': ['breakfast'], 'disneyText': 'old words', 'characters': self.LINEUP, 'lastVerified': '2026-12-06'}
        changes = self.run_it({'characterDining': block})
        self.assertEqual([c['sets'] == [] for c in changes], [False, True])
        self.assertIn('re-verify the lineup', changes[1]['text'])
        settled = block | {'disneyText': self.TEXT, 'disneyTextChanged': '2026-12-20', 'lastVerified': '2026-12-21'}
        self.assertEqual(self.run_it({'characterDining': settled}), [])

    def test_a_name_disney_mentions_that_we_lack_is_flagged(self):
        block = {'meals': ['breakfast'], 'disneyText': self.TEXT, 'characters': [{'name': 'Lilo'}, {'name': 'Mickey'}]}
        (c,) = self.run_it({'characterDining': block})
        self.assertEqual((c['text'], c['sets']), ('Disney mentions Stitch, who is not in our lineup', []))

    def test_dropped_character_meals_empty_the_list(self):
        (c,) = self.run_it({'characterDining': {'meals': ['breakfast'], 'disneyText': self.TEXT}}, meals=())
        self.assertEqual(c['sets'], [(('characterDining', 'meals'), [])])


class CharacterNames(unittest.TestCase):
    def test_spots_names_once_and_skips_places(self):
        self.assertEqual(cdp.names_in('Meet Mickey Mouse, Chip and Dale near Cinderella Castle.'), ['Chip', 'Dale', 'Mickey Mouse'])
        self.assertEqual(cdp.names_in(None), [])

    def test_same_character(self):
        self.assertTrue(cdp.same_character('Mickey Mouse', 'Mickey'))
        self.assertTrue(cdp.same_character('Tiana', 'Princess Tiana'))
        self.assertFalse(cdp.same_character('Chip', 'Dale'))


class CharacterText(unittest.TestCase):
    def test_keeps_character_sentences_and_joins_list_items(self):
        copy = (
            '<p>Feast on gumbo.</p><p>These Disney friends may include:</p><ul><li>Aladdin</li><li>Tiana</li></ul>'
            '<p>Character appearances are subject to change.</p>'
        )
        data = {'storycards': {'data': [{'sections': [{'copy': [copy]}, 'x']}]}}
        self.assertEqual(
            cdp.details.character_text(data),
            'These Disney friends may include: Aladdin, Tiana. Character appearances are subject to change.',
        )

    def test_nothing_to_read(self):
        for data in ({}, {'storycards': {'data': 'x'}}, {'storycards': {'data': [{'sections': [{'copy': [3]}]}]}}):
            with self.subTest(data=data):
                self.assertIsNone(cdp.details.character_text(data))
