"""Sixth static weld: original A remains held, only pinned P4 view B is used."""
from collections import Counter
from fractions import Fraction as Q
from hashlib import sha256
import struct

from . import lower_p4 as p4
from . import graft_p4 as g4
from . import serial_p3 as s3
from .serial_p3 import s0, s2, j, pc, c, B, need, norm, rotations, dot, sub, serialize, checksum
from ._source_lock import check_sources

PARENT = "c42c433f199ada9283ed4c06cf925222b579bf17"
PARENT_LOCAL = "a7d08e5ee2f25b9f809cd070e87036b19ea3d327759a085dbb10ccadd30b45a5"
PARENT_FULL = "f246762f519dd613137df69f6f5f64c3db7d35357ff633745023a55fcf0e3202"
SOURCE = "75e303cd7d155ce5b086d1fbabb8053ebbdec903"
GRAFT = "21bf3d8bbaf3945ad7d4661b2e81009b686045d92d5e4920656c9e534fcb0c89"
ISOLATED = "73ce78b09d9480228d1097363429d69cce9e8aaa093836dc8d1d99c81fcaf64f"
A_BIN = "b9cce2ca5a6bb3ef8730965727d48f301bd61627446df3fea5f3bd521fdf4d17"
B_BIN = "281e6230b9c37cefe8deaff8f2077eff96bc469d9727b0d2d9d3f74bef7dab7e"
CHILD = "vcavqwu:prickle4"
V,F,GUARD = range(5458,5616),range(10896,11208),range(3000,3120)
LABELS = tuple(f"P4:{i}" for i in range(38))
VISUAL = {"P3":"HOLD","P4":"HOLD","P5":"HOLD"}
SPECIAL = {
    6114:((3057,"P4:19","P4:20"),(3057,"P4:20","P4:21"),(3082,"P4:27","P4:28")),
    10955:((5499,"P4:14","P4:13"),(5500,"P4:11","P4:10")),
    10978:(("P4:11",5500,5512),("P4:12","P4:11",5512),("P4:13","P4:12",5512),
           (5499,"P4:13",5512)),
}


def typed(events):
    # The isolated cut verifier accepted equality-bearing str subclasses.
    # Require the value's exact type in the cumulative admission path.
    need(type(events) is tuple and len(events)==38,"P4 typed event list")
    for i,e in enumerate(events):
        need(type(e) is p4.Event and type(e.pid) is str and e.pid==LABELS[i],
             "P4 event identity type")
        need(type(e.edge) is tuple and len(e.edge)==2 and
             all(type(v) is int and 0<=v<5774 for v in e.edge),"P4 source-edge identity type")
        need(type(e.sectors) is tuple and len(e.sectors)==2 and
             all(type(q) is p4.Sector and type(q.faces) is tuple and len(q.faces)==2 and
                 all(type(f) is int and 0<=f<11520 for f in q.faces) for q in e.sectors),
             "P4 donor identity type")


def pin(b,s):
    p4.lock(b)
    typed(s.events)
    p4.verify_cut(b,s.events)
    m=s.mesh
    claim=dict(blob=p4.BLOB,heldOriginal=p4.ORIGINAL,candidate=p4.PRE,geometry=p4.GEOMETRY,
               protected=p4.PROTECTED,scale=B,candidates=p4.TABLE,precision=g4.precision(b,s.events),
               delta=g4.DELTA,cut=s.events,keys=[0,.5,1],signedRims=p4.RIMS,retained=g4.RETAINED,
               retiredFaces=sorted(p4.BURIED),retiredPoints=sorted(p4.RETIRED),
               emitted=[[v,m.rounded[v]] for v in m.dense if type(v) is str],
               slots=m.dense,inverse=s0.packing(m.dense),
               fragment=[[f,m.fragment[f],m.tri[f]] for f in m.fragment],
               internal=sorted(m.interior.items()),checks=s.checks,throat2=s.throats)
    need(j.digest(claim)==GRAFT,"isolated B graft receipt")


