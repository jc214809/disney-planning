"""scraper/publish-data.sh against throwaway git repos: it adds or updates one file on the data branch and keeps the others."""

import os
import pathlib
import shutil
import subprocess
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parent.parent / 'scraper' / 'publish-data.sh'
ENV = os.environ | {
    'GIT_AUTHOR_NAME': 't',
    'GIT_AUTHOR_EMAIL': 't@example.com',
    'GIT_COMMITTER_NAME': 't',
    'GIT_COMMITTER_EMAIL': 't@example.com',
    'GIT_CONFIG_GLOBAL': os.devnull,
    'GIT_CONFIG_NOSYSTEM': '1',
}


@unittest.skipUnless(shutil.which('git') and shutil.which('bash'), 'needs git and bash')
class PublishData(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)
        self.remote = self.tmp / 'remote.git'
        self.git('init', '--quiet', '--bare', '-b', 'main', str(self.remote))
        self.clone = self.clone_repo('clone')

    def git(self, *args, cwd=None):
        return subprocess.run(['git', *args], cwd=cwd, env=ENV, check=True, capture_output=True, text=True).stdout

    def clone_repo(self, name):
        path = self.tmp / name
        self.git('clone', '--quiet', str(self.remote), str(path))
        if not self.git('ls-remote', '--heads', str(self.remote), 'main'):
            (path / 'README').write_text('app\n')
            self.git('add', 'README', cwd=path)
            self.git('commit', '--quiet', '-m', 'app', cwd=path)
            self.git('push', '--quiet', 'origin', 'main', cwd=path)
        return path

    def publish(self, repo, name, text):
        (repo / name).write_text(text)
        return subprocess.run(['bash', str(SCRIPT), name], cwd=repo, env=ENV, capture_output=True, text=True)

    def data_files(self):
        return sorted(self.git('ls-tree', '--name-only', 'data', cwd=self.remote).split())

    def show(self, name):
        return self.git('show', f'data:{name}', cwd=self.remote)

    def test_creates_the_branch_with_only_the_file(self):
        run = self.publish(self.clone, 'events-data.json', '{"e": 1}\n')
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertEqual(self.data_files(), ['events-data.json'])
        self.assertNotIn('publish-data-new', self.git('branch', '--list', cwd=self.clone))

    def test_keeps_the_other_file_and_never_rewrites_history(self):
        self.publish(self.clone, 'events-data.json', '{"e": 1}\n')
        first = self.git('rev-parse', 'data', cwd=self.remote).strip()
        other = self.clone_repo('other')  # a second run that has not seen the first push
        run = self.publish(other, 'dining-data.json', '[1]\n')
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertEqual(self.data_files(), ['dining-data.json', 'events-data.json'])
        self.assertEqual(self.git('rev-parse', 'data~1', cwd=self.remote).strip(), first)
        self.publish(self.clone, 'events-data.json', '{"e": 2}\n')
        self.assertEqual(self.show('events-data.json'), '{"e": 2}\n')
        self.assertEqual(self.show('dining-data.json'), '[1]\n')

    def test_unchanged_file_makes_no_commit(self):
        self.publish(self.clone, 'events-data.json', '{"e": 1}\n')
        before = self.git('rev-parse', 'data', cwd=self.remote)
        run = self.publish(self.clone, 'events-data.json', '{"e": 1}\n')
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertIn('unchanged', run.stdout)
        self.assertEqual(self.git('rev-parse', 'data', cwd=self.remote), before)

    def test_missing_file_fails(self):
        run = subprocess.run(['bash', str(SCRIPT), 'nope.json'], cwd=self.clone, env=ENV, capture_output=True, text=True)
        self.assertEqual(run.returncode, 1)
        self.assertIn('not found', run.stderr)


if __name__ == '__main__':
    unittest.main()
