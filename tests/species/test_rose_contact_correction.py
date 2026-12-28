"""Pure numerical controls for the Blender Rose contact correction."""

from contextlib import redirect_stderr, redirect_stdout
from importlib.util import find_spec
from io import StringIO
import json
from pathlib import Path
import sys
import unittest


HAS_NUMPY = find_spec("numpy") is not None
if HAS_NUMPY:
    if __name__ == "__main__":
        sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    import numpy as np

    from pipelines.blender.scripts import relax_rose_contacts as relax


@unittest.skipUnless(HAS_NUMPY, "requires NumPy (bundled with Blender)")
class RoseContactCorrection(unittest.TestCase):
    def test_diagnostic_preset_refuses_output_before_opening_input(self):
        stdout = StringIO()
        with redirect_stdout(stdout), self.assertRaises(SystemExit) as error:
            relax.main(["--input", "unused-input", "--target", "ykhhtrt", "--output", "unused.blend"])
        self.assertEqual(error.exception.code, 1)
        receipt = json.loads(stdout.getvalue())
        self.assertEqual(receipt["targetPair"], ["ykhhtrt", "qjpxvgn"])
        self.assertEqual(receipt["status"], "refused")
        self.assertIn("--output is not allowed", receipt["reason"])

    def test_target_selection_rejects_unlisted_moved_organ_ids(self):
        for target in ("qjpxvgn", "unlisted"):
            with self.subTest(target=target):
                stderr = StringIO()
                with redirect_stderr(stderr), self.assertRaises(SystemExit) as error:
                    relax.main(["--input", "unused-input", "--target", target])
                self.assertEqual(error.exception.code, 2)
                self.assertIn(f"invalid choice: '{target}'", stderr.getvalue())

    def test_signed_tip_offset_preserves_both_skins_and_basal_rows(self):
        width = 5
        front = np.array([(x * 0.002, y * 0.002, 0.0001)
                          for y in range(width) for x in range(width)], dtype=np.float32)
        front_faces = []
        for y in range(width - 1):
            for x in range(width - 1):
                i = y * width + x
                front_faces.extend(((i, i + 1, i + width + 1), (i, i + width + 1, i + width)))
        front_faces = np.array(front_faces)
        back = front.copy()
        back[:, 2] *= -1
        local = np.concatenate((front, back))
        half = len(front)
        faces = np.concatenate((front_faces, front_faces[:, (0, 2, 1)] + half))
        station = half - 1
        weights = relax.patch_weights(local, [station], width, 0.001)
        positive = relax.displace(local, weights, 0.00025)
        negative = relax.displace(local, weights, -0.00025)
        evidence, moved = relax.geometry_evidence(local, positive, faces, width, 0.00025)
        np.testing.assert_array_equal(np.flatnonzero(moved), [station, station + half])
        np.testing.assert_array_equal(positive[~moved], local[~moved])
        original_z = local[moved, 2].astype(np.float64)
        np.testing.assert_array_equal(positive[moved, 2], (original_z + 0.00025).astype(np.float32))
        np.testing.assert_array_equal(negative[moved, 2], (original_z - 0.00025).astype(np.float32))
        self.assertLessEqual(evidence["maxPairedSkinVectorErrorM"], relax.THICKNESS_GUARD_M)
        positive[station + half, 2] -= 0.000025
        with self.assertRaisesRegex(relax.Refused, "paired-skin thickness"):
            relax.geometry_evidence(local, positive, faces, width, 0.00025)
        with self.assertRaisesRegex(relax.Refused, "basal row"):
            relax.patch_weights(local, [width], width, 0.0021)

    def test_non_target_contact_is_compared_on_original_polygon_indices(self):
        def mesh(triangles):
            points = np.array(triangles, dtype=np.float32).reshape(-1, 3)
            return relax.MeshSample(points, np.arange(len(points)).reshape(-1, 3), np.eye(4))

        flat = np.array(((0, 0, 0), (0.004, 0, 0), (0, 0.004, 0)))
        far = flat + (0.025, 0, 0)
        before = mesh([far, flat])
        after = mesh([far, flat + (0, 0, 0.002)])
        vertical = mesh([((0.001, 0.001, 0.001), (0.001, 0.001, 0.003),
                          (0.002, 0.001, 0.002))])
        changed = np.array([False, True])
        for target, other_id in ((relax.TARGET, "an-authored-sepal"),
                                 (("ykhhtrt", "qjpxvgn"), relax.TARGET[0])):
            with self.subTest(target=target):
                scene = {target[0]: after, target[1]: vertical,
                         other_id: vertical, "a-far-petal": mesh([far])}
                clear = relax.affected_contacts(before, before, scene, changed, target=target)
                blocked = relax.affected_contacts(before, after, scene, changed, target=target)
                self.assertEqual(clear["nonTargetFaceContactConflicts"], [])
                self.assertEqual(blocked["otherOrganPairsScreened"], 2)
                self.assertEqual(blocked["otherOrganPairsNarrowPhase"], 1)
                conflict, = blocked["nonTargetFaceContactConflicts"]
                self.assertEqual(conflict["organId"], other_id)
                self.assertEqual(conflict["before"]["transverseCrossing"], (0, None))
                self.assertEqual(conflict["after"]["transverseCrossing"], (1, (1, 0)))

    def test_expected_edge_touch_does_not_mask_nonincident_self_crossing(self):
        points = np.array(((0, 0, 0), (0.004, 0, 0), (0, 0.004, 0), (0.004, 0.004, 0),
                           (0.001, 0.001, -0.001), (0.001, 0.001, 0.001),
                           (0.002, 0.001, 0.0005)), dtype=np.float32)
        faces = np.array(((0, 1, 2), (1, 3, 2), (4, 5, 6)))
        separated = points.copy()
        separated[4:, 2] += 0.003
        before = relax.MeshSample(separated, faces, np.eye(4))
        after = relax.MeshSample(points, faces, np.eye(4))
        result = relax.affected_contacts(before, after, {relax.TARGET[0]: after},
                                         np.array([True, False, True]))
        conflict, = result["nonTargetFaceContactConflicts"]
        self.assertEqual(conflict["organId"], relax.TARGET[0])
        self.assertFalse(relax.has_contact(conflict["before"]))
        self.assertEqual(conflict["after"]["transverseCrossing"], (1, (0, 2)))
        self.assertEqual(conflict["after"]["ambiguousOrCoplanar"], (0, None))


if __name__ == "__main__":
    if not unittest.main(argv=[__file__], exit=False).result.wasSuccessful():
        raise SystemExit(1)
