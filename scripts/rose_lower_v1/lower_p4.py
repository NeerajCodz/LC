"""P4 weld donor: exact preflight 92b563d only. Not an original-source pass.

Adapted from the 42e976d HOLD probe, with explicit separate owner bytes.
Coordinates are integer or rational ticks of 2^-85 m.
"""
from collections import Counter, defaultdict
from fractions import Fraction as Q
from hashlib import sha256
import struct
from typing import NamedTuple

from ..rose_p1.lower_p1 import (
    B, BLOB, PROTECTED, PROTECTED_F, PROTECTED_V, Donor,
    bary, boundary, cross, donor as original_donor, dot, edge_at,
    lift, need, norm, plane_hit, rotations, serialize, sub, xyz,
)
from ._source_lock import check_sources


def original():
    # Obtain the same checked original donor; preserve this site's own lock.
    check_sources("p4b")
    d = original_donor()
    _lock(d, False)
    return d


ORIGINAL = '2e813f56dff401f63346b70676c0c19e35c24fd4b15f92987c0eab74d3fbdbf1'
TABLE = '9d77fdebc43c98ca4243759770c4659c8725847dc443e698490f34ff58b7f463'
CROSSED = (6066, 6067, 6068, 6069, 6071, 6114, 6115, 6116, 6117, 6118, 6119)
SIDE = (*range(10944, 10968), 10978)
BURIAL = (*range(10896, 10944), *range(11184, 11208, 2))
RIMS = ((3033, 3034, 3035, 3060, 3084, 3083, 3082, 3081, 3057),
        (5494, 5505, 5504, 5503, 5502, 5501, 5500, 5512, 5499, 5498, 5497, 5496, 5495))
SPINE = set(CROSSED)
BURIED = set(BURIAL)
CHILD = set(SIDE) | BURIED
RETIRED = {3058, 3059, *range(5458, 5494), 5614}
GUARD = (*range(3000, 3120), *range(5458, 5616))
STAR = (10928, 10929, 10931, 10952, 10954, 10955)
PRE = '92b563da12fd338546be8d1329c390762925768e'
BEFORE = struct.pack('<III', 0xbbaec5e7, 0x3e19a665, 0xba274504)
AFTER = struct.pack('<III', 0xbbae6283, 0x3e19aa1e, 0xba25be4d)
GEOMETRY = '9acac70c02149a07660abb4eecc9c5ae773fe4ecc4f11cc0914a6efabece56af'
EVENTS = '768fae84c34f3e5e89f96f49c08bdf3dae7bda2bb8f4d05ae9a931bc2b85f708'
CAST = '619d54fd9cdfa90cb25e32555eecaaafaeaddf35253120d48e222302c384a66e'


class Sector(NamedTuple):
    faces: tuple
    bary: tuple


class Event(NamedTuple):
    pid: str
    pt: tuple
    edge: tuple
    sectors: tuple


def candidate(source):
    """Replace exactly three little-endian words in a separate owner frame."""
    _lock(source, False)
    tag, role, parent, pb, tb = source.owners[0]
    start = 5487*12
    need(pb[start:start+12] == BEFORE, 'base words')
    updated = pb[:start] + AFTER + pb[start+12:]
    pos = list(source.pos)
    pos[5487] = tuple(map(lift, struct.unpack('<fff', AFTER)))
    d = Donor(pos, source.tri.copy(), ((tag,role,parent,updated,tb), *source.owners[1:]))
    lock(d)
    need([v for v,x in enumerate(d.pos) if x != source.pos[v]] == [5487], 'source delta')
    return d


def donor():
    return candidate(original())


def lock(d):
    return _lock(d, True)


