"""Fifth Rose prickle trim, original stable IDs, no visual change."""
from fractions import Fraction as Q
from hashlib import sha256
import struct

from . import graft_p3 as g3
from . import lower_p3 as p3
from . import serial_p0 as s0
from .serial_p0 import j, pc, c, s2, B, need, norm, rotations, dot, sub, serialize
from ._source_lock import check_sources

PARENT = "e8e85832f1586980857d2b10a0fa22a0c9f74354"
PARENT_LOCAL = "bea59aa0dbdd1529be56d44131134b989153f4a0ba9a506d53981d1d3b9f164f"
PARENT_FULL = "f8d1240a239343285a2643eb5800234df57c3bc1ef0737823a12cce4238b74a0"
SOURCE = "f13287afc787367f642e8814145f2d6c5ac7f7f1"
CUT = "7db60229c26d8fe73180fca2f378f1bbbdf6742361aa11e7e35e5f8b2e13e002"
GRAFT = "ddb460f84326f520c845066ceec85026b42e9ef3e4996d46fd2ddd62b8e384a8"
ISOLATED = "9633b031bb1035d9960a2758d2b8896dbfff9e542186f0c9ba9535882eb8f9a3"
PRED_CONTACT = "385854580a46130869f293798a70a8b8f4dfc89a7a1375b1320778f76ad85277"
CONTACT = "c8a708d4843b86f0d2da2483620345ba0d43a5554451cc84a4ef5e99ea716d24"
CHILD = "vcavqwu:prickle3"
P4 = "vcavqwu:prickle4"
HOLES = (2657,2658,2659,2681,2682,2683)
V,F,GUARD = range(5300,5458),range(10584,10896),range(2592,2760)
FACE_ORDER = "1f131be1ca029a83c219d7ae3f67ac57129afe181339b082c712eb7c2de2fabf"
VISUAL = {"P3":"HOLD","P5":"HOLD"}
SPECIAL = {
    5365:((2706,"P3:0","P3:1"),(2707,"P3:4","P3:5")),
    5412:(("P3:3","P3:4",2707),("P3:3",2707,2731),("P3:2","P3:3",2731),
          ("P3:1","P3:2",2731),(2706,"P3:1",2731)),
    10632:((5337,"P3:2","P3:1"),(5337,"P3:1","P3:0"),
           (5337,"P3:0","P3:45"),(5337,"P3:45","P3:44")),
}


def checksum(data):
    return sha256(serialize(data).encode()).hexdigest()


def pin(d,s):
    p3.verify_cut(d,s.events)
    g3.check_mesh_labels(s.mesh)
    m=s.mesh
    keys=dict(blob=p3.BLOB,scale=B,protected=p3.lock(d),candidates=p3.CANDIDATES,keys=[0,.5,1])
    cut=dict(**keys,input=p3.GEOMETRY,rims=p3.RIMS,events=s.events)
    claim=dict(**keys,geometry=p3.GEOMETRY,precision=g3.precision(d,s.events),delta=g3.DELTA,
               cut=s.events,signedRims=p3.RIMS,retained=g3.RETAINED,
               retiredFaces=sorted(p3.BURIED),retiredPoints=sorted(p3.RETIRED),
               emitted=[[e.pid,m.rounded[e.pid]] for e in s.events],
               slots=m.dense,inverse=s0.packing(m.dense),
               fragment=[[f,m.fragment[f],m.tri[f]] for f in m.fragment],
               internal=sorted(m.interior.items()),checks=s.checks,throat2=s.throats)
    need(j.digest(cut)==CUT and j.digest(claim)==GRAFT,"isolated P3 byte receipts")


