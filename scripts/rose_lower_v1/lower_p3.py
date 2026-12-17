"""Fresh, private cut of the original represented Rose vcavqwu:prickle3.

Lengths here are exact multiples of 2^-85 m. No generator, other attachment,
geometry archive, old solver or release data are modified. Run in repo/ with
Python 3.12 and Node 24.24.0. This is not a rendering/attribute adapter.
"""
from collections import Counter, defaultdict
from fractions import Fraction as Q
from hashlib import sha256
import struct
from typing import NamedTuple

from ..rose_p1.lower_p1 import (
    B, BLOB, GEOMETRY, PROTECTED, PROTECTED_F, PROTECTED_V, Donor,
    bary, boundary, cross, donor as original_donor, dot, edge_at,
    lift, need, norm, plane_hit, rotations, serialize, sub, xyz,
)
from ._source_lock import check_sources


def donor():
    # Obtain the same checked original donor; preserve this site's own lock.
    check_sources("p3")
    d = original_donor()
    lock(d)
    return d


CANDIDATES = 'd8ccdb3346c3d1c4ec53d0c90853c765b014bd5f89ccc12f26e1c63c7216b35a'
EVENTS = '120e6e620239178aa4485a4e7fef9ea758e061925a64c0bb04c8aeb7de2fe240'
CROSSED = (*range(5264,5270),5271,5312,5313,5318,5319,5360,*range(5362,5368),5412)
SIDE = (*range(10610,10628),10629,*range(10632,10636),10652,10654,10655)
HOST_INTERIOR = set(range(5314,5318))
CHILD_INTERIOR = {*range(10584,10610),10628,10630,10631,*range(10872,10896,2)}
BURIED = HOST_INTERIOR | CHILD_INTERIOR
RETIRED = {2657,2658,2659,2681,2682,2683,*range(5300,5326),5335,5456}
SPINE = set(CROSSED) | HOST_INTERIOR
CHILD = set(SIDE) | CHILD_INTERIOR
GUARD = (*range(2592,2760), *range(5300,5458))
N_SEAM = 46
SEAM_LABELS = tuple(f'P3:{i}' for i in range(N_SEAM))
SEAM_LABEL_SET = frozenset(SEAM_LABELS)
RIMS = ((2632,2633,2634,2635,2660,2684,2708,2707,2731,2706,2705,2680,2656),
        (5326,5338,5337,5336,5347,5334,5333,5332,5331,5330,5329,5328,5327))


class Sector(NamedTuple):
    faces: tuple
    bary: tuple


class Event(NamedTuple):
    pid: str
    pt: tuple
    edge: tuple
    sectors: tuple


def original_label(v, count):
    # Python considers bool, float and int-derived equal keys interchangeable.
    return type(v) is int and 0 <= v < count


def seam_label(v):
    return type(v) is str and v in SEAM_LABEL_SET


def original_corners(tris):
    need(all(type(t) is tuple and len(t) == 3 and
             all(original_label(v, 5774) for v in t) for t in tris),
         "donor corner label")


def lock(d):
    need(len(d.owners) == 19 and d.owners[0][:3] == ('vcavqwu', 'stem', None),
         "organ identity")
    owner_map = serialize([owner[:3] for owner in d.owners]).encode()
    need(sha256(owner_map).hexdigest() ==
         '703c092044add2dc4f23760356b52c99ec5473f1009c33d2dfc0bea998d46cd6',
         'owner roles or parent links')
    digest = sha256()
    for name, _, _, pb, tb in d.owners:
        digest.update(name.encode("ascii") + pb + tb)
    need(digest.hexdigest() == GEOMETRY, "owner bytes")
    pb, tb = d.owners[0][-2:]
    need(len(d.pos) == 5774 and len(d.tri) == 11520, "geometry count")
    # Do not re-round to compare: even a sub-ULP movement invalidates a donor.
    need(all(a == tuple(map(lift, b)) for a, b in
             zip(d.pos, struct.iter_unpack('<fff', pb), strict=True)), "position")
    original_corners(d.tri)
    need(d.tri == list(struct.iter_unpack('<III', tb)), "index order")
    need(tuple(boundary(d.tri, p) for p in (SPINE, CHILD)) == RIMS, "directed rims")
    need(d.tri[5312] == (2656,2657,2681) and d.tri[5313] == (2656,2681,2680) and
         d.tri[10614] == (5315,5316,5328), 'piercing identity')
    need({i for f in PROTECTED_F for i in d.tri[f]} == set(PROTECTED_V), "suffix")
    pin = sha256(b''.join(tb[12*i:12*i+12] for i in PROTECTED_F) +
                 b''.join(pb[12*i:12*i+12] for i in PROTECTED_V)).hexdigest()
    need(pin == PROTECTED, "suffix bytes")
    need(min(d.pos[i][1] for i in PROTECTED_V) ==
         lift(0.2115951031446457), "upper minY")
    need(all(within(d.pos[v]) for v in GUARD), 'slab')
    # The full guard is rings 108..114, faces 5184..5471. Only inner
    # rings 109..113 are editable; the distal prickle cap is retained.
    need(SPINE <= set(range(5232,5424)) and CHILD <= set(range(10584,10896)),
         'write guard')
    need({i for f in SPINE for i in d.tri[f]} <= set(range(2616,2736)) and
         {i for f in CHILD for i in d.tri[f]} <= set(range(5300,5458)),
         'support guard')
    # 5412 contains an interior notch on 2706--2707 although all corners survive.
    need({f for f,t in enumerate(d.tri) if set(t) & RETIRED} ==
         (SPINE | CHILD) - {5412}, 'retirement outside the reservation')
    need({f for f,t in enumerate(d.tri) if set(t) <= RETIRED} == BURIED,
         'buried faces')
    return pin