def resample_guard(a,b,s):
    p4._lock(a,False)
    p4.lock(b)
    # Only semantic original child 5487, not a live compact position.
    need(a is not b and a.pos is not b.pos and a.tri==b.tri and a.owners[1:]==b.owners[1:]
         and [i for i,(x,y) in enumerate(zip(a.pos,b.pos,strict=True)) if x!=y]==[5487],
         "A/B single source vertex")
    aa,bb=a.owners[0][-2],b.owners[0][-2]
    k=12*5487
    need(aa[:k]+p4.AFTER+aa[k+12:]==bb and aa[k:k+12]==p4.BEFORE and
         a.owners[0][-1]==b.owners[0][-1] and min(V)<5487<max(V) and 5487 in p4.RETIRED,
         "A/B owner-byte isolation")
    need(c.bounds(a.pos[5458:5616])==c.bounds(b.pos[5458:5616]) and
         {f for f,t in enumerate(a.tri) if 5487 in t}==set(p4.STAR),"A/B same child bounds")
    differs=[]
    for n,e in enumerate(s.events):
        for k0,sector in enumerate(e.sectors):
            for f,weights in zip(sector.faces,sector.bary,strict=True):
                def interp(d):
                    return tuple(sum(q*v for q,v in zip(weights,x,strict=True))
                                 for x in zip(*p4.xyz(d,f)))
                need(interp(b)==e.pt,"B ordered original stencil")
                if interp(a)!=e.pt:differs.append((n,k0,f))
    need(differs==[(9,0,10954),(9,1,10954),(10,0,10954),(10,1,10955),
                  (14,0,10955),(14,1,10952)],"only six B stencils changed")


def prepare():
    check_sources("p4b")
    a,earlier,past,prickle3=s3.prepare()
    old=s3.restage(a,past,prickle3)
    need(j.digest(s3.receipt(a,earlier,past,prickle3,old))==PARENT_LOCAL,"accepted five-site local")
    need(checksum(old.dense)=="10a2d7da64d06e08b95f5a33eb28533175df4a8787a4f65a99f3141c052794a2" and
         checksum(s0.packing(old.dense))=="3c671b3b9b40d69cbbd65870adba908f67b3a6baa33fdd3ecd7a17b8605c5075"
         and old.dense[5487]==5361 and old.exact[5361]==old.rounded[5361]==a.pos[5361]
         and 5487 not in old.exact,"accepted allocation and live 5487 slot")
    b=p4.candidate(a)
    cut=p4.cut(b)
    typed(cut)
    m=g4.graft(b,cut)
    rulers={str(k):[g4.throat(b,pos,m.tri,row=k) for pos in (m.exact,m.rounded)] for k in (4,5)}
    site=j.Site("P4",p4,g4,cut,m,g4.audit(b,cut,m),rulers)
    pin(b,site)
    resample_guard(a,b,site)
    return a,b,(*earlier,prickle3),old,site


def paired_bin(body,child,mode):
    method=c.sweep if mode=="sweep" else c.by_bvh
    pairs=[]; hits=[]
    for a,b in method(body,child):
        need(type(a.f) is int and type(b.f) is int,"prior fragment in P4 bin")
        kind,pts=c.classify(a,b,False)
        pairs.append((a.f,b.f,kind))
        if pts:hits.append((a.f,b.f,kind,pts))
    pairs.sort()
    hits.sort()
    counts=Counter(k for _,_,k in pairs)
    total=len(body.faces)*len(child.faces)
    return dict(**counts,candidates=len(pairs),universe=total,culled=total-len(pairs),
                alteredUniverse=sum(type(f.f) is str for f in body.faces)*len(child.faces),
                alteredChecked=0,altered={},unaffected=dict(sorted(counts.items())),
                candidatesSHA256=checksum(pairs),contacts=hits,relation="crossing",
                cycle=c.loop(body,child,hits))


def pin_bin(r,site,revised,ancestor):
    stripped={k:v for k,v in r.items() if k not in {"universe","culled","alteredUniverse"}}
    need(r["candidatesSHA256"]==p4.TABLE and checksum(stripped)==(B_BIN if revised else A_BIN) and
         r["candidates"]==213 and r["segment"]==38 and r["apart"]==175 and
         r["alteredChecked"]==0 and not r.get("point"),"wrong physical A/B contact bin")
    want=3507504 if ancestor else 3010176
    need(r["universe"]==want and r["culled"]==want-213 and
         r["alteredUniverse"]==(160680 if ancestor else 0),"P4 bin absolute")
    hits={(f,g):frozenset(map(c.point,pts)) for f,g,k,pts in r["contacts"] if k=="segment"}
    pts=hits[6069,10954]
    e2=g4.dist2(*pts)
    r2=g4.dist2(*(tuple(map(g4.round32,q)) for q in pts))
    need((e2>(64*g4.DELTA)**2)==(r2>(64*g4.DELTA)**2)==revised,"A HOLD / B floor")
    nm=Q(B,10**9)
    if revised:
        events=site.events
        expected={e.sectors[1].faces:frozenset((e.pt,events[(i+1)%38].pt))
                  for i,e in enumerate(events)}
        need(hits==expected and len(hits)==38 and (513*nm)**2<r2<(514*nm)**2,"B ordered cut")
    else:
        need((100*nm)**2<e2<(101*nm)**2 and (104*nm)**2<r2<(105*nm)**2,"held A floor")
    return [e2,r2]