def prepare():
    check_sources("p3")
    d,past,base,fourth=s0.prepare()
    old=s0.restage(d,base,fourth)
    need(j.digest(s0.receipt(d,past,base,fourth,old))==PARENT_LOCAL,"approved parent local")
    need(checksum(old.dense)=="88f9144d682724e411e0c0c0c0c0fe62463c6b4f6257642a729e314b13cdbada"
         and checksum(s0.packing(old.dense))=="fc9f6d330c7fe2a2243ff443636b8d75a84dd918f8ef78ee2c7c4f16d9a2a700",
         "four-graft allocation pin")
    cut=p3.cut(d)
    m=g3.graft(d,cut)
    checked=g3.audit(d,cut,m)
    throats={str(k):[g3.throat(d,pos,m.tri,row=k) for pos in (m.exact,m.rounded)] for k in (4,5)}
    site=j.Site("P3",p3,g3,cut,m,checked,throats)
    pin(d,site)
    return d,(*past,fourth),old,site


def verify_bin(record,events,ancestor):
    base={k:v for k,v in record.items() if k not in {"universe","culled","alteredUniverse"}}
    need(checksum(base)==CONTACT and record["candidates"]==256 and record["segment"]==46 and
         record["alteredChecked"]==0 and record.get("point",0)==0,"P3 reduced bin")
    if ancestor:
        need(record["universe"]==3401424 and record["culled"]==3401168 and
             record["alteredUniverse"]==123864 and checksum(record)==PRED_CONTACT,"P3 absolute ancestor")
    hits={(f,g):frozenset(map(c.point,x)) for f,g,k,x in record["contacts"] if k=="segment"}
    edges={e.sectors[1].faces:frozenset((e.pt,events[(i+1)%46].pt)) for i,e in enumerate(events)}
    need(len(hits)==46 and hits==edges,"P3 ordered physical arcs")


def preflight(d,old,s):
    pin(d,s)
    need(len(old.tri)==10902 and all(old.tri[f]==d.tri[f] for f in p3.SPINE) and
         all(old.exact[v]==old.rounded[v]==d.pos[v] for v in GUARD),"stale P3 faces")
    support={v for f in p3.SPINE|p3.CHILD for v in d.tri[f]}
    need(support==p3.RETIRED|set(p3.RIMS[0])|set(p3.RIMS[1]) and len(support)==60 and
         p3.SPINE<=set(range(5232,5424)) and p3.CHILD<=set(F),"P3 guarded support")
    need(set(V).isdisjoint(old.exact) and set(F).isdisjoint(old.tri),"P3 ancestry aliases")
    for other in (j.p1,j.p5,s2.p2,s0.p0):
        fs=other.SPINE|other.CHILD
        need(fs.isdisjoint(p3.SPINE|p3.CHILD) and support.isdisjoint(v for f in fs for v in d.tri[f]),
             "prior reservation altered")
    pts=[d.pos[v] for v in support]+[pos[e.pid] for e in s.events for pos in (s.mesh.exact,s.mesh.rounded)]
    need(all(p3.within(v) for v in pts),"P3 exact/F32 slab")
    old_parts=c.inventory(d)
    extent=c.bounds(pts)
    for t in old_parts:
        if t.name not in (j.STEM,CHILD):
            need(not c.intersects(extent,t.box),"P3 support brush")
    child=c.shell(CHILD,j.STEM,((f,d.tri[f]) for f in F),d.pos)
    for pos in (old.exact,old.rounded):
        b=c.shell(j.STEM,None,old.tri.items(),pos)
        # This really rebuilds and classifies the actual prior body's P3 bin,
        # including signed intersection witnesses, not merely frame boxes.
        for kind in ("sweep","bvh"):
            by_bin,_=c.ledger([b,child],kind)
            verify_bin(by_bin[j.STEM,CHILD],s.events,True)


def layout(old,s):
    a=list(old.dense)
    for i,v in enumerate(HOLES):
        need(type(a[v]) is int and a[v]==v,"original slot ancestry")
        a[v]=f"P3:{i}"
    child=tuple(v for v in V if v not in p3.RETIRED)
    need(len(child)==130 and tuple(e.pid for e in s.events)==p3.SEAM_LABELS,
         "P3 append identities")
    return (*a,*child,*p3.SEAM_LABELS[6:])


