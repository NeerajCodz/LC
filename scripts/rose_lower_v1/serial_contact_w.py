"""Whole physical W replay from the approved six-site original geometry."""
from fractions import Fraction as Q
from itertools import combinations
import sys

from . import serial_w as s
from .serial_w import p, g, wc, j, pc, c, S, W, E, four, s3, s2, s0, B, need, sub, serialize, checksum

PARENT_BINS="7e2dd988a2631e62cefbd9efed2f1d6ad5076d367676b815e6fcdb7024c81acb"
PROJECTION="d0f2af4cc9ed04cb8000f51e9416d85ce47de8ae7123a35d442f9d07ab32960b"
ELIDED=("P1","P5","P2","P0","P3","P4")
ROOT=(p.STEM,p.STEM)
OLD_W=(p.STEM,p.RACHIS)


def body_inventory(original,m,pos,join):
    out=[]
    for t in original:
        if t.name in tuple(pc.child(s0) for s0 in ELIDED):continue
        if t.name==p.STEM:
            out.append(wc.shell(t.name,t.parent,m.tri.items(),pos))
        elif join and t.name==p.RACHIS:
            continue
        elif join and t.name.startswith(p.RACHIS+":petiolule"):
            out.append(t._replace(parent=p.STEM))
        else:
            out.append(t)
    return out


def dephysical(rec):
    return ([(a[1],b[1],k,x) for a,b,k,x in rec["contacts"]],
            [rec["cycle"][0],rec["cycle"][1],
             [rec["cycle"][2][0][1],rec["cycle"][2][1][1],rec["cycle"][2][2]]] if rec["cycle"] else None)


def physical(parent,records):
    """Hash normalized physical pairs in original inventory order, not fused order."""
    projected=[]
    for (a,b),prev in parent.items():
        if (a,b)==OLD_W or not prev["cycle"]:
            continue
        new=(p.STEM if a==p.RACHIS else a,b)
        now=records[new]
        need(now["physical"]==[[a,b,prev["candidatesSHA256"]]],("owner projection",a,b))
        contacts,cycle=dephysical(now)
        need(contacts==prev["contacts"] and cycle==prev["cycle"],("original physical witness",a,b))
        projected.append([a,b,prev["candidatesSHA256"],contacts,cycle])
    need(len(projected)==32 and checksum(projected)==PROJECTION,"ordered original surviving crossing projection")
    return projected


def compare_external(parent,records):
    count=0
    for (a,b),now in records.items():
        if (a,b)==ROOT:
            continue
        before=[(a,b,parent[a,b])]
        if a==p.STEM:
            ab=(p.RACHIS,b) if (p.RACHIS,b) in parent else (b,p.RACHIS)
            before.append((*ab,parent[ab]))
        rows=sorted([x,y,r["candidatesSHA256"]] for x,y,r in before if x!=y and r["candidates"])
        need(rows==now["physical"] and not now["alteredChecked"],
             ("component labels and external candidates",a,b))
        if a!=p.STEM:
            # Differences are only typed owner identity and added physical provenance.
            old=before[0][2]
            for k in ("candidates","universe","culled","alteredUniverse","alteredChecked","relation",
                      "unaffected","altered"):
                need(now[k]==old[k],("off-body bin changed",a,b,k))
        if not now["cycle"]:
            need(not now["contacts"] and now["relation"] in ("box","outside","indexed_only"),
                 "false contact projection")
        count+=1
    need(count==560,"external bin coverage")
    return physical(parent,records)


def self_projection(legacy,maps,mesh,mode,record):
    order={f:i for i,f in enumerate(mesh.tri)}
    joint={}
    for src,fn in ((legacy,s.lift),(maps,lambda v:v)):
        for (f,h),kind in src.items():
            f,h=fn(f),fn(h)
            if f not in order or h not in order:continue
            key=(f,h) if order[f]<order[h] else (h,f)
            need(joint.setdefault(key,kind)==kind,"conflicting self identity")
    values=[(f,h,k) for (f,h),k in joint.items()]
    values.sort(key=lambda row:(wc.face_order(row[0]),wc.face_order(row[1])))
    need(len(values)==record["candidates"]==86805 and checksum(values)==record["candidatesSHA256"],
         ("W cumulative self projection",mode))


