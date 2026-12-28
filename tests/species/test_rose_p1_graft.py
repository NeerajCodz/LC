"""Negative and physical checks on the real Rose P1 trim."""
from fractions import Fraction as Q
import unittest

from scripts.rose_p1 import lower_p1 as p
from scripts.rose_p1 import graft as g


class Graft(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = p.donor()
        cls.seam = p.cut(cls.d)
        cls.mesh = g.graft(cls.d, cls.seam)

    def test_direct_rounding_even_and_subulp(self):
        lo = p.B >> 8
        step = p.B >> 31
        for n in [0, 1, 2, 2**23 - 1]:
            mid = lo + step * Q(2*n + 1, 2)
            self.assertEqual(g.round32(mid), lo + (n + n % 2) * step)
            for s in (-1, 1):
                self.assertEqual(g.round32(mid + Q(s, 10**60)),
                                 lo + (n + (s > 0)) * step)

    def test_one_surface(self):
        m = self.mesh
        self.assertEqual(g.audit(self.d, self.seam, m)["counts"], [4980,14934,9956])
        self.assertEqual(len(m.fragment), 93)
        self.assertEqual(len(set(m.dense)), 4980)
        self.assertFalse(p.RETIRED.intersection(m.dense))
        self.assertNotIn(916, m.exact)
        self.assertNotIn(10014, m.tri)
        self.assertNotIn(1782, m.tri)
        self.assertNotIn(1783, m.tri)
        for i in (*p.PROTECTED_V, 4824):
            self.assertEqual(m.dense[i], i)
            self.assertEqual(m.rounded[i], self.d.pos[i])

    def test_reinsert_physical_piercing(self):
        m = self.mesh
        xyz = {**m.exact, **{v: self.d.pos[v] for v in p.RETIRED}}
        a, b = xyz[891], xyz[916]
        t = tuple(xyz[v] for v in self.d.tri[10014])
        hit = p.plane_hit(a, b, t)
        self.assertGreater(min(p.bary(t, hit)), 0)
        self.assertEqual(hit, p.piercing(self.d))

    def test_corrupt_geometry(self):
        m = self.mesh
        f = next(i for i in m.fragment if "P1:0" in m.tri[i])
        v = m.rounded["P1:0"]
        wrong = (v[0] + g.ulp(v[0]), *v[1:])
        for label, bad in [
            ("rounding", m._replace(rounded={**m.rounded, "P1:0": wrong})),
            ("orientation", m._replace(tri={**m.tri, f: m.tri[f][::-1]})),
            ("old cap", m._replace(tri={**m.tri, 10248: self.d.tri[10248]})),
            ("slot order", m._replace(dense=m.dense[::-1])),
            ("protected", m._replace(exact={**m.exact, 4278: wrong})),
            ("twin", m._replace(tri={**m.tri, f: tuple("twin" if t == "P1:0" else t
                                                      for t in m.tri[f])},
                                exact={**m.exact, "twin": m.exact["P1:0"]},
                                rounded={**m.rounded, "twin": v})),
        ]:
            with self.subTest(label=label), self.assertRaises(ValueError):
                g.audit(self.d, self.seam, bad)

    def test_rim_transposition_and_controlled_center_alias(self):
        d, m = self.d, self.mesh
        g.rims(self.seam, m)
        first = next(f for f in m.fragment if 891 in m.tri[f])
        transposed = m._replace(tri={**m.tri, first: m.tri[first][::-1]})
        with self.assertRaises(ValueError):
            g.rims(self.seam, transposed)
        # A real coincident-center substitution must fail on identity alone.
        import struct
        name, role, parent, pb, tb = d.owners[1]
        self.assertEqual(pb[12*613:12*614], pb[12*922:12*923])
        corrupted = b''.join(struct.pack('<I', 613 if v == 922 else v)
                             for v, in struct.iter_unpack('<I', tb))
        bad = d._replace(owners=(d.owners[0], (name, role, parent, pb, corrupted),
                                 *d.owners[2:]))
        with self.assertRaisesRegex(ValueError, 'owner bytes'):
            p.lock(bad)

    def test_throat_at_both_precisions(self):
        d, m = self.d, self.mesh
        for positions in [m.exact, m.rounded]:
            r2, face = g.throat(d, positions, m.tri)
            self.assertGreater(r2, Q(p.B**2, 10000**2))
            self.assertIn(face, m.tri)

    def test_distance_parallel_projection_crossing_and_enclosed(self):
        t = ((0, 0, 0), (10, 0, 0), (0, 10, 0))
        self.assertEqual(g.segment_triangle((-1, 2, 1), (10, 2, 1), t), 1)
        self.assertEqual(g.segment_triangle((1, 2, -1), (1, 2, 3), t), 0)
        self.assertEqual(g.segment_triangle((4, -1, -1), (4, -1, 5), t), 1)
        self.assertEqual(g.segment_triangle((2, 1, 2), (2, 1, 3), t), 4)
        # Interior witness vs closed tetrahedron, disjoint from all surfaces.
        tet = p.Donor([(0,0,0),(8,0,0),(0,8,0),(0,0,8)],
                      [(0,2,1),(0,1,3),(0,3,2),(1,2,3)], ())
        self.assertEqual(g.side(tet, range(4), (1,1,1)), 1)
        self.assertTrue(all(g.segment_triangle((1,1,1), (2,2,2), p.xyz(tet, i)) > 0
                            for i in range(4)))