def restage(d,old,s):
    preflight(d,old,s)
    o=s.mesh
    exact={v:q for v,q in old.exact.items() if v not in p3.RETIRED}
    exact.update((v,d.pos[v]) for v in V if v not in p3.RETIRED)
    rounded={v:old.rounded.get(v,q) for v,q in exact.items()}
    for e in s.events:
        need(e.pid not in exact and type(e.pid) is str,"P3 generated identity")
        exact[e.pid]=e.pt
        rounded[e.pid]=tuple(map(g3.round32,e.pt))
    tri={f:t for f,t in old.tri.items() if f not in p3.SPINE}
    tri.update((f,d.tri[f]) for f in F if f not in p3.CHILD)
    tri.update((f,o.tri[f]) for f in o.fragment)
    return j.g1.Mesh(exact,rounded,tri,layout(old,s),old.fragment|o.fragment,old.interior|o.interior)


def provenance(d,old,s,m):
    s0.g0.audit_id_types(m)
    dense,inverse=m.dense,s0.packing(m.dense)
    s0.verify_packing(dense,inverse,layout(old,s))
    idx=dict(inverse)
    need(checksum(dense)=="10a2d7da64d06e08b95f5a33eb28533175df4a8787a4f65a99f3141c052794a2"
         and checksum(inverse)=="3c671b3b9b40d69cbbd65870adba908f67b3a6baa33fdd3ecd7a17b8605c5075",
         "fifth-site dense/inverse")
    keep=old.exact.keys()-p3.RETIRED
    child=set(V)-p3.RETIRED
    live=keep|child|set(p3.SEAM_LABELS)
    need(len(idx)==len(dense)==5623 and idx.keys()==m.exact.keys()==m.rounded.keys()==live,
         "P3 active vertices")
    need(all(dense[i]==v and m.exact[v]==old.exact[v] and m.rounded[v]==old.rounded[v]
             for i,v in enumerate(old.dense) if v in keep),"untouched point")
    need(all(m.exact[v]==m.rounded[v]==d.pos[v] for v in child),"untouched child point")
    need(all(m.exact[e.pid]==e.pt and m.rounded[e.pid]==tuple(map(g3.round32,e.pt))
             for e in s.events),"changed exact/F32 P3 event")
    need(checksum([[v,m.rounded[v]] for v in dense if type(v) is str])
         =="90497e491645b230d5af34db3a968ce7e52326b43726c51b428d29c3fd1bd90a" and
         all(type(m.dense[idx[e.pid]]) is str for e in s.events),"200 emitted identity rows")
    orig=old.tri.keys()-p3.SPINE
    child=set(F)-p3.CHILD
    o=s.mesh
    need(m.tri.keys()==orig|child|o.fragment.keys(),"P3 face set")
    need(all(m.tri[f]==old.tri[f] for f in orig) and all(m.tri[f]==d.tri[f] for f in child),
         "ordered original parent")
    need(m.fragment==old.fragment|o.fragment and m.interior==old.interior|o.interior and
         all(m.tri[f]==o.tri[f] for f in o.fragment),"P3 fragment lineage")
    need(checksum(list(m.tri))==FACE_ORDER,"original face ordering")
    for f,ts in SPECIAL.items():
        need(tuple(m.tri[f"P3:{f}:{i}"] for i in range(len(ts)))==ts,"P3 region/corner layout")
    need(m.interior[5412]==(("P3:4","P3:3","P3:2"),("P3:1","P3:4","P3:2")) and
         s.events[1].edge==s.events[4].edge==(2706,2707) and s.events[1].pt!=s.events[4].pt and
         s.events[34].edge==(2656,2681) and
         tuple(idx[v] for v in m.tri["P3:10614:0"])==(5455,5612,5611) and
         tuple(idx[v] for v in m.tri["P3:10632:2"])==(5463,2657,5622),"P3 pocket/wrap stencil")
    upper=b"".join(struct.pack("<III",*(idx[v] for v in m.tri[f])) for f in p3.PROTECTED_F)
    for pos in (m.exact,m.rounded):
        raw=b"".join(struct.pack("<fff",*(x/B for x in pos[dense[v]])) for v in p3.PROTECTED_V)
        need(sha256(upper+raw).hexdigest()==p3.PROTECTED,"upper bytes")


