"""Real fifth-site topology, identity and optical hold controls."""
from fractions import Fraction as Q
import unittest
from scripts.rose_lower_v1 import serial_p3 as s


class Alias(str): pass
class Number(int): pass


class P3(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d,cls.prior,cls.old,cls.site=s.prepare()
        cls.m=s.restage(cls.d,cls.old,cls.site)

    def rejected(self,m,err):
        with self.assertRaisesRegex(ValueError,err):
            s.provenance(self.d,self.old,self.site,m)

    def test_cumulative_and_pocket(self):
        r=s.validate(self.d,self.prior,self.old,self.site,self.m)
        self.assertEqual(r["sphere"],[5623,16863,11242])
        self.assertEqual(r["visual"],{"P3":"HOLD","P5":"HOLD"})
        for cast in ("exact","rounded"):
            self.assertEqual([r[1] for r in r["throat2"][cast]], [10063,11335,10375,9775,10687,10711])
        self.assertEqual(self.m.dense[5328],4896)
        self.assertEqual(self.m.dense[2681],"P3:3")
        self.assertEqual(self.m.dense[5611],"P3:34")
        self.assertEqual(self.site.events[34].edge,(2656,2681))
        for f in ("P3:5365:1","P3:5412:1","P3:10632:2"):
            t=self.m.tri[f]
            self.rejected(self.m._replace(tri={**self.m.tri,f:t[1:]+t[:1]}),"P3 fragment")
        self.rejected(self.m._replace(interior={**self.m.interior,5412:()}),"P3 fragment")
        self.rejected(self.m._replace(tri={**self.m.tri,5412:self.d.tri[5412]}),"P3 face set")

    def test_typed_labels_and_distinct_events(self):
        m=self.m
        self.assertEqual(self.site.events[1].edge,self.site.events[4].edge)
        self.assertNotEqual(self.site.events[1].pt,self.site.events[4].pt)
        a=self.site.events
        for i,e in enumerate(a):
            wrong=a[:i]+(e._replace(pid=Alias(e.pid)),)+a[i+1:]
            with self.assertRaisesRegex(ValueError,"event label|event ID|seam label"):
                s.pin(self.d,self.site._replace(events=wrong))
        for field,data in (
            ("tri",{False if k==0 else k:t for k,t in m.tri.items()}),
            ("tri",{**m.tri,0:(0,True,25)}),
            ("fragment",{**m.fragment,"P3:5412:0":Number(5412)}),
            ("rounded",{Alias(v) if v=="P0:0" else v:q for v,q in m.rounded.items()}),
        ):
            self.assertEqual(data,getattr(m,field))
            self.rejected(m._replace(**{field:data}),"ID type")

    def test_remapped_slots_and_inverse_are_not_canonical(self):
        m=self.m
        for a,b in ((2657,2658),(5453,5454),(5583,5584),(5611,4984)):
            z=list(m.dense)
            z[a],z[b]=z[b],z[a]
            inv=dict(s.s0.packing(z))
            for pos in (m.exact,m.rounded):
                coords=[pos[v] for v in z]
                self.assertTrue(all(tuple(coords[inv[v]] for v in t)==tuple(pos[v] for v in t)
                                    for t in m.tri.values()))
            self.rejected(m._replace(dense=tuple(z)),"canonical slots")
        for i in (False,0.0,Number(0),Q(0)):
            with self.assertRaisesRegex(ValueError,"canonical inverse"):
                s.s0.verify_packing(m.dense,((0,i),*s.s0.packing(m.dense)[1:]),m.dense)

    def test_real_crossings_restored_pocket_and_seam_twin(self):
        m=self.m
        for pos in (m.exact,m.rounded):
            self.assertTrue(s.pocket_control(self.d,m,pos))
            s.seam_twin(m,pos)
            controls=s.intrusions(self.d,m,pos)
            self.assertEqual(set(controls),{"P3:5312:0","P3:5264:0"})
            for method in ("sweep","bvh"):
                s.pc.reject_corruptions(m,pos,controls,method)

    def test_early_and_upper_bytes_do_not_move(self):
        for v in ("P1:1","P2:1","P0:29","P5:1",2592,2759,4272,4825):
            q=self.m.exact[v]
            self.rejected(self.m._replace(exact={**self.m.exact,v:(q[0]+Q(1,10**40),*q[1:])}),
                          "untouched point")
