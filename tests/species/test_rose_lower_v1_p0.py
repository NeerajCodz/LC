import unittest
from fractions import Fraction as Q
from scripts.rose_lower_v1 import serial_p0 as s


class Int(int): pass
class Str(str): pass


class P0(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d,cls.prior,cls.old,cls.site=s.prepare()
        cls.m=s.restage(cls.d,cls.old,cls.site)

    def bad(self,m,reason):
        with self.assertRaisesRegex(ValueError,reason):
            s.provenance(self.d,self.old,self.site,m)

    def test_slots_do_not_define_source_ancestry(self):
        m=self.m
        orig=s.packing(m.dense)
        lookup=dict(orig)
        for va,vb in (
            ("P0:0","P0:1"),(4850,4851),("P0:4","P0:5"),("P1:2","P1:3"),
            ("P5:4","P5:5"),("P2:4","P2:5"),("P0:8","P5:8"),(4886,"P0:9"),
        ):
            with self.subTest(va=va,vb=vb):
                z=list(m.dense)
                a,b=lookup[va],lookup[vb]
                z[a],z[b]=z[b],z[a]
                inv=dict(s.packing(z))
                for pos in (m.exact,m.rounded):
                    slots=[pos[v] for v in z]
                    self.assertTrue(all(tuple(slots[inv[v]] for v in f)==tuple(pos[v] for v in f)
                                        for f in m.tri.values()))
                self.bad(m._replace(dense=tuple(z)), "canonical slots")
        self.assertEqual(len(m.dense),5453)
        self.assertEqual([m.dense[i] for i in (499,500,523,524)],["P0:0","P0:1","P0:2","P0:3"])
        self.assertEqual(self.site.events[2].edge,(498,499))

    def test_equal_valued_typing_does_not_count(self):
        m=self.m
        n=m.dense.index("P0:0")
        for v,pos in ((True,1),(Str("P0:0"),n),(Int(4272),4272)):
            z=list(m.dense);z[pos]=v
            self.assertEqual(tuple(z),m.dense)
            self.bad(m._replace(dense=tuple(z)), "canonical slots")
        for slot in (False,Int(0),0.0,Q(0)):
            with self.assertRaisesRegex(ValueError,"canonical inverse"):
                s.verify_packing(m.dense,((0,slot),*s.packing(m.dense)[1:]),m.dense)
        for field,wrong in (
            ("exact",{Str(k) if k=="P5:4" else k:v for k,v in m.exact.items()}),
            ("tri",{False if k==0 else k:v for k,v in m.tri.items()}),
            ("tri",{**m.tri,0:(0,True,25)}),
            ("fragment",{**m.fragment,"P0:1045:0":Int(1045)}),
            ("interior",{Int(k) if k==1044 else k:v for k,v in m.interior.items()}),
        ):
            self.assertEqual(wrong,getattr(m,field))
            self.bad(m._replace(**{field:wrong}),"ID type")
        e=self.site.events[0]
        with self.assertRaisesRegex(ValueError,"cut seam ID type"):
            s.pin(self.d,self.site._replace(events=(e._replace(pid=Str(e.pid)),*self.site.events[1:])))

    def test_disjoint_regimes_and_protected(self):
        m=self.m
        for name in ("P0:1044:0","P0:1045:0"):
            t=m.tri[name]
            self.bad(m._replace(tri={**m.tri,name:t[1:]+t[:1]}),"P0 fragment")
        self.bad(m._replace(interior={**m.interior,1045:()}),"P0 fragment")
        self.bad(m._replace(tri={**m.tri,1045:self.d.tri[1045]}),"P0 face set")
        for v in (432,575,4272,4825,"P1:1","P5:1","P2:1"):
            q=m.exact[v]
            self.bad(m._replace(exact={**m.exact,v:(q[0]+Q(1,10**45),*q[1:])}),"prior point")
        self.assertEqual(s.validate(self.d,self.prior,self.old,self.site,m)["sphere"],[5453,16353,10902])

    def test_actual_notch_and_intrusions(self):
        for pos in (self.m.exact,self.m.rounded):
            self.assertTrue(s.notch_control(self.d,self.m,pos))
            controls=s.p0_intrusions(self.d,self.m,pos)
            self.assertEqual(set(controls),{"P0:9689:0","P0:948:0"})
            for mode in ("sweep","bvh"):
                s.pc.reject_corruptions(self.m,pos,controls,mode)
