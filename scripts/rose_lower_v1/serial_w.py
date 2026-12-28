"""Private typed W-only stitch after the exact six-prickle source."""
from fractions import Fraction as Q
from hashlib import sha256
import struct

from . import lower_wyx as p
from . import graft_w as g
from . import wyx_contact as wc
from . import w_receipt_codec as codec
from . import serial_p4 as four
from ._source_lock import check_sources
from .serial_p4 import s3, s2, s0, j, pc, c, B, need, norm, rotations, dot, sub, serialize, checksum

S,W,E=p.S,p.R,p.E
OLD="b89df2f17dc03994373fc10476d653532e8ab8de"
OLD_LOCAL="cfeb40c1aad550c9c4404cc2a7f80d535ad91e73e73c88cc679b4ac09cdf12e1"
OLD_FULL="0fceceb2733bac98888419249c12e459f9e4ec00b2386beeb2743db91713c210"
SOURCE="30a52c0ed8ae87fdd22f56d1496eb463320f1d4e"
ISO_LOCAL="b968095ae1d105816f6f6c14e11154aa315bbdff3fdd90bfc39afeb494f7b2bf"
ISO_FULL="8388f1fa176c72a808c036e3a0a3d9594e5d5f3b9b64b0ae70fc3820e3167548"
HEX_PIN="1b78369755f12ac35a1341ab7cd8b22c8a335ff96d912a557a9135741b65f128"
GUARD=range(1272,1440)
HOLES=(1338,1339,1362,1363,1364)
VISUAL={**four.VISUAL,"W94":"HOLD"}


def pin(d,w):
    p.verify_cut(d,w.events)
    m=w.mesh
    g.audit_id_types(m)
    claim=dict(blob=p.BLOB,geometry=p.GEOMETRY,protected=p.lock(d),scale=B,
               candidates=p.CANDIDATES,delta=g.DELTA,cut=w.events,keys=[0,.5,1],
               biological=[q[:3] for q in d.owners],component=[p.STEM,p.RACHIS],
               signedRims=p.RIMS,retained=g.RETAINED,retiredFaces=sorted(p.BURIED),
               retiredPoints=sorted(p.RETIRED),emitted=[[v,m.rounded[v]] for v in m.dense if type(v) is str],
               slots=m.dense,inverse=s0.packing(m.dense),fragment=[[f,src,m.tri[f]] for f,src in m.fragment.items()],
               internal=sorted(m.interior.items()),checks=w.checks,throat2=w.throats)
    need(j.digest(claim)==ISO_LOCAL,"isolated W receipt")


def prepare():
    check_sources("w")
    a,b,prior,past,fourth=four.prepare()
    old=four.restage(a,b,past,fourth)
    need(j.digest(four.receipt(a,b,prior,past,fourth,old))==OLD_LOCAL,"accepted six-site local pin")
    d=p.from_owners(a.owners)
    cut=p.cut(d)
    m=g.graft(d,cut)
    w=j.Site("W",p,g,cut,m,g.audit(d,cut,m),[g.throat(d,q,m.tri) for q in (m.exact,m.rounded)])
    pin(d,w)
    return a,b,d,(*prior,fourth),old,w


def lift(v):
    need(type(v) is int or type(v) is str,"legacy source identity type")
    return S(v) if type(v) is int else v


def back(v):
    return v[1] if type(v) is tuple and v[0]==p.STEM else v


def mapmesh(m,fn):
    return g.Mesh({fn(v):q for v,q in m.exact.items()},{fn(v):q for v,q in m.rounded.items()},
                  {fn(f):tuple(map(fn,t)) for f,t in m.tri.items()},tuple(map(fn,m.dense)),
                  {f:fn(t) for f,t in m.fragment.items()},
                  {fn(f):tuple(tuple(map(fn,t)) for t in patch) for f,patch in m.interior.items()})


def shape_ids(m):
    g.audit_id_types(m)
    need(all(type(v) is str or v[0] in (p.STEM,p.RACHIS) and
             0<=v[1]<(5774 if v[0]==p.STEM else 614) for v in m.exact),
         "W vertex owner bounds")
    need(all(type(f) is str or f[0] in (p.STEM,p.RACHIS) and
             0<=f[1]<(11520 if f[0]==p.STEM else 1224) for f in m.tri),
         "W face owner bounds")


