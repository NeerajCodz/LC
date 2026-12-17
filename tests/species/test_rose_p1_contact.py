"""Mechanism controls for exact, broad and narrow phase P1 evidence."""
from fractions import Fraction as Q
import unittest

from scripts.rose_p1 import graft as g
from scripts.rose_p1 import lower_p1 as p
from scripts.rose_p1 import p1_contact as c


class Proof(unittest.TestCase):
    def test_broad_phases_retain_inclusive_cross_and_self(self):
        s = c.shell("a", None, [(0,(0,1,2)), (1,(3,4,5)), (2,(6,7,8))],
                    [(0,0,0),(8,0,0),(0,8,0),
                     (2,2,-1),(2,2,1),(10,2,1),
                     (0,0,1),(1,0,1),(0,1,1)])
        b = c.shell("b", None, [(0,(0,1,2))], [(8,0,0),(9,1,0),(10,0,0)])
        for v in [s, b]:
            self.assertEqual(sorted(c.ids(k) for k in c.sweep(s, v)),
                             sorted(c.ids(k) for k in c.by_bvh(s, v)))
        self.assertIn((0,0), [c.ids(k) for k in c.sweep(s,b)])
        self.assertIn((0,1), [c.ids(k) for k in c.by_bvh(s,s)])

    def test_exact_rational_transverse_and_identity(self):
        a = c.face(0, (0,1,2), ((0,0,0),(8,0,0),(0,8,0)))
        b = c.face(1, (3,4,5), ((2,2,-1),(2,2,1),(9,2,2)))
        self.assertEqual(c.classify(a,b,False),
                         ("segment",((2,2,0,1),(13,6,0,3))))
        # Independently exact sub-F32 changes may not be rounded away.
        b = c.face(1, (3,4,5), ((2+Q(1,10**50),2,-1),(2,2,1),(9,2,2)))
        self.assertNotEqual(c.classify(a,b,False)[1], ((2,2,0,1),(13,6,0,3)))
        t = c.face(2, (0,1,3), ((0,0,0),(8,0,0),(0,-8,0)))
        self.assertEqual(c.classify(a,t,True), ("edge",()))
        twin = c.face(2,(4,5,3),((0,0,0),(8,0,0),(0,-8,0)))
        with self.assertRaisesRegex(ValueError,'nonindexed coplanar'):
            c.classify(a,twin,True)

    def test_real_old_pair_and_same_position_identity(self):
        d = p.donor()
        seam = p.cut(d)
        m = g.graft(d,seam)
        c.negatives(d,seam,m)

    def test_containment_requires_separate_rejection(self):
        tet = c.shell('a',None,enumerate([(0,2,1),(0,1,3),(0,3,2),(1,2,3)]),
                      [(0,0,0),(8,0,0),(0,8,0),(0,0,8)])
        inner = c.shell('b',None,enumerate([(0,2,1),(0,1,3),(0,3,2),(1,2,3)]),
                        [(1,1,1),(3,1,1),(1,3,1),(1,1,3)])
        self.assertTrue(all(c.classify(a,b,False)==('apart',())
                            for a,b in c.sweep(tet,inner)))
        with self.assertRaisesRegex(ValueError,'containment'):
            c.clear(tet,inner)
