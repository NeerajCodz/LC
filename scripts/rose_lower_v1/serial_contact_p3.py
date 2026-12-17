"""Exhaustive fifth-site sweep/BVH using pinned original and typed geometry."""
from fractions import Fraction as Q
import sys

from . import serial_p3 as s
from . import serial_contact_p0 as fourth
from . import serial_contact_p2 as third
from .serial_p3 import p3, s0, s2, j, c, pc, B, need, serialize

BIN = "0b17502bc4f630853b2e0cd8656c2a9614b9d9e509ddabf93e674f89d240caf5"
EXTERNAL = "9cf4e289ed58a68b68e2fba1e9b63455d0d03ed24317f864b869afb963ee03ca"
MASK = "c0ebf3edf95028c83b113eb2de6caf259ed5cf05a7345121234431338a9466a6"
P4 = "a602d6646ad886faf75ad59aaec67a5b59537d7ef5c6369d073c49a6a0fb324d"


def nested_control(d,body,mode):
    center=d.pos[5456]
    r=B>>19
    pos=[center]+[tuple(v+(r if i==k else 0) for k,v in enumerate(center)) for i in range(3)]
    t=((0,2,1),(0,1,3),(0,3,2),(1,2,3))
    n=c.shell("P3 nested negative",None,enumerate(t),pos)
    enum=c.sweep if mode=="sweep" else c.by_bvh
    need(all(c.classify(a,b,False)==("apart",()) for a,b in enum(body,n)),"nested wrong geometry")
    try:
        c.clear(body,n)
    except ValueError as exc:
        need(exc.args==(("containment",n.name,body.name),),"nested wrong rejection")
    else:
        raise ValueError("missed P3 nesting")


def limiting_face_controls(d,m,pos):
    for row,face in ((4,10687),(5,10711)):
        t=s.g3.coordinates(pos,m.tri[face])
        hit=tuple(Q(sum(v),3) for v in zip(*t))
        need(s.g3.segment_triangle(d.pos[5456],hit,t)==0 and
             s.g3.throat(d,pos,m.tri,row=row)[1]==face,"P3 limiting-face touch")


def replay(mode,local_sha):
    need(mode in ("sweep","bvh"),"broad phase")
    d,prior,old,z=s.prepare()
    m=s.restage(d,old,z)
    local=s.receipt(d,prior,old,z,m)
    need(j.digest(local)==local_sha,"P3 unverified local geometry")
    initial=c.inventory(d)
    base,bt=c.ledger(initial,mode)
    original=pc.report(base,bt)
    p3key=(j.STEM,s.CHILD)
    p4key=(j.STEM,s.P4)
    selfkey=(j.STEM,j.STEM)
    s.verify_bin(base[p3key],z.events,False)
    fourth.p4_pin(base[p4key])
    parent4,p3alone,joint={},{},{}
    for k,cast in enumerate(("exact","binary32")):
        print(mode,cast,file=sys.stderr,flush=True)
        attr=("exact","rounded")[k]
        pp,sp,pos=(getattr(t,attr) for t in (old,z.mesh,m))
        parent=pc.assembled(initial,old,pp,("P1","P5","P2","P0"))
        solo=pc.assembled(initial,z.mesh,sp,("P3",))
        parts=pc.assembled(initial,m,pos,("P1","P5","P2","P0","P3"))
        need(len(parts)==35 and sum(len(q.faces) for q in parts)==75106,"fifth inventory")
        ar,at=c.ledger(parent,mode)
        s.verify_bin(ar[p3key],z.events,True)
        pc.unchanged(p3key,base[p3key],ar[p3key])
        parent4[cast]=dict(**pc.report(ar,at),containment=fourth.bodies(parent))
        ir,it=c.ledger(solo,mode)
        pc.compare(base,ir,s.CHILD)
        p3alone[cast]=pc.report(ir,it)
        records,totals=c.ledger(parts,mode)
        pc.compare(ar,records,s.CHILD)
        for b,q in records.items():
            if b!=selfkey:pc.unchanged(b,ir[b],q)
        fourth.p4_pin(records[p4key])
        need(s.checksum(records[p4key])==P4,"P4 unchanged absolute bin")
        fourth.terminal_identity(parts,records)
        nested_control(d,parts[0],mode)
        fourth.zero_nested(d,parts[0],mode)
        third.contains_control(d,parts[0],mode)
        limiting_face_controls(d,m,pos)
        pc.reject_corruptions(m,pos,local["penetrations"][k],mode)
        pc.reject_corruptions(m,pos,s0.p0_intrusions(d,m,pos),mode)
        pc.reject_corruptions(m,pos,{"P2:10342:1":s2.intrusion(d,m,pos)},mode)
        pc.reject_corruptions(m,pos,j.intrusions(m,pos),mode)
        active=[pc.self_map(parts0[0],mode,r[selfkey]["candidatesSHA256"])
                for parts0,r in ((parent,ar),(solo,ir))]
        own=records[selfkey]
        n=pc.project(active,{f:i for i,f in enumerate(m.tri)},own["candidatesSHA256"])
        need(n==own["candidates"]==75068 and own["universe"]==63185661 and
             own["alteredUniverse"]==5656760 and own["candidatesSHA256"]==MASK and
             own["altered"]=={"edge":830,"vertex":3555,"apart":402},"P3 combined self mask")
        need(len(records)==630 and sum(q["cycle"] is not None for q in records.values())==34 and
             sum(q["relation"] in ("box","outside") for q in records.values())==561 and
             totals["candidates"]==736735 and totals["universe"]==2820418065 and
             totals["segment"]==1878 and totals["point"]==354 and
             totals["alteredChecked"]==4787 and totals["alteredUniverse"]==38546720,"fifth totals")
        body=pc.report(records,totals)
        need(s.checksum(body)==BIN and s.checksum(body["bins"][1:])==EXTERNAL,
             "absolute bins differ from immutable projection")
        joint[cast]=dict(**body,containment=fourth.bodies(parts))
        print(mode,cast,totals,file=sys.stderr,flush=True)
    parent_rec=dict(geometry=p3.GEOMETRY,protected=p3.PROTECTED,parent=s0.PARENT_FULL,
                    isolated=s0.ISOLATED,local=s.PARENT_LOCAL,original=original,
                    joint=parent4,visual="HOLD")
    need(j.digest(parent_rec)==s.PARENT_FULL,"independently accepted four-graft physical pin")
    lone=dict(geometry=p3.GEOMETRY,protected=p3.PROTECTED,lowerP3Cut=46,
              original=original,output=p3alone)
    need(j.digest(lone)==s.ISOLATED,"corrected isolated P3 physical pin")
    return dict(geometry=p3.GEOMETRY,protected=p3.PROTECTED,parent=s.PARENT_FULL,
                isolated=s.ISOLATED,local=local_sha,original=original,joint=joint,visual=s.VISUAL)
