"""Fresh dual-mode original, parent, isolated P0 and four-graft classification."""
import sys
from fractions import Fraction as Q
from hashlib import sha256
from itertools import combinations

from . import serial_p0 as s
from . import serial_contact_p2 as oldchecker
from .serial_p0 import j, pc, c, p0, s2, B, need, serialize


def pre_bin(r,events,pairs):
    stable={k:v for k,v in r.items() if k not in {"universe","culled","alteredUniverse"}}
    need(r["universe"]==pairs and r["candidates"]==252 and r["culled"]==pairs-252 and
         r["alteredChecked"]==0 and r["alteredUniverse"]==(289*312 if pairs==3297216 else 0) and
         r["segment"]==42 and not r.get("point") and
         sha256(serialize(stable).encode()).hexdigest()==s.CONTACT,"P0 candidate signatures")
    hits={(f,g):frozenset(map(c.point,e)) for f,g,k,e in r["contacts"] if k=="segment"}
    expected={e.sectors[1].faces:frozenset((e.pt,events[(i+1)%42].pt))
              for i,e in enumerate(events)}
    need(len(hits)==42 and hits==expected,"P0 ordered physical provenance")


def bodies(parts):
    # Use disjoint original / generated namespaces even for the zero site.
    def identity(v):
        if type(v) is int:
            return 0,v,0
        a,i=v[1:].split(":")
        return 1,int(a),int(i)
    for x in parts:
        need(sum(j.g1.vol6(x.points,f.ids) for f in x.faces)>0,"nonpositive component")
    checks=[]
    for a,b in combinations(parts,2):
        if a.name==b.parent or b.name==a.parent or not c.intersects(a.box,b.box):
            continue
        for x,y in ((a,b),(b,a)):
            ids=sorted(x.points,key=identity)
            probe=[ids[0],ids[len(ids)//2],ids[-1]]
            view=c.view(y)
            need(all(j.g1.side(view,view.tri,x.points[v])==0 for v in probe),
                 ("containment",x.name,y.name))
            checks.append((x.name,y.name,probe))
    return checks


def terminal_identity(parts,records):
    for name in ("wyxlsqc","jvfkscr","bdvlksa"):
        a,b=next(s0 for s0 in parts if s0.name==name),next(
            s0 for s0 in parts if s0.name==name+":petiolule4")
        need(613 in a.points and 922 in b.points and a.points[613]==b.points[922],
             "terminal alias identity")
        pts=[(f,h,p) for f,h,k,p in records[a.name,b.name]["contacts"] if k=="point"]
        need(len(pts)==118 and all(tuple(map(c.point,p))==(a.points[613],)
                                  for _,_,p in pts),"terminal incidence drift")
        f,h=next((f,h) for f,h,_ in pts if f==1201 and h==1804)
        aa,bb=next(q for q in a.faces if q.f==f),next(q for q in b.faces if q.f==h)
        need(613 in aa.ids and 922 in bb.ids,"terminal shape")
        alters=list(c.view(a).pos[613])
        alters[2]+=Q(1,10**50)
        fake=c.face(f,aa.ids,tuple(tuple(alters) if v==613 else a.points[v] for v in aa.ids))
        real=c.classify(aa,bb,False)
        try:
            mutant=c.classify(fake,bb,False)
        except ValueError as exc:
            need("nontransverse" in str(exc) or "coplanar" in str(exc),"unrelated terminal rejection")
        else:
            need(real!=mutant,"ignored sub-ULP terminal shift")


def p4_pin(record):
    need(record["candidates"]==213 and record["candidatesSHA256"]==
         "9d77fdebc43c98ca4243759770c4659c8725847dc443e698490f34ff58b7f463"
         and record["segment"]==38 and not record.get("point") and record["alteredChecked"]==0 and
         {(a,b) for a,b,k,p in record["contacts"] if b==10978}=={(6069,10978),(6066,10978)},
         "P4 HOLD signature")


def zero_nested(d,body,mode):
    p=d.pos[4982]
    r=B>>19
    verts=[p]+[tuple(q+(r if i==k else 0) for k,q in enumerate(p)) for i in range(3)]
    t=((0,2,1),(0,1,3),(0,3,2),(1,2,3))
    nested=c.shell("P0 control",None,enumerate(t),verts)
    enum=c.sweep if mode=="sweep" else c.by_bvh
    need(all(c.classify(a,b,False)==("apart",()) for a,b in enum(body,nested)),"invalid nested probe")
    try:
        c.clear(body,nested)
    except ValueError as exc:
        need(exc.args==(("containment",nested.name,body.name),),"unrelated nesting rejection")
    else:
        raise ValueError("accepted P0 nesting")


def replay(mode,local_pin):
    need(mode in ("sweep","bvh"),"broad phase")
    d,prior,old,z=s.prepare()
    m=s.restage(d,old,z)
    local=s.receipt(d,prior,old,z,m)
    need(j.digest(local)==local_pin,"unapproved exact local candidate")
    initial=c.inventory(d)
    base,bt=c.ledger(initial,mode)
    original=pc.report(base,bt)
    ab=(j.STEM,j.STEM)
    p0key=(j.STEM,s.CHILD)
    p4key=(j.STEM,pc.child("P4"))
    pre_bin(base[p0key],z.events,3010176)
    p4_pin(base[p4key])
    parent3,p0alone,joint={},{},{}
    for k,cast in enumerate(("exact","binary32")):
        print(mode,cast,file=sys.stderr,flush=True)
        suffix=("exact","rounded")[k]
        pp,ip,pos=(getattr(t,suffix) for t in (old,z.mesh,m))
        parent=pc.assembled(initial,old,pp,("P1","P5","P2"))
        rest=pc.assembled(initial,z.mesh,ip,("P0",))
        parts=pc.assembled(initial,m,pos,("P1","P5","P2","P0"))
        need(len(parts)==36 and sum(len(q.faces) for q in parts)==75078,"four-graft inventory")
        ar,at=c.ledger(parent,mode)
        pre_bin(ar[p0key],z.events,3297216)
        pc.unchanged(p0key,base[p0key],ar[p0key])
        parent3[cast]=dict(**pc.report(ar,at),containment=pc.body_checks(parent))
        ir,it=c.ledger(rest,mode)
        pc.compare(base,ir,s.CHILD)
        p0alone[cast]=pc.report(ir,it)
        records,totals=c.ledger(parts,mode)
        pc.compare(ar,records,s.CHILD)
        for key,r in records.items():
            if key!=ab:pc.unchanged(key,ir[key],r)
        p4_pin(records[p4key])
        terminal_identity(parts,records)
        zero_nested(d,parts[0],mode)
        oldchecker.contains_control(d,parts[0],mode)
        pc.reject_corruptions(m,pos,local["penetrations"][k],mode)
        pc.reject_corruptions(m,pos,j.intrusions(m,pos),mode)
        pc.reject_corruptions(m,pos,{"P2:10342:1":s2.intrusion(d,m,pos)},mode)
        projections=[pc.self_map(group[0],mode,r[ab]["candidatesSHA256"])
                     for group,r in ((parent,ar),(rest,ir))]
        n=pc.project(projections,{f:i for i,f in enumerate(m.tri)},records[ab]["candidatesSHA256"])
        need(n==records[ab]["candidates"]==72498 and records[ab]["universe"]==59421351 and
             records[ab]["altered"]=={"edge":640,"vertex":2750,"apart":326},"four-graft self ledger")
        need(len(records)==666 and sum(x["cycle"] is not None for x in records.values())==35 and
             sum(x["relation"] in ("box","outside") for x in records.values())==595 and
             totals["candidates"]==736593 and totals["universe"]==2818315503 and
             totals["segment"]==1924 and totals["point"]==354 and
             totals["alteredChecked"]==3716 and totals["alteredUniverse"]==29726963,"partition counts")
        joint[cast]=dict(**pc.report(records,totals),containment=bodies(parts))
        print(mode,cast,totals,file=sys.stderr,flush=True)
    parent_rec=dict(geometry=p0.GEOMETRY,protected=p0.PROTECTED,local=s.PARENT_LOCAL,
                    parent=s2.PARENT_FULL,isolated=s2.ISOLATED,original=original,joint=parent3,
                    visual="HOLD")
    need(j.digest(parent_rec)==s.PARENT_FULL,"accepted parent whole contact pin")
    lone=dict(geometry=p0.GEOMETRY,protected=p0.PROTECTED,lowerP0Cut=42,
              original=original,output=p0alone)
    need(j.digest(lone)==s.ISOLATED,"corrected P0 original-base contact pin")
    return dict(geometry=p0.GEOMETRY,protected=p0.PROTECTED,parent=s.PARENT_FULL,
                isolated=s.ISOLATED,local=local_pin,original=original,joint=joint,visual="HOLD")


if __name__=="__main__":
    need(len(sys.argv)==3,"mode and local pin")
    print(serialize(replay(sys.argv[1],sys.argv[2])))
