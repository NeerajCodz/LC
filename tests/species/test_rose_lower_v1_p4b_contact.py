"""A/B negative replay, true pocket restoration and both P4 throat controls."""
import unittest
from scripts.rose_lower_v1 import serial_contact_p4 as e
from scripts.rose_lower_v1.serial_contact_p4 import c, j, s


class Proof(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.a,cls.b,cls.prior,cls.old,cls.site=s.prepare()
        cls.m=s.restage(cls.a,cls.b,cls.old,cls.site)

    def test_same_candidate_labels_do_not_prove_same_physical_view(self):
        q=c.shell(j.STEM,None,self.old.tri.items(),self.old.rounded)
        original=c.shell(s.CHILD,j.STEM,((i,self.a.tri[i]) for i in s.F),self.a.pos)
        changed=c.shell(s.CHILD,j.STEM,((i,self.b.tri[i]) for i in s.F),self.b.pos)
        aa=s.paired_bin(q,original,"sweep")
        bb=s.paired_bin(q,changed,"bvh")
        self.assertEqual(aa["candidatesSHA256"],bb["candidatesSHA256"])
        self.assertNotEqual(aa["contacts"],bb["contacts"])
        self.assertEqual({(f,g) for f,g,k,h in aa["contacts"]},{(f,g) for f,g,k,h in bb["contacts"]})
        self.assertEqual(len({(f,g):h for f,g,_,h in aa["contacts"]}.items()-
                             {(f,g):h for f,g,_,h in bb["contacts"]}.items()),5)
        s.pin_bin(aa,self.site,False,True)
        s.pin_bin(bb,self.site,True,True)
        for r,revised in ((aa,True),(bb,False)):
            with self.assertRaisesRegex(ValueError,"wrong physical"):
                s.pin_bin(r,self.site,revised,True)

    def test_actual_pockets_contact_throat_witnesses_containment(self):
        for pos in (self.m.exact,self.m.rounded):
            self.assertEqual(set(e.pocket_control(self.b,self.m,pos)),{6115,10978})
            e.throat_controls(self.b,self.m,pos)
            body=c.shell(j.STEM,None,self.m.tri.items(),pos)
            for mode in ("sweep","bvh"):
                e.nested_control(self.b,body,mode)

    def test_old_cap_patch_cannot_be_reintroduced(self):
        self.assertEqual(self.m.tri[11185],self.a.tri[11185])
        with self.assertRaisesRegex(ValueError,"P4 face set"):
            s.provenance(self.a,self.b,self.old,self.site,
                         self.m._replace(tri={**self.m.tri,11184:self.a.tri[11184]}))
