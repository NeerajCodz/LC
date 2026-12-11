"""Guard evidence integrity/accounting, not visual or botanical correctness."""
import copy
import json
from pathlib import Path
import unittest
from check import validate

FOLDER = Path(__file__).resolve().parent


class AddendumTests(unittest.TestCase):
    def setUp(self):
        self.manifest = json.loads((FOLDER / 'manifest.json').read_text())

    def rejected(self, edit):
        document = copy.deepcopy(self.manifest)
        edit(document)
        with self.assertRaises(ValueError):
            validate(document, FOLDER)

    def test_valid_originals_account_for_distinct_species_not_image_count(self):
        result = validate(self.manifest, FOLDER)
        self.assertEqual(result, {'catalog': 87, 'pngFiles': 7,
                                 'renderedDistinct': 6,
                                 'attemptedBlankOnly': 1, 'unattempted': 80})

    def test_rejects_missing_or_duplicate_original(self):
        self.rejected(lambda d: d['images'].pop())
        self.rejected(lambda d: d['images'].append(copy.deepcopy(d['images'][0])))

    def test_rejects_corrupt_hash_size_dimensions_and_unsafe_path(self):
        for key, value in [('sha256', '0' * 64), ('bytes', 1),
                           ('pixels', [1100, 1920]),
                           ('path', '../final-capture/manifest.json')]:
            with self.subTest(key=key):
                self.rejected(lambda d: d['images'][0].__setitem__(key, value))

    def test_rejects_wrong_species_or_promoted_negative_and_partial_images(self):
        self.rejected(lambda d: d['images'][0].__setitem__('slug', 'rose'))
        for i in [0, 4, 5]:
            with self.subTest(image=i):
                self.rejected(lambda d: d['images'][i].__setitem__('outcome', 'rendered-board'))

    def test_rejects_inflated_missing_and_overlapping_coverage(self):
        self.rejected(lambda d: d['coverage']['counts'].__setitem__('unattempted', 0))
        self.rejected(lambda d: d['coverage']['newRendered'].append('hoya'))
        self.rejected(lambda d: d['coverage']['newRendered'].append('lily'))
        self.rejected(lambda d: d['coverage']['attemptedBlankOnly'].clear())
        self.rejected(lambda d: d['coverage']['existingRendered'].clear())

    def test_rejects_wrong_base_and_unsupported_source_attestation(self):
        self.rejected(lambda d: d['base'].__setitem__('sha256', '0' * 64))
        self.rejected(lambda d: d['sourceProvenance'].__setitem__('reportedFrozenRevision', '0' * 40))
        self.rejected(lambda d: d['sourceProvenance']['laterHeadCheck'].__setitem__('attestsAtCaptureCleanWorktree', True))

    def test_rejects_quality_gate_retry_and_runtime_claim_escalation(self):
        for claim in self.manifest['claims']:
            with self.subTest(claim=claim):
                self.rejected(lambda d: d['claims'].__setitem__(claim, True))
        self.rejected(lambda d: d['laterHoyaRetry'].__setitem__('newSpeciesCounted', 1))
        self.rejected(lambda d: d['laterHoyaRetry'].__setitem__('newImage', 'imaginary.png'))
        self.rejected(lambda d: d['images'][0].__setitem__('retouched', True))
        self.rejected(lambda d: d['pngAudit'].__setitem__('rawLinearCaptured', True))

    def test_rejects_missing_limits_and_blank_image_view_inflation(self):
        self.rejected(lambda d: d['omissions'].clear())
        self.rejected(lambda d: d['images'][4]['visibleRenderedPanels'].append('Front · full'))
        self.rejected(lambda d: d['settings']['notInstrumented'].clear())


if __name__ == '__main__':
    unittest.main()
