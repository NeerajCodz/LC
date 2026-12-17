"""Fresh, private cut of the original represented Rose vcavqwu:prickle5.

Lengths here are exact multiples of 2^-85 m. No generator, other attachment,
geometry archive, old solver or release data are modified. Run in repo/ with
Python 3.12 and Node 24.24.0. This is not a rendering/attribute adapter.
"""
from collections import Counter, defaultdict
from fractions import Fraction as Q
from hashlib import sha256
import struct

from ..rose_p1.lower_p1 import (
    B, BLOB, GEOMETRY, PROTECTED, PROTECTED_F, PROTECTED_V, Donor, Event,
    bary, boundary, cross, donor as original_donor, dot, edge_at,
    lift, need, norm, plane_hit, rotations, sector, serialize, sub, xyz,
)
from ._source_lock import check_sources


def donor():
    """Use the public one-read donor, then assert this site's reservation."""
    check_sources("p5")
    d = original_donor()
    lock(d)
    return d


CANDIDATES = '9d645f9d1a23fa44b88487d5eb49f02b9313e145a8205b7e74094b201e5736bd'
CROSSED = (7736, 7737, 7738, 7739, 7741, 7784, 7786, 7787, 7788, 7789)
SIDE = tuple(range(11280, 11304))
BURIED = {*range(11208, 11280), *range(11496, 11520, 2)}
RETIRED = {3893, 3894, *range(5616, 5664), 5772}
SPINE = set(CROSSED)
CHILD = set(SIDE) | BURIED
RIMS = ((3868, 3869, 3870, 3895, 3919, 3918, 3917, 3892),
        (5664, *range(5675, 5664, -1)))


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
    need(d.tri == list(struct.iter_unpack('<III', tb)), "index order")
    need(tuple(boundary(d.tri, p) for p in (SPINE, CHILD)) == RIMS, "directed rims")
    need(d.tri[7736] == (3868, 3869, 3893) and
         d.tri[7739] == (3869, 3894, 3893) and
         d.tri[11288] == (5656, 5657, 5669), 'piercing identity')
    need({i for f in PROTECTED_F for i in d.tri[f]} == set(PROTECTED_V), "suffix")
    pin = sha256(b''.join(tb[12*i:12*i+12] for i in PROTECTED_F) +
                 b''.join(pb[12*i:12*i+12] for i in PROTECTED_V)).hexdigest()
    need(pin == PROTECTED, "suffix bytes")
    need(min(d.pos[i][1] for i in PROTECTED_V) ==
         lift(0.2115951031446457), "upper minY")
    # Byte pinning applies even to parts not referenced by the new vertices.
    need(all(within(d.pos[v]) for v in (*range(3840, 3960), *range(5616, 5774))),
         'slab')
    need(SPINE <= set(range(7728, 7824)) and CHILD <= set(range(11208, 11520)),
         'write guard')
    need({i for f in SPINE for i in d.tri[f]} <= set(range(3864, 3936)) and
         {i for f in CHILD for i in d.tri[f]} <= set(range(5616, 5774)),
         'support guard')
    need({f for f, t in enumerate(d.tri) if set(t) & RETIRED} == SPINE | CHILD,
         'retirement outside the reservation')
    need(all(set(d.tri[f]) <= RETIRED for f in BURIED), 'nonburied face')
    return pin


def within(v):
    return 18665*B <= v[1]*100000 <= 19891*B


def piercing(d):
    a, b = d.pos[3869], d.pos[3893]
    t = xyz(d, 11288)
    p = plane_hit(a, b, t)
    need(p is not None and p != a and p != b and min(bary(t, p)) > 0,
         "no strict pre-cut penetration")
    return p


def segments(d):
    """All inclusive candidate boxes, not just the planned 34 pairs."""
    def bounds(t):
        return tuple((min(v), max(v)) for v in zip(*t))

    def overlaps(a, b):
        return all(u <= z and w <= v for (u, v), (w, z) in zip(a, b))

    child = {g: bounds(xyz(d, g)) for g in range(11208, 11520)}
    box = bounds(d.pos[5616:5774])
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
            need(len(ends) == 2, "nontransverse P5")
            x, y = ends
            direction = dot(sub(y, x), cross(norm(right), norm(left)))
            need(direction, "tangent")
            yield (f, g), ((x, y) if direction > 0 else (y, x))
    need(len(ledger) == 182 and
         sha256(serialize(ledger).encode()).hexdigest() == CANDIDATES,
         "changed original contact ledger")


def verify_cut(d, events):
    need(len(events) == len({e.pt for e in events}) == 34 and
         min(e.pt for e in events) == events[0].pt, "cut sequence")
    stats = Counter()
    switched = Counter()
    donors = defaultdict(list)
    for i, e in enumerate(events):
        prev = events[i-1]
        nxt = events[(i+1) % len(events)]
        a, b = e.sectors
        need(e.pid == f'P5:{i}' and prev.sectors[1].faces == a.faces and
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
    need(switched == {0: 10, 1: 24} and max(stats.values()) == 1 and
         set(donors) == set(CROSSED + SIDE) and
         [len(donors[f]) for f in CROSSED] == [2,2,3,5,2,6,3,5,2,4] and
         {(7787, 11280), (7787, 11303)} <= stats.keys() and
         [len(donors[g]) for g in SIDE] ==
         [1,1,1,2,1,1,2,1,2,2,1,1,2,1,2,1,2,2,1,1,1,2,1,2],
         "donor partition")
    for f, ids in donors.items():
        need(sum((i-1) % 34 not in ids for i in ids) == 1, "fragmented path")
        path = set(ids) | {(i+1) % 34 for i in ids}
        need(sum(set(events[i].edge) <= set(d.tri[f]) for i in path) == 2,
             "boundary incidence")
    need(any(e.pt == piercing(d) and e.edge == (3869, 3893) for e in events),
         "piercing omitted")


def cut(d):
    lock(d)
    out, inc = {}, {}
    for pair, (x, y) in segments(d):
        need(x not in out and y not in inc, "reused endpoint")
        out[x] = y, pair
        inc[y] = pair
    need(out.keys() == inc.keys() and len(out) == 34, "cut degree")
    p = first = min(out)
    events = []
    while p in out:
        q, pair = out.pop(p)
        a, b = sector(d, p, inc[p]), sector(d, p, pair)
        events.append(Event(f'P5:{len(events)}', p, edge_at(d, a), (a, b)))
        p = q
    need(p == first and not out, "not one closed cycle")
    verify_cut(d, events)
    return tuple(events)


if __name__ == '__main__':
    d = donor()
    print(serialize(dict(blob=BLOB, input=GEOMETRY, protected=lock(d), scale=B,
                         keys=[0, .5, 1], rims=RIMS, candidates=CANDIDATES,
                         events=cut(d))))
