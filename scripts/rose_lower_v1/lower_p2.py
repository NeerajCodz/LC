"""P2 only: one oriented two-band prickle cut, from public represented Rose.

No P1 or other seam is applied. All face and corner addresses remain original.
The inherited generator, support digest and arithmetic are read-only.
"""
from collections import Counter, defaultdict
from hashlib import sha256
from fractions import Fraction as Q
from ..rose_p1 import lower_p1 as src
from . import graft_p2 as g
from ..rose_p1 import p1_contact as c
from ..rose_p1.lower_p1 import B, need, sub, cross, dot, norm, xyz, bary, rotations

TAG = 'P2'
CHILD_NAME = 'vcavqwu:prickle2'
CANDIDATES = 'f48246314edf41a6507c7166131c9cbbb982370057e097f544d92481abe87065'
FACES = range(10272, 10584)
VERTICES = range(5142, 5300)
CROSSED = (3505, *range(3548,3554), 3596,3597,3600,3601,3644,3646,3647)
SIDE = (*range(10298,10304), 10305, *range(10312,10318), *range(10319,10324),
        10328, *range(10330,10338), 10342)
BURIED = {3598,3599,*range(10272,10298),10304,*range(10306,10312),10318,
          *range(10560,10584,2)}
RETIRED = {1776,1799,1800,1823,*range(5142,5168),5171,5172,5173,5174,5298}
SPINE = {*CROSSED,3598,3599}
CHILD = set(SIDE) | (BURIED - SPINE)
RIMS = ((1752,1777,1801,1825,1824,1847,1822,1798,1774,1775),
        (5168,5180,5179,5178,5177,5176,5175,5187,5186,5185,5184,5183,5170,5169))
GUARD = (*range(1728,1872), *VERTICES)
SLAB = (81930,95380)  # micrometres
DELTA = B >> 27
N = 42
COUNTS = (4991,14967,9978)
PIERCE = (3646,3601,10342)


def lock(d):
    digest = src.lock(d)
    need(tuple(src.boundary(d.tri,r) for r in (SPINE,CHILD)) == RIMS, 'ordered P2 rims')
    need(SPINE <= set(range(3504,3648)) and CHILD <= set(FACES), 'support faces')
    # The two outer guard rings are immutable, even in cut support.
    need({v for f in SPINE for v in d.tri[f]} <= set(range(1752,1848)) and
         {v for f in CHILD for v in d.tri[f]} <= set(VERTICES), 'support points')
    need(all(SLAB[0]*B <= d.pos[i][1]*10**6 <= SLAB[1]*B for i in GUARD), 'guard slab')
    need(d.tri[10342] == (5177,5166,5178) and d.tri[3598] == (1799,1776,1800)
         and d.tri[3599] == (1799,1800,1823), 'P2 donor')
    need({f for f in (*range(9648),*FACES) if set(d.tri[f]) <= RETIRED} == BURIED and
         {f for f in (*range(9648),*FACES) if set(d.tri[f]) & RETIRED} == SPINE | CHILD,
         'donor retirement')
    return digest


def piercing(d):
    t = xyz(d,10342)
    a,b = d.pos[1800], d.pos[1824]
    pt = src.plane_hit(a,b,t)
    need(pt is not None and pt not in (a,b) and min(bary(t,pt)) > 0,
         'no strict physical piercing')
    return pt


def precision(d, events):
    """A priori nearest-even norm bound over the convex guarded source box.

    Greatest tick exponent in each axis bounds spacing there and below.
    At a power-of-two endpoint the outgoing spacing is conservative. At zero
    the same estimate holds, since binary32 subnormal spacing is smaller.
    Each component error is at most one half of the corresponding spacing.
    """
    box = c.bounds([d.pos[i] for i in GUARD])
    step = [1 << (max(map(abs, axis)).bit_length()-24) for axis in box]
    need(step == [B>>31, B>>27, B>>30] and dot(step,step) < 4*DELTA**2,
         'roundoff enclosure')
    original = [e.pt for e in events]
    emitted = [tuple(map(g.round32,pt)) for pt in original]
    need(len(events) == N, 'preflight count')
    for a,b in zip(original, emitted, strict=True):
        for k, (lo,hi) in enumerate(box):
            need(lo <= a[k] <= hi and lo <= b[k] <= hi and
                 2*abs(a[k]-b[k]) <= step[k], 'point outside rounding envelope')
    result = dict(delta=DELTA, ulp=step, guardBox=box,
                  maxDrift2=max(map(g.dist2, original, emitted)))
    for label, pts in (('exact',original), ('binary32',emitted)):
        edge, i = min((g.dist2(pt,pts[(k+1)%N]),k) for k,pt in enumerate(pts))
        need(edge > (64*DELTA)**2, 'mandatory edge below floor')
        result[label] = (edge,i)
    return result


