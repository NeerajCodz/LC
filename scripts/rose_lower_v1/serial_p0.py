"""Fourth static Rose trim, using original donor addresses only."""
from fractions import Fraction as Q
from hashlib import sha256
import struct

from . import lower_p0 as p0
from . import graft_p0 as g0
from . import serial_p2 as s2
from .serial_p2 import j, pc, c, B, need, norm, rotations, dot, sub, serialize
from ._source_lock import check_sources


PARENT = "22d05700c62581f620b5b56d217e2aacd5cc0b38"
PARENT_LOCAL = "e876892c88b1fa9f229667156060e82a8a2a2e5652493faabe5a3ab1eb389496"
PARENT_FULL = "ea840049394da710daf432a3d4f01790d1c6d8c2f4c6fbfd19be6690358a9537"
SOURCE = "801afe05cd394364239a50a7b505a3b0f2d74114"
CUT = "f5f67f7d552a001f65b70f6a315928a2dcbd498ccf2296ba45f903420cc33406"
GRAFT = "023ae2673ff0c4cab735dea81f748ef3dbfc038bfcd64580a3cf7147abac0f67"
ISOLATED = "9375ab82171635ae5f3f18ae4a61556133947895a52a80bf31b2b8fcb4441cc0"
CONTACT = "a83f9b368d49b624471c5d7fe66bec43a55a4324019c33f35fd65ed04a18f63d"
CHILD = "vcavqwu:prickle0"
HOLES = (499,500,523,524)
GUARD = range(432,576)
V = range(4826,4984)
F = range(9648,9960)
SPECIAL = {
    1044:((522,"P0:7","P0:8"),(522,"P0:8","P0:9"),
          (547,"P0:11","P0:12"),(547,"P0:12","P0:13")),
    1045:(("P0:11",547,546),("P0:10","P0:11",546),
          ("P0:9","P0:10",546),(522,"P0:9",546)),
}


def pin(d,s):
    m=s.mesh
    p0.verify_cut(d,s.events)
    prefix=dict(blob=p0.BLOB,protected=p0.lock(d),scale=B,candidates=p0.CANDIDATES,keys=[0,.5,1])
    cut=dict(**prefix,input=p0.GEOMETRY,rims=p0.RIMS,events=s.events)
    claim=dict(**prefix,geometry=p0.GEOMETRY,delta=g0.DELTA,cut=s.events,signedRims=p0.RIMS,
               retained=g0.RETAINED,retiredFaces=sorted(p0.BURIED),retiredPoints=sorted(p0.RETIRED),
               emitted=[[v,m.rounded[v]] for v in m.dense if type(v) is str],
               slots=m.dense,inverse=packing(m.dense),
               fragment=[[f,m.fragment[f],m.tri[f]] for f in m.fragment],
               internal=sorted(m.interior.items()),checks=s.checks,throat2=s.throats)
    need(j.digest(cut)==CUT and j.digest(claim)==GRAFT,"corrected isolated P0 evidence")


def prepare():
    check_sources("p0")
    d,earlier,base,third=s2.prepare()
    parent=s2.restage(d,earlier,base,third)
    need(j.digest(s2.receipt(d,earlier,base,third,parent))==PARENT_LOCAL,"indexed parent pin")
    cut=p0.cut(d)
    m=g0.graft(d,cut)
    checked=g0.audit(d,cut,m)
    throats=[g0.throat(d,pos,m.tri) for pos in (m.exact,m.rounded)]
    site=j.Site("P0",p0,g0,cut,m,checked,throats)
    pin(d,site)
    return d,(*earlier,third),parent,site


