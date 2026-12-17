"""Causal controls for exact P2 partition gate, not additional geometry."""
import unittest

from scripts.rose_lower_v1 import serial_contact_p2 as c2


class Partition(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        s=c2.s
        cls.d,prev,old,cls.site=s.prepare()
        cls.m=s.restage(cls.d,prev,old,cls.site)
        body=c2.c.shell(s.j.STEM,None,old.tri.items(),old.exact)
        child=c2.c.shell(s.p2.CHILD_NAME,s.j.STEM,((f,cls.d.tri[f]) for f in s.p2.FACES),cls.d.pos)
        rows,contacts=[],[]
        for a,b in c2.c.sweep(body,child):
            k,p=c2.c.classify(a,b,False)
            rows.append((a.f,b.f,k))
            if p:
                contacts.append((a.f,b.f,k,p))
        cls.rec=dict(candidates=len(rows),candidatesSHA256=s.pc.pairs_hash(rows),
                     alteredChecked=0,universe=len(body.faces)*len(child.faces),
                     segment=len(contacts),cycle=[len(contacts),0],contacts=contacts)

    def test_exact_witness_not_just_contact_count(self):
        c2.cut_check(self.rec,self.site.events,3194256)
        new=list(self.rec["contacts"])
        a,b,k,(p,q)=new[0]
        tiny=((p[0]*2+1,2*p[1],2*p[2],2*p[3]),q)
        new[0]=a,b,k,tiny
        with self.assertRaisesRegex(ValueError,"exact contact stencils"):
            c2.cut_check({**self.rec,"contacts":new},self.site.events,3194256)
        with self.assertRaisesRegex(ValueError,"antecedent candidate partition"):
            c2.cut_check({**self.rec,"alteredChecked":1},self.site.events,3194256)

    def test_actual_containment_with_no_triangle_contact(self):
        for pos in (self.m.exact,self.m.rounded):
            body=c2.c.shell(c2.j.STEM,None,self.m.tri.items(),pos)
            for mode in ("sweep","bvh"):
                c2.contains_control(self.d,body,mode)
