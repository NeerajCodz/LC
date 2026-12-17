"""Append pinned P2 to the independently reviewed sparse P1 → P5 body.

Static original represented Float32 input only. Previous graft identities
are never read as original donor addresses or modified. No optical sign-off.
"""
from fractions import Fraction as Q
from hashlib import sha256
import struct

from . import graft_p2 as g2
from . import lower_p2 as p2
from . import serial_join as j
from . import serial_contact as pc
from ..rose_p1 import p1_contact as c
from ..rose_p1.lower_p1 import B, need, norm, rotations, dot, sub, serialize
from ._source_lock import check_sources


HEAD = "c43d7a16b5c857e6db7e525ac5c0076e81b3695a"
PARENT = "6c82228eeb52ebe392ddf2e90d8c5f94543411b6"
PARENT_FULL = "c919ee3d12d6b75fdfdbce3265f0ee95de05a0e7ed7a711e6e93e54c656f1b25"
CUT = "1b9bbdf28d78cbfcdf94d439fd28ef96c1b6794a7ac9155f7e71fed3ab4ff71b"
GRAFT = "5f90a5285c057db16714f494ca45b8f0a4128ff65b903792f09b10cbaac62465"
ISOLATED = "28cd40b0742583dee0c2290022bf0769410e2092baf0096f52ad5edaa292146d"
HOLES = (1776,1799,1800,1823)
SPECIAL = {"P2:10342:0":("P2:12","P2:11",5178),
           "P2:10342:1":("P2:13","P2:12",5178),
           "P2:10342:2":("P2:13",5178,5177),
           "P2:3646:0":("P2:11","P2:12",1824),
           "P2:3601:4":("P2:12","P2:13",1824)}


def pin(d, site):
    cut, m = site.events, site.mesh
    protection = p2.lock(d)
    p2.verify_cut(d, cut)
    key = dict(blob=j.p1.BLOB,geometry=j.p1.GEOMETRY,scale=B,keys=[0,.5,1])
    rec = dict(**key, protected=protection, candidateDigest=p2.CANDIDATES,
               rims=p2.RIMS,events=cut,precision=p2.precision(d,cut))
    need(j.digest(rec)==CUT, "isolated P2 cut")
    claim = dict(**key,cut=cut,signedRims=p2.RIMS,retained=g2.support(p2)[1],
                 retiredFaces=sorted(p2.BURIED),retiredPoints=sorted(p2.RETIRED),
                 emitted=[[v,m.rounded[v]] for v in m.dense if type(v) is str],
                 slots=m.dense,inverse=[[v,i] for i,v in enumerate(m.dense)],
                 fragment=[[f,m.fragment[f],m.tri[f]] for f in m.fragment],
                 internal=sorted(m.interior.items()),checks=site.checks,throat2=site.throats)
    need(j.digest(claim)==GRAFT, "isolated P2 graft")


def prepare():
    check_sources("p2")
    d, prior = j.prepare()
    old = j.restage(d,prior)
    need(j.digest(j.receipt(d,prior,old)) == pc.LOCAL, "parent local pin")
    s = p2.cut(d)
    m = g2.graft(d,s,site=p2)
    audit = g2.audit(d,s,m,site=p2)
    radii = [g2.throat(d,pos,m.tri,site=p2) for pos in (m.exact,m.rounded)]
    third = j.Site("P2",p2,g2,s,m,audit,radii)
    pin(d,third)
    return d,prior,old,third


def cut_bin(d, body, child, enum, events, cast, count):
    rows = []
    physical = {}
    for f,q in enum(body,child):
        kind, ends = c.classify(f,q,False)
        need(type(f.f) is int and type(q.f) is int and kind in ("apart","segment"),
             ("altered P2 donor pair",cast))
        rows.append((f.f,q.f,kind))
        if kind == "segment":
            physical[f.f,q.f] = frozenset(map(c.point,ends))
    expected = {e.sectors[1].faces:frozenset((e.pt,events[(i+1)%count].pt))
                for i,e in enumerate(events)}
    need(len(rows)==219 and len(physical)==len(events)==42 and physical==expected and
         pc.pairs_hash(rows)==p2.CANDIDATES, ("pre-P2 candidate drift",cast))
    for f in body.faces:
        if f.f in p2.SPINE:
            need(f.ids==d.tri[f.f], "pre-P2 face ancestry")
    return len(body.faces)*len(child.faces)


def allocated(old, s):
    dense = list(old.dense)
    for v,e in zip(HOLES,s[:4],strict=True):
        need(dense[v]==v, "P2 stale slot")
        dense[v] = e.pid
    dense.extend(v for v in p2.VERTICES if v not in p2.RETIRED)
    dense.extend(e.pid for e in s[4:])
    return tuple(dense)