def preflight(d,old,s):
    pin(d,s)
    need(len(old.tri)==10568 and all(old.tri[f]==d.tri[f] for f in p0.SPINE) and
         all(old.exact[v]==old.rounded[v]==d.pos[v] for v in GUARD),"stale P0 donor")
    support={v for f in p0.SPINE|p0.CHILD for v in d.tri[f]}
    need(len(support)==57 and p0.SPINE <= set(range(912,1056)) and
         p0.CHILD <= set(F) and support<=set(range(456,552))|set(V) and
         all(1767*B<=100000*pos[e.pid][1]<=3112*B
             for pos in (s.mesh.exact,s.mesh.rounded) for e in s.events),"P0 reservation")
    need(set(V).isdisjoint(old.exact) and set(F).isdisjoint(old.tri) and
         set(p0.SPINE).isdisjoint(old.fragment.values()),"cross-site reservation")
    for p in (j.p1,j.p5,s2.p2):
        fs=p.SPINE|p.CHILD
        need((p0.SPINE|p0.CHILD).isdisjoint(fs) and support.isdisjoint(v for f in fs for v in d.tri[f]),
             "prior cut touched")
    child=c.shell(CHILD,j.STEM,((f,d.tri[f]) for f in F),d.pos)
    for pos in (old.exact,old.rounded):
        body=c.shell(j.STEM,None,old.tri.items(),pos)
        need(len(body.faces)*len(child.faces)==3297216,"pre-P0 pair universe")
        for enum in (c.sweep,c.by_bvh):
            rows=[]; hits={}
            for a,b in enum(body,child):
                k,h=c.classify(a,b,False)
                need(type(a.f) is type(b.f) is int and k in ("apart","segment"),"altered P0 bin")
                rows.append((a.f,b.f,k))
                if h: hits[a.f,b.f]=frozenset(map(c.point,h))
            actual={e.sectors[1].faces:frozenset((e.pt,s.events[(i+1)%42].pt))
                    for i,e in enumerate(s.events)}
            need(len(rows)==252 and len(hits)==42 and hits==actual and
                 pc.pairs_hash(rows)==p0.CANDIDATES,"P0 original candidate drift")


def packing(dense):
    return tuple((v,i) for i,v in enumerate(dense))


def verify_packing(dense,inverse,expected):
    # Compare the complete ordered table against independent expectations;
    # a coordinated swap of positions/indices/inverse is still invalid.
    need(type(dense) is tuple and dense==expected and
         all(type(a) is type(b) for a,b in zip(dense,expected,strict=True)),"canonical slots")
    need(type(inverse) is tuple and inverse==packing(expected) and
         all(type(row) is tuple and type(i) is int and 0<=i<len(expected) and type(v) is type(expected[i])
             for row in inverse for v,i in (row,)), "canonical inverse")


def allocated(old,s):
    old_slots=list(old.dense)
    for v,i in zip(HOLES,range(4),strict=True):
        need(old_slots[v]==v and type(old_slots[v]) is int,"original retired slot")
        old_slots[v]=f"P0:{i}"
    child=tuple(v for v in V if v not in p0.RETIRED)
    need(len(child)==129 and tuple(e.pid for e in s.events)==tuple(f"P0:{i}" for i in range(42)),
         "P0 semantic slot order")
    return (*old_slots,*child,*(f"P0:{i}" for i in range(4,42)))


def restage(d,old,s):
    preflight(d,old,s)
    own=s.mesh
    exact={v:q for v,q in old.exact.items() if v not in p0.RETIRED}
    exact.update((v,d.pos[v]) for v in V if v not in p0.RETIRED)
    rounded={v:old.rounded.get(v,q) for v,q in exact.items()}
    for e in s.events:
        need(e.pid not in exact,"nonlocal seam collision")
        exact[e.pid]=e.pt
        rounded[e.pid]=tuple(map(g0.round32,e.pt))
    tri={f:t for f,t in old.tri.items() if f not in p0.SPINE}
    tri.update((f,d.tri[f]) for f in F if f not in p0.CHILD)
    tri.update((f,own.tri[f]) for f in own.fragment)
    return j.g1.Mesh(exact,rounded,tri,allocated(old,s),old.fragment|own.fragment,old.interior|own.interior)