def self_map(f,mode):
    enum=wc.sweep if mode=="sweep" else wc.by_bvh
    out={}
    for a,b in enum(f,f):
        k,pts=wc.classify(a,b,True)
        key=a.f,b.f
        need(not pts and key not in out,"isolated W self map")
        out[key]=k
    return out


def rank(v):
    # Unlike isolated W's rank, this remains injective across all source owners and P-site/W labels.
    return (0,v[0],v[1]) if p.original(v) else (1,v,0)


def containment(parts):
    checks=[]
    for s0 in parts:
        need(sum(g.vol6(s0.points,f.ids) for f in s0.faces)>0,"nonoutward shell")
    for a,b in combinations(parts,2):
        if a.name==b.parent or b.name==a.parent or not wc.intersects(a.box,b.box):continue
        for x,y in ((a,b),(b,a)):
            ids=sorted(x.points,key=rank)
            samples=[ids[0],ids[len(ids)//2],ids[-1]]
            right=wc.view(y)
            need(all(g.side(right,right.tri,x.points[v])==0 for v in samples),
                 ("W independent containment",x.name,y.name))
            checks.append((x.name,y.name,samples))
    need(len(checks)==22,"bidirectional outside sample count")
    return checks


def terminal(parts,records):
    for owner in (p.RACHIS,"jvfkscr","bdvlksa"):
        root=p.STEM if owner==p.RACHIS else owner
        left=next(t for t in parts if t.name==root)
        right=next(t for t in parts if t.name==owner+":petiolule4")
        a0,b0=(owner,613),(owner,922)
        need(left.points[a0]==right.points[b0] and a0!=b0,"terminal owner distinction")
        pts=[(f,h,ends) for f,h,k,ends in records[root,right.name]["contacts"] if k=="point"]
        need(len(pts)==118 and all(tuple(map(wc.point,x))==(left.points[a0],) for _,_,x in pts),
             "terminal point count")
        f,h=next((f,h) for f,h,_ in pts if f==(owner,1201) and h==(owner,1804))
        ff,hh=next(t for t in left.faces if t.f==f),next(t for t in right.faces if t.f==h)
        guard=left.points[a0]
        shifted=guard[0],guard[1],guard[2]+Q(1,10**50)
        mutant=wc.face(f,ff.ids,tuple(shifted if v==a0 else left.points[v] for v in ff.ids))
        actual=wc.classify(ff,hh,False)
        try:
            wrong=wc.classify(mutant,hh,False)
        except ValueError as exc:
            need("nontransverse" in str(exc) or "coplanar" in str(exc),"terminal wrong rejection")
        else:
            need(wrong!=actual,"terminal sub-ULP missed")


def nested(d,body,blade,mode):
    center=d.pos[W(612)]
    source=next(iter(blade.points.values()))
    hidden={v:g.at(center,sub(q,source),Q(1,1024)) for v,q in blade.points.items()}
    cage=wc.shell("W nested control",None,((f.f,f.ids) for f in blade.faces),hidden)
    enum=wc.sweep if mode=="sweep" else wc.by_bvh
    need(all(wc.classify(a,b,False)==("apart",()) for a,b in enum(body,cage)),"not a contained-only control")
    for a,b in ((body,cage),(cage,body)):
        try:
            wc.clear(a,b)
        except ValueError as exc:
            need(exc.args==(("containment",cage.name,body.name),),"wrong containment rejection")
        else:
            raise ValueError("missed nested object")


def reject(m,pos,controls,mode):
    for src,(v,q,target,ends) in controls.items():
        bad=wc.shell(p.STEM,None,m.tri.items(),{**pos,v:q})
        try:
            wc.ledger([bad],mode)
        except ValueError as exc:
            e=exc.args[0]
            need(type(e) is tuple and e[0] in ("surprise contact","excess vertex contact",
                                                 "nontransverse segment","nonindexed coplanar contact") and
                 any(type(f) is str and f in m.tri and v in m.tri[f] for f in e[1:]),
                 ("unrelated causal rejection",src))
        else:
            raise ValueError(("accepted true intrusion",src,target,ends))


def before_write(local_pin):
    packet,wire=s.local_packet()
    need(j.digest(wire)==local_pin,"expected canonical W HexV1 receipt")
    return packet


def replay(mode,pin,packet):
    a,b,d,prior,old,w,m=packet
    legacy=c.inventory(a)
    typed=wc.inventory(d)
    ob,ot=wc.ledger(typed,mode)
    isolated={}
    joint={}
    for label,attr in (("exact","exact"),("binary32","rounded")):
        prior_pos,solo_pos,pos=[getattr(mesh,attr) for mesh in (old,w.mesh,m)]
        pre=pc.assembled(legacy,old,prior_pos,ELIDED)
        parents,totals=c.ledger(pre,mode)
        need(checksum(pc.report(parents,totals))==PARENT_BINS,"five-plus-P4 accepted physical census")
        original=wc.inventory(d,w.mesh,solo_pos)
        ir,it=wc.ledger(original,mode)
        wc.compare(ob,ir)
        isolated[label]=pc.report(ir,it)
        new=body_inventory(typed,m,pos,True)
        need(len(new)==33 and sum(len(z.faces) for z in new)==75114 and
             all(t.parent==p.STEM for t in new if t.name.startswith(p.RACHIS+":petiolule")),
             "W inventory and physical parent map")
        records,totals=wc.ledger(new,mode)
        proj=compare_external(parents,records)
        self_projection(pc.self_map(pre[0],mode,parents[ROOT]["candidatesSHA256"]),
                        self_map(original[0],mode),m,mode,records[ROOT])
        own=records[ROOT]
        need(own["universe"]==81734505 and own["altered"]=={"vertex":5065,"edge":1178,"apart":613},
             "W self counts")
        need((totals["universe"],totals["candidates"],totals["edge"],totals["vertex"],totals["apart"],
              totals["segment"],totals["point"],totals["alteredUniverse"],totals["alteredChecked"])
             ==(2821018941,736813,112671,339099,282895,1794,354,54640788,6856) and
             len(records)==561 and sum(r["relation"]=="outside" for r in records.values())==11
             and sum(r["cycle"] is not None for r in records.values())==32,"W new physical counts")
        q=next(t for t in new if t.name=="gckplws")
        need(parents[p.STEM,q.name]["relation"]==parents[p.RACHIS,q.name]["relation"]=="box"
             and records[p.STEM,q.name]["relation"]=="outside" and not records[p.STEM,q.name]["candidates"],
             "new W box trap")
        probes=containment(new)
        terminal(new,records)
        nested(d,new[0],q,mode)
        reject(m,pos,s.intrude(d,m,pos),mode)
        # Prior physical controls are generated against the whole union with
        # only S originals projected to ints; the result is replayed typed.
        milk=s.mapmesh(m,s.back)
        pp=getattr(milk,attr)
        controls=j.intrusions(milk,pp)|s0.p0_intrusions(a,milk,pp)|s3.intrusions(a,milk,pp)|four.intrusions(b,milk,pp)
        controls["P2:10342:1"]=s2.intrusion(a,milk,pp)
        controls={f:(s.lift(v) if type(v) in (int,str) else v,q,s.lift(t) if type(t) in (int,str) else t,ends)
                  for f,(v,q,t,ends) in controls.items()}
        reject(m,pos,controls,mode)
        joint[label]=dict(**pc.report(records,totals),containment=probes,orderedCrossings=proj)
        print(mode,label,totals,file=sys.stderr,flush=True)
    iso=dict(geometry=p.GEOMETRY,protected=p.PROTECTED,rootCut=46,biological=[t[:3] for t in d.owners],
             original=pc.report(ob,ot),output=isolated)
    need(j.digest(iso)==s.ISO_FULL,"isolated W physical seal")
    return dict(geometry=p.GEOMETRY,protected=p.PROTECTED,parent=s.OLD_FULL,local=pin,
                isolated=s.ISO_FULL,visual=s.VISUAL,joint=joint)


def full_report(mode, expected_local_sha):
    need(mode in ("sweep","bvh"),"mode")
    return replay(mode,expected_local_sha,before_write(expected_local_sha))