def pair_bin(d,old,w):
    child=wc.shell(p.RACHIS,p.STEM,((f,d.tri[f]) for f in p.CHILD_F),d.pos)
    proof={}
    for cast,pos in (("exact",old.exact),("binary32",old.rounded)):
        body=wc.shell(p.STEM,None,old.tri.items(),pos)
        for mode,enum in (("sweep",wc.sweep),("bvh",wc.by_bvh)):
            edges={}
            rows=[]
            for a,b in enum(body,child):
                need(p.original(a.f) and a.f[0]==p.STEM and p.original(b.f) and b.f[0]==p.RACHIS,
                     "wrong W donor component")
                kind,pts=wc.classify(a,b,False)
                rows.append((a.f[1],b.f[1],kind))
                if pts: edges[a.f,b.f]=frozenset(map(wc.point,pts))
            expected={e.sectors[1].faces:frozenset((e.pt,w.events[(i+1)%46].pt))
                      for i,e in enumerate(w.events)}
            possible=len(body.faces)*len(child.faces)
            affected=sum(type(f.f) is str for f in body.faces)*len(child.faces)
            need((possible,affected,len(rows),len(edges))==(14144544,750312,240,46) and
                 edges==expected and checksum(sorted(rows))==p.CANDIDATES,"W exact parent bin")
            proof[cast,mode]=[possible,affected,len(rows),len(edges),p.CANDIDATES]
    return [[*key,*row] for key,row in proof.items()]


def preflight(d,old,w):
    pin(d,w)
    parent=mapmesh(old,lift)
    shape_ids(parent)
    exact_old=mapmesh(parent,back)
    need(tuple(exact_old)==tuple(old),"legacy original typed projection")
    need(len(parent.dense)==5780 and parent.dense[4826]==S(5020) and parent.dense[5487]==S(5361)
         and all(parent.dense[i]==S(i) and parent.exact[S(i)]==parent.rounded[S(i)]==d.pos[S(i)]
                 for i in GUARD) and
         all(parent.tri[f]==d.tri[f] for f in p.SPINE),"immutable W guard/physical source")
    support={v for f in p.SPINE|p.CHILD for v in d.tri[f]}
    need(support==p.RETIRED|set(p.RIMS[0])|set(p.RIMS[1]) and len(support)==71 and
         checksum(sorted(p.SPINE|p.CHILD))=="6beb2846c28c6fb07a9445d129e01ba7fbbb93cca3167a49e00910498a38f86c"
         and len(p.SPINE)==21 and len(p.CHILD)==91,"W removes buried and crossed")
    need(set(parent.fragment.values()).isdisjoint(p.SPINE|p.CHILD) and
         set(p.CHILD_F).isdisjoint(parent.tri) and
         not any(v[0]==p.RACHIS for v in parent.exact if p.original(v)),"W source alias")
    pair_bin(d,parent,w)
    return parent


def allocation(old):
    dense=list(old.dense)
    for i,k in enumerate(HOLES):
        need(dense[k]==S(k),"W retiring slot back-pointer")
        dense[k]=E(i)
    tail=(*(W(i) for i in range(614) if W(i) not in p.RETIRED),*(E(i) for i in range(5,46)))
    need(len(tail)==615 and checksum([[v,i] for i,v in enumerate(tail,5780)])
         =="50ed61fd78288f6f50a53ef4487ba7fdf2ce4bc15daae2ceaa0f041667c55f6c","W canonical append")
    return (*dense,*tail)


def restage(d,old,w):
    prev=preflight(d,old,w)
    iso=w.mesh
    exact={v:q for v,q in prev.exact.items() if v not in p.RETIRED}
    exact.update((W(i),d.pos[W(i)]) for i in range(614) if W(i) not in p.RETIRED)
    cast={v:prev.rounded.get(v,q) for v,q in exact.items()}
    for e in w.events:
        need(e.pid not in exact,"new W namespace collision")
        exact[e.pid]=e.pt
        cast[e.pid]=tuple(map(g.round32,e.pt))
    tri={f:t for f,t in prev.tri.items() if f not in p.SPINE}
    tri.update((f,d.tri[f]) for f in p.CHILD_F if f not in p.CHILD)
    tri.update((f,iso.tri[f]) for f in iso.fragment)
    return g.Mesh(exact,cast,tri,allocation(prev),prev.fragment|iso.fragment,prev.interior|iso.interior)