def _lock(d, revised):
    owner_map = serialize([o[:3] for o in d.owners]).encode()
    need(sha256(owner_map).hexdigest() ==
         '703c092044add2dc4f23760356b52c99ec5473f1009c33d2dfc0bea998d46cd6',
         'owner roles or parent links')
    need(len(d.owners) == 19 and d.owners[0][:3] == ('vcavqwu', 'stem', None),
         "organ identity")
    lengths = {"stem": (69288,138240), "rachis": (11088,21888), "leaflet": (23256,46464)}
    need(all(type(pb) is bytes and type(tb) is bytes and (len(pb),len(tb))==lengths[role]
             for _,role,_,pb,tb in d.owners), 'owner spans')
    digest = sha256()
    for name, _, _, pb, tb in d.owners:
        digest.update(name.encode("ascii") + pb + tb)
    need(digest.hexdigest() == (GEOMETRY if revised else ORIGINAL),
         "candidate bytes" if revised else "original bytes")
    pb, tb = d.owners[0][-2:]
    need(len(d.pos) == 5774 and len(d.tri) == 11520, "geometry count")
    # Do not re-round to compare: even a sub-ULP movement invalidates a donor.
    need(all(all(type(x) is int for x in a) and a == tuple(map(lift, b)) for a, b in
             zip(d.pos, struct.iter_unpack('<fff', pb), strict=True)), "position")
    need(all(type(i) is int for t in d.tri for i in t) and
         d.tri == list(struct.iter_unpack('<III', tb)), "index order")

    need(tuple(i for i,t in enumerate(d.tri) if 5487 in t) == STAR, 'physical star')
    need({i for i,t in enumerate(d.tri) if set(t)&RETIRED} ==
         (SPINE | CHILD)-{6115,10978}, 'return support')
    need({i for i,t in enumerate(d.tri) if set(t)<=RETIRED} == BURIED, 'burial support')
    need(d.tri[10978] == (5499,5500,5512) and d.tri[10954] == (5487,5488,5500) and
         d.tri[6069] == (3034,3059,3058), 'return or causal pair')
    for rows, faces, rim in ((range(3024,3096), SPINE, RIMS[0]),
                             (range(5458,5616), SIDE+BURIAL, RIMS[1])):
        need(boundary(d.tri, faces) == rim, "directed rim")
        need(all(v in rows for f in faces for v in d.tri[f]), "outer guard")
    need(all(slab(d.pos[v]) for v in (*range(3000,3120), *range(5458,5616))),
         "reserved support")
    need({i for f in PROTECTED_F for i in d.tri[f]} == set(PROTECTED_V), "suffix")
    pin = sha256(b''.join(tb[12*i:12*i+12] for i in PROTECTED_F) +
                 b''.join(pb[12*i:12*i+12] for i in PROTECTED_V)).hexdigest()
    need(pin == PROTECTED, "suffix bytes")
    need(min(d.pos[i][1] for i in PROTECTED_V) ==
         lift(0.2115951031446457), "upper minY")
    return pin


def slab(pt):
    return (14500*B <= pt[1]*100000 <= 15726*B and
            max(abs(pt[0]),abs(pt[2])) < B >> 5)


def candidates(d):
    """All inclusive candidate boxes, not just the 38 crossing pairs."""
    def bounds(t):
        return tuple((min(v), max(v)) for v in zip(*t))

    def overlaps(a, b):
        return all(u <= z and w <= v for (u, v), (w, z) in zip(a, b))

    child = {g: bounds(xyz(d, g)) for g in range(10896, 11208)}
    box = bounds(d.pos[5458:5616])
    for f in range(9648):
        left = xyz(d, f)
        lb = bounds(left)
        if not overlaps(lb, box):
            continue
        for g, rb in child.items():
            if not overlaps(lb, rb):
                continue
            right = xyz(d, g)
            ends = set()
            for one, other in ((left, right), (right, left)):
                for a, b, _ in rotations(one):
                    p = plane_hit(a, b, other)
                    if p is not None and min(bary(other, p)) >= 0:
                        ends.add(p)
            if not ends:
                yield (f, g), None
                continue
            need(len(ends) == 2, "nontransverse P4")
            for a,b in ((left,right),(right,left)):
                signs = [dot(norm(a),sub(x,a[0])) for x in b]
                need(min(signs) < 0 < max(signs), "touch")
            x, y = ends
            direction = dot(sub(y, x), cross(norm(right), norm(left)))
            need(direction, "tangent")
            yield (f, g), ((x, y) if direction > 0 else (y, x))


def check_table(rows):
    table = [(f, g, 'segment' if hit else 'apart') for (f,g),hit in rows]
    pin = sha256(serialize(table).encode()).hexdigest()
    need(len(table) == 213 and pin == TABLE, "candidate digest")
    return pin


def sector(d, pt, pair):
    bb = tuple(bary(xyz(d, f), pt) for f in pair)
    need(all(min(w) >= 0 for w in bb), "outside donor")
    return Sector(pair, bb)


