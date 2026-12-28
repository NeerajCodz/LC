"""Fresh, private cut of the original represented Rose vcavqwu:prickle0.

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
    check_sources("p0")
    d = original_donor()
    lock(d)
    return d


CANDIDATES = '305ce9b0f53a85cfadd3dbfb8c44bb8f856e7a5dc7227516cd9a792e9bf06f5b'
CROSSED = (948,949,950,951,953,996,997,1000,1001,*range(1044,1050))
SIDE = (*range(9672,9678),9679,*range(9686,9696),9702,*range(9704,9712))
HOST_INTERIOR = {998,999}
CHILD_INTERIOR = {*range(9648,9672),9678,*range(9680,9686),*range(9936,9960,2)}
BURIED = HOST_INTERIOR | CHILD_INTERIOR
RETIRED = {499,500,523,524,*range(4826,4850),*range(4854,4858),4982}
SPINE = set(CROSSED) | HOST_INTERIOR
CHILD = set(SIDE) | CHILD_INTERIOR
RIMS = ((474,475,476,501,525,549,548,547,546,522,498),
        (4850,4861,4860,4859,4858,4870,4869,4868,4867,4866,4853,4852,4851))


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
    # Python bools and int subclasses can compare equal to a source
    # index while changing its semantic type downstream.
    need(all(type(v) is int for t in d.tri for v in t), "original vertex ID type")
    need(d.tri == list(struct.iter_unpack('<III', tb)), "index order")
    need(tuple(boundary(d.tri, p) for p in (SPINE, CHILD)) == RIMS, "directed rims")
    need(d.tri[949] == (474,499,498) and d.tri[996] == (498,499,523) and
         d.tri[9679] == (4841,4854,4853), 'piercing identity')
    need({i for f in PROTECTED_F for i in d.tri[f]} == set(PROTECTED_V), "suffix")
    pin = sha256(b''.join(tb[12*i:12*i+12] for i in PROTECTED_F) +
                 b''.join(pb[12*i:12*i+12] for i in PROTECTED_V)).hexdigest()
    need(pin == PROTECTED, "suffix bytes")
    need(min(d.pos[i][1] for i in PROTECTED_V) ==
         lift(0.2115951031446457), "upper minY")
    need(all(within(d.pos[v]) for v in (*range(432,576),*range(4826,4984))),
         'slab')
    # The full guard is rings 18..23, faces 864..1103. Outer rings are
    # immutable; only inner rings 19..22 may be used as weld supports.
    need(SPINE <= set(range(912,1056)) and CHILD <= set(range(9648,9960)),
         'write guard')
    need({i for f in SPINE for i in d.tri[f]} <= set(range(456,552)) and
         {i for f in CHILD for i in d.tri[f]} <= set(range(4826,4984)),
         'support guard')
    # 1045 contains an interior notch on 522--547 even though all corners
    # survive. A vertex-retirement-only patch would silently skip this face.
    need({f for f,t in enumerate(d.tri) if set(t) & RETIRED} ==
         (SPINE | CHILD) - {1045}, 'retirement outside the reservation')
    need({f for f,t in enumerate(d.tri) if set(t) <= RETIRED} == BURIED,
         'buried faces')
    return pin


def within(v):
    return 1767*B <= v[1]*100000 <= 3112*B and max(map(abs,v)) < B >> 5


def piercing(d):
    a, b = d.pos[498], d.pos[499]
    t = xyz(d, 9679)
    p = plane_hit(a, b, t)
    need(p is not None and p != a and p != b and min(bary(t, p)) > 0,
         "no strict pre-cut penetration")
    return p


def segments(d):
    """All inclusive candidate boxes, not just the planned 42 pairs."""
    def bounds(t):
        return tuple((min(v), max(v)) for v in zip(*t))

    def overlaps(a, b):
        return all(u <= z and w <= v for (u, v), (w, z) in zip(a, b))

    child = {g: bounds(xyz(d, g)) for g in range(9648, 9960)}
    box = bounds(d.pos[4826:4984])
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
            need(len(ends) == 2, "nontransverse P0")
            x, y = ends
            direction = dot(sub(y, x), cross(norm(right), norm(left)))
            need(direction, "tangent")
            yield (f, g), ((x, y) if direction > 0 else (y, x))
    need(len(ledger) == 252 and
         sha256(serialize(ledger).encode()).hexdigest() == CANDIDATES,
         "changed original contact ledger")


def verify_cut(d, events):
    # Validate before any event is used in a slot table or dictionary.
    # A str subclass would compare equal here but be skipped by the
    # exporter, which distinguishes generated IDs by exact type.
    need(all(type(e.pid) is str for e in events), "cut seam ID type")
    need(all(type(v) is int for e in events for v in e.edge) and
         all(type(f) is int for e in events for side in e.sectors for f in side.faces),
         "cut donor ID type")
    need(len(events) == len({e.pt for e in events}) == 42 and
         min(e.pt for e in events) == events[0].pt, "cut sequence")
    stats = Counter()
    switched = Counter()
    donors = defaultdict(list)
    for i, e in enumerate(events):
        prev = events[i-1]
        nxt = events[(i+1) % len(events)]
        a, b = e.sectors
        need(e.pid == f'P0:{i}' and prev.sectors[1].faces == a.faces and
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
    need(switched == {0:16,1:26} and max(stats.values()) == 1 and
         set(donors) == set(CROSSED + SIDE) and
         [len(donors[f]) for f in CROSSED] == [2,4,5,2,4,1,4,3,2,4,2,3,3,2,1] and
         [len(donors[g]) for g in SIDE] ==
         [2,2,2,2,1,1,3,1,1,1,2,2,2,1,3,1,2,1,2,1,2,2,1,1,2,1],
         "donor partition")
    for f, ids in donors.items():
        arcs = 2 if f == 1044 else 1
        need(sum((i-1) % 42 not in ids for i in ids) == arcs, "fragmented path")
        path = set(ids) | {(i+1) % 42 for i in ids}
        need(sum(set(events[i].edge) <= set(d.tri[f]) for i in path) == 2*arcs,
             "boundary incidence")
    need(donors[1044] == [7,8,11,12] and donors[1045] == [9,10] and
         events[9].edge == events[11].edge == (522,547), "missing re-entry")
    need(any(e.pt == piercing(d) and e.edge == (498,499) for e in events),
         "piercing omitted")


def cut(d):
    lock(d)
    out, inc = {}, {}
    for pair, (x, y) in segments(d):
        need(x not in out and y not in inc, "reused endpoint")
        out[x] = y, pair
        inc[y] = pair
    need(out.keys() == inc.keys() and len(out) == 42, "cut degree")
    p = first = min(out)
    events = []
    while p in out:
        q, pair = out.pop(p)
        a, b = sector(d, p, inc[p]), sector(d, p, pair)
        events.append(Event(f'P0:{len(events)}', p, edge_at(d, a), (a, b)))
        p = q
    need(p == first and not out, "not one closed cycle")
    verify_cut(d, events)
    return tuple(events)


if __name__ == '__main__':
    d = donor()
    print(serialize(dict(blob=BLOB, input=GEOMETRY, protected=lock(d), scale=B,
                         keys=[0, .5, 1], rims=RIMS, candidates=CANDIDATES,
                         events=cut(d))))
