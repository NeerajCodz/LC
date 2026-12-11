"""Validate actual saved files; negative tests mutate metadata, not image pixels."""
import copy
import json
from pathlib import Path
import unittest
from verify import validate_manifest

FOLDER = Path(__file__).resolve().parent
ROOT = FOLDER.parents[4]

class ManifestTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = json.loads((FOLDER / 'manifest.json').read_text())

    def test_actual_bundle_validates(self):
        result = validate_manifest(self.manifest, FOLDER, ROOT)
        self.assertEqual(result['images'], 2)
        self.assertEqual(result['cpuTests'], 906)

    def rejection(self, change):
        m = copy.deepcopy(self.manifest)
        change(m)
        with self.assertRaises(ValueError):
            validate_manifest(m, FOLDER, ROOT)

    def test_reject_missing_slug(self):
        self.rejection(lambda m: m['catalog'].pop('rose'))

    def test_reject_image_hash(self):
        self.rejection(lambda m: m['images'][0].update(sha256='0'*64))

    def test_reject_dimensions(self):
        self.rejection(lambda m: m['images'][0].update(pixels=[1920, 1200]))

    def test_reject_escape(self):
        self.rejection(lambda m: m['images'][0].update(path='../receipt.json'))

    def test_reject_missing_view_and_wrong_stage(self):
        self.rejection(lambda m: m['views'].pop())
        self.rejection(lambda m: m['views'][5].update(bloomInput=.75))

    def test_reject_visual_claim_without_image(self):
        self.rejection(lambda m: m['catalog']['lotus']['display'].update(status='captured-partial'))

    def test_reject_omission_without_reason(self):
        self.rejection(lambda m: m['omissions']['not-attempted-this-session'].update(reason=''))

    def test_reject_source_hash_change(self):
        self.rejection(lambda m: m['sourceDefinitions'].update({'components/Inspection.tsx':'0'*64}))

    def test_reject_frozen_source_change(self):
        self.rejection(lambda m: m.update(frozenSource='0'*40))

    def test_reject_hosted_command_change(self):
        self.rejection(lambda m: m['hostedSuite'].update(command='node --import tsx --test'))

    def test_reject_overclaim(self):
        self.rejection(lambda m: m['claims'].update(fullCatalogVisualCoverage=True))

if __name__ == '__main__':
    unittest.main()
