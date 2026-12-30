import copy
import json
from pathlib import Path
import unittest
from history import validate_snapshot, validate_revision

DATA = json.loads(Path(__file__).with_name('synthetic-history.json').read_text())

class ConflictHistoryTests(unittest.TestCase):
    def test_two_versioned_assertions_survive_revision(self):
        a,b=copy.deepcopy(DATA['snapshots'])
        self.assertTrue(validate_snapshot(a))
        self.assertTrue(validate_revision(a,b))
        self.assertEqual(b['assertions'][0],a['assertions'][0])
        self.assertEqual(b['specimen'],a['specimen'])
        self.assertEqual(b['assets'],a['assets'])
        self.assertEqual(len(b['assertions']),2)
        self.assertEqual(b['conflicts'][0]['status'],'unresolved')
    def test_rejects_malformed_snapshot(self):
        mutations={
            'duplicate assertion ID':lambda x:x['assertions'].append(copy.deepcopy(x['assertions'][0])),
            'missing version':lambda x:x['assertions'][0]['source'].pop('version'),
            'empty version':lambda x:x['assertions'][0]['source'].update(version=''),
            'dangling conflict':lambda x:x['conflicts'][0]['assertions'].append('missing'),
            'conflict repeats same assertion':lambda x:x['conflicts'][0].update(assertions=['assertion:a','assertion:a']),
            'conflict auto-winner':lambda x:x['conflicts'][0].update(winner='assertion:a'),
            'conflict resolved status':lambda x:x['conflicts'][0].update(status='resolved'),
            'ambiguous revision':lambda x:x.update(revision=True),
            'source object as name':lambda x:x['assertions'][0]['source'].update(authority={'renderer':'three'}),
        }
        for label,mutation in mutations.items():
            with self.subTest(label=label):
                x=copy.deepcopy(DATA['snapshots'][1]);mutation(x)
                with self.assertRaises(ValueError):validate_snapshot(x)
    def test_rejects_silent_revision_rewrites(self):
        mutations={
            'assertion overwritten':lambda x:x['assertions'][0].update(statement='silently changed'),
            'source overwritten':lambda x:x['assertions'][0]['source'].update(version='2'),
            'assertion removed':lambda x:x['assertions'].pop(0),
            'specimen renamed':lambda x:x['specimen'].update(slug='renamed'),
            'stable ID changed':lambda x:x['specimen'].update(id='specimen:other'),
            'old asset changed':lambda x:x['assets'][0].update(specimenRevision=2),
            'old asset removed':lambda x:x.update(assets=[]),
            'revision rollback':lambda x:x.update(revision=1),
        }
        for label,mutation in mutations.items():
            with self.subTest(label=label):
                a,b=copy.deepcopy(DATA['snapshots']);mutation(b)
                with self.assertRaises(ValueError):validate_revision(a,b)
    def test_existing_conflict_is_append_only(self):
        old=copy.deepcopy(DATA['snapshots'][1]);new=copy.deepcopy(old);new['revision']=3
        self.assertTrue(validate_revision(old,new))
        for mutation in [lambda x:x.update(conflicts=[]),lambda x:x['conflicts'][0].update(reason='overwritten')]:
            x=copy.deepcopy(new);mutation(x)
            with self.assertRaises(ValueError):validate_revision(old,x)

if __name__=='__main__':unittest.main(verbosity=2)
