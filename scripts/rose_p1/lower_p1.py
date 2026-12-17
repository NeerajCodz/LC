"""Developer cut verifier for the original represented Rose vcavqwu:prickle1.

Lengths here are exact multiples of 2^-85 m. No generator, other attachment,
geometry archive, old solver or release data are modified. Run in repo/ with
Python 3.12 and Node 24.24.0. This is not a rendering/attribute adapter.
"""
from base64 import b64decode
from collections import Counter, defaultdict
from contextlib import ExitStack
from fractions import Fraction as Q
from hashlib import sha256, sha1
from pathlib import Path
import json
import os
import stat
import struct
import subprocess
import sys
from typing import NamedTuple


B = 1 << 85
BLOB = '4bed0f7f59efc363d124087c7aa8a00a7a88c6ac'
GENERATOR = '7dca5658162dd67ad509651ac8964d253f9825b4c3cefefe6947b3b8a2f1e3d1'
GEOMETRY = '2e813f56dff401f63346b70676c0c19e35c24fd4b15f92987c0eab74d3fbdbf1'
PROTECTED = '4fff2d0fbdbc8beb4aa3e7eb7e060f3ca8dc78fbac5c453c456a4ed08054c8ef'
CROSSED = (1782, 1783, 1784, 1785, 1787, 1830, 1833, 1834, 1835, 1880, 1882, 1883)
SIDE = tuple(range(10008, 10032))
BURIED = {1832, *range(9960, 10008), *range(10248, 10272, 2)}
RETIRED = {916, 917, 941, *range(4984, 5020), 5140}
SPINE = set(CROSSED) | {1832}
CHILD = set(SIDE) | (BURIED - {1832})
PROTECTED_V = (*range(4272, 4824), 4825)
PROTECTED_F = (*range(8544, 9600), *range(9601, 9648, 2))
RIMS = ((891, 892, 893, 918, 942, 966, 965, 940, 915),
        (5020, *range(5031, 5020, -1)))
DONOR_PATH = Path("packages/species/src/rose/vegetation.mjs")
SHOOTS = (
    ('wyxlsqc', 'qrfamdn', 'ebtndoq', 'gckplws', 'nxqrwha', 'ytshqar'),
    ('jvfkscr', 'ypkhdbr', 'rzgucqh', 'fajyomw', 'optudie', 'zcmyqvd'),
    ('bdvlksa', 'gvyftzu', 'lxnotvi', 'wurodix', 'mfyckew', 'izctnqo'),
)
OWNER_META = (('vcavqwu', 'stem', None),) + tuple(
    m for r, *leaves in SHOOTS
    for m in ((r, 'rachis', 'vcavqwu'), *((v, 'leaflet', r) for v in leaves)))
# Evaluate only the byte-pinned snapshot passed from this bridge.
GEN = r"""
import {readFileSync} from 'node:fs';
import {createHash as h} from 'node:crypto';
import {deepStrictEqual as eq} from 'node:assert';
eq(process.versions.node,'24.24.0');
const code=readFileSync(0);
eq(h('sha256').update(code).digest('hex'),'7dca5658162dd67ad509651ac8964d253f9825b4c3cefefe6947b3b8a2f1e3d1');
const {vegetation}=await import('data:text/javascript;base64,'+code.toString('base64'));
const b64=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
const arr=[0,.5,1].map(bloom=>vegetation({seed:1234,bloom}));eq(arr[1],arr[0]);eq(arr[2],arr[0]);
const out=arr[0].map(m=>[m.id,m.role,m.parent,b64(m.positions),b64(m.indices)]);
console.log(JSON.stringify(out));
"""


class Donor(NamedTuple):
    pos: list
    tri: list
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


def owner_metadata(rows):
    need(len(rows) == len(OWNER_META) and all(
        type(row) in (list, tuple) and len(row) == 5 and
        type(row[0]) is str and type(row[1]) is str and
        (row[2] is None or type(row[2]) is str) for row in rows) and
        tuple(tuple(row[:3]) for row in rows) == OWNER_META, "owner metadata")


def pinned_source():
    """Take one bounded regular-file snapshot through non-symlink directories."""
    need(sys.platform == 'linux' and sys.byteorder == 'little',
         "the pinned verifier uses Linux little-endian buffers")
    root = Path(__file__).resolve().parents[2]
    dirs = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    try:
        with ExitStack() as close:
            fd = os.open(root, dirs)
            close.callback(os.close, fd)
            for part in DONOR_PATH.parts[:-1]:
                fd = os.open(part, dirs, dir_fd=fd)
                close.callback(os.close, fd)
            # Non-blocking open lets a named pipe fail the regular-file check.
            file = os.open(DONOR_PATH.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK,
                           dir_fd=fd)
            close.callback(os.close, file)
            need(stat.S_ISREG(os.fstat(file).st_mode), "generator path is not a regular file")
            with os.fdopen(file, 'rb', closefd=False) as stream:
                data = stream.read(14350)
    except OSError as exc:
        raise ValueError("generator path is unavailable or redirected") from exc
    need(len(data) == 14349 and sha256(data).hexdigest() == GENERATOR and
         sha1(b'blob 14349\0' + data).hexdigest() == BLOB, "generator identity")
    return data