def preflight(a,b,old,site):
    resample_guard(a,b,site)
    need(len(old.tri)==11242 and all(old.tri[f]==a.tri[f]==b.tri[f] for f in p4.SPINE)
         and all(old.exact[v]==old.rounded[v]==a.pos[v]==b.pos[v] for v in GUARD),"stale P4 original")
    support={v for f in p4.SPINE|p4.CHILD for v in b.tri[f]}
    need(support==p4.RETIRED|set(p4.RIMS[0])|set(p4.RIMS[1]) and len(support)==61
         and p4.SPINE<=set(range(6048,6144)) and p4.CHILD<=set(F) and
         V.start<=5487<V.stop and set(V).isdisjoint(old.exact) and set(F).isdisjoint(old.tri),
         "P4 reservation")
    for p in (j.p1,j.p5,s2.p2,s0.p0,s3.p3):
        fs=p.SPINE|p.CHILD
        need(fs.isdisjoint(p4.SPINE|p4.CHILD) and support.isdisjoint(v for f in fs for v in a.tri[f]),
             "P4 interferes with prior write support")
    rim=c.bounds(b.pos[v] for v in support)
    proof={}
    for cast,pos in (("exact",old.exact),("rounded",old.rounded)):
        new=site.mesh.exact if cast=="exact" else site.mesh.rounded
        need(all(all(lo<q<hi for (lo,hi),q in zip(rim,new[e.pid])) for e in site.events),"rim box")
        body=c.shell(j.STEM,None,old.tri.items(),pos)
        for mode in ("sweep","bvh"):
            r=[]
            for revised,d in enumerate((a,b)):
                child=c.shell(CHILD,j.STEM,((f,d.tri[f]) for f in F),d.pos)
                record=paired_bin(body,child,mode)
                widths=pin_bin(record,site,bool(revised),True)
                r.append([checksum(record),widths])
            need(r[0][0]!=r[1][0],"A/B evidence collapsed")
            proof[cast,mode]=r
    return [[k,*v] for k,v in proof.items()]


def allocation(old,s):
    dense=list(old.dense)
    for i,v in enumerate((3058,3059)):
        need(type(dense[v]) is int and dense[v]==v,"retired stem slot was not original")
        dense[v]=LABELS[i]
    child=tuple(v for v in V if v not in p4.RETIRED)
    need(child==(*range(5494,5614),5615) and tuple(e.pid for e in s.events)==LABELS,"P4 ordered tail")
    return (*dense,*child,*LABELS[2:])


def restage(a,b,old,s):
    preflight(a,b,old,s)
    points={v:q for v,q in old.exact.items() if v not in p4.RETIRED}
    points.update((v,b.pos[v]) for v in V if v not in p4.RETIRED)
    rounded={v:old.rounded.get(v,q) for v,q in points.items()}
    for e in s.events:
        need(type(e.pid) is str and e.pid not in points,"P4 semantic ID")
        points[e.pid]=e.pt
        rounded[e.pid]=tuple(map(g4.round32,e.pt))
    tri={f:t for f,t in old.tri.items() if f not in p4.SPINE}
    tri.update((f,b.tri[f]) for f in F if f not in p4.CHILD)
    tri.update((f,s.mesh.tri[f]) for f in s.mesh.fragment)
    return j.g1.Mesh(points,rounded,tri,allocation(old,s),old.fragment|s.mesh.fragment,
                     old.interior|s.mesh.interior)


