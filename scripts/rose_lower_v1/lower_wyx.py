"""Fresh, private cut of the original represented Rose vcavqwu × wyxlsqc proximal joint.

Lengths here are exact multiples of 2^-85 m. No generator, other attachment,
geometry archive, old solver or release data are modified. Run in repo/ with
Python 3.12 and Node 24.24.0. This is not a rendering/attribute adapter.
"""
from collections import Counter, defaultdict
from fractions import Fraction as Q
from hashlib import sha256
import json
import struct
from typing import NamedTuple

from ..rose_p1.lower_p1 import donor as original_donor, owner_metadata


B = 1 << 85
BLOB = '4bed0f7f59efc363d124087c7aa8a00a7a88c6ac'
GENERATOR = '7dca5658162dd67ad509651ac8964d253f9825b4c3cefefe6947b3b8a2f1e3d1'
GEOMETRY = '2e813f56dff401f63346b70676c0c19e35c24fd4b15f92987c0eab74d3fbdbf1'
PROTECTED = '4fff2d0fbdbc8beb4aa3e7eb7e060f3ca8dc78fbac5c453c456a4ed08054c8ef'

STEM = 'vcavqwu'
RACHIS = 'wyxlsqc'
ROOT = STEM + '/' + RACHIS
CANDIDATES = 'ce85c4d8868bd2cf04babced1548505b263fb45c26e8d61f8abd0200bb346474'


def S(index):
    return STEM, index


def R(index):
    return RACHIS, index


def E(index):
    return f'{ROOT}:E:{index}'


def tag(f, slot):
    return f'{ROOT}:{f[0]}:{f[1]}:{slot}'


def original(x):
    return type(x) is tuple and len(x) == 2 and type(x[0]) is str and type(x[1]) is int


def canonical(t, n):
    return type(t) is tuple and len(t) == n and all(map(original,t))


def integer_point(point):
    return type(point) is tuple and len(point)==3 and all(type(v) is int for v in point)


HOST_F = tuple(map(S,range(9648)))
CHILD_F = tuple(map(R,range(1224)))
CROSSED = tuple(map(S, (*range(2626,2630),2631,2674,2675,2678,2681,*range(2722,2730),2772)))
SIDE = tuple(map(R, (*range(50,68),69,*range(72,76),92,94,95)))
HOST_INTERIOR = set(map(S,(2676,2677,2679)))
CHILD_INTERIOR = set(map(R,(*range(50),68,70,71,*range(1200,1224,2))))
BURIED = HOST_INTERIOR | CHILD_INTERIOR
RETIRED = set(map(S,(1338,1339,1362,1363,1364))) | set(map(R,(*range(38),47,612)))
SPINE = set(CROSSED) | HOST_INTERIOR
CHILD = set(SIDE) | CHILD_INTERIOR
PROTECTED_V = (*range(4272, 4824), 4825)
PROTECTED_F = (*range(8544, 9600), *range(9601, 9648, 2))
RIMS = (tuple(map(S,(1313,1314,1315,1340,1365,1389,1388,1387,1411,1386,1385,1361,1337))),
        tuple(map(R,(38,50,49,48,59,46,45,44,43,42,41,40,39))))
# Only the input emitter from the sealed independent lower39 review.
class Donor(NamedTuple):
    pos: dict
    tri: dict
    owners: tuple


class Sector(NamedTuple):
    faces: tuple
    bary: tuple


class Event(NamedTuple):
    pid: str
    pt: tuple
    edge: tuple
    sectors: tuple


def need(cond, reason):
    if not cond:
        raise ValueError(reason)


def sub(a, b):
    return tuple(x - y for x, y in zip(a, b, strict=True))


def cross(a, b):
    x, y, z = a
    u, v, w = b
    return y*w - z*v, z*u - x*w, x*v - y*u


def dot(a, b):
    return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]


def norm(xyz):
    a, b, c = xyz
    return cross(sub(b, a), sub(c, a))


def rotations(tri):
    a, b, c = tri
    return tri, (b, c, a), (c, a, b)


