"""Signed source/type, geometry and versioned W receipt controls."""
from fractions import Fraction as Q
import json
import sys
import unittest

from scripts.rose_lower_v1 import serial_w as s
from scripts.rose_lower_v1 import serial_contact_w as whole


class Alias(str): pass
class Number(int): pass


class WTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.a,cls.b,cls.d,cls.prior,cls.old,cls.w=s.prepare()
        cls.m=s.restage(cls.d,cls.old,cls.w)

    def deny(self,m,err):
        with self.assertRaisesRegex(ValueError,err):
            s.provenance(self.d,self.old,self.w,m)

    def test_actual_qualified_source_and_retirement(self):
        m=self.m
        self.assertEqual(m.dense[4826],s.S(5020))
        self.assertEqual(m.dense[5487],s.S(5361))
        self.assertEqual(m.dense[5780],s.W(38))
        self.assertEqual(m.dense[6354],s.E(5))
        self.assertEqual(m.exact[s.W(613)],self.d.pos[s.W(922)])
        self.assertNotIn(s.W(922),m.exact)
        self.assertNotEqual(m.exact[s.W(613)],m.exact[s.S(613)])
        for f in (s.S(2723),s.S(2772),s.W(1200)):
            self.deny(m._replace(tri={**m.tri,f:self.d.tri[f]}),"canonical face")
        self.assertEqual(m.tri[s.W(1223)],self.d.tri[s.W(1223)])

    def test_typed_ancestry_and_inverse_permutations(self):
        m=self.m
        for a,b in ((1338,1339),(5780,5781),(6354,6355),(6354,4826)):
            dense=list(m.dense)
            dense[a],dense[b]=dense[b],dense[a]
            inv=dict(s.s0.packing(dense))
            for p in (m.exact,m.rounded):
                slots=[p[v] for v in dense]
                self.assertTrue(all(tuple(slots[inv[v]] for v in t)==tuple(p[v] for v in t)
                                    for t in m.tri.values()))
            self.deny(m._replace(dense=tuple(dense)),"canonical slots")
        for v in ((Alias("vcavqwu"),0),("vcavqwu",False),("vcavqwu",Number(0))):
            self.deny(m._replace(exact={v if t==s.S(0) else t:q for t,q in m.exact.items()}),
                      "position ID")
        for v in (s.S(1272),s.S(1439),s.S(4272),s.S(4825),"P5:4"):
            a,b,c=m.exact[v]
            eps=Q(1,10**50) if type(v) is str else 1
            self.deny(m._replace(exact={**m.exact,v:(a+eps,b,c)}),"prior point")
        for q in (False,Number(0),0.,Q(0)):
            with self.assertRaisesRegex(ValueError,"canonical inverse"):
                s.s0.verify_packing(m.dense,((s.S(0),q),*s.s0.packing(m.dense)[1:]),m.dense)

    def test_actual_penetration_and_nested_object(self):
        for pos in (self.m.exact,self.m.rounded):
            guard=s.intrude(self.d,self.m,pos)
            shell=s.wc.shell(s.p.STEM,None,self.m.tri.items(),pos)
            blade=next(q for q in s.wc.inventory(self.d) if q.name=="gckplws")
            for mode in ("sweep","bvh"):
                whole.reject(self.m,pos,guard,mode)
                whole.nested(self.d,shell,blade,mode)

    def test_volume_and_new_throat(self):
        m=self.m
        r=s.validate(self.a,self.b,self.d,self.prior,self.old,self.w,m)
        self.assertEqual(r["sphere"],[6395,19179,12786])
        self.assertEqual([f for q,f in r["throats"]["exact"]],
                         [10063,11335,10375,9775,10687,10711,10999,11023,s.W(120)])
        t=s.codec.project({"checks":r})
        self.assertEqual(s.checksum(t["checks"]["volume6HexV1"]),s.HEX_PIN)
        self.assertEqual(s.codec.read(json.loads(s.serialize(t))),r["volume6"])
        for pos in (self.m.exact,self.m.rounded):
            target=tuple(pos[v] for v in m.tri[s.W(120)])
            point=tuple(Q(sum(q),3) for q in zip(*target))
            self.assertEqual(s.g.segment_triangle(self.d.pos[s.W(612)],point,target),0)


class Codec(unittest.TestCase):
    def test_old_bytes_and_ambient_limit(self):
        o={"checks":{"volume6":[Q(7,3),10**4299],"other":Q(1,7)}}
        self.assertIs(o,s.codec.project(o))
        self.assertEqual(s.serialize(o),s.serialize(s.codec.project(o)))
        self.assertEqual(sys.get_int_max_str_digits(),4300)
        with self.assertRaises(ValueError):s.serialize({"n":10**4300})
        for n in (10**4300,-(10**8192-1)):
            p={"checks":{"volume6":[n,0]}}
            self.assertEqual(s.codec.read(json.loads(s.serialize(s.codec.project(p)))),[n,0])
        self.assertEqual(sys.get_int_max_str_digits(),4300)

    def test_bad_wire_types_and_prefer_legacy(self):
        v=s.codec.project({"checks":{"volume6":[10**4300,0]}})
        for pair in (["-0","1"],["00","1"],["1","0"],["1","-1"],["2","4"],
                     ["A","1"],["0x1","1"],["f"*9000,"1"],[False,"1"]):
            with self.assertRaises(ValueError):
                s.codec.read({"checks":{"volume6HexV1":[v["checks"]["volume6HexV1"][0],pair]}})
        with self.assertRaises(ValueError):
            s.codec.read({"checks":{"volume6":[1,2],"volume6HexV1":[["1","1"],["2","1"]]}})
        with self.assertRaises(ValueError):
            s.codec.read({"checks":{"volume6HexV1":[["1","1"],["2","1"]]}})
        with self.assertRaises(ValueError):s.codec.project({"checks":{"volume6":[10**8192,0]}})
