"""Real-donor regression and causally isolated corruptions for P1 → P5."""
import unittest
from fractions import Fraction as Q

from scripts.rose_lower_v1 import serial_join as j


class Serial(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d, cls.sites = j.prepare()
        cls.m = j.restage(cls.d, cls.sites)

    def check(self, mesh, reason):
        with self.assertRaisesRegex(ValueError, reason):
            j.validate(self.d, self.sites, mesh)

    def test_combined_shape(self):
        report = j.validate(self.d, self.sites, self.m)
        self.assertEqual(report["sphere"], [5121, 15357, 10238])
        for cast in ("exact", "rounded"):
            self.assertEqual([a[1] for a in report["throat2"][cast]], [10063, 11335])
        self.assertEqual(report["protected"], j.p1.PROTECTED)
        self.assertEqual(report["P5Visual"], "HOLD")

    def test_order_and_disjointness(self):
        for wrong in (self.sites[::-1], (self.sites[0],)*2):
            with self.assertRaisesRegex(ValueError, "stage order"):
                j.restage(self.d, wrong)

    def test_p5_sparse_id_is_not_p1_slot(self):
        m = self.m
        index = self.sites[1].mesh.dense.index("P5:2")
        self.assertNotEqual(m.dense[index], "P5:2")
        self.check(m._replace(dense=self.sites[1].mesh.dense + m.dense[len(self.sites[1].mesh.dense):]), "slot")

    def test_p5_cut_barycentric_rotation(self):
        one, five = self.sites
        event = five.events[0]
        sector, other = event.sectors
        bent = sector._replace(bary=sector.bary[::-1])
        wrong = event._replace(sectors=(bent, other))
        with self.assertRaisesRegex(ValueError, "edge/barycentric"):
            j.pin(self.d, five._replace(events=(wrong, *five.events[1:])))

    def test_unchanged_p1_guard_and_upper(self):
        for v in (864, 3936, 4272, 4825):
            q = self.m.exact[v]
            drift = (q[0] + Q(1, 10**45), *q[1:])
            self.check(self.m._replace(exact={**self.m.exact, v:drift}), "original point")

    def test_ordered_original_face(self):
        for f in (1776, 7680, 9601, 10271, 11519):
            tri = self.m.tri[f]
            self.check(self.m._replace(tri={**self.m.tri, f:tri[1:]+tri[:1]}), "original face")

    def test_stable_seam_identity_and_corner_order(self):
        for tag in ("P1:1782:0", "P5:7736:0"):
            tri = self.m.tri[tag]
            for wrong in (tri[1:]+tri[:1], ("P5:32" if tag.startswith("P1") else "P1:32", *tri[1:])):
                self.check(self.m._replace(tri={**self.m.tri, tag:wrong}), "fragment lineage")

    def test_every_seam_cast_pinned(self):
        for pid in ("P1:0", "P5:0"):
            q = self.m.rounded[pid]
            self.check(self.m._replace(rounded={**self.m.rounded, pid:(q[0]+1, *q[1:])}), "seam realization")

    def test_exterior_parent_or_internal_remainder_change(self):
        self.check(self.m._replace(fragment={**self.m.fragment, "P1:1782:0":7736}), "fragment lineage")
        self.check(self.m._replace(interior={**self.m.interior, 7736:()}), "fragment lineage")

    def test_retired_cap_cannot_return(self):
        self.check(self.m._replace(tri={**self.m.tri, 11496:self.d.tri[11496]}), "active faces")

    def test_actual_intrusions(self):
        for pos in (self.m.exact, self.m.rounded):
            self.assertEqual(len(j.intrusions(self.m, pos)), 2)