def provenance(d,old,s,m):
    g0.audit_id_types(m)
    expected=allocated(old,s)
    verify_packing(m.dense,packing(m.dense),expected)
    inv=dict(packing(m.dense))
    points=set(old.exact)-p0.RETIRED
    child=set(V)-p0.RETIRED
    live=points|child|{e.pid for e in s.events}
    need(len(inv)==len(m.dense)==5453 and inv.keys()==m.exact.keys()==m.rounded.keys()==live,
         "active point set")
    need(all(m.exact[v]==old.exact[v] and m.rounded[v]==old.rounded[v] and
             m.dense[i]==v for i,v in enumerate(old.dense) if v in points),"prior point")
    need(all(m.exact[v]==m.rounded[v]==d.pos[v] for v in child),"original P0 point")
    need(all(m.exact[e.pid]==e.pt and m.rounded[e.pid]==tuple(map(g0.round32,e.pt))
             for e in s.events),"P0 seam realization")
    retired=p0.SPINE|p0.CHILD
    orig=set(old.tri)-p0.SPINE
    child=set(F)-p0.CHILD
    own=s.mesh
    need(set(m.tri)==orig|child|own.fragment.keys() and m.tri.keys().isdisjoint(retired),"P0 face set")
    need(all(m.tri[f]==old.tri[f] for f in orig) and all(m.tri[f]==d.tri[f] for f in child),
         "prior ordered face")
    need(m.fragment==old.fragment|own.fragment and m.interior==old.interior|own.interior and
         all(m.tri[f]==own.tri[f] for f in own.fragment),"P0 fragment lineage")
    for f,ts in SPECIAL.items():
        need(tuple(m.tri[f"P0:{f}:{i}"] for i in range(4))==ts,"P0 divided regions")
    need(m.interior[1045]==(("P0:9","P0:11","P0:10"),) and
         s.events[9].edge==s.events[11].edge==(522,547) and s.events[9].pt!=s.events[11].pt and
         tuple(i for i,e in enumerate(s.events) if e.sectors[1].faces[0]==1044)==(7,8,11,12),
         "P0 hidden pocket and edge re-entry")
    raw=b"".join(struct.pack("<III",*(inv[v] for v in m.tri[f])) for f in p0.PROTECTED_F)
    for pos in (m.exact,m.rounded):
        suffix=b"".join(struct.pack("<fff",*(q/B for q in pos[m.dense[v]])) for v in p0.PROTECTED_V)
        need(sha256(raw+suffix).hexdigest()==p0.PROTECTED,"protected suffix")


