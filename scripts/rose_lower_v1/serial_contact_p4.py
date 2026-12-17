"""Fresh post-P4 contact proof, with independent A and B baseline ledgers."""
from fractions import Fraction as Q
import sys

from . import serial_p4 as s
from . import serial_contact_p3 as fifth
from . import serial_contact_p0 as fourth
from . import serial_contact_p2 as third
from .serial_p4 import j, pc, c, p4, s3, s0, s2, B, need, serialize


def nested_control(b,body,mode):
    origin=b.pos[5614]
    r=B>>19
    pts=[origin]+[tuple(q+(r if i==k else 0) for k,q in enumerate(origin)) for i in range(3)]
    faces=((0,2,1),(0,1,3),(0,3,2),(1,2,3))
    t=c.shell("P4 throat control",None,enumerate(faces),pts)
    enum=c.sweep if mode=="sweep" else c.by_bvh
    need(all(c.classify(a,b,False)==("apart",()) for a,b in enum(body,t)),"invalid P4 nested shell")
    try:
        c.clear(body,t)
    except ValueError as exc:
        need(exc.args==(("containment",t.name,body.name),),"unrelated nested control")
    else:
        raise ValueError("missed P4 containment")


def throat_controls(b,m,pos):
    for row,f in ((4,10999),(5,11023)):
        t=s.g4.coordinates(pos,m.tri[f])
        hit=tuple(Q(sum(a),3) for a in zip(*t))
        need(s.g4.segment_triangle(b.pos[5614],hit,t)==0 and
             s.g4.throat(b,pos,m.tri,row=row)[1]==f,"P4 limiting face touch")


def pocket_control(b,m,pos):
    witnesses={}
    for orig,others in ((6115,{10966,10967,10965,10964,10963,10962,10961,10960}),
                        (10978,{6066,6069})):
        prev=c.face(orig,b.tri[orig],p4.xyz(b,orig))
        found=[]
        # Include all opposite-side fragments, with the known return parents first.
        candidates=[(f,g) for f,g in m.fragment.items() if type(f) is str and f.startswith("P4:")
                    and g in (p4.CHILD if orig==6115 else p4.SPINE)]
        for f,g in sorted(candidates,key=lambda x:x[1] not in others):
            t=m.tri[f]
            q=c.face(f,t,s.g4.coordinates(pos,t))
            if not c.intersects(prev.box,q.box):continue
            try:
                kind,end=c.classify(prev,q,True)
            except ValueError as exc:
                need("nontransverse" in str(exc) or "coplanar" in str(exc),"unexpected pocket negative")
                found.append((f,"tangent"))
            else:
                if end:found.append((f,kind))
        need(found,("old pocket restoration made no contact",orig))
        witnesses[orig]=found
    return witnesses


def verified(local_sha):
    a,b,prior,old,z=s.prepare()
    m=s.restage(a,b,old,z)
    local=s.receipt(a,b,prior,old,z,m)
    need(j.digest(local)==local_sha,"unverified P4 physical candidate")
    return a,b,prior,old,z,m,local