def within(v):
    return (12477*B <= v[1]*100000 <= 13941*B and
            abs(v[0]) < B >> 6 and abs(v[2]) < B >> 7)


def piercing(d):
    a, b = d.pos[2656], d.pos[2681]
    t = xyz(d, 10614)
    p = plane_hit(a, b, t)
    need(p is not None and p != a and p != b and min(bary(t, p)) > 0,
         "no strict pre-cut penetration")
    return p


def segments(d):
    """All inclusive candidate boxes, not just the planned 46 pairs."""
    def bounds(t):
        return tuple((min(v), max(v)) for v in zip(*t))

    def overlaps(a, b):
        return all(u <= z and w <= v for (u, v), (w, z) in zip(a, b))

    child = {g: bounds(xyz(d, g)) for g in range(10584, 10896)}
    box = bounds(d.pos[5300:5458])
    ledger = []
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
            ledger.append((f, g, "segment" if ends else "apart"))
            if not ends:
                continue
            need(len(ends) == 2, "nontransverse P3")
            x, y = ends
            direction = dot(sub(y, x), cross(norm(right), norm(left)))
            need(direction, "tangent")
            yield (f, g), ((x, y) if direction > 0 else (y, x))
    need(len(ledger) == 256 and
         sha256(serialize(ledger).encode()).hexdigest() == CANDIDATES,
         "changed original contact ledger")


def sector(d, pt, pair):
    bb = tuple(bary(xyz(d, f), pt) for f in pair)
    need(all(min(w) >= 0 for w in bb), "outside donor")
    return Sector(pair, bb)


def verify_cut(d, events):
    # Check the actual objects before hashing, equality or integer indexing.
    need(len(events) == N_SEAM, "cut sequence")
    for i,e in enumerate(events):
        need(type(e) is Event and seam_label(e.pid) and e.pid == SEAM_LABELS[i],
             "seam label")
        need(type(e.edge) is tuple and len(e.edge) == 2 and
             all(original_label(v,5774) for v in e.edge), "seam original edge label")
        need(type(e.sectors) is tuple and len(e.sectors) == 2, "seam sectors")
        for sector_value in e.sectors:
            need(type(sector_value) is Sector and type(sector_value.faces) is tuple and
                 len(sector_value.faces) == 2 and
                 all(original_label(f,11520) for f in sector_value.faces),
                 "seam original face label")
    original_corners(d.tri)
    need(len({e.pt for e in events}) == N_SEAM and
         min(e.pt for e in events) == events[0].pt, "cut sequence")
    stats = Counter()
    switched = Counter()
    donors = defaultdict(list)
    for i, e in enumerate(events):
        prev = events[i-1]
        nxt = events[(i+1) % len(events)]
        a, b = e.sectors
        need(prev.sectors[1].faces == a.faces and
             nxt.sectors[0].faces == b.faces, "lineage")
        need(a == sector(d, e.pt, a.faces) and b == sector(d, e.pt, b.faces) and
             edge_at(d, a) == edge_at(d, b) == e.edge, "edge/barycentric order")
        change = [j for j in (0, 1) if a.faces[j] != b.faces[j]]
        need(len(change) == 1, "non-simple switch")
        switched[change[0]] += 1
        f, g = b.faces
        need(dot(sub(nxt.pt, e.pt), cross(norm(xyz(d, g)), norm(xyz(d, f)))) > 0,
             "exterior winding")
        stats[f, g] += 1
        donors[f].append(i)
        donors[g].append(i)
    need(switched == {0:20,1:26} and max(stats.values()) == 1 and
         set(donors) == set(CROSSED + SIDE) and
         [len(donors[f]) for f in CROSSED] == [1,3,3,2,4,1,3,1,3,2,2,4,1,4,3,2,2,2,3] and
         [len(donors[g]) for g in SIDE] ==
         [1,2,2,1,3,1,3,1,1,2,1,3,2,1,2,1,2,2,2,4,1,1,1,2,3,1],
         "donor partition")
    for f, ids in donors.items():
        arcs = 2 if f == 5365 else 1
        need(sum((i-1) % 46 not in ids for i in ids) == arcs, "fragmented path")
        path = set(ids) | {(i+1) % 46 for i in ids}
        need(sum(set(events[i].edge) <= set(d.tri[f]) for i in path) == 2*arcs,
             "boundary incidence")
    need(donors[5365] == [0,4] and donors[5412] == [1,2,3] and
         donors[10632] == [0,1,44,45] and
         events[1].edge == events[4].edge == (2706,2707), "missing re-entry")
    need(events[34].pt == piercing(d) and events[34].edge == (2656,2681) and
         events[34].sectors[1].faces == (5313,10614), "piercing omitted")
    need(sha256(serialize(events).encode()).hexdigest() == EVENTS, "exact path drift")


def cut(d):
    lock(d)
    out, inc = {}, {}
    for pair, (x, y) in segments(d):
        need(x not in out and y not in inc, "reused endpoint")
        out[x] = y, pair
        inc[y] = pair
    need(out.keys() == inc.keys() and len(out) == 46, "cut degree")
    p = first = min(out)
    events = []
    while p in out:
        q, pair = out.pop(p)
        a, b = sector(d, p, inc[p]), sector(d, p, pair)
        events.append(Event(SEAM_LABELS[len(events)], p, edge_at(d, a), (a, b)))
        p = q
    need(p == first and not out, "not one closed cycle")
    verify_cut(d, events)
    return tuple(events)


if __name__ == '__main__':
    d = donor()
    print(serialize(dict(blob=BLOB, input=GEOMETRY, protected=lock(d), scale=B,
                         keys=[0, .5, 1], rims=RIMS, candidates=CANDIDATES,
                         events=cut(d))))