def separated(d, old, site):
    need(tuple(sorted(i for i in p2.RETIRED if i<4826))==HOLES, "retired stem identity")
    need(all(old.tri[f]==d.tri[f] for f in p2.SPINE) and
         all(old.exact[v]==old.rounded[v]==d.pos[v] for v in range(1728,1872)),
         "stale P2 donor")
    need(not set(p2.VERTICES) & old.exact.keys() and
         not set(p2.FACES) & old.tri.keys() and
         not p2.SPINE & old.interior.keys(), "P2 reservation overlap")
    for s in ("P1", "P5"):
        lo,hi,v,f,_,_ = j.GUARD[s]
        verts = set(range(24*lo,24*(hi+1)))|set(range(v,v+158))
        faces = set(range(48*lo,48*hi))|set(range(f,f+312))
        need(verts.isdisjoint(p2.GUARD) and faces.isdisjoint(p2.SPINE|p2.CHILD),
             "disjoint bone reservation")
    need(all(p2.SLAB[0]*B <= 10**6*pos[e.pid][1] <= p2.SLAB[1]*B
             for pos in (site.mesh.exact,site.mesh.rounded) for e in site.events),
         "P2 seam leaves window")
    child = c.shell(p2.CHILD_NAME,j.STEM,((f,d.tri[f]) for f in p2.FACES),d.pos)
    for cast,pos in (("exact",old.exact),("rounded",old.rounded)):
        body = c.shell(j.STEM,None,old.tri.items(),pos)
        for enum in (c.sweep,c.by_bvh):
            need(cut_bin(d,body,child,enum,site.events,cast,42)==3194256,"pre-P2 pair count")


def restage(d, prior, old, site):
    j.provenance(d,prior,old)
    pin(d,site)
    separated(d,old,site)
    new = site.mesh
    t = {f:ids for f,ids in old.tri.items() if f not in p2.SPINE}
    t.update((f,d.tri[f]) for f in p2.FACES if f not in p2.CHILD)
    t.update((f,new.tri[f]) for f in new.fragment)
    exact = {v:p for v,p in old.exact.items() if v not in p2.RETIRED}
    exact.update((v,d.pos[v]) for v in p2.VERTICES if v not in p2.RETIRED)
    rounded = {v:old.rounded.get(v,p) for v,p in exact.items()}
    for e in site.events:
        need(e.pid not in exact, "P2 seam alias")
        exact[e.pid] = e.pt
        rounded[e.pid] = tuple(map(g2.round32,e.pt))
    return j.g1.Mesh(exact,rounded,t,allocated(old,site.events),old.fragment|new.fragment,
                     old.interior|new.interior)


def provenance(d,old,site,m):
    own = site.mesh
    points = old.exact.keys()-p2.RETIRED
    new = {v for v in p2.VERTICES if v not in p2.RETIRED}
    live = points | new | {e.pid for e in site.events}
    inv = {v:i for i,v in enumerate(m.dense)}
    need(m.dense==allocated(old,site.events) and len(inv)==len(m.dense) and
         inv.keys()==m.exact.keys()==m.rounded.keys()==live, "cumulative slots")
    need(all(m.exact[v]==old.exact[v] and m.rounded[v]==old.rounded[v] and
             m.dense[old.dense.index(v)]==v for v in points), "untouched point")
    need(all(m.exact[v]==m.rounded[v]==d.pos[v] for v in new), "P2 original child")
    need(all(m.exact[e.pid]==e.pt and m.rounded[e.pid]==tuple(map(g2.round32,e.pt))
             for e in site.events), "P2 seam position")
    tags = old.tri.keys()-p2.SPINE
    child = set(p2.FACES)-p2.CHILD
    need(m.tri.keys()==tags|child|own.fragment.keys(), "cumulative faces")
    need(all(m.tri[f]==old.tri[f] for f in tags) and all(m.tri[f]==d.tri[f] for f in child),
         "untouched face")
    need(m.fragment==old.fragment|own.fragment and m.interior==old.interior|own.interior and
         all(m.tri[f]==own.tri[f] for f in own.fragment), "P2 fragment lineage")
    need(all(m.tri[f]==t for f,t in SPECIAL.items()), "10342 ordered second band")
    cut = site.events
    path = [i for i,e in enumerate(cut) if 3597 in e.sectors[1].faces]
    shortest = [p2.precision(d,cut)[name][1] for name in ("exact","binary32")]
    need({41,0}<=set(path) and shortest==[14,14] and cut[12].edge==(1800,1824) and
         cut[12].pt==p2.piercing(d), "lost P2 stencil")
    upper = b"".join(struct.pack("<III",*(inv[v] for v in m.tri[f])) for f in j.p1.PROTECTED_F)
    for pos in (m.exact,m.rounded):
        raw = b"".join(struct.pack("<fff",*(x/B for x in pos[m.dense[v]]))
                       for v in j.p1.PROTECTED_V)
        need(sha256(upper+raw).hexdigest()==j.p1.PROTECTED, "upper suffix")