def contacts(d):
    """Plane-line clipping and independent inclusive edge-plane replay."""
    spine = c.shell('vcavqwu',None,((f,d.tri[f]) for f in range(9648)),d.pos)
    child = c.shell(CHILD_NAME,spine.name,((f,d.tri[f]) for f in FACES),d.pos)
    rows, cuts = [], {}
    for l,r in c.sweep(spine,child):
        kind, segment = c.classify(l,r,False)
        rows.append((l.f,r.f,kind))
        need(kind in ('apart','segment'), 'nontransverse')
        actual = set()
        for t, other in ((l.xyz,r.xyz),(r.xyz,l.xyz)):
            for a,b,_ in rotations(t):
                pt = src.plane_hit(a,b,other)
                if pt is not None and min(bary(other,pt)) >= 0:
                    actual.add(pt)
        need(actual == set(map(c.point,segment)), 'contact disagreement')
        if actual:
            a,b = actual
            orientation = dot(sub(b,a),cross(r.n,l.n))
            need(orientation != 0, 'tangent')
            cuts[l.f,r.f] = (a,b) if orientation > 0 else (b,a)
    need(len(rows)==219 and sha256(src.serialize(sorted(rows)).encode()).hexdigest()==CANDIDATES
         and len(cuts) == N, 'original candidate identity')
    return cuts


def verify_cut(d, events):
    need(len(events) == len({e.pt for e in events}) == N and
         min(e.pt for e in events)==events[0].pt, 'cut sequence')
    paths = defaultdict(list)
    transitions = Counter()
    pairs = set()
    for i,e in enumerate(events):
        incoming,outgoing = e.sectors
        nxt = events[(i+1)%N]
        need(e.pid == f'{TAG}:{i}' and incoming.faces == events[i-1].sectors[1].faces
             and outgoing.faces not in pairs, 'sector order')
        pairs.add(outgoing.faces)
        for s in e.sectors:
            need(s == src.sector(d,e.pt,s.faces) and src.edge_at(d,s) == e.edge,
                 'donor interpolation')
        which = [k for k in (0,1) if incoming.faces[k]!=outgoing.faces[k]]
        need(len(which)==1, 'simple donor switch')
        transitions[which[0]] += 1
        f,h = outgoing.faces
        need(dot(sub(nxt.pt,e.pt),cross(norm(xyz(d,h)),norm(xyz(d,f))))>0,
             'seam orientation')
        paths[f].append(i)
        paths[h].append(i)
    need(transitions == {0:14,1:28} and set(paths)==set(CROSSED+SIDE), 'partition')
    need([len(paths[f]) for f in CROSSED] == [3,3,2,3,2,5,1,3,3,3,4,4,2,4]
         and [len(paths[f]) for f in SIDE] == [1,1,1,2,1,2,2,1,1,1,3,1,2,1,
                                                1,2,2,1,2,2,1,1,2,1,2,1,2,2],
         'donor segment counts')
    for f, ids in paths.items():
        need(sum((i-1)%N not in ids for i in ids)==1, 'fragmented donor')
        path = set(ids) | {(i+1)%N for i in ids}
        need(sum(set(events[i].edge) <= set(d.tri[f]) for i in path)==2, 'incidence')
    need(paths[10342]==[11,12] and events[12].edge==(1800,1824)
         and events[12].pt==piercing(d)
         and tuple(q.faces for q in events[12].sectors)==((3646,10342),(3601,10342)),
         'second-band path lost')
    precision(d,events)


def cut(d):
    lock(d)
    out,inc = {},{}
    for pair,(a,b) in contacts(d).items():
        need(a not in out and b not in inc, 'branch')
        out[a] = b,pair
        inc[b] = pair
    need(out.keys()==inc.keys() and len(out)==N, 'degree')
    pt = start = min(out)
    events = []
    while pt in out:
        nxt,pair = out.pop(pt)
        sectors = (src.sector(d,pt,inc[pt]),src.sector(d,pt,pair))
        events.append(src.Event(f'{TAG}:{len(events)}',pt,src.edge_at(d,sectors[0]),sectors))
        pt = nxt
    need(not out and pt==start, 'not one closed loop')
    verify_cut(d,events)
    return tuple(events)


if __name__ == '__main__':
    d = src.donor()
    s = cut(d)
    print(src.serialize(dict(blob=src.BLOB, geometry=src.GEOMETRY, protected=lock(d), scale=B,
                             keys=[0,.5,1], candidateDigest=CANDIDATES, rims=RIMS,
                             events=s, precision=precision(d,s))))
