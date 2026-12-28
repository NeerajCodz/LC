"""Synthetic Rose contact controls; run in Blender or Python with NumPy."""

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


@unittest.skipUnless(HAS_NUMPY, "requires NumPy (bundled with Blender)")
class RoseContactAudit(unittest.TestCase):
    def test_world_triangles_and_stable_adjacent_pairs(self):
        def surface(triangles, z=0):
            local = np.asarray(triangles, dtype=np.float32).reshape(-1, 3)
            matrix = np.eye(4)
            matrix[:3, 3] = (0.01, -0.11, 0.238 + z)
            return audit.Surface(audit.world_triangles(local, np.arange(len(local)), matrix))

        outer = np.array(((0, 0, 0), (0.004, 0, 0), (0, 0.004, 0)))
        # They are apart in local coordinates. The inner object's world frame
        # places both vertical faces through the flat one. The extra distant
        # faces force internal BVH nodes and nonzero stable polygon indices.
        vertical = np.array(((0.001, 0.001, 0.001), (0.001, 0.001, 0.003),
                             (0.002, 0.001, 0.002)))
        distant = [vertical + (0.02 + i * 0.01, 0, 0) for i in range(9)]
        crossing = [*distant, vertical, vertical + (0, 0.0003, 0)]
        # The separated face's AABB overlaps the outer face, but the triangles don't.
        apart = ((0.003, 0.003, 0), (0.005, 0.003, 0), (0.003, 0.005, 0))
        # Projection overlaps via edge interiors, with no vertex inside the other face.
        strip = ((-0.001, 0.002, 0), (0.004, 0.002, 0), (0.004, 0.003, 0))
        touch = ((0.001, 0.001, 0), (0.001, 0.001, 0.001), (0.002, 0.001, 0.001))
        surfaces = {"outer": surface([outer]), "crossing": surface(crossing, -0.002),
                    "apart": surface([apart]), "near": surface([strip], 0.00003),
                    "coplanar": surface([strip]), "touch": surface([touch])}
        inner = ["crossing", "apart", "near", "coplanar", "touch"]
        groups = [["outer"], inner]
        rows = audit.audit_pairs(surfaces, audit.designated_pairs(groups))
        self.assertEqual([(r["outerPetalId"], r["innerPetalId"]) for r in rows],
                         [("outer", name) for name in sorted(inner)])
        self.assertEqual({r["innerPetalId"]: r["trianglePairCounts"] for r in rows}, {
            "apart": {"transverseCrossing": 0, "nearContact": 0, "ambiguousOrCoplanar": 0},
            "coplanar": {"transverseCrossing": 0, "nearContact": 0, "ambiguousOrCoplanar": 1},
            "crossing": {"transverseCrossing": 2, "nearContact": 0, "ambiguousOrCoplanar": 0},
            "near": {"transverseCrossing": 0, "nearContact": 1, "ambiguousOrCoplanar": 0},
            "touch": {"transverseCrossing": 0, "nearContact": 0, "ambiguousOrCoplanar": 1},
        })
        self.assertEqual(rows[2]["firstTrianglePairs"]["transverseCrossing"], (0, 9))
        reversed_surfaces = dict(reversed(list(surfaces.items())))
        self.assertEqual(audit.audit_pairs(reversed_surfaces, audit.designated_pairs([
            ["outer"], list(reversed(inner)),
        ])), rows)
        self.assertEqual(audit.audit_pairs(surfaces, audit.designated_pairs(
            groups, [("near", "outer"), ("outer", "crossing")],
        )), [rows[2], rows[3]])
        with self.assertRaisesRegex(ValueError, "neighboring authored whorls"):
            audit.designated_pairs(groups, [("near", "crossing")])


if __name__ == "__main__":
    if not unittest.main(argv=[__file__], exit=False).result.wasSuccessful():
        raise SystemExit(1)
