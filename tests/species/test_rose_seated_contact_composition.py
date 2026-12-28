"""Headless controls for the seated contact audit and private candidate gates."""

from importlib.util import find_spec
from pathlib import Path
import sys
import tempfile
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


@unittest.skipUnless(HAS_NUMPY, "requires NumPy (bundled with Blender)")
class SeatedContactCandidate(unittest.TestCase):
    def test_refuses_existing_output_even_if_created_after_preflight(self):
        with tempfile.TemporaryDirectory() as directory:
            staged = Path(directory) / "staged.blend"
            output = composition.private_output(Path(directory) / "candidate.blend", ())
            staged.write_bytes(b"verified candidate")
            output.write_bytes(b"existing study")
            with self.assertRaisesRegex(ValueError, "refusing to overwrite"):
                composition.private_output(output, ())
            with self.assertRaisesRegex(ValueError, "refusing to overwrite"):
                composition.publish_candidate(staged, output)
            self.assertEqual(output.read_bytes(), b"existing study")

    def test_refuses_output_under_linked_checkout(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / ".git").write_text("gitdir: elsewhere\n", encoding="utf-8")
            nested = root / "private"
            nested.mkdir()
            with self.assertRaisesRegex(ValueError, "outside Git checkouts"):
                composition.private_output(nested / "candidate.blend", ())

    def test_refuses_off_mask_change_in_stored_and_evaluated_meshes(self):
        baseline = np.ones((3, 3), dtype=np.float32)
        expected = baseline.copy()
        expected[1, 0] += np.float32(0.00025)
        stored = expected.copy()
        stored[2, 0] = np.nextafter(stored[2, 0], np.float32(2))
        with self.assertRaisesRegex(ValueError, "seated positions differ"):
            composition.check_seated_positions(stored, stored.copy(), expected, composition.PAIR[0], exact=True)


if __name__ == "__main__":
    blender_cli = Path(sys.argv[0]).stem.lower() == "blender"
    unittest.main(argv=[__file__] if blender_cli else None)