def validate(d,prior,old,s,m):
    provenance(d,old,s,m)
    radii={}
    for k,(label,pos) in enumerate((("exact",m.exact),("rounded",m.rounded))):
        body=c.shell(j.STEM,None,m.tri.items(),pos)
        c.connected([body])
        darts={(v,w):f for f,t in m.tri.items() for v,w,_ in rotations(t)}
        counts=[len(pos),len(darts)//2,len(m.tri)]
        need(counts==[5453,16353,10902] and body.points.keys()==pos.keys(),"four-graft sphere")
        radii[label]=[]
        for site in (*prior,s):
            opts={"site":site.p} if site.p is s2.p2 else {}
            site.g.rims(site.events,m,**opts)
            for i,e in enumerate(site.events):
                edge=site.events[i-1].pid,e.pid
                need((m.fragment[darts[edge]],m.fragment[darts[edge[::-1]]])==e.sectors[0].faces,
                     "ordered retained rim sectors")
            qopt={"delta":site.p.DELTA} if site.p is s2.p2 else {}
            need(all(site.g.quality(pos,m.tri[f],norm(j.p1.xyz(d,parent)),**qopt)
                     for f,parent in site.mesh.fragment.items()),"fragment orientation")
            radius=site.g.throat(d,pos,m.tri,**opts)
            need(radius==site.throats[k],"changed throat")
            radii[label].append(radius)
        pts=[(i,g0.dist2(pos[e.pid],pos[s.events[(i+1)%42].pid]))
             for i,e in enumerate(s.events)]
        near=min(pts,key=lambda z:z[1])
        need(near[0]==28 and near[1]>(64*g0.DELTA)**2,"minimum edge swapped")
    domains=[site.checks["volume6"] for site in (*prior,s)]
    stem=domains[0][0]
    need(all(r[0]==stem and 0<r[2]<r[1] for r in domains),"original volume basis")
    vols=[sum(g0.vol6(pos,t) for t in m.tri.values()) for pos in (m.exact,m.rounded)]
    oldvol=[sum(g0.vol6(pos,t) for t in old.tri.values()) for pos in (old.exact,old.rounded)]
    need(oldvol==[sum(r[k] for r in domains[:3])-2*stem for k in (3,4)] and
         vols==[sum(r[k] for r in domains)-3*stem for k in (3,4)] and
         vols[0]==stem+sum(r[1]-r[2] for r in domains) and
         abs(vols[0]-vols[1])<=sum(r[-1] for r in domains),"four-way volume")
    need(sha256(serialize([[q.numerator,q.denominator] for q in vols]).encode()).hexdigest()
         =="49018f98967f842fc6a32316a2cea17e6faa5c7de13931df99617a48d69c440b","planned volume pin")
    return dict(sphere=counts,throat2=radii,volume6=vols,protected=p0.PROTECTED,P5Visual="HOLD")


def notch_control(d,m,pos):
    old=c.face(1045,d.tri[1045],p0.xyz(d,1045))
    evidence=[]
    f32=pos is m.rounded
    for f in ("P0:9672:1","P0:9675:0"):
        t=m.tri[f]
        part=c.face(f,t,g0.coordinates(pos,t))
        try:
            kind,ends=c.classify(old,part,True)
        except ValueError as exc:
            need(not f32 and "nontransverse" in str(exc), "1045 unexpected test error")
            evidence.append((f,"tangent"))
        else:
            need(kind in (("segment",) if f32 else ("point",)),("restored pocket missed",f,kind))
            evidence.append((f,kind,ends))
    return evidence


def p0_intrusions(d,m,pos):
    a,b="P0:9689:0","P0:953:3"
    x,y,z=g0.coordinates(pos,m.tri[b])
    inside=tuple(Q(u+998*v+w,1000) for u,v,w in zip(x,y,z))
    p=pos[4858]
    move=tuple(Q(1001*v-u,1000) for v,u in zip(inside,p))
    if pos is m.rounded:
        move=tuple(map(g0.round32,move))
    edge=tuple(move if v=="P0:28" else pos[v] for v in m.tri[a])
    need(dot(norm(edge),norm(p0.xyz(d,9689)))>0,"flipped nudge")
    q=c.face(b,m.tri[b],(x,y,z))
    hit=p0.plane_hit(p,move,(x,y,z))
    need(hit is not None and min(p0.bary((x,y,z),hit))>0,"nudge not interior")
    fixed="P0:948:0"; target=912
    vv=m.tri[fixed]
    ctr=tuple(Q(sum(t),3) for t in zip(*p0.xyz(d,target)))
    move2=tuple(g0.round32(2*x-y) for x,y in zip(ctr,pos[vv[-1]]))
    out={}
    for tag,other,vertex,pt in ((a,b,"P0:28",move),(fixed,target,"P0:38",move2)):
        ids,oid=m.tri[tag],m.tri[other]
        need(vertex in ids and set(ids).isdisjoint(oid) and
             c.classify(c.face(tag,ids,g0.coordinates(pos,ids)),
                        c.face(other,oid,g0.coordinates(pos,oid)),True)==("apart",()),"control base")
        shell=c.shell(j.STEM,None,m.tri.items(),{**pos,vertex:pt})
        for enum in (c.sweep,c.by_bvh):
            f,h=next((f,h) for f,h in enum(shell,shell) if {f.f,h.f}=={tag,other})
            mode,ends=c.classify(f,h,True)
            need(mode=="segment" and len(ends)==2 and
                 (tag!=a or hit in map(c.point,ends)),"control did not intersect")
        out[tag]=(vertex,pt,other,ends)
    return out


def receipt(d,prior,old,s,m):
    return dict(parent=PARENT,parentLocal=PARENT_LOCAL,isolated=SOURCE,cut=CUT,graft=GRAFT,
                events=s.events,slots=m.dense,inverse=packing(m.dense),
                fragments=[[f,w,m.tri[f]] for f,w in s.mesh.fragment.items()],
                internal=sorted(s.mesh.interior.items()),
                emitted=[[v,m.rounded[v]] for v in m.dense if type(v) is str],
                checks=validate(d,prior,old,s,m),
                notch=[notch_control(d,m,pos) for pos in (m.exact,m.rounded)],
                penetrations=[p0_intrusions(d,m,pos) for pos in (m.exact,m.rounded)])


def local_report():
    d, prior, old, site = prepare()
    return receipt(d, prior, old, site, restage(d, old, site))


if __name__ == "__main__":
    print(serialize(local_report()))
