"""Regression for final P2 topology and distinction between IDs and slots."""
import unittest
from fractions import Fraction as Q

from scripts.rose_lower_v1 import serial_p2 as s


class P2(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d, cls.prior, cls.old, cls.p2 = s.prepare()
        cls.m = s.restage(cls.d, cls.prior, cls.old, cls.p2)

    def check(self, m, reason):
        with self.assertRaisesRegex(ValueError, reason):
            s.provenance(self.d, self.old, self.p2, m)

    def test_cumulative(self):
        r = s.validate(self.d, self.prior, self.old, self.p2, self.m)
        self.assertEqual(r["sphere"], [5286, 15852, 10568])
        for cast in ("exact", "rounded"):
            self.assertEqual([a[1] for a in r["throat2"][cast]], [10063, 11335, 10375])

    def test_original_stem_and_child_ids_not_compact_slots(self):
        self.assertEqual(self.m.dense[1800], "P2:2")
        self.assertNotIn(1800, self.m.exact)
        self.assertEqual(self.p2.events[12].edge, (1800,1824))
        self.assertEqual(self.m.dense[:1800], self.old.dense[:1776]+("P2:0",)+self.old.dense[1777:1799]+("P2:1",))
        self.check(self.m._replace(dense=self.p2.mesh.dense), "cumulative slots")
        self.check(self.m._replace(tri={**self.m.tri, "P2:3646:0":("P2:11","P2:12",1800)}), "P2 fragment")

    def test_both_second_band_and_wrap_corners(self):
        tag = "P2:10342:1"
        t = self.m.tri[tag]
        self.check(self.m._replace(tri={**self.m.tri, tag:t[1:]+t[:1]}), "P2 fragment")
        for tag, slot in (("P2:3597:0","P1:0"),("P2:10342:1","P5:12")):
            t = self.m.tri[tag]
            self.check(self.m._replace(tri={**self.m.tri, tag:(slot,*t[1:])}), "P2 fragment")
        events = self.p2.events
        with self.assertRaisesRegex(ValueError, "cut sequence"):
            s.pin(self.d, self.p2._replace(events=events[1:]+events[:1]))

    def test_prior_and_old_protected_bytes_are_guarded(self):
        for v in ("P1:2","P5:32",1728, 4272,4825):
            q=self.m.exact[v]
            self.check(self.m._replace(exact={**self.m.exact,v:(q[0]+Q(1,10**45),*q[1:])}), "untouched point")
        for face in ("P1:1782:0","P5:7736:0",9601):
            t=self.m.tri[face]
            self.check(self.m._replace(tri={**self.m.tri,face:t[1:]+t[:1]}), "untouched face")
        self.check(self.m._replace(tri={**self.m.tri,10560:self.d.tri[10560]}), "cumulative faces")

    def test_physical_control(self):
        for pos in (self.m.exact,self.m.rounded):
            tag, q, f, pts = s.intrusion(self.d,self.m,pos)
            self.assertEqual(tag,"P2:12")
            self.assertEqual(f,"P2:3646:1")
            self.assertEqual(len(pts),2)
            for mode in ("sweep","bvh"):
                s.pc.reject_corruptions(self.m,pos,{"P2:10342:1":(tag,q,f,pts)},mode)
