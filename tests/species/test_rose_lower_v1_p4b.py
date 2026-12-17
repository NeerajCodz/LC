"""Numerical edge, typed packing and actual cumulative P4 control tests."""
from fractions import Fraction as Q
import unittest
from scripts.rose_lower_v1 import serial_p4 as s


class TextID(str): pass
class IntID(int): pass


class P4(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.a,cls.b,cls.prior,cls.old,cls.site=s.prepare()
        cls.m=s.restage(cls.a,cls.b,cls.old,cls.site)

    def bad(self,m,err):
        with self.assertRaisesRegex(ValueError,err):
            s.provenance(self.a,self.b,self.old,self.site,m)

    def test_source_only_resample_and_reject_slot_confusion(self):
        a,b,m=self.a,self.b,self.m
        self.assertEqual([i for i,(x,y) in enumerate(zip(a.pos,b.pos)) if x!=y],[5487])
        self.assertNotIn(5487,m.exact)
        self.assertEqual(m.dense[5487],5361)
        self.assertEqual(m.exact[5361],a.pos[5361])
        self.bad(m._replace(rounded={**m.rounded,5361:b.pos[5487]}),"prior point")
        self.bad(m._replace(exact={**m.exact,5487:b.pos[5487]}),"P4 points")
        with self.assertRaisesRegex(ValueError,"candidate bytes"):
            s.pin(a,self.site)

    def test_full_shape_and_two_throats(self):
        m=self.m
        r=s.validate(self.a,self.b,self.prior,self.old,self.site,m)
        self.assertEqual(r["sphere"],[5780,17334,11556])
        for z in r["throats"].values():
            self.assertEqual([f for _,f in z],[10063,11335,10375,9775,10687,10711,10999,11023])
        self.assertEqual(r["heldOriginal"],"HOLD")
        self.assertEqual(r["visual"],{"P3":"HOLD","P4":"HOLD","P5":"HOLD"})

    def test_wrap_pockets_and_nearest_even_margin(self):
        m=self.m
        for tag in ("P4:6114:1","P4:6115:0","P4:10955:1","P4:10978:0"):
            t=m.tri[tag]
            self.bad(m._replace(tri={**m.tri,tag:t[1:]+t[:1]}),"P4 fragment")
        for f in (6115,10978):
            self.bad(m._replace(interior={**m.interior,f:()}),"P4 fragment")
            self.bad(m._replace(tri={**m.tri,f:self.b.tri[f]}),"P4 face set")
        self.assertEqual(len(s.ulp_negatives(self.b,m)),2)

    def test_canonical_slots_even_when_decoded_physical_geometry_preserved(self):
        m=self.m
        for a,b in ((3058,3059),(5623,5624),(5744,5745),(5744,5487)):
            ids=list(m.dense)
            ids[a],ids[b]=ids[b],ids[a]
            inv=dict(s.s0.packing(ids))
            for pos in (m.exact,m.rounded):
                arr=[pos[v] for v in ids]
                self.assertTrue(all(tuple(arr[inv[v]] for v in t)==tuple(pos[v] for v in t)
                                    for t in m.tri.values()))
            self.bad(m._replace(dense=tuple(ids)),"canonical slots")
        for i in (False,IntID(0),0.0,Q(0)):
            with self.assertRaisesRegex(ValueError,"canonical inverse"):
                s.s0.verify_packing(m.dense,((0,i),*s.s0.packing(m.dense)[1:]),m.dense)
        wrong=dict(m.fragment)
        wrong["P4:6115:0"]=IntID(6115)
        self.bad(m._replace(fragment=wrong),"ID type")
        e=self.site.events
        for i in (0,9,10,37):
            zz=e[i]._replace(pid=TextID(e[i].pid))
            with self.assertRaisesRegex(ValueError,"event identity type"):
                s.pin(self.b,self.site._replace(events=e[:i]+(zz,)+e[i+1:]))

    def test_actual_penetration_and_nonindexed_twin(self):
        for pos in (self.m.exact,self.m.rounded):
            s.seam_twin(self.m,pos)
            cc=s.intrusions(self.b,self.m,pos)
            self.assertEqual(set(cc),{"P4:6069:1"})
            for mode in ("sweep","bvh"):
                s.pc.reject_corruptions(self.m,pos,cc,mode)
