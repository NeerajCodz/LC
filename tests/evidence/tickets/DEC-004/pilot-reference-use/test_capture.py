import copy
import importlib.util
import pathlib
import unittest

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('pilot_capture', HERE / 'capture.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class CaptureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.repo = HERE.parents[4]
        cls.receipt = module.capture(cls.repo)

    def test_frozen_sources_and_dispositions(self):
        r = self.receipt
        self.assertEqual(r['sourceRevision'], module.FROZEN)
        self.assertEqual(r['scope'], 'selected-pilot-documents-and-direct-import-declarations')
        self.assertEqual({row['pilot'] for row in r['uses']}, {'rose', 'borage'})
        self.assertTrue(all(row['redistribution'] == 'unresolved-not-granted' for row in r['uses']))
        self.assertTrue(all(row['ownership'] == 'unverified' for row in r['uses']))
        self.assertTrue(all(item['path'] and len(item['sha256']) == 64 for item in r['sources']))
        self.assertGreaterEqual(len(r['declaredImports']), 20)
        self.assertEqual(module.capture(self.repo), r)
        self.assertTrue(module.verify(self.repo, r))

    def test_declared_dependencies_not_inferred_from_docs(self):
        imports = self.receipt['declaredImports']
        self.assertTrue(any(i['from'] == 'components/flowers/rose/Rose.tsx' and
                            i['target'] == 'components/flowers/FlowerPlant.tsx' for i in imports))
        self.assertTrue(any(i['from'] == 'components/flowers/borage/Borage.tsx' and
                            i['target'] == 'components/flowers/borage/borageGeometry.ts' for i in imports))
        self.assertTrue(any(i['kind'] == 'external-package-declaration' and
                            i['specifier'] == 'three' for i in imports))

    def test_corrupted_source_and_anchor_rejected(self):
        for change in ('source', 'anchor', 'range', 'dependency'):
            r = copy.deepcopy(self.receipt)
            if change == 'source': r['sources'][0]['sha256'] = '0' * 64
            elif change == 'anchor': r['uses'][0]['anchors'][0]['sha256'] = '0' * 64
            elif change == 'range': r['uses'][0]['anchors'][0]['startLine'] = 0
            else: r['declaredImports'][0]['target'] = 'not-the-declared-input.ts'
            with self.assertRaises(ValueError, msg=change): module.verify(self.repo, r)

    def test_missing_duplicate_and_permission_promotion_rejected(self):
        for change in ('missing', 'duplicate', 'rights'):
            r = copy.deepcopy(self.receipt)
            if change == 'missing': r['uses'].pop()
            elif change == 'duplicate': r['uses'].append(r['uses'][0])
            else: r['uses'][0]['redistribution'] = 'cleared'
            with self.assertRaises(ValueError, msg=change): module.verify(self.repo, r)

    def test_repository_path_guard(self):
        for bad in ('../outside', '/tmp/file', 'x/../../file', 'a\\b', 'a\x00b', ''):
            with self.assertRaises(ValueError, msg=bad): module.safe_path(bad)

    def test_unique_anchor_required(self):
        with self.assertRaises(ValueError): module.anchor('a\na\n', 'a', 'x.ts')
        with self.assertRaises(ValueError): module.anchor('a\n', 'missing', 'x.ts')

    def test_external_references_not_permission_receipts(self):
        rows = {r['id']: r for r in self.receipt['uses']}
        self.assertIn('citation-not-a-redistribution-grant', rows['rose-reference']['limits'])
        self.assertIn('not-independent-taxonomic-validation', rows['borage-identity']['limits'])
        self.assertEqual(rows['rose-identity']['determination'], 'ornamental-concept-taxonomic-identity-unresolved')
        self.assertTrue(all(row['kind'] != 'detected-copied-material' for row in rows.values()))


if __name__ == '__main__':
    unittest.main()