def validate(d,prior,old,site,m):
    provenance(d,old,site,m)
    sites = (*prior,site)
    sphere = None
    throats = {}
    for k,(name,pos) in enumerate((("exact",m.exact),("rounded",m.rounded))):
        body = c.shell(j.STEM,None,m.tri.items(),pos)
        c.connected([body])
        darts = {(v,w):f for f,t in m.tri.items() for v,w,_ in rotations(t)}
        shape = [len(pos),len(darts)//2,len(m.tri)]
        need(shape==[5286,15852,10568] and set(body.points)==pos.keys(), "P2 connected sphere")
        sphere = shape
        throats[name] = []
        for s in sites:
            opts = {"site":p2} if s is site else {}
            s.g.rims(s.events,m,**opts)
            for i,e in enumerate(s.events):
                edge = s.events[i-1].pid,e.pid
                need((m.fragment[darts[edge]],m.fragment[darts[edge[::-1]]])==e.sectors[0].faces,
                     "ordered seam sectors")
            quality = {"delta":p2.DELTA} if s is site else {}
            need(all(s.g.quality(pos,m.tri[f],norm(j.p1.xyz(d,s.mesh.fragment[f])),**quality)
                     for f in s.mesh.fragment), "fragment quality or orientation")
            throat = s.g.throat(d,pos,m.tri,**opts)
            need(throat==s.throats[k], "changed throat")
            throats[name].append(throat)
    _, _, _, _, _, x, r, bound = j.volume(d,prior,old)
    stem, child, overlap, alone, emitted, delta = site.checks["volume6"]
    exact, rounded = (sum(j.g1.vol6(pos,t) for t in m.tri.values())
                      for pos in (m.exact,m.rounded))
    need(0 < overlap < child and exact==x+alone-stem==x+child-overlap and
         rounded==r+emitted-stem and r<rounded<r+child and
         abs(exact-rounded)<=bound+delta, "disjoint triple volume")
    return dict(sphere=sphere,throat2=throats,volumes=[x,r,overlap,exact,rounded,bound+delta],
                protected=j.p1.PROTECTED,P5Visual="HOLD")


def intrusion(d,m,pos):
    """Replay a strict 10342 crossing without flipping the moved fragment."""
    lhs,rhs = "P2:10342:1","P2:3646:1"
    a,b = m.tri[lhs],m.tri[rhs]
    xyz,target = [tuple(pos[v] for v in ids) for ids in (a,b)]
    normal = norm(j.p1.xyz(d,10342))
    i = a.index("P2:12")
    allow = []
    fa,fb = c.face(lhs,a,xyz),c.face(rhs,b,target)
    need(set(a).isdisjoint(b) and c.classify(fa,fb,True)==("apart",()), "P2 negative baseline")
    for k in (i-1,(i+1)%3):
        for v in range(3):
            inside = tuple(Q(998*t[v]+t[v-1]+t[(v+1)%3],1000) for t in zip(*target))
            move = tuple((1001*r-s)/1000 for r,s in zip(inside,xyz[k]))
            if pos is m.rounded:
                move = tuple(map(g2.round32,move))
            mutated = tuple(move if j0==i else q for j0,q in enumerate(xyz))
            if dot(norm(mutated),normal)<=0:
                continue
            n=norm(target)
            a0,b0=[dot(n,sub(q,target[0])) for q in (move,xyz[k])]
            if a0*b0>=0:
                continue
            p=tuple(Q(a0*z-b0*x,a0-b0) for x,z in zip(move,xyz[k]))
            if min(j.p1.bary(target,p))<=0:
                continue
            kind,ends=c.classify(c.face(lhs,a,mutated),fb,True)
            if kind=="segment" and p in map(c.point,ends):
                allow.append((g2.dist2(xyz[i],move),move,ends))
    need(allow, "no actual 10342 crossing")
    _, move, ends=min(allow)
    body=c.shell(j.STEM,None,m.tri.items(),{**pos,"P2:12":move})
    for enum in (c.sweep,c.by_bvh):
        p,q=next((p,q) for p,q in enum(body,body) if {p.f,q.f}=={lhs,rhs})
        need(c.classify(p,q,True)==("segment",ends), "physical control omitted")
    return "P2:12",move,rhs,ends


def receipt(d,prior,old,site,m):
    return dict(parent=PARENT,parentLocal=pc.LOCAL,isolated=HEAD,cut=CUT,graft=GRAFT,
                events=site.events,dense=m.dense,points=[[v,m.rounded[v]] for v in m.dense if type(v) is str],
                added=[[f,site.mesh.fragment[f],m.tri[f]] for f in site.mesh.fragment],
                retained=[f for f in m.tri if type(f) is int],
                checks=validate(d,prior,old,site,m),
                controls=[intrusion(d,m,pos) for pos in (m.exact,m.rounded)])


def local_report():
    d, prior, old, site = prepare()
    return receipt(d, prior, old, site, restage(d, prior, old, site))


if __name__ == "__main__":
    print(serialize(local_report()))