def provenance(a,b,old,s,m):
    s0.g0.audit_id_types(m)
    dense=m.dense
    inverse=s0.packing(dense)
    s0.verify_packing(dense,inverse,allocation(old,s))
    idx=dict(inverse)
    need(checksum(dense)=="9bd0dd39448f144d94087f633d6a28ed9bddfe51654a0f4a05734833567503fc" and
         checksum(inverse)=="8a1e25b75ac6764d5f351e61843fa758ea6fd26e395beb435b1f2d4e22861adb",
         "sixth canonical allocation")
    points=old.exact.keys()-p4.RETIRED
    child=set(V)-p4.RETIRED
    keep=points|child|set(LABELS)
    need(idx.keys()==m.exact.keys()==m.rounded.keys()==keep and len(idx)==5780 and
         dense[5487]==5361 and 5487 not in idx,"P4 points")
    need(all(m.exact[v]==old.exact[v] and m.rounded[v]==old.rounded[v] and dense[i]==v
             for i,v in enumerate(old.dense) if v in points),"prior point")
    need(m.exact[5361]==m.rounded[5361]==a.pos[5361],"protected compact slot")
    need(all(m.exact[v]==m.rounded[v]==a.pos[v]==b.pos[v] for v in child),"unrelated child source")
    need(all(m.exact[e.pid]==e.pt and m.rounded[e.pid]==tuple(map(g4.round32,e.pt))
             for e in s.events),"P4 nearest-even cast")
    need(checksum([[v,m.rounded[v]] for v in dense if type(v) is str])
         =="63cc3ab3f6b81d065be756eb623e26bc215de3b27cd102027ee39fbc1cd24660","238 emitted provenance")
    orig=old.tri.keys()-p4.SPINE
    child=set(F)-p4.CHILD
    o=s.mesh
    need(m.tri.keys()==orig|child|o.fragment.keys(),"P4 face set")
    need(all(m.tri[f]==old.tri[f] for f in orig) and all(m.tri[f]==b.tri[f] for f in child),
         "ordered original face")
    need(m.fragment==old.fragment|o.fragment and m.interior==old.interior|o.interior and
         all(m.tri[f]==o.tri[f] for f in o.fragment),"P4 fragment ancestry")
    for f,ts in SPECIAL.items():
        need(tuple(m.tri[f"P4:{f}:{k}"] for k in range(len(ts)))==ts,"paired return pieces")
    need(m.interior[10978]==(("P4:11","P4:12","P4:13"),) and len(m.interior[6115])==5 and
         all(len(t)==3 and all(type(v) is str for v in t) for t in m.interior[6115]) and
         p4.order_on(b,s.events,5499,5500)==(13,11) and
         p4.order_on(b,s.events,3057,3082)==(21,27),"both cornerless pockets and returns")
    raw=b"".join(struct.pack("<III",*(idx[v] for v in m.tri[f])) for f in p4.PROTECTED_F)
    for pos in (m.exact,m.rounded):
        suffix=b"".join(struct.pack("<fff",*(q/B for q in pos[dense[v]])) for v in p4.PROTECTED_V)
        need(sha256(raw+suffix).hexdigest()==p4.PROTECTED,"protected upper suffix")


def ulp_negatives(b,m):
    out={}
    nm=Q(B,10**9)
    for v,sgn in (("P4:9",1),("P4:10",-1)):
        x,y,z=m.rounded[v]
        bad={**m.rounded,v:(x,y+sgn*g4.ulp(y),z)}
        l=g4.dist2(bad["P4:9"],bad["P4:10"])
        need((505*nm)**2<l<(506*nm)**2 and l<(64*g4.DELTA)**2,"one-ULP floor")
        for f in ("P4:6069:0","P4:10954:0"):
            need(g4.quality(bad,m.tri[f],norm(p4.xyz(b,m.fragment[f]))) is None,"one-ULP false accept")
        out[v]=l
    return out