def validate(d,prior,old,s,m):
    provenance(d,old,s,m)
    radii={}
    for k,(cast,pos) in enumerate((("exact",m.exact),("rounded",m.rounded))):
        body=c.shell(j.STEM,None,m.tri.items(),pos)
        c.connected([body])
        darts={(v,w):f for f,t in m.tri.items() for v,w,_ in rotations(t)}
        sphere=[len(pos),len(darts)//2,len(m.tri)]
        need(sphere==[5623,16863,11242] and body.points.keys()==pos.keys(),"fifth connected sphere")
        radii[cast]=[]
        for site in (*prior,s):
            opt={"site":s2.p2} if site.p is s2.p2 else {}
            site.g.rims(site.events,m,**opt)
            for i,e in enumerate(site.events):
                a=site.events[i-1].pid,e.pid
                need((m.fragment[darts[a]],m.fragment[darts[a[::-1]]])==e.sectors[0].faces,"oriented arc")
            qopt={"delta":s2.p2.DELTA} if site.p is s2.p2 else {}
            need(all(site.g.quality(pos,m.tri[f],norm(j.p1.xyz(d,src)),**qopt)
                     for f,src in site.mesh.fragment.items()),"fragment quality")
            if site is s:
                rr=[g3.throat(d,pos,m.tri,row=row) for row in (4,5)]
                need(rr==[s.throats[str(row)][k] for row in (4,5)],"P3 dual throats")
                radii[cast].extend(rr)
            else:
                r=site.g.throat(d,pos,m.tri,**opt)
                need(r==site.throats[k],"earlier throat")
                radii[cast].append(r)
        ids=p3.SEAM_LABELS
        e2,i=min((g3.dist2(pos[v],pos[ids[(k+1)%46]]),k) for k,v in enumerate(ids))
        need(i==34 and e2>(64*g3.DELTA)**2,"shortest P3 edge")
    params=[site.checks["volume6"] for site in (*prior,s)]
    stem=params[0][0]
    need(all(r[0]==stem and 0<r[2]<r[1] for r in params),"each isolated overlap")
    vols=[sum(g3.vol6(pos,t) for t in m.tri.values()) for pos in (m.exact,m.rounded)]
    oldvol=[sum(g3.vol6(pos,t) for t in old.tri.values()) for pos in (old.exact,old.rounded)]
    need(oldvol==[sum(r[k] for r in params[:4])-3*stem for k in (3,4)] and
         vols==[sum(r[k] for r in params)-4*stem for k in (3,4)] and
         vols[0]==stem+sum(r[1]-r[2] for r in params) and
         abs(vols[0]-vols[1])<=sum(r[-1] for r in params),"fifth volume")
    need(checksum([[q.numerator,q.denominator] for q in vols])
         =="cee234c9dfd52d0e5e38fa7747b2b41aa660520c0c87a6dc0ff064e5f371befc","forecast volume")
    return dict(sphere=sphere,throat2=radii,volume6=vols,visual=VISUAL,protected=p3.PROTECTED)


def pocket_control(d,m,pos):
    original=c.face(5412,d.tri[5412],p3.xyz(d,5412))
    hits=[]
    for f,src in m.fragment.items():
        if src not in (10632,10633,10654):
            continue
        t=m.tri[f]
        try:
            kind,pts=c.classify(original,c.face(f,t,g3.coordinates(pos,t)),True)
        except ValueError as exc:
            need("nontransverse" in str(exc) or "coplanar" in str(exc),"unexpected pocket failure")
            hits.append((f,"tangent",()))
        else:
            if pts:
                need(kind in ("point","segment"),"pocket negative")
                hits.append((f,kind,pts))
    need(hits,"restored F5412 no intersection")
    return hits


def seam_twin(m,pos):
    seam=("P3:34","P3:35")
    f,h=(next(f for f,src in m.fragment.items() if src in part and set(seam)<=set(m.tri[f]))
         for part in (p3.SPINE,p3.CHILD))
    a,b=(c.face(i,m.tri[i],g3.coordinates(pos,m.tri[i])) for i in (f,h))
    need(c.classify(a,b,True)==("edge",()),"indexed seam")
    fake=b._replace(ids=tuple("twin:"+v if v in seam else v for v in b.ids))
    try:
        tag,_=c.classify(a,fake,True)
    except ValueError as exc:
        need("nontransverse" in str(exc) or "coplanar" in str(exc),"irrelevant twin rejection")
    else:
        need(tag=="segment","same-coordinate alias missed")


def intrusions(d,m,pos):
    a,b="P3:5312:0","P3:10615:1"
    tgt=g3.coordinates(pos,m.tri[b])
    x=tuple(Q(p+4998*q+r,5000) for p,q,r in zip(*tgt))
    y=pos[2656]
    p=g3.at(x,sub(x,y),Q(1,10000))
    if pos is m.rounded:p=tuple(map(g3.round32,p))
    through=p3.plane_hit(p,y,tgt)
    need(through is not None and min(p3.bary(tgt,through))>0,"P3 strict crossing")
    t=tuple(p if v=="P3:34" else pos[v] for v in m.tri[a])
    need(dot(norm(t),norm(p3.xyz(d,5312)))>0,"flipped P3 nudge")
    other="P3:5264:0"; target=5184
    ctr=tuple(Q(sum(t),3) for t in zip(*p3.xyz(d,target)))
    q=tuple(g3.round32(2*u-v) for u,v in zip(ctr,pos[2633]))
    controls={}
    for f,h,pid,move in ((a,b,"P3:34",p),(other,target,"P3:29",q)):
        t,u=m.tri[f],m.tri[h]
        need(pid in t and set(t).isdisjoint(u) and
             c.classify(c.face(f,t,g3.coordinates(pos,t)),c.face(h,u,g3.coordinates(pos,u)),True)
             ==("apart",()),"P3 control baseline")
        body=c.shell(j.STEM,None,m.tri.items(),{**pos,pid:move})
        for enum in (c.sweep,c.by_bvh):
            x,y=next((x,y) for x,y in enum(body,body) if {x.f,y.f}=={f,h})
            kind,ends=c.classify(x,y,True)
            need(kind=="segment" and len(ends)==2 and
                 (f!=a or through in map(c.point,ends)),"P3 intrusion not detected")
        controls[f]=(pid,move,h,ends)
    return controls


def receipt(d,prior,old,s,m):
    for pos in (m.exact,m.rounded):seam_twin(m,pos)
    return dict(parent=PARENT,parentLocal=PARENT_LOCAL,isolated=SOURCE,cut=CUT,graft=GRAFT,
                checks=validate(d,prior,old,s,m),events=s.events,slots=m.dense,
                inverse=s0.packing(m.dense),emitted=[[v,m.rounded[v]] for v in m.dense if type(v) is str],
                fragments=[[f,w,m.tri[f]] for f,w in s.mesh.fragment.items()],
                internal=sorted(s.mesh.interior.items()),
                pocket=[pocket_control(d,m,pos) for pos in (m.exact,m.rounded)],
                penetrations=[intrusions(d,m,pos) for pos in (m.exact,m.rounded)])


def local_report():
    d, prior, old, site = prepare()
    return receipt(d, prior, old, site, restage(d, old, site))