def donor():
    data = pinned_source()
    raw = subprocess.check_output(
        ['node', '--no-global-search-paths', '--input-type=module', '-e', GEN],
        input=data, env={k: v for k, v in os.environ.items() if not k.startswith('NODE_')})
    rows = json.loads(raw)
    owner_metadata(rows)
    owners = tuple((tag, role, parent, b64decode(pb, validate=True),
                    b64decode(tb, validate=True))
                   for tag, role, parent, pb, tb in rows)
    pb, tb = owners[0][-2:]
    d = Donor([tuple(map(lift, v)) for v in struct.iter_unpack('<fff', pb)],
              list(struct.iter_unpack('<III', tb)), owners)
    lock(d)
    return d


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
    owner_metadata(d.owners)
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
    need(d.tri[1832] == (916, 917, 941) and d.tri[10014] == (5011, 5012, 5024),
         "burial/piercing identity")
    need({i for f in PROTECTED_F for i in d.tri[f]} == set(PROTECTED_V), "suffix")
    pin = sha256(b''.join(tb[12*i:12*i+12] for i in PROTECTED_F) +
                 b''.join(pb[12*i:12*i+12] for i in PROTECTED_V)).hexdigest()
    need(pin == PROTECTED, "suffix bytes")
    need(min(d.pos[i][1] for i in PROTECTED_V) ==
         lift(0.2115951031446457), "upper minY")
    for f in SPINE | CHILD:
        need(all(40*B <= 1000*d.pos[v][1] <= 52*B for v in d.tri[f]), "slab")
    # Components are ordered contiguous at the pinned generator. All vertices
    # strictly separated from the expanded closed slab exclude every face.
    groups = [d.pos[4826:4984], d.pos[5142:]]
    groups.extend([tuple(map(lift, p)) for p in struct.iter_unpack('<fff', pb)]
                  for _, _, _, pb, _ in d.owners[1:])
    for group in groups:
        need(min(y for _, y, _ in group)*10**6 >= 63104*B or
             max(y for _, y, _ in group)*10**6 <= 28896*B, "other support")
    return pin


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


def piercing(d):
    a, b = d.pos[891], d.pos[916]
    t = xyz(d, 10014)
    p = plane_hit(a, b, t)
    need(p is not None and p != a and p != b and min(bary(t, p)) > 0,
         "no strict pre-cut penetration")
    return p


def segments(d):
    """All inclusive candidate boxes, not just the planned 36 pairs."""
    def bounds(t):
        return tuple((min(v), max(v)) for v in zip(*t))

    def overlaps(a, b):
        return all(u <= z and w <= v for (u, v), (w, z) in zip(a, b))

    child = {g: bounds(xyz(d, g)) for g in range(9960, 10272)}
    box = bounds(d.pos[4984:5142])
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
                continue
            need(len(ends) == 2, "nontransverse P1")
            x, y = ends
            direction = dot(sub(y, x), cross(norm(right), norm(left)))
            need(direction, "tangent")
            yield (f, g), ((x, y) if direction > 0 else (y, x))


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
    need(len(events) == len({e.pt for e in events}) == 36 and
         min(e.pt for e in events) == events[0].pt, "cut sequence")
    stats = Counter()
    switched = Counter()
    donors = defaultdict(list)
    for i, e in enumerate(events):
        prev = events[i-1]
        nxt = events[(i+1) % len(events)]
        a, b = e.sectors
        need(e.pid == f'P1:{i}' and prev.sectors[1].faces == a.faces and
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
    need(switched == {0: 12, 1: 24} and max(stats.values()) == 1 and
         set(donors) == set(CROSSED + SIDE) and
         [len(donors[f]) for f in CROSSED] == [3,1,5,2,4,6,1,3,3,5,1,2],
         "donor partition")
    for f, ids in donors.items():
        need(sum((i-1) % 36 not in ids for i in ids) == 1, "fragmented path")
        path = set(ids) | {(i+1) % 36 for i in ids}
        need(sum(set(events[i].edge) <= set(d.tri[f]) for i in path) == 2,
             "boundary incidence")
    need(any(e.pt == piercing(d) and e.edge == (891, 916) for e in events),
         "piercing omitted")


def cut(d):
    lock(d)
    out, inc = {}, {}
    for pair, (x, y) in segments(d):
        need(x not in out and y not in inc, "reused endpoint")
        out[x] = y, pair
        inc[y] = pair
    need(out.keys() == inc.keys() and len(out) == 36, "cut degree")
    p = first = min(out)
    events = []
    while p in out:
        q, pair = out.pop(p)
        a, b = sector(d, p, inc[p]), sector(d, p, pair)
        events.append(Event(f'P1:{len(events)}', p, edge_at(d, a), (a, b)))
        p = q
    need(p == first and not out, "not one closed cycle")
    verify_cut(d, events)
    return tuple(events)


def serialize(x):
    return json.dumps(x, separators=(',', ':'), sort_keys=True,
                      default=lambda q: [q.numerator, q.denominator])


if __name__ == '__main__':
    d = donor()
    print(serialize(dict(blob=BLOB, input=GEOMETRY, protected=lock(d), scale=B,
                         keys=[0, .5, 1], rims=RIMS, events=cut(d))))
