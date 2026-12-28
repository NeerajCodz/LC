"""Physical and semantic controls for the four-graft partition."""
import unittest
from fractions import Fraction as Q

from scripts.rose_lower_v1 import serial_contact_p0 as evidence
from scripts.rose_lower_v1.serial_contact_p0 import s, c, j, p0, pc


class Partition(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d,cls.prior,cls.old,cls.site=s.prepare()
        cls.m=s.restage(cls.d,cls.old,cls.site)
        cls.parts=pc.assembled(c.inventory(cls.d),cls.m,cls.m.exact,("P1","P5","P2","P0"))
        a=next(p for p in cls.parts if p.name=="wyxlsqc")
        b=next(p for p in cls.parts if p.name=="wyxlsqc:petiolule4")
        cls.a,cls.b=a,b
        cls.bin={}
        for name in ("wyxlsqc","jvfkscr","bdvlksa"):
            x,y=[next(t for t in cls.parts if t.name==h) for h in (name,name+":petiolule4")]
            pts=[]
            for aa,bb in c.sweep(x,y):
                k,p=c.classify(aa,bb,False)
                if p:pts.append((aa.f,bb.f,k,p))
            cls.bin[x.name,y.name]={"contacts":pts}

    def test_actual_sub_ulp_and_alias_proof(self):
        evidence.terminal_identity(self.parts,self.bin)
        replaced=self.b._replace(points={613 if v==922 else v:q for v,q in self.b.points.items()})
        with self.assertRaisesRegex(ValueError,"terminal alias"):
            evidence.terminal_identity([replaced if p is self.b else p for p in self.parts], self.bin)

    def test_original_restored_cap_and_exact_throat_touch(self):
        m=self.m
        with self.assertRaisesRegex(ValueError,"P0 face set"):
            s.provenance(self.d,self.old,self.site,m._replace(tri={**m.tri,9936:self.d.tri[9936]}))
        for pos in (m.exact,m.rounded):
            t=tuple(pos[v] for v in m.tri[9775])
            hit=tuple(Q(sum(v),3) for v in zip(*t))
            self.assertEqual(s.g0.segment_triangle(self.d.pos[4982],hit,t),0)
            self.assertGreater(s.g0.throat(self.d,pos,m.tri)[0],Q(s.B*s.B,10**8))

    def test_nested_without_crossing(self):
        for pos in (self.m.exact,self.m.rounded):
            body=c.shell(j.STEM,None,self.m.tri.items(),pos)
            for kind in ("sweep","bvh"):
                evidence.zero_nested(self.d,body,kind)