def provenance(d,old,w,m):
    shape_ids(m)
    prev=mapmesh(old,lift)
    expected=allocation(prev)
    inverse=s0.packing(m.dense)
    # Deep label typing before comparison, then the canonical dense and reverse lists.
    s0.verify_packing(m.dense,inverse,expected)
    need(all(type(i) is int and v==expected[i] for v,i in inverse),"owner-qualified inverse")
    live=prev.exact.keys()-p.RETIRED
    child={W(i) for i in range(614)}-p.RETIRED
    need(m.exact.keys()==m.rounded.keys()==set(expected)==live|child|{e.pid for e in w.events}
         and len(set(expected))==len(expected)==6395,"W original point inventory")
    need(all(m.exact[v]==prev.exact[v] and m.rounded[v]==prev.rounded[v] and m.dense[k]==v
             for k,v in enumerate(prev.dense) if v in live),"prior point modified")
    need(all(m.exact[v]==m.rounded[v]==d.pos[v] for v in child),"W retained point modified")
    need(m.exact[W(613)]==d.pos[W(922)] and W(922) not in m.exact and W(613)!=W(922),
         "terminal typed identity")
    need(all(m.exact[e.pid]==e.pt and m.rounded[e.pid]==tuple(map(g.round32,e.pt))
             for e in w.events),"W nearest-even cast")
    prev_faces=tuple(f for f in prev.tri if f not in p.SPINE)
    child_faces=tuple(f for f in p.CHILD_F if f not in p.CHILD)
    tail=(*child_faces,*w.mesh.fragment)
    need(checksum(tail)=="7b7675805fcd19fe4a10a75fe8fc1442900ea2713ef96143c5747b1df45e07e6" and
         tuple(m.tri)==(*prev_faces,*tail),"W canonical face order")
    need(all(m.tri[f]==prev.tri[f] for f in prev_faces) and all(m.tri[f]==d.tri[f] for f in child_faces),
         "W ordered original corners")
    need(m.fragment==prev.fragment|w.mesh.fragment and m.interior==prev.interior|w.mesh.interior and
         all(m.tri[f]==w.mesh.tri[f] for f in w.mesh.fragment),"W fragment/interior lineage")
    need(checksum([[f,m.fragment[f],m.tri[f]] for f in w.mesh.fragment])
         =="83d7230e0329dd05e1bae7b028b15b96c92a2c3e64ebedd8ae035cb9f45f9ec0" and
         tuple(map(len,(prev_faces,child_faces,w.mesh.fragment)))==(11535,1133,118),
         "W crossed and retained provenance")
    lookup=dict(inverse)
    raw=b"".join(struct.pack("<III",*(lookup[v] for v in m.tri[S(i)])) for i in p.PROTECTED_F)
    for pos in (m.exact,m.rounded):
        packed=b"".join(struct.pack("<fff",*(x/B for x in pos[m.dense[i]])) for i in p.PROTECTED_V)
        need(sha256(raw+packed).hexdigest()==p.PROTECTED,"protected upper stem")


