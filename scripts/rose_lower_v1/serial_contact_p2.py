"""Fresh parent, isolated P2 and three-seam lower contact partitions."""
from fractions import Fraction as Q
import sys

from . import serial_p2 as s
from .serial_p2 import j, pc, c, p2, B, need, serialize


def record_map(proof):
    return {(a,b):r for a,b,r in proof["bins"]}


def contains_control(d,body,mode):
    """No contact between shells is not enough: tiny closed solid in the new throat."""
    origin=d.pos[5298]
    width=B>>19
    points=[origin]+[tuple(q+(width if i==k else 0) for k,q in enumerate(origin))
                     for i in range(3)]
    tri=((0,2,1),(0,1,3),(0,3,2),(1,2,3))
    nested=c.shell("P2 control",None,enumerate(tri),points)
    enum=c.sweep if mode=="sweep" else c.by_bvh
    need(all(c.classify(a,b,False)==("apart",()) for a,b in enum(body,nested)),
         "invalid containment control")
    try:
        c.clear(body,nested)
    except ValueError as exc:
        need(exc.args==(("containment",nested.name,body.name),), "unrelated nested rejection")
    else:
        raise ValueError("accepted containment")


def cut_check(record,events,universe):
    need(record["candidates"]==219 and record["candidatesSHA256"]==p2.CANDIDATES and
         record["universe"]==universe and record["alteredChecked"]==0 and
         record["segment"]==42 and record["cycle"][:2]==[42,0] and not record.get("point"),
         "P2 antecedent candidate partition")
    points={(a,b):frozenset(map(c.point,pts)) for a,b,kind,pts in record["contacts"] if kind=="segment"}
    claims={e.sectors[1].faces:frozenset((e.pt,events[(i+1)%42].pt)) for i,e in enumerate(events)}
    need(points==claims and len(points)==42,"P2 exact contact stencils")


def main(mode, local_pin):
    need(mode in ("sweep","bvh"),"mode")
    need(len(local_pin)==64 and all(x in "0123456789abcdef" for x in local_pin),"local pin")
    d,prior,old,p2site=s.prepare()
    m=s.restage(d,prior,old,p2site)
    local=s.receipt(d,prior,old,p2site,m)
    need(j.digest(local)==local_pin,"unverified local candidate")
    original=c.inventory(d)
    base,bt=c.ledger(original,mode)
    raw=pc.report(base,bt)
    cut_check(base[j.STEM,p2.CHILD_NAME],p2site.events,3010176)
    isolated,ancestor,joint={},{},{}
    for k,cast in enumerate(("exact","binary32")):
        print(mode,cast,file=sys.stderr,flush=True)
        suffix=("exact","rounded")[k]
        pp,sp,pos=(getattr(mesh,suffix) for mesh in (old,p2site.mesh,m))
        parent_parts=pc.assembled(original,old,pp,("P1","P5"))
        isolated_parts=pc.assembled(original,p2site.mesh,sp,("P2",))
        joint_parts=pc.assembled(original,m,pos,("P1","P5","P2"))
        need(len(joint_parts)==37 and sum(len(t.faces) for t in joint_parts)==75056,"joint supply")
        need(all(parent_parts[0].points[v]==d.pos[v] for v in range(1728,1872)),
             "pre-P2 guard")
        ar,at=c.ledger(parent_parts,mode)
        cut_check(ar[j.STEM,p2.CHILD_NAME],p2site.events,3194256)
        pc.unchanged((j.STEM,p2.CHILD_NAME),base[j.STEM,p2.CHILD_NAME],ar[j.STEM,p2.CHILD_NAME])
        ancestor[cast]=dict(**pc.report(ar,at),containment=pc.body_checks(parent_parts))
        ir,it=c.ledger(isolated_parts,mode)
        pc.compare(base,ir,p2.CHILD_NAME)
        isolated[cast]=pc.report(ir,it)
        pc.reject_corruptions(m,pos,{"P2:10342:1":local["controls"][k]},mode)
        contains_control(d,joint_parts[0],mode)
        probes=pc.body_checks(joint_parts)
        records,totals=c.ledger(joint_parts,mode)
        pc.compare(ar,records,p2.CHILD_NAME)
        # Check the converse cuts as well: the original low and high children
        # remain separate in the P2-only body, with their canonical physical contact.
        keep={ab:r for ab,r in ir.items()
              if pc.child("P1") not in ab and pc.child("P5") not in ab}
        need(keep.keys()==records.keys(),"isolated P2 projection keys")
        for ab,r in records.items():
            if ab!=(j.STEM,j.STEM):
                pc.unchanged(ab,keep[ab],r)
        ab=(j.STEM,j.STEM)
        separated=[pc.self_map(parts[0],mode,record[ab]["candidatesSHA256"])
                   for parts,record in ((parent_parts,ar),(isolated_parts,ir))]
        keep_count=pc.project(separated,{f:i for i,f in enumerate(m.tri)},records[ab]["candidatesSHA256"])
        need(keep_count==records[ab]["candidates"],"cumulative self partition")
        need(len(records)==703 and sum(r["cycle"] is not None for r in records.values())==36 and
             sum(r["relation"] in ("box","outside") for r in records.values())==630 and
             totals["universe"]==2816664040 and totals["candidates"]==736516 and
             totals["segment"]==1966 and totals["point"]==354 and
             totals["alteredChecked"]==2738,("cumulative contact totals",totals))
        joint[cast]=dict(**pc.report(records,totals),containment=probes)
        print(mode,cast,totals,file=sys.stderr,flush=True)

    baseline=dict(geometry=j.p1.GEOMETRY, protected=j.p1.PROTECTED, local=pc.LOCAL,
                  isolated=pc.ISOLATED, original=raw, joint=ancestor, visual="HOLD")
    need(j.digest(baseline)==s.PARENT_FULL,"parent whole replay")
    lone=dict(lowerP2Cut=42,geometry=j.p1.GEOMETRY,original=raw,output=isolated)
    need(j.digest(lone)==s.ISOLATED,"isolated P2 whole replay")
    return dict(geometry=j.p1.GEOMETRY,protected=j.p1.PROTECTED,local=local_pin,
                parent=s.PARENT_FULL,isolated=s.ISOLATED,original=raw,joint=joint,visual="HOLD")


if __name__=="__main__":
    need(len(sys.argv)==3,"mode and local SHA required")
    print(serialize(main(sys.argv[1],sys.argv[2])))