def replay(mode,local_sha,packet=None):
    need(mode in ("sweep","bvh"),"broad phase")
    a,b,prior,old,z,m,local=verified(local_sha) if packet is None else packet
    need(j.digest(local)==local_sha,"unverified P4 physical candidate")
    original=c.inventory(a)
    candidate=c.inventory(b)
    base,bt=c.ledger(original,mode)
    revised,rt=c.ledger(candidate,mode)
    pk=(j.STEM,s.CHILD)
    own=(j.STEM,j.STEM)
    s.pin_bin(base[pk],z,False,False)
    s.pin_bin(revised[pk],z,True,False)
    need(base.keys()==revised.keys() and bt==rt and
         {k for k in base if base[k]!=revised[k]}=={pk},"hold/resample changed unrelated A/B record")
    oldA=pc.report(base,bt)
    donorB=pc.report(revised,rt)
    childB=next(p for p in candidate if p.name==s.CHILD)
    accepted,alone,joint,candidate_cross,pocket_proof={},{},{},{},{}
    for k,cast in enumerate(("exact","binary32")):
        print(mode,cast,file=sys.stderr,flush=True)
        attr=("exact","rounded")[k]
        pp,ss,pos=[getattr(q,attr) for q in (old,z.mesh,m)]
        parent=pc.assembled(original,old,pp,("P1","P5","P2","P0","P3"))
        solo=pc.assembled(candidate,z.mesh,ss,("P4",))
        parts=pc.assembled(original,m,pos,("P1","P5","P2","P0","P3","P4"))
        need(len(parts)==34 and sum(len(t.faces) for t in parts)==75108,"sixth lower inventory")
        ar,at=c.ledger(parent,mode)
        s.pin_bin(ar[pk],z,False,True)
        pc.unchanged(pk,base[pk],ar[pk])
        accepted[cast]=dict(**pc.report(ar,at),containment=fourth.bodies(parent))
        swap=s.paired_bin(parent[0],childB,mode)
        s.pin_bin(swap,z,True,True)
        pc.unchanged(pk,revised[pk],swap)
        candidate_cross[cast]=swap
        localB={**ar,pk:swap}
        ir,it=c.ledger(solo,mode)
        pc.compare(revised,ir,s.CHILD)
        alone[cast]=pc.report(ir,it)
        records,totals=c.ledger(parts,mode)
        pc.compare(localB,records,s.CHILD)
        for ab,p in records.items():
            if ab!=own:pc.unchanged(ab,ir[ab],p)
        fourth.terminal_identity(parts,records)
        nested_control(b,parts[0],mode)
        fifth.nested_control(a,parts[0],mode)
        fourth.zero_nested(a,parts[0],mode)
        third.contains_control(a,parts[0],mode)
        throat_controls(b,m,pos)
        pockets=pocket_control(b,m,pos)
        pc.reject_corruptions(m,pos,local["penetrations"][k],mode)
        pc.reject_corruptions(m,pos,s3.intrusions(a,m,pos),mode)
        pc.reject_corruptions(m,pos,s0.p0_intrusions(a,m,pos),mode)
        pc.reject_corruptions(m,pos,{"P2:10342:1":s2.intrusion(a,m,pos)},mode)
        pc.reject_corruptions(m,pos,j.intrusions(m,pos),mode)
        maps=[pc.self_map(arr[0],mode,r[own]["candidatesSHA256"]) for arr,r in ((parent,ar),(solo,ir))]
        n=pc.project(maps,{f:i for i,f in enumerate(m.tri)},records[own]["candidatesSHA256"])
        need(n==records[own]["candidates"]==78090 and records[own]["universe"]==66764790 and
             records[own]["altered"]=={"edge":988,"vertex":4244,"apart":472},"cumulative exact self map")
        need(len(records)==595 and sum(x["cycle"] is not None for x in records.values())==33 and
             sum(x["relation"] in ("box","outside") for x in records.values())==528 and
             totals["universe"]==2820568278 and totals["candidates"]==736726 and
             totals["segment"]==1840 and totals["point"]==354 and
             totals["alteredUniverse"]==45853013 and totals["alteredChecked"]==5704 and
             totals["edge"]==112662 and totals["vertex"]==338870 and totals["apart"]==283000,
             "all-lower sixth totals")
        joint[cast]=dict(**pc.report(records,totals),containment=fourth.bodies(parts))
        pocket_proof[cast]=pockets
        print(mode,cast,totals,file=sys.stderr,flush=True)

    parent=dict(geometry=p4.ORIGINAL,protected=p4.PROTECTED,parent=s3.PARENT_FULL,
                isolated=s3.ISOLATED,local=s.PARENT_LOCAL,original=oldA,joint=accepted,visual=s3.VISUAL)
    need(j.digest(parent)==s.PARENT_FULL,"accepted five-site whole physical receipt")
    proof=dict(heldOriginal=p4.ORIGINAL,preflight=p4.PRE,geometry=p4.GEOMETRY,
               protected=p4.PROTECTED,lowerP4Cut=38,candidate=donorB,output=alone)
    need(j.digest(proof)==s.ISOLATED,"independent isolated B physical receipt")
    return dict(original=p4.ORIGINAL,candidate=p4.GEOMETRY,protected=p4.PROTECTED,
                heldA=oldA,separateDonorB=donorB,parentA=s.PARENT_FULL,parentBOnly=candidate_cross,
                isolated=s.ISOLATED,local=local_sha,joint=joint,pocketControls=pocket_proof,visual=s.VISUAL)