def validate(a,b,prior,old,s,m):
    provenance(a,b,old,s,m)
    radii={}
    widths={}
    for k,(cast,pos) in enumerate((("exact",m.exact),("rounded",m.rounded))):
        body=c.shell(j.STEM,None,m.tri.items(),pos)
        c.connected([body])
        darts={(v,w):f for f,t in m.tri.items() for v,w,_ in rotations(t)}
        sphere=[len(pos),len(darts)//2,len(m.tri)]
        need(sphere==[5780,17334,11556] and body.points.keys()==pos.keys(),"sixth connected sphere")
        radii[cast]=[]
        for site in (*prior,s):
            donor=b if site is s else a
            opt={"site":site.p} if site.p is s2.p2 else {}
            site.g.rims(site.events,m,**opt)
            for i,e in enumerate(site.events):
                edge=site.events[i-1].pid,e.pid
                need((m.fragment[darts[edge]],m.fragment[darts[edge[::-1]]])==e.sectors[0].faces,
                     "order of all six directed arcs")
            qopt={"delta":site.p.DELTA} if site.p is s2.p2 else {}
            need(all(site.g.quality(pos,m.tri[f],norm(p4.xyz(donor,src)),**qopt)
                     for f,src in site.mesh.fragment.items()),"positive fragment/F32 threshold")
            if site is s or site.p is s3.p3:
                two=[site.g.throat(donor,pos,m.tri,row=q) for q in (4,5)]
                need(two==[site.throats[str(q)][k] for q in (4,5)],"paired throat limits")
                radii[cast].extend(two)
            else:
                throat=site.g.throat(donor,pos,m.tri,**opt)
                need(throat==site.throats[k],"prior throat limit")
                radii[cast].append(throat)
        width,w=min((g4.dist2(pos[v],pos[LABELS[(i+1)%38]]),i) for i,v in enumerate(LABELS))
        need(w==9 and width>(64*g4.DELTA)**2,"shortest B seam")
        widths[cast]=width
    terms=[site.checks["volume6"] for site in (*prior,s)]
    stem=terms[0][0]
    need(all(r[0]==stem and 0<r[2]<r[1] for r in terms),"same stem and disjoint overlap")
    v=[sum(g4.vol6(pos,t) for t in m.tri.values()) for pos in (m.exact,m.rounded)]
    oldv=[sum(g4.vol6(pos,t) for t in old.tri.values()) for pos in (old.exact,old.rounded)]
    need(oldv==[sum(r[k] for r in terms[:5])-4*stem for k in (3,4)] and
         v==[sum(r[k] for r in terms)-5*stem for k in (3,4)] and
         v[0]==stem+sum(r[1]-r[2] for r in terms) and
         abs(v[0]-v[1])<=sum(r[-1] for r in terms),"six-site volume with B disposal")
    need(checksum([[q.numerator,q.denominator] for q in v])
         =="e2a8543ee5c496168db3ba6c6861d60a67abc3bd36c553f57f3daca6f943f369","forecast volume")
    return dict(sphere=sphere,throats=radii,volume6=v,width2=widths,
                ulpNegatives=ulp_negatives(b,m),protected=p4.PROTECTED,
                heldOriginal="HOLD",visual=VISUAL)


def seam_twin(m,pos):
    f,h="P4:6069:0","P4:10954:0"
    a,b=(c.face(i,m.tri[i],g4.coordinates(pos,m.tri[i])) for i in (f,h))
    need(c.classify(a,b,True)==("edge",()),"P4 seam")
    alias=b._replace(ids=tuple("twin:"+v if v in ("P4:9","P4:10") else v for v in b.ids))
    try:
        kind,_=c.classify(a,alias,True)
    except ValueError as exc:
        need("nontransverse" in str(exc) or "coplanar" in str(exc),"wrong twin response")
    else:
        need(kind=="segment","P4 detached twin missed")


def intrusions(b,m,pos):
    f,h="P4:6069:1","P4:10954:1"
    t,u=m.tri[f],m.tri[h]
    target=g4.coordinates(pos,u)
    center=tuple(Q(x+998*y+z,1000) for x,y,z in zip(*target))
    q=g4.at(center,sub(center,pos[3034]),Q(1,10000))
    if pos is m.rounded:q=tuple(map(g4.round32,q))
    hit=p4.plane_hit(q,pos[3034],target)
    need(hit is not None and min(p4.bary(target,hit))>0 and set(t).isdisjoint(u) and
         c.classify(c.face(f,t,g4.coordinates(pos,t)),c.face(h,u,target),True)==("apart",()),
         "P4 causal baseline")
    gap=g4.dist2(pos["P4:10"],q)
    need(Q(533*B,10**9)**2<gap<Q(535*B,10**9)**2,"wrong test movement")
    bad={**pos,"P4:10":q}
    need(dot(norm(g4.coordinates(bad,t)),norm(p4.xyz(b,6069)))>0,"control orientation")
    shell=c.shell(j.STEM,None,m.tri.items(),bad)
    for enum in (c.sweep,c.by_bvh):
        a,z=next((a,z) for a,z in enum(shell,shell) if {a.f,z.f}=={f,h})
        kind,ends=c.classify(a,z,True)
        need(kind=="segment" and hit in map(c.point,ends),"missed P4 intrusion")
    return {f:("P4:10",q,h,ends)}


def receipt(a,b,prior,old,s,m):
    for pos in (m.exact,m.rounded):seam_twin(m,pos)
    return dict(parent=PARENT,parentLocal=PARENT_LOCAL,isolated=SOURCE,held=p4.ORIGINAL,
                candidate=p4.GEOMETRY,candidateCommit=p4.PRE,isolatedReceipt=GRAFT,
                events=s.events,slots=m.dense,inverse=s0.packing(m.dense),
                emitted=[[v,m.rounded[v]] for v in m.dense if type(v) is str],
                fragments=[[f,o,m.tri[f]] for f,o in s.mesh.fragment.items()],
                interior=sorted(s.mesh.interior.items()),
                checks=validate(a,b,prior,old,s,m),
                penetrations=[intrusions(b,m,pos) for pos in (m.exact,m.rounded)])


def local_report():
    a, b, prior, old, site = prepare()
    return receipt(a, b, prior, old, site, restage(a, b, old, site))
