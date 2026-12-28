"""Adversarial controls for the static Rose contact classification."""

from importlib.util import find_spec
from pathlib import Path
import sys
import unittest


HAS_NUMPY = find_spec("numpy") is not None
if HAS_NUMPY:
    if __name__ == "__main__":
        sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    import numpy as np

    from pipelines.blender.scripts import audit_rose_contacts as audit


def skew_edge_pair(gap):
    h = 2.0 ** -8
    # A is at z<=0 and B is at z>=gap. Only their first edges can
    # attain the gap: their XY projections meet at (0, 0), the midpoint
    # of both edges, not a vertex.
    return (((-h, 0, 0), (h, 0, 0), (-h, h, -h)),
            ((-h, -h, gap), (h, h, gap), (h, -h, gap + h)))


def shallow_crossing_pair(slope):
    h, w = 2.0 ** -12, 2.0 ** -8
    # The planes z=0 and z=slope*y intersect at y=0. The two sections
    # there are [-h/2, h/2] and [-h/4, 3h/4], so their interiors overlap.
    return (((-h, -w, 0), (h, -w, 0), (0, w, 0)),
            ((-3*h/4, -w, -slope*w), (5*h/4, -w, -slope*w), (h/4, w, slope*w)))


@unittest.skipUnless(HAS_NUMPY, "requires NumPy (bundled with Blender)")
class RoseContactPrecision(unittest.TestCase):
    def assert_contact_class(self, a, b, category):
        surfaces = {key: audit.Surface(np.asarray([triangle], dtype=np.float64))
                    for key, triangle in (("outer", a), ("inner", b))}
        [row] = audit.audit_pairs(surfaces, [("outer", "inner")])
        counts = {"transverseCrossing": 0, "nearContact": 0, "ambiguousOrCoplanar": 0}
        if category is not None:
            counts[category] = 1
        self.assertEqual(row["trianglePairCounts"], counts)

    def test_coincident_and_contained_coplanar_faces(self):
        h = 2.0 ** -8
        flat = ((0, -h, 0), (0, h, 0), (h, 0, 0))
        contained = ((h/4, -h/4, 0), (h/4, h/4, 0), (h/2, 0, 0))
        for name, other in (("opposite winding", flat[::-1]), ("strict containment", contained)):
            with self.subTest(case=name):
                self.assert_contact_class(flat, other, "ambiguousOrCoplanar")

    def test_boundary_only_touches(self):
        h = 2.0 ** -8
        flat = ((0, -h, 0), (0, h, 0), (h, 0, 0))
        cases = {
            "coplanar shared subedge": ((0, -h/2, 0), (0, h/2, 0), (-h, 0, 0)),
            "perpendicular shared subedge": ((0, -h/2, 0), (0, h/2, 0), (0, 0, h)),
            # Both faces straddle the other's plane, but their x-axis sections
            # [0, h] and [-h, 0] meet only at a point inside both boundary edges.
            "strict straddles with endpoint overlap": ((0, 0, -h), (0, 0, h), (-h, 0, 0)),
        }
        for name, other in cases.items():
            with self.subTest(case=name):
                self.assert_contact_class(flat, other, "ambiguousOrCoplanar")

    def test_skew_interior_edges_at_inclusive_review_radius(self):
        radius, margin = audit.NEAR_M, audit.GUARD_M / 4
        # The upper control is still within the broad-phase padding. The
        # closest-point distance is exactly the specified vertical gap.
        for gap, category in ((radius - margin, "nearContact"),
                              (radius, "nearContact"), (radius + margin, None)):
            with self.subTest(gap=gap):
                self.assert_contact_class(*skew_edge_pair(gap), category)

    def test_shallow_crossing_in_angle_conditioned_deadband(self):
        # Both slopes give signed vertex distances above the guard on both
        # sides. The common length 3*h/4 times sin(angle) is about 1.1e-8 m
        # for the first slope and 1.8e-7 m for the second, on opposite sides
        # of the 1e-7 m angle-conditioned deadband.
        for slope, category in ((2.0 ** -14, "ambiguousOrCoplanar"),
                                (2.0 ** -10, "transverseCrossing")):
            with self.subTest(slope=slope):
                self.assert_contact_class(*shallow_crossing_pair(slope), category)

    def test_world_translation_preserves_classes_away_from_thresholds(self):
        radius, margin = audit.NEAR_M, audit.GUARD_M / 4
        cases = (
            (shallow_crossing_pair(2.0 ** -14), "ambiguousOrCoplanar"),
            (shallow_crossing_pair(2.0 ** -10), "transverseCrossing"),
            (skew_edge_pair(radius - margin), "nearContact"),
            (skew_edge_pair(radius + margin), None),
        )
        matrix = np.eye(4)
        indices = np.arange(6)
        # Even this offset has binary64 spacing below 3e-11 m, well within
        # the margins above. The exact radius case has no such margin.
        for translation in ((0, 0, 0), (2**16, -2**17, 2**15)):
            matrix[:3, 3] = translation
            for pair, category in cases:
                with self.subTest(translation=translation, category=category):
                    local = np.asarray(pair, dtype=np.float32).reshape(-1, 3)
                    a, b = audit.world_triangles(local, indices, matrix)
                    self.assert_contact_class(a, b, category)


if __name__ == "__main__":
    if not unittest.main(argv=[__file__], exit=False).result.wasSuccessful():
        raise SystemExit(1)
