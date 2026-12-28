"""Headless numerical controls for the seated contact audit's overlap gate."""

from importlib.util import find_spec
from pathlib import Path
import sys
import unittest


HAS_NUMPY = find_spec("numpy") is not None
if HAS_NUMPY:
    if __name__ == "__main__":
        sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    import numpy as np

    from pipelines.blender.scripts import audit_rose_seated_contact_composition as composition


@unittest.skipUnless(HAS_NUMPY, "requires NumPy (bundled with Blender)")
class SeatedContactOverlap(unittest.TestCase):
    def setUp(self):
        self.reverse = composition.saved.STATIONS
        self.original = np.zeros((2 * self.reverse, 3), dtype=np.float32)
        self.seated = self.original.copy()

    def test_unchanged_reverse_basal_row_protects_adjacent_fan(self):
        r = self.reverse
        faces = np.array([[r, r + 49, r + 50], [r + 49, r + 98, r + 99]])
        # Only shared normal-fan membership connects the touched face to that basal row.
        with self.assertRaisesRegex(ValueError, "basal or seating-altered corner-normal fan"):
            composition.protect_overlap(self.original, self.seated, faces, [False, True])

    def test_nonbasal_seating_move_protects_its_incident_fan(self):
        self.seated[300, 1] = 0.000125
        faces = np.array([[300, 301, 302], [302, 303, 304]])
        with self.assertRaisesRegex(ValueError, "basal or seating-altered corner-normal fan"):
            composition.protect_overlap(self.original, self.seated, faces, [False, True])

    def test_disjoint_touched_face_preserves_both_protected_regions(self):
        self.seated[300, 1] = 0.000125
        faces = np.array([[0, 49, 50], [300, 301, 302], [302, 303, 304], [800, 801, 802]])
        fan, evidence = composition.protect_overlap(self.original, self.seated, faces,
                                                    [False, False, False, True])
        np.testing.assert_array_equal(np.flatnonzero(fan), [800, 801, 802])
        self.assertEqual(evidence["incidentFaces"], 2)
        self.assertEqual(evidence["protectedFanFaces"], 3)


if __name__ == "__main__":
    blender_cli = Path(sys.argv[0]).stem.lower() == "blender"
    unittest.main(argv=[__file__] if blender_cli else None)