def oriented_w(m,w,prior):
    body=wc.shell(p.STEM,None,m.tri.items(),m.exact)
    wc.connected([body])
    darts={(v,w):f for f,t in m.tri.items() for v,w,_ in rotations(t)}
    counts=[len(body.points),len(darts)//2,len(m.tri)]
    need(counts==[6395,19179,12786] and body.points.keys()==m.exact.keys(),"W connected sphere")
    for site in (*prior,w):
        for i,e in enumerate(site.events):
            pair=site.events[i-1].pid,e.pid
            incident=tuple(m.fragment[darts[k]] for k in (pair,pair[::-1]))
            want=e.sectors[0].faces if site is w else tuple(map(S,e.sectors[0].faces))
            need(incident==want,"W preservation of all oriented seams")
    return counts


def validate(a,b,d,prior,old,w,m):
    provenance(d,old,w,m)
    count=oriented_w(m,w,prior)
    native=mapmesh(m,back)
    throat={}
    for k,(label,pos) in enumerate((("exact",m.exact),("rounded",m.rounded))):
        legacy=getattr(native,label)
        throat[label]=[]
        for site in prior:
            donor=b if site.name=="P4" else a
            opt={"site":s2.p2} if site.name=="P2" else {}
            site.g.rims(site.events,native,**opt)
            qopt={"delta":s2.p2.DELTA} if opt else {}
            need(all(site.g.quality(legacy,native.tri[f],norm(j.p1.xyz(donor,src)),**qopt)
                     for f,src in site.mesh.fragment.items()),"old fragment drift")
            if site.name in ("P3","P4"):
                results=[site.g.throat(donor,legacy,native.tri,row=n) for n in (4,5)]
                need(results==[site.throats[str(n)][k] for n in (4,5)],"prior paired throats")
                throat[label].extend(results)
            else:
                result=site.g.throat(donor,legacy,native.tri,**opt)
                need(result==site.throats[k],"prior throat")
                throat[label].append(result)
        g.rims(w.events,m)
        need(all(g.quality(pos,m.tri[f],norm(p.xyz(d,src))) for f,src in w.mesh.fragment.items()),
             "W old support orientation and floors")
        result=g.throat(d,pos,m.tri)
        need(result==w.throats[k] and result[1]==W(120),"W continuous throat")
        throat[label].append(result)
        if k:four.ulp_negatives(b,native)
    terms=[site.checks["volume6"] for site in (*prior,w)]
    volume=[sum(g.vol6(pos,t) for t in m.tri.values()) for pos in (m.exact,m.rounded)]
    stem=terms[0][0]
    need(all(t[0]==stem and 0<t[2]<t[1] for t in terms) and
         volume==[sum(x[k] for x in terms)-6*stem for k in (3,4)] and
         volume[0]==stem+sum(t[1]-t[2] for t in terms) and
         abs(volume[0]-volume[1])<=sum(t[-1] for t in terms),"W rational inclusion-exclusion")
    d0,n0=volume[0].denominator,volume[0].numerator
    need(10**4575<=d0<10**4576 and 10**4647<=abs(n0)<10**4648,"known W exact bit scale")
    return dict(sphere=count,volume6=volume,throats=throat,visual=VISUAL,protected=p.PROTECTED)


def intrude(d,m,pos):
    f,h=p.tag(W(94),0),p.tag(S(2725),1)
    t,u=m.tri[f],m.tri[h]
    target=g.coordinates(pos,u)
    anchor=tuple(Q(x+y+998*z,1000) for x,y,z in zip(*target))
    moved=g.at(anchor,sub(anchor,pos[W(48)]),Q(1,1000))
    if pos is m.rounded:moved=tuple(map(g.round32,moved))
    bad={**pos,E(24):moved}
    hit=p.plane_hit(moved,pos[W(48)],target)
    width=g.dist2(pos[E(24)],moved)
    need(hit and min(p.bary(target,hit))>0 and Q(7622*B,10**9)**2<width<Q(7623*B,10**9)**2
         and dot(norm(g.coordinates(bad,t)),norm(p.xyz(d,W(94))))>0 and set(t).isdisjoint(u)
         and wc.classify(wc.face(f,t,g.coordinates(pos,t)),wc.face(h,u,target),True)==("apart",()),
         "W true nudge baseline")
    body=wc.shell(p.STEM,None,m.tri.items(),bad)
    for enum in (wc.sweep,wc.by_bvh):
        x,y=next((x,y) for x,y in enum(body,body) if {x.f,y.f}=={f,h})
        k,ends=wc.classify(x,y,True)
        need(k=="segment" and hit in map(wc.point,ends),"W negative has no strict crossing")
    return {f:(E(24),moved,h,ends)}


def receipt(a,b,d,prior,old,w,m):
    checks=validate(a,b,d,prior,old,w,m)
    for cast in (m.exact,m.rounded):wc.negatives(d,w.events,m)
    obj=dict(parent=OLD,parentLocal=OLD_LOCAL,isolated=SOURCE,isolatedLocal=ISO_LOCAL,
             original=p.GEOMETRY,component=[p.STEM,p.RACHIS],biological=[x[:3] for x in d.owners],
             retiredFaces=sorted(p.SPINE|p.CHILD),proofOnly=sorted(w.mesh.interior.items()),
             checks=checks,events=w.events,slots=m.dense,inverse=s0.packing(m.dense),
             emitted=[[v,m.rounded[v]] for v in m.dense if type(v) is str],
             fragment=[[f,src,m.tri[f]] for f,src in w.mesh.fragment.items()],
             controls=[intrude(d,m,pos) for pos in (m.exact,m.rounded)])
    wire=codec.project(obj)
    need(checksum(wire["checks"]["volume6HexV1"])==HEX_PIN and
         codec.read(wire)==checks["volume6"],"exact W codec round trip")
    return wire


def local_packet():
    a,b,d,prior,old,w=prepare()
    m=restage(d,old,w)
    return (a,b,d,prior,old,w,m),receipt(a,b,d,prior,old,w,m)


def local_report():
    return local_packet()[1]