def lift(f):
    n, d = f.as_integer_ratio()
    need(B % d == 0, "unexpected precision")
    return n * (B // d)


def from_owners(owners):
    """Bind the original role/order and separate buffers before decoding."""
    owner_metadata(owners)
    counts = {"stem": (69288, 138240), "rachis": (11088, 21888), "leaflet": (23256, 46464)}
    need(all(type(pb) is bytes and type(tb) is bytes and
             (len(pb), len(tb)) == counts[role]
             for _, role, _, pb, tb in owners), "per-owner buffer boundaries")
    d = Donor(*decode(owners[:2]), owners)
    lock(d)
    return d


def donor():
    return from_owners(original_donor().owners)


def decode(owners):
    points,triangles = {},{}
    for name,_,_,pb,tb in owners:
        for i,v in enumerate(struct.iter_unpack('<fff',pb)):
            points[name,i] = tuple(map(lift,v))
        for i,t in enumerate(struct.iter_unpack('<III',tb)):
            triangles[name,i] = tuple((name,v) for v in t)
    return points,triangles


def boundary(tris, patch):
    """Uncancelled oriented half-edges; require exactly one simple cycle."""
    edges = Counter((u, v) for f in patch for u, v, _ in rotations(tris[f]))
    need(all(u != v and n == 1 for (u, v), n in edges.items()), "oriented edge")
    rim = [(u, v) for u, v in edges if (v, u) not in edges]
    nxt = dict(rim)
    need(len(nxt) == len(rim) >= 3 and set(nxt) == set(nxt.values()), "rim incidence")
    out = [min(nxt)]
    while out[-1] in nxt:
        out.append(nxt.pop(out[-1]))
    need(not nxt and out.pop() == out[0], "rim cycle")
    return tuple(out)


def lock(d):
    need(type(d) is Donor and type(d.owners) is tuple and len(d.owners) == 19 and d.owners[0][:3] == ('vcavqwu', 'stem', None),
         "organ identity")
    owner_map = serialize([owner[:3] for owner in d.owners]).encode()
    need(sha256(owner_map).hexdigest() ==
         '703c092044add2dc4f23760356b52c99ec5473f1009c33d2dfc0bea998d46cd6',
         'owner roles or parent links')
    digest = sha256()
    for name, _, _, pb, tb in d.owners:
        digest.update(name.encode("ascii") + pb + tb)
    need(digest.hexdigest() == GEOMETRY, "owner bytes")

    need(all(type(o) is tuple and len(o)==5 and all(type(x) is str for x in o[:2])
             and (o[2] is None or type(o[2]) is str) and type(o[3]) is type(o[4]) is bytes
             for o in d.owners), 'owner type')
    pb, tb = d.owners[0][-2:]
    need(type(d.pos) is dict and type(d.tri) is dict and
         all(original(v) and integer_point(q) for v,q in d.pos.items()),'donor position ID')
    need(all(original(f) and canonical(t,3) for f,t in d.tri.items()),'donor face ID')
    need((d.pos,d.tri) == decode(d.owners[:2]), 'exact original points or triangles')
    need(tuple(boundary(d.tri, patch) for patch in (SPINE,CHILD)) == RIMS, 'directed rims')
    for patch,counts in ((SPINE,(18,38,21)),(CHILD,(53,143,91))):
        edges = {tuple(sorted((i,j))) for f in patch for i,j,_ in rotations(d.tri[f])}
        need((len(set().union(*edges)),len(edges),len(patch)) == counts, 'source disk')
    need({i for f in PROTECTED_F for i in d.tri[S(f)]} == set(map(S,PROTECTED_V)), 'suffix')
    pin = sha256(b''.join(tb[12*i:12*i+12] for i in PROTECTED_F) +
                 b''.join(pb[12*i:12*i+12] for i in PROTECTED_V)).hexdigest()
    need(pin == PROTECTED, 'suffix bytes')
    need(min(d.pos[S(i)][1] for i in PROTECTED_V) == lift(0.2115951031446457), 'upper minY')
    # The perimeter rows 53 and 59 plus R5 remain untouched.
    need(all(within(d.pos[S(i)]) for i in range(1272,1440)) and
         all(within(d.pos[R(i)]) for i in (*range(72),612)), 'slab')
    need(SPINE <= set(map(S,range(2544,2832))) and
         CHILD <= set(map(R,(*range(120),*range(1200,1224,2)))), 'face guard')
    need({i for f in SPINE for i in d.tri[f]} <= set(map(S,range(1296,1416))) and
         {i for f in CHILD for i in d.tri[f]} <= set(map(R,(*range(60),612))), 'support guard')
    need({f for f,t in d.tri.items() if set(t) & RETIRED} ==
         (SPINE | CHILD) - {S(2723),S(2772)}, 'retirement guard')
    need({f for f,t in d.tri.items() if set(t) <= RETIRED} == BURIED, 'buried faces')
    need(d.pos[R(613)] == d.pos[R(922)] and R(613)!=R(922), 'terminal identity')
    return pin


def within(v):
    return 6290*B <= v[1]*100000 <= 7037*B and max(abs(v[0]),abs(v[2])) < B >> 7


def xyz(d, f):
    return tuple(d.pos[v] for v in d.tri[f])


def bary(t, x):
    # Signed area in the oriented dominant projection; also bind plane.
    n = norm(t)
    k = max(range(3), key=lambda i: abs(n[i]))
    need(n[k] != 0 and dot(n, sub(x, t[0])) == 0, "barycentric plane")
    w = tuple(Q(cross(sub(y, x), sub(z, x))[k], n[k])
              for _, y, z in rotations(t))
    need(sum(w) == 1 and all(sum(c * v[j] for c, v in zip(w, t)) == x[j]
                              for j in range(3)), "barycentric identity")
    return w


def plane_hit(a, b, t):
    n = norm(t)
    u, v = (dot(n, sub(x, t[0])) for x in (a, b))
    if u*v > 0:
        return None
    need(u != v, "edge on plane")
    return tuple(Q(u*y - v*x, u-v) for x, y in zip(a, b))


def segments(d):
    """All inclusive candidate boxes, not just the planned 46 pairs."""
    def bounds(t):
        return tuple((min(v), max(v)) for v in zip(*t))

    def overlaps(a, b):
        return all(u <= z and w <= v for (u, v), (w, z) in zip(a, b))

    child = {g: bounds(xyz(d, g)) for g in CHILD_F}
    box = bounds([d.pos[R(i)] for i in range(614)])
    ledger = []
    for f in HOST_F:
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
            ledger.append((f[1], g[1], "segment" if ends else "apart"))
            if not ends:
                continue
            need(len(ends) == 2, "nontransverse proximal cut")
            x, y = ends
            direction = dot(sub(y, x), cross(norm(right), norm(left)))
            need(direction, "tangent")
            yield (f, g), ((x, y) if direction > 0 else (y, x))
    need(len(ledger) == 240 and
         sha256(serialize(ledger).encode()).hexdigest() == CANDIDATES,
         "changed original contact ledger")


def sector(d, pt, pair):
    bb = tuple(bary(xyz(d, f), pt) for f in pair)
    need(all(min(w) >= 0 for w in bb), "outside donor")
    return Sector(pair, bb)


def edge_at(d, s):
    edge = [tuple(sorted(i for i, w in zip(d.tri[f], b) if w))
            for f, b in zip(s.faces, s.bary)]
    need(sorted(map(len, edge)) == [2, 3], "not strict edge/interior")
    return next(e for e in edge if len(e) == 2)



def verify_cut(d, events):
    need(type(events) is tuple and len(events)==46 and all(type(e) is Event and
         type(e.pid) is str and type(e.pt) is tuple and len(e.pt) == 3 and
         all(type(c) is Q for c in e.pt) and canonical(e.edge,2) and
         type(e.sectors) is tuple and len(e.sectors)==2 and
         all(type(side) is Sector and canonical(side.faces,2) and
             type(side.bary) is tuple and len(side.bary)==2 and
             all(type(b) is tuple and len(b)==3 and all(type(w) is Q for w in b)
                 for b in side.bary) for side in e.sectors) for e in events),
         'cut structure or ID type')
    need(len({e.pt for e in events})==46 and min(e.pt for e in events)==events[0].pt,
         'cut sequence')
    stats = Counter()
    switched = Counter()
    donors = defaultdict(list)
    for i, e in enumerate(events):
        prev = events[i-1]
        nxt = events[(i+1) % len(events)]
        a, b = e.sectors
        need(e.pid == E(i) and prev.sectors[1].faces == a.faces and
             nxt.sectors[0].faces == b.faces, "lineage")
        need(a == sector(d, e.pt, a.faces) and b == sector(d, e.pt, b.faces) and
             edge_at(d, a) == edge_at(d, b) == e.edge, "edge/barycentric order")
        change = [j for j in (0, 1) if a.faces[j] != b.faces[j]]
        need(len(change) == 1, "non-simple switch")
        switched[change[0]] += 1
        f, g = b.faces
        need(dot(sub(nxt.pt, e.pt), cross(norm(xyz(d, g)), norm(xyz(d, f)))) > 0,
             "exterior winding")
        need(f in CROSSED and g in SIDE, 'owner provenance')
        stats[f, g] += 1
        donors[f].append(i)
        donors[g].append(i)

    need(switched=={0:20,1:26} and max(stats.values())==1 and set(donors)==set(CROSSED+SIDE),
         'switches')
    for f,ids in donors.items():
        arcs = 2 if f in (S(2722),S(2725)) else 1
        need(sum((i-1)%46 not in ids for i in ids)==arcs,'fragmented path')
        path = set(ids) | {(i+1)%46 for i in ids}
        need(sum(set(events[i].edge)<=set(d.tri[f]) for i in path)==2*arcs,
             'boundary incidence')
    need(events[11].edge==events[17].edge==(S(1361),S(1386)) and
         events[19].edge==events[22].edge==(S(1386),S(1387)) and
         45 in donors[R(59)] and 0 in donors[R(59)], 'missing re-entry or wrap')
    need({e.sectors[1].faces:(e.pt,events[(i+1)%46].pt) for i,e in enumerate(events)}
         == dict(segments(d)), 'physical cut changed')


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
        events.append(Event(E(len(events)), p, edge_at(d, a), (a, b)))
        p = q
    need(p == first and not out, "not one closed cycle")
    verify_cut(d, tuple(events))
    return tuple(events)


def serialize(x):
    return json.dumps(x, separators=(',', ':'), sort_keys=True,
                      default=lambda q: [q.numerator, q.denominator])


if __name__ == '__main__':
    d = donor()
    print(serialize(dict(blob=BLOB, input=GEOMETRY, protected=lock(d), scale=B,
                         keys=[0, .5, 1], rims=RIMS, candidates=CANDIDATES,
                         events=cut(d))))
