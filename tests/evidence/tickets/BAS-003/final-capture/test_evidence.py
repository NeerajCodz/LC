"""Bookkeeping checks only: these do not rerun captures or approve acceptance."""
import copy
import json
from pathlib import Path
import subprocess
import unittest

from evidence import build_existing, validate_existing, FROZEN, SNAPSHOT

ROOT = Path(__file__).resolve().parents[5]

class ExistingEvidenceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.evidence = build_existing(ROOT)

    def test_catalog_is_exact_frozen_inventory(self):
        inventory = json.loads(subprocess.check_output([
            'git', 'show', f'{SNAPSHOT}:tests/evidence/tickets/BAS-001/inventory.json'
        ], cwd=ROOT))
        self.assertEqual(set(self.evidence['catalog']), set(inventory['declared']))
        self.assertEqual(self.evidence['frozenSource'], FROZEN)

    def test_geometry_and_solver_dimensions_stay_separate(self):
        rows = self.evidence['catalog']
        self.assertEqual(sum(bool(x['geometry']['witnesses']['localGeometry']) for x in rows.values()), 84)
        self.assertEqual(sum(bool(x['geometry']['witnesses']['perHeadMeshHashes']) for x in rows.values()), 3)
        self.assertEqual(sum(bool(x['timedSolver']) for x in rows.values()), 61)
        self.assertFalse(rows['rose']['timedSolver'])
        self.assertEqual(len(rows['borage']['timedSolver']), 1)
        self.assertEqual(len(rows['bat-flower']['timedSolver']), 2)

    def test_behavior_boundaries_are_explicit(self):
        b = self.evidence['behaviorNotes']
        self.assertEqual(b['next-ten']['savedFrames'], [0, 8, 18])
        self.assertEqual(b['next-specimen']['savedFrames'], [8, 18])
        self.assertEqual(b['next-ten']['restStageOrder'], [1, .5, 0, 1])
        self.assertEqual(b['next-specimen']['latePhaseProximity'], 1)
        self.assertFalse(b['five-floral-forms']['rootVersusHeadComparison'])
        self.assertFalse(self.evidence['claims']['newVisualCapture'])
        self.assertFalse(self.evidence['claims']['acceptanceVerdict'])

    def test_generated_evidence_validates(self):
        validate_existing(self.evidence, ROOT)

    def test_missing_species_is_rejected(self):
        changed = copy.deepcopy(self.evidence)
        del changed['catalog']['rose']
        with self.assertRaises(ValueError):
            validate_existing(changed, ROOT)

    def test_hash_and_pointer_mutations_are_rejected(self):
        for kind in ('hash', 'pointer'):
            with self.subTest(kind=kind):
                changed = copy.deepcopy(self.evidence)
                if kind == 'hash':
                    first = next(iter(changed['sources']))
                    changed['sources'][first]['sha256'] = '0' * 64
                else:
                    changed['catalog']['borage']['timedSolver'][0]['pointer'] = '/rose'
                with self.assertRaises(ValueError):
                    validate_existing(changed, ROOT)

    def test_unsupported_claim_is_rejected(self):
        changed = copy.deepcopy(self.evidence)
        changed['claims']['newVisualCapture'] = True
        with self.assertRaises(ValueError):
            validate_existing(changed, ROOT)

if __name__ == '__main__':
    unittest.main()
