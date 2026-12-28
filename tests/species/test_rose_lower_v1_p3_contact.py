"""Direct P3 limit, containment and terminal acceptance controls."""
from copy import deepcopy
from fractions import Fraction as Q
import unittest
from scripts.rose_lower_v1 import serial_contact_p3 as e


class ReviewedGeometry(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d,cls.past,cls.old,cls.site=e.s.prepare()
        cls.m=e.s.restage(cls.d,cls.old,cls.site)

    def test_actual_forecast_from_delivered_parent(self):
        m=self.old
        body=e.c.shell(e.j.STEM,None,m.tri.items(),m.exact)
        f=e.s.F
        child=e.c.shell(e.s.CHILD,e.j.STEM,((i,self.d.tri[i]) for i in f),self.d.pos)
        now,_=e.c.ledger([body,child],"sweep")
        r=now[e.j.STEM,e.s.CHILD]
        e.s.verify_bin(r,self.site.events,True)
        q=deepcopy(r)
        q["alteredUniverse"]-=1
        with self.assertRaisesRegex(ValueError,"absolute ancestor"):
            e.s.verify_bin(q,self.site.events,True)
        q=deepcopy(r)
        f,g,k,p=q["contacts"][0]
        x,y=p
        q["contacts"][0]=(f,g,k,((x[0]+1,*x[1:]),y))
        with self.assertRaisesRegex(ValueError,"reduced bin"):
            e.s.verify_bin(q,self.site.events,True)

    def test_throat_touch_and_containment(self):
        m=self.m
        for pos in (m.exact,m.rounded):
            e.limiting_face_controls(self.d,m,pos)
            shell=e.c.shell(e.j.STEM,None,m.tri.items(),pos)
            for mode in ("sweep","bvh"):
                e.nested_control(self.d,shell,mode)

    def test_preserved_distal_cap_is_not_original_buried_cap(self):
        self.assertNotIn(10872,self.m.tri)
        self.assertEqual(self.m.tri[10873],self.d.tri[10873])
        with self.assertRaisesRegex(ValueError,"P3 face set"):
            e.s.provenance(self.d,self.old,self.site,
                           self.m._replace(tri={**self.m.tri,10872:self.d.tri[10872]}))
