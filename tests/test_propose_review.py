"""scraper/dining/propose_review.py: what the workflow's review pull request changes. Disney is faked."""

import importlib.util
import io
import json
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

sys.dont_write_bytecode = True
_path = pathlib.Path(__file__).resolve().parent.parent / 'scraper' / 'dining' / 'propose_review.py'
_spec = importlib.util.spec_from_file_location('propose_review', _path)
propose = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(propose)

TODAY = '2026-12-31'
CASTLE = {
    'id': 'castle',
    'name': 'Castle Table',
    'priceRange': '$$',
    'characterDining': {'meals': ['lunch', 'special'], 'disneyText': 'Old wording', 'characters': [{'name': 'Cinderella'}]},
}


def res(*changes):
    return {'status': 'review', 'changes': list(changes), 'note': ''}


FLAG = {'text': "Disney's character text changed on 2026-12-28: re-verify", 'sets': []}
WORDING = {'text': 'characterDining.disneyText: changed', 'sets': [(('characterDining', 'disneyText'), 'New wording')]}
PRICE = {'text': 'priceRange $$ -> $$$', 'sets': [(('priceRange',), '$$$')]}


class ProposeReview(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.data = pathlib.Path(folder.name) / 'dining.json'
        self.body = pathlib.Path(folder.name) / 'body.md'
        self.data.write_text(json.dumps([CASTLE]))

    def run_main(self, changes, rows=(), problem=None):
        found = {'rows': list(rows), 'failed': []}
        with (
            mock.patch.object(propose.new, 'fetch_listed', return_value=([], problem)),
            mock.patch.object(propose.new, 'find', return_value=found),
            mock.patch.object(propose.check, 'check_restaurant', return_value=res(*changes)),
            mock.patch('sys.stdout', io.StringIO()),
            mock.patch('sys.stderr', io.StringIO()),
        ):
            return propose.main([str(self.data), '--body', str(self.body)], get=mock.Mock(), delay=0, today=TODAY)

    def test_flagged_lineup_takes_disneys_wording_and_is_marked_verified(self):
        self.assertEqual(self.run_main([PRICE, WORDING, FLAG]), 0)
        saved = json.loads(self.data.read_text())[0]
        self.assertEqual(saved['characterDining']['disneyText'], 'New wording')
        self.assertEqual(saved['characterDining']['lastVerified'], TODAY)
        self.assertEqual(saved['priceRange'], '$$', 'only character fields are proposed')
        body = self.body.read_text()
        self.assertIn('Old wording', body)
        self.assertIn('New wording', body)

    def test_a_missing_character_is_called_out(self):
        self.run_main([{'text': 'Disney mentions Ariel, who is not in our lineup', 'sets': []}])
        self.assertIn('**Edit needed:** Disney mentions Ariel', self.body.read_text())

    def test_nothing_flagged_and_nothing_new_writes_nothing(self):
        before = self.data.read_text()
        self.assertEqual(self.run_main([PRICE]), 0)
        self.assertEqual(self.data.read_text(), before)
        self.assertFalse(self.body.exists())

    def test_new_restaurants_are_appended(self):
        row = {'id': 'snack', 'name': 'Snack Cart', 'type': 'Snack', 'location': 'EPCOT', 'priceRange': '$', 'disneyId': '1'}
        row |= {'reservations': False, 'characters': False}
        self.run_main([], rows=[row])
        self.assertEqual([r['id'] for r in json.loads(self.data.read_text())], ['castle', 'snack'])
        self.assertIn('IGNORED_IDS', self.body.read_text())

    def test_unreadable_list_fails_without_writing(self):
        before = self.data.read_text()
        self.assertEqual(self.run_main([FLAG], problem='themeparks.wiki: HTTP 500'), 1)
        self.assertEqual(self.data.read_text(), before)


if __name__ == '__main__':
    unittest.main()
