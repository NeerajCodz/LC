"""Whole-lower wyxlsqc acceptance replay, original represented donor only.

Exact AABB sweep and independently structured BVH. Inputs are the untouched
vegetation plus the sealed wyxlsqc constructor; no old ledger or view data.
"""
from collections import Counter, defaultdict
from fractions import Fraction as Q
from hashlib import sha256
from itertools import combinations_with_replacement
import math
import sys
from typing import NamedTuple

from . import graft_w as g
from . import lower_wyx as p
from .lower_wyx import B, sub, cross, dot, norm, rotations, need


class Face(NamedTuple):
    f: object
    ids: tuple
    xyz: tuple
    box: tuple
    denominator: int
    n: tuple
    c: int


class Shell(NamedTuple):
    name: str
    parent: str | None
    points: dict
    faces: tuple
    box: tuple


def bounds(points):
    return tuple((min(x), max(x)) for x in zip(*points))


def intersects(a,b):
    return all(q0 <= p1 and p0 <= q1 for (p0,p1),(q0,q1) in zip(a,b))


def clean(x,y,z,w):
    k = math.gcd(x,y,z,w) * (1 if w > 0 else -1)
    return x//k, y//k, z//k, w//k


def face(f, ids, xyz):
    w = math.lcm(*(v.denominator for q in xyz for v in q))
    xyz_int = tuple(tuple(int(x*w) for x in q) for q in xyz)
    n = norm(xyz_int)
    s = math.gcd(*n)
    need(s > 0, "degenerate triangle")
    n = tuple(v//s for v in n)
    return Face(f, ids, xyz_int, bounds(xyz), w, n, dot(xyz_int[0],n))


def shell(name, parent, tris, points):
    entries = tuple(tris)
    faces = tuple(face(f,t,tuple(points[i] for i in t)) for f,t in entries)
    pts = {v: points[v] for _,t in entries for v in t}
    return Shell(name,parent,pts,faces,bounds(pts.values()))



def inventory(d,m=None,pos=None):
    """The component map changes; none of the biological parents change."""
    arr = []
    for oi,owner in enumerate(d.owners):
        tag,role,parent,_,_ = owner
        points,triangles = p.decode((owner,))
        if role=='stem':
            ranges = (range(9648), *(range(9648+i*312,9960+i*312) for i in range(6)))
            names = ((tag,parent), *((f'{tag}:prickle{i}',tag) for i in range(6)))
        elif role=='rachis':
            ranges = (range(1224), *(range(1224+i*120,1344+i*120) for i in range(5)))
            component = p.STEM if m and tag==p.RACHIS else tag
            names = ((tag,parent), *((f'{tag}:petiolule{i}',component) for i in range(5)))
        else:
            ranges = (range(len(triangles)),)
            names = ((tag,f'{parent}:petiolule{(oi-2)%6}'),)
        need(sum(map(len,ranges))==len(triangles),'owner spans')
        for span,(name,parent) in zip(ranges,names,strict=True):
            if m and name==p.RACHIS:
                continue
            if m and name==p.STEM:
                arr.append(shell(name,parent,m.tri.items(),pos))
            else:
                entries=(((tag,i),triangles[tag,i]) for i in span)
                arr.append(shell(name,parent,entries,points))
    need(len(arr)==(39 if m else 40) and sum(len(s.faces) for s in arr)==(75078 if m else 75072),
         'whole-lower inventory')
    return arr


def sweep(a,b):
    """Sweep the Y intervals. Entries at a common boundary precede removals."""
    one = a is b
    events = []
    for side, s in enumerate((a,) if one else (a,b)):
        for i,f in enumerate(s.faces):
            lo, hi = f.box[1]
            events.extend(((lo,0,side,i),(hi,1,side,i)))
    active = [{},{}]
    for _, opening, side, i in sorted(events):
        faces = (a,b)[side].faces
        f=faces[i]
        if opening:
            del active[side][i]
            continue
        peers = active[side if one else 1-side]
        faces2 = (a,b)[side if one else 1-side].faces
        for j in peers:
            other=faces2[j]
            if intersects(f.box,other.box):
                yield ((other,f) if i > j else (f,other)) if one else (
                    (other,f) if side else (f,other))
        active[side][i]=None


class Branch(NamedTuple):
    box: tuple
    leaves: tuple
    split: tuple


def make_bvh(indexed):
    box=tuple((min(f.box[k][0] for _,f in indexed),
               max(f.box[k][1] for _,f in indexed)) for k in range(3))
    if len(indexed)<=6:
        return Branch(box,tuple(indexed),())
    k=max(range(3),key=lambda i:box[i][1]-box[i][0])
    ranked=sorted(indexed,key=lambda i_f:sum(i_f[1].box[k]))
    mid=len(ranked)//2
    return Branch(box,(),(make_bvh(ranked[:mid]),make_bvh(ranked[mid:])))


def by_bvh(a,b):
    """Query each left triangle against an exact right median-split BVH."""
    yield from query(a,b,make_bvh(list(enumerate(b.faces))))


def query(a,b,tree):
    one=a is b
    for i,f in enumerate(a.faces):
        stack=[tree]
        while stack:
            branch=stack.pop()
            if not intersects(f.box,branch.box):
                continue
            if branch.leaves:
                for j,other in branch.leaves:
                    if (not one or i<j) and intersects(f.box,other.box):
                        yield f,other
            else:
                stack.extend(branch.split)


def ids(pair):
    a,b=pair
    return a.f,b.f


def scaled(f,D):
    if f.denominator==D:
        return f
    s=D//f.denominator
    return f._replace(xyz=tuple(tuple(x*s for x in a) for a in f.xyz), c=f.c*s,
                      denominator=D)


def coplanar(a,b,common):
    # An oriented edge of one triangle supports and separates the other.
    # Exact line overlap distinguishes point, shared edge, and area overlap.
    for x,y in ((a,b),(b,a)):
        for r,s,_ in rotations(x.xyz):
            e=sub(s,r)
            n=cross(x.n,e)
            h=[dot(v,n)-dot(r,n) for v in y.xyz]
            if max(h)<0:
                need(not common,'disjoint shared index')
                return 'apart',()
            if max(h)!=0:
                continue
            k=next(i for i,u in enumerate(e) if u)
            vals=[v[k] for v,u in zip(y.xyz,h) if not u]
            lo=max(min(vals),min(r[k],s[k]))
            hi=min(max(vals),max(r[k],s[k]))
            if lo>hi:
                need(not common,'disjoint shared index')
                return 'apart',()
            if lo==hi and len(common)==1:
                return 'vertex',()
            if lo<hi and len(common)==2:
                return 'edge',()
            raise ValueError(('nonindexed coplanar contact',a.f,b.f))
    raise ValueError(('excess coplanar area',a.f,b.f))


def classify(a,b,same):
    """Exact affine predicates on integer homogeneous coordinates.

    Only a pair using rational new points needs a pair-local scale, so
    untouched pairs never suffer a global common-denominator blowup.
    """
    shared=tuple(v for v in a.ids if v in b.ids) if same else ()
    D=math.lcm(a.denominator,b.denominator)
    if D!=1:
        a,b=scaled(a,D),scaled(b,D)
    if not shared:
        sa=[dot(a.n,p0)-a.c for p0 in b.xyz]
        sb=[dot(b.n,p0)-b.c for p0 in a.xyz]
        if (min(sa)>0 or max(sa)<0 or min(sb)>0 or max(sb)<0):
            return 'apart',()
    u=cross(a.n,b.n)
    if u==(0,0,0):
        return coplanar(a,b,shared)
    if len(shared)==2:
        return 'edge',()
    if len(shared)==1:
        # Shared-tip cones leave only an excess common ray if all nonzero
        # signs of the projected edge restrictions agree.
        seen=0
        for t in (a,b):
            r,s,x=rotations(t.xyz)[t.ids.index(shared[0])]
            for e0 in (sub(s,r),sub(r,x)):
                h=dot(cross(t.n,e0),u)
                if h:
                    if seen*h<0:
                        return 'vertex',()
                    seen=h
        raise ValueError(('excess vertex contact',a.f,b.f))
    need(not shared,'duplicate triangle')
    # Parameterize the common plane line, clip against six side halfspaces.
    k=max(range(3),key=lambda i:abs(u[i]))
    i,j=(k+1)%3,(k+2)%3
    W=u[k];P=[0,0,0]
    P[i]=a.c*b.n[j]-b.c*a.n[j];P[j]=b.c*a.n[i]-a.c*b.n[i]
    if W<0:
        W=-W;P=[-x for x in P];u=tuple(-x for x in u)
    lo=hi=None
    for t in (a,b):
        for r,s,_ in rotations(t.xyz):
            n=cross(t.n,sub(s,r))
            val=dot(n,P)-W*dot(n,r);d=dot(n,u)
            if d>0 and (lo is None or -val*lo[1]>d*lo[0]):
                lo=(-val,d)
            elif d<0 and (hi is None or val*hi[1]<-d*hi[0]):
                hi=(val,-d)
            elif not d and val<0:
                return 'apart',()
            if lo is not None and hi is not None and lo[0]*hi[1]>hi[0]*lo[1]:
                return 'apart',()
    need(lo is not None and hi is not None,'unbounded clip')
    pts=tuple(sorted({clean(*(P[k]*v+u[k]*q for k in range(3)),W*v*D) for q,v in (lo,hi)}))
    if len(pts)==1:
        return 'point',pts
    need(min(sa)<0<max(sa) and min(sb)<0<max(sb),('nontransverse segment',a.f,b.f))
    return 'segment',pts


def point(q):
    return tuple(Q(x,q[3]) for x in q[:3])


def view(a):
    return p.Donor(a.points,{f.f:f.ids for f in a.faces},())


def clear(a,b):
    if not intersects(a.box,b.box):
        return 'box'
    for x,y in ((a,b),(b,a)):
        V=sorted(x.points,key=g.rank)
        need(all(g.side(view(y),[f.f for f in y.faces],x.points[V[i]])==0
                 for i in (0,len(V)//2,-1)),('containment',x.name,y.name))
    return 'outside'



def negatives(d,seam,m):
    # Inject the physical pre-weld S edge returning through R. Restoring it
    # alongside the R donor gives a forbidden nonindexed self-intersection.
    f,h = seam[11].sectors[1].faces
    need(f==p.S(2723) and h==p.R(53) and f not in m.tri and h not in m.tri,'retired return')
    a=face(f,d.tri[f],p.xyz(d,f))
    b=face(h,d.tri[h],p.xyz(d,h))
    key,endpoints=classify(a,b,True)
    need(key=='segment' and set(map(point,endpoints))=={seam[11].pt,seam[12].pt},
         'lost return piercing')
    # Retaining exact XYZ while replacing seam identity must be caught as
    # extra nonindexed contact, not silently treated as a common edge.
    edge=(seam[0].pid,seam[1].pid)
    f,g0=(next(t for t,s in m.fragment.items() if s in branch and set(edge)<=set(m.tri[t]))
          for branch in (p.SPINE,p.CHILD))
    for pos in (m.exact,m.rounded):
        a=face(f,m.tri[f],g.coordinates(pos,m.tri[f]))
        b=face(g0,m.tri[g0],g.coordinates(pos,m.tri[g0]))
        need(classify(a,b,True)==('edge',()),'real original seam edge')
        b=b._replace(ids=tuple(('twin'+i if i in edge else i) for i in b.ids))
        try:
            cl,_=classify(a,b,True)
        except ValueError as err:
            need('nontransverse segment' in str(err) or 'coplanar' in str(err),
                 ('irrelevant twin failure',str(err)))
        else:
            need(cl=='segment','missed seam twins')


def face_order(f):
    return (0,*f) if p.original(f) else (1,f)


def changed(t):
    return type(t.f) is str


def connected(parts):
    for s in parts:
        need(sum(g.vol6(s.points,f.ids) for f in s.faces)>0,('nonpositive volume',s.name))
        links=defaultdict(dict)
        for f in s.faces:
            for a,b,c in rotations(f.ids):
                need(b not in links[a],('repeated halfedge',s.name,f.f))
                links[a][b]=c
        need(set(links)==set(s.points) and all(a in links[b] for a,L in links.items() for b in L)
             and len(links)-sum(map(len,links.values()))//2+len(s.faces)==2,('manifold',s.name))
        todo=[next(iter(links))];visited=set()
        while todo:
            v=todo.pop()
            if v not in visited:
                visited.add(v)
                todo.extend(links[v])
        need(visited==set(links),('disconnected',s.name))
        for v,L in links.items():
            tip=first=next(iter(L));count=0
            while True:
                tip=L[tip];count+=1
                if tip==first:
                    break
            need(count==len(L),('noncyclic star',s.name,v))


def signed_witness(a,b,contacts):
    f,q,_,(lo,hi)=next(s for s in contacts if s[2]=='segment')
    av,bv=view(a),view(b)
    sides=[]
    center=tuple((u+v)/2 for u,v in zip(point(lo),point(hi)))
    for X,Y,x,y in ((av,bv,f,q),(bv,av,q,f)):
        tight=p.xyz(Y,y);own=p.xyz(X,x)
        n=norm(tight)
        left=min(own,key=lambda v:dot(n,v))
        right=max(own,key=lambda v:dot(n,v))
        signs=[]
        for toward, wanted in ((left,1),(right,0)):
            for bits in range(4,40,4):
                u=g.at(center,sub(toward,center),Q(1,1<<bits))
                need(min(p.bary(own,u))>0,('not parent interior',f,q))
                try:
                    side=g.side(Y,Y.tri,u)
                except ValueError as err:
                    if str(err)=='sample on boundary':
                        continue
                    raise
                if side==wanted:
                    signs.append((wanted,u));break
            else:
                raise ValueError(('no inside/outside test witness',a.name,b.name,x,y))
        sides.append(signs)
    return [f,q,sides]


def loop(a,b,contacts):
    graph=defaultdict(set)
    points=Counter()
    for f,h,kind,pts in contacts:
        if kind=='point':
            points.update(pts)
            continue
        v,w=pts
        need(w not in graph[v] and w!=v,('duplicate segment',a.name,b.name,f,h))
        graph[v].add(w);graph[w].add(v)
    need(graph and all(len(v)==2 for v in graph.values()),('cycle degree',a.name,b.name))
    todo=[next(iter(graph))];seen=set()
    while todo:
        v=todo.pop()
        if v not in seen:
            seen.add(v);todo.extend(graph[v])
    need(seen==set(graph) and set(points)<=seen,('disconnected/extra contact',a.name,b.name))
    if b.name.endswith(':petiolule4'):
        tag=b.name.split(':')[0]
        p0=(*a.points[tag,613],1)
        need(points=={p0:118} and p0==(*b.points[tag,922],1) and len(seen)==20,
             ('changed terminal center',a.name,b.name))
    else:
        need(not points,('new point contact',a.name,b.name))
    return [len(seen),sum(points.values()),signed_witness(a,b,contacts)]



def provenance(a,b,rows):
    """Reconstruct pre-weld oriented candidate ledger for each physical pair.

    Prickles predate the first rachis in the ordered inventory. In their
    case any original R/prickle pairs require reversal before comparison.
    Ignore only the union's self bin: it is checked directly at every face.
    """
    result = defaultdict(list)
    if a is b:
        return {}
    for i,j,relation in rows:
        need(p.original(i) and p.original(j), 'new cross-component candidate')
        left = i[0] if a.name==p.STEM else a.name
        right = b.name
        if left==p.RACHIS and right.startswith(p.STEM+':prickle'):
            left,right,i,j = right,left,j,i
        result[left,right].append((i[1],j[1],relation))
    return {key:sha256(p.serialize(sorted(values)).encode()).hexdigest()
            for key,values in result.items()}


def ledger(parts, method):
    connected(parts)
    trees={s.name:make_bvh(list(enumerate(s.faces))) for s in parts} if method=='bvh' else {}
    records={}
    totals=Counter()
    for i,(a,b) in enumerate(combinations_with_replacement(parts,2)):
        same=a is b
        linked=(a.name==b.parent)
        n,m=len(a.faces),len(b.faces)
        universe=n*(n-1)//2 if same else n*m
        x=sum(changed(f) for f in a.faces)
        y=sum(changed(f) for f in b.faces)
        changed_universe=(universe-(n-x)*(n-x-1)//2 if same else universe-(n-x)*(m-y))
        pair_ids=[]
        contacts=[];cl=Counter();old=Counter();new=Counter()
        if intersects(a.box,b.box):
            iterator=query(a,b,trees[b.name]) if method=='bvh' else sweep(a,b)
            for f,q in iterator:
                key,pts=classify(f,q,same)
                cl[key]+=1
                modified=changed(f) or changed(q)
                (new if modified else old)[key]+=1
                pair_ids.append((f.f,q.f,key))
                if pts:
                    need(not modified and not same and linked,
                         ('surprise contact',a.name,b.name,f.f,q.f,key,pts))
                    contacts.append((f.f,q.f,key,pts))
        pair_ids.sort(key=lambda row:(face_order(row[0]),face_order(row[1])))
        need(all(x[:2]!=y[:2] for x,y in zip(pair_ids,pair_ids[1:])),('duplicate pairs',a.name,b.name))
        contacts.sort(key=lambda row:(face_order(row[0]),face_order(row[1])))
        cy=loop(a,b,contacts) if linked else None
        if same:
            relation='indexed_only'
        elif not linked:
            need(not contacts,'nondeclared contact')
            relation=clear(a,b)
        else:
            relation='crossing'
        counts=dict(cl, candidates=len(pair_ids), universe=universe, culled=universe-len(pair_ids),
                    alteredUniverse=changed_universe, alteredChecked=sum(new.values()))
        totals.update(counts)
        origins=provenance(a,b,pair_ids)
        records[a.name,b.name]=dict(**counts,physical=[[x,y,h] for (x,y),h in sorted(origins.items())], altered=dict(sorted(new.items())), unaffected=dict(sorted(old.items())),
                                   contacts=contacts, relation=relation, cycle=cy,
                                   candidatesSHA256=sha256(p.serialize(pair_ids).encode()).hexdigest())
        if i%220==0:
            print(f'{method}: {i+1} bins, {totals["candidates"]} candidates',file=sys.stderr,flush=True)
    nf=sum(len(s.faces) for s in parts)
    need(totals['universe']==nf*(nf-1)//2 and totals['culled']+totals['candidates']==totals['universe'],
         'universe coverage')
    return records,dict(totals)



def compare(base,current):
    s,r = p.STEM,p.RACHIS
    need(len(base)==820 and len(current)==780,'bin count')
    need(set(current)=={k for k in base if r not in k},'missing post bin')
    need(base[s,r]['physical']==[[s,r,p.CANDIDATES]] and
         base[s,r]['candidates']==240 and base[s,r]['segment']==46 and
         base[s,r]['cycle'][:2]==[46,0], 'original crossing')
    selfbin=current[s,s]
    need(not selfbin['contacts'] and selfbin['relation']=='indexed_only' and
         selfbin['alteredChecked']>0,'grafted self contact')
    for ab,now in current.items():
        if s not in ab:
            need(base[ab]==now,('unaffected bin',ab))
            continue
        if ab==(s,s):
            continue
        _,b=ab
        before = base[s,b], base.get((r,b),base.get((b,r)))
        physical = sorted(item for row in before for item in row['physical'])
        need(now['physical']==physical and not now['alteredChecked'],
             ('physical pair projection',ab))
        expected = [row for row in before if row['contacts']]
        need(len(expected)<=1,'unexpected triple attachment')
        need(now['contacts']==(expected[0]['contacts'] if expected else []) and
             now['cycle']==(expected[0]['cycle'] if expected else None),
             ('changed contacts or witnesses',ab))
        need(now['relation'] in (('crossing',) if expected else ('box','outside')),
             ('unexpected relation',ab))
    for i,n in enumerate((28,28,36,36,20)):
        link=current[s,f'{r}:petiolule{i}']
        need(link['cycle'][:2]==[n,118 if i==4 else 0] and
             all(f[0]==h[0]==r for f,h,_,_ in link['contacts']), 'petiolule ancestry')
    terminal=f'{r}:petiolule4'
    need(current[s,terminal]['physical']==[[r,terminal,
        '8753ff656e2cc443983d26e0cac1ba318c5680d9c55e123412b674750a6e625a']],
         'terminal ancestry digest')
    blade='gckplws'
    need(base[s,blade]['relation']==base[r,blade]['relation']=='box' and
         current[s,blade]['relation']=='outside' and not current[s,blade]['candidates'],
         'combined box requires bidirectional containment')
    need(sum(v['cycle'] is not None for v in current.values())==38,'38 surviving links')
    need(sum(v['relation'] in ('box','outside') for v in current.values())==703,'703 clear nonlinks')


def main(mode):
    need(mode in ('sweep','bvh'),'mode')
    d=p.donor();s=p.cut(d);m=g.graft(d,s)
    g.audit(d,s,m);negatives(d,s,m)
    base,bt=ledger(inventory(d),mode)
    need(bt['segment']==2078 and bt['point']==354 and bt['candidates']==736612,
         ('unexpected original census',bt))
    # Bind each independently classified exact intersection to its own
    # physical event pair. No coordinate-only reconciliation.
    source=base[p.STEM,p.RACHIS]['contacts']
    original={(f,h):frozenset(map(point,ends)) for f,h,kind,ends in source
              if kind=='segment'}
    reconstructed={e.sectors[1].faces:frozenset((e.pt,s[(i+1)%len(s)].pt))
                   for i,e in enumerate(s)}
    need(len(original)==len(source)==46 and original==reconstructed,
         'independent contacts disagree with weld')
    evidence={}
    for name,pos in [('exact',m.exact),('binary32',m.rounded)]:
        now,totals=ledger(inventory(d,m,pos),mode)
        compare(base,now)
        need(totals['segment']==2032 and totals['point']==354 and totals['alteredChecked']>0,
             ('post graft only original contacts',totals))
        print(f'{mode}/{name} complete {totals}',file=sys.stderr,flush=True)
        evidence[name]=dict(totals=totals,bins=[[a,b,v] for (a,b),v in now.items()])
    return dict(geometry=p.GEOMETRY, protected=p.lock(d), rootCut=len(s), biological=[t[:3] for t in d.owners],
                original=dict(totals=bt,
                bins=[[a,b,v] for (a,b),v in base.items()]), output=evidence)


if __name__=='__main__':
    need(len(sys.argv)==2, 'specify sweep or bvh only')
    print(p.serialize(main(sys.argv[1])))