def paths(events):
    """All directed runs, including split ranges on faces 6114 and 10955."""
    n = len(events)
    runs = defaultdict(list)
    for i,e in enumerate(events):
        for f in e.sectors[1].faces:
            if f in e.sectors[0].faces:
                continue
            run = []
            while f in events[(i+len(run))%n].sectors[1].faces:
                need(len(run)<n, "cycle in a single donor")
                run.append((i+len(run))%n)
            runs[f].append(tuple(run))
    return {f:tuple(rr) for f,rr in runs.items()}


def order_on(d,events,a,b):
    axis = sub(d.pos[b],d.pos[a])
    denom = dot(axis,axis)
    need(denom, "degenerate edge")
    hits = []
    for i,e in enumerate(events):
        if e.edge == tuple(sorted((a,b))):
            t = Q(dot(sub(e.pt,d.pos[a]),axis),denom)
            need(0<t<1 and all(u+t*v==x for u,v,x in zip(d.pos[a],axis,e.pt)),
                 "not an edge event")
            hits.append((t,i))
    need(len(set(t for t,_ in hits))==len(hits), "coincident event")
    return tuple(i for _,i in sorted(hits))


def verify_cut(d, events):
    need(len(events) == len({e.pt for e in events}) == 38 and
         min(e.pt for e in events) == events[0].pt, "cut sequence")
    pairs = []
    for i,e in enumerate(events):
        prev, nxt = events[i-1], events[(i+1)%len(events)]
        a, b = e.sectors
        need(e.pid == f'P4:{i}' and prev.sectors[1].faces == a.faces and
             nxt.sectors[0].faces == b.faces and slab(e.pt), "lineage")
        need(a == sector(d, e.pt, a.faces) and b == sector(d, e.pt, b.faces) and
             edge_at(d, a) == edge_at(d, b) == e.edge, "edge/barycentric order")
        need(sum(x!=y for x,y in zip(a.faces,b.faces))==1, "non-simple switch")
        f,g = b.faces
        need(dot(sub(nxt.pt,e.pt),cross(norm(xyz(d,g)),norm(xyz(d,f)))) > 0,
             "exterior winding")
        pairs.append(b.faces)
    need(len(set(pairs)) == 38 and {f for f,_ in pairs}==set(SPINE)
         and {g for _,g in pairs}==set(SIDE), "donor support")
    runs = paths(events)
    need({f for f,rr in runs.items() if len(rr)>1} == {6114,10955}, "split paths")
    for f,rr in runs.items():
        need(sum(map(len,rr))==sum(f in pair for pair in pairs), "lost path")
        for run in rr:
            indices = (*run,(run[-1]+1)%38)
            at_boundary = [i for i in indices if set(events[i].edge)<=set(d.tri[f])]
            need(at_boundary==[indices[0],indices[-1]], "path endpoints")
    # Both returns are actual points on the same boundary edge, not the
    # same event. Their order on the donor need not match seam order.
    doubles = {e for e,n in Counter(e.edge for e in events).items() if n>1}
    need(doubles=={(5499,5500),(3057,3082)} and
         order_on(d,events,5499,5500)==(13,11) and
         order_on(d,events,3057,3082)==(21,27), "return order")
    need(runs[10978]==((11,12),) and pairs[11:13]==[(6069,10978),(6066,10978)]
         and runs[10955]==((10,),(13,)) and runs[6114]==((19,20),(27,))
         and runs[6115]==((21,22,23,24,25,26),), "wrong return")
    for f,first,last in ((10978,11,13),(6115,21,27)):
        a,b=events[first],events[last]
        need(a.edge==b.edge, "different return edge")
        for j in range(first+1,last):
            point = events[j].pt
            need(min(bary(xyz(d,f),point))>0 and norm((a.pt,point,b.pt))!=(0,0,0),
                 "shortcut")
    need(sha256(serialize(events).encode()).hexdigest()==EVENTS, "event seal")


def cut(d):
    lock(d)
    out, inc = {}, {}
    rows = list(candidates(d))
    check_table(rows)
    for pair, endpoints in rows:
        if endpoints is None:
            continue
        x,y = endpoints
        need(x not in out and y not in inc, "reused endpoint")
        out[x] = y, pair
        inc[y] = pair
    need(out.keys() == inc.keys() and len(out) == 38, "cut degree")
    p = first = min(out)
    events = []
    while p in out:
        q, pair = out.pop(p)
        a, b = sector(d, p, inc[p]), sector(d, p, pair)
        events.append(Event(f'P4:{len(events)}', p, edge_at(d, a), (a, b)))
        p = q
    need(p == first and not out, "not one closed cycle")
    verify_cut(d, events)
    return tuple(events)
