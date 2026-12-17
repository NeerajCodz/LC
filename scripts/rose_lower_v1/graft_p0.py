"""Original-input P0 union. Explicit sparse semantic IDs, dense slots only at export.

The public lower donor is static and represented as integer ticks at 2^-85 m.
New seam positions have two realizations: exact rational ticks and directly
rounded binary32 ticks. This module does not rebind normals, UV or material.
"""
from collections import Counter, defaultdict
from fractions import Fraction as Q
from functools import lru_cache
import math
from typing import NamedTuple

from . import lower_p0 as p
from .lower_p0 import B, need, dot, sub, norm, cross, rotations

# Y in [0.01767,0.03112] m has ULP 2^-29 m; x and z are smaller.
# One such ULP exceeds the L2 bound sqrt(3)/2 ULP for direct rounding.
DELTA = B >> 29
PARENTS = tuple(range(9648)) + tuple(range(9648, 9960))
RETAINED = tuple(f for f in PARENTS if f not in p.SPINE | p.CHILD)
# Original owner-local IDs in the pinned donor checked by lower_p0.lock.
STEM_POINTS = range(4826)
PRICKLE_POINTS = range(4826, 4984)
KEEP = tuple(i for i in (*STEM_POINTS, *PRICKLE_POINTS) if i not in p.RETIRED)


class Mesh(NamedTuple):
    exact: dict
    rounded: dict
    tri: dict
    dense: tuple
    fragment: dict
    interior: dict


def ulp(x):
    """Normal local coordinates, including negative components and power ties."""
    need(B >> 30 <= abs(x) < B >> 2, "outside local P0 domain")
    return 1 << (int(abs(x)).bit_length() - 24)


def round32(x):
    if x < 0:
        return -round32(-x)
    step = ulp(x)
    q, r = divmod(x.numerator, x.denominator * step)
    rem = 2*r - x.denominator * step
    return (q + (rem > 0 or (rem == 0 and q % 2 == 1))) * step


def rank(v):
    # Original numeric namespace first, then the new seam in physical order.
    return v if type(v) is int else 5774 + int(v.split(':')[1])


def edge(i, j):
    return tuple(sorted((rank(i), rank(j))))


def coordinates(pos, tri):
    return tuple(pos[v] for v in tri)


def vol6(pos, tri):
    a, b, c = coordinates(pos, tri)
    return dot(a, cross(b, c))


def dist2(a, b):
    d = sub(a, b)
    return dot(d, d)


def side(d, f_other, sample):
    """+X signed winding, with symbolic y+eps,z+eps^2 on projected boundaries."""
    x, y, z = sample
    winding = 0
    for f in f_other:
        t = p.xyz(d, f)
        if (max(v[0] for v in t) < x or min(v[1] for v in t) > y or
                max(v[1] for v in t) < y or min(v[2] for v in t) > z or
                max(v[2] for v in t) < z):
            continue
        n = norm(t)
        delta = dot(n, sub(sample, t[0]))
        if delta == 0:
            need(min(p.bary(t, sample)) < 0, "sample on boundary")
            continue
        if n[0]*delta >= 0:
            continue
        for r, s, _ in rotations(t):
            dy, dz = s[1] - r[1], s[2] - r[2]
            val = dy*(z-r[2]) - dz*(y-r[1])
            if (val or -dz or dy)*n[0] < 0:
                break
        else:
            winding += 1 if n[0] > 0 else -1
    need(winding in (0, 1), "bad winding")
    return winding


def split(d, seam, f):
    """Partition one donor into positive disks, including returning cuts.

    Follow the seam in its exterior orientation and the original face edges
    in their own direction. Every strict transverse crossing toggles side,
    even twice on the same donor edge. Build the two directed graphs before
    tracing them: a face can have several disconnected exterior regions or
    an interior pocket with zero surviving original corners.
    """
    links = ({}, {})
    def add(side, i, j):
        need(i != j and i not in links[side], "branch in fragment boundary")
        links[side][i] = j

    for k, e in enumerate(seam):
        if f in e.sectors[1].faces:
            i,j = e.pid,seam[(k+1)%len(seam)].pid
            if f in p.CHILD:
                i,j = j,i
            add(0,i,j)
            add(1,j,i)

    for i,j,_ in rotations(d.tri[f]):
        crossings = sorted((dist2(d.pos[i],e.pt),e.pid) for e in seam
                           if e.edge == tuple(sorted((i,j))))
        inside = int(i in p.RETIRED)
        tail = i
        for _,pid in crossings:
            add(inside,tail,pid)
            tail = pid
            inside ^= 1
        need(inside == int(j in p.RETIRED), "bad crossing parity")
        add(inside,tail,j)

    def trace(nxt):
        need(nxt and set(nxt) == set(nxt.values()), "broken polygon")
        regions = []
        while nxt:
            i = start = min(nxt, key=rank)
            cycle = []
            while i in nxt:
                cycle.append(i)
                i = nxt.pop(i)
            need(i == start and len(cycle) >= 3, "folded polygon")
            regions.append(tuple(cycle))
        return tuple(regions)
    outside,inside = map(trace,links)
    need(len(outside) == (2 if f == 1044 else 1) and len(inside) == 1,
         "unexpected donor regions")
    return outside,inside


def quality(pos, tri, n):
    points = coordinates(pos, tri)
    m = norm(points)
    twice = dot(m, m)
    cosine = dot(n, m)
    if cosine <= 0 or cosine*cosine*100 < 99*dot(n, n)*twice:
        return None
    edges = [dist2(x, y) for x, y, _ in rotations(points)]
    smallest, largest = min(edges), max(edges)
    h2 = Q(twice, largest)
    if smallest <= (64*DELTA)**2 or h2 <= (32*DELTA)**2:
        return None
    return h2, smallest, Q(largest, h2)


def tile(n, poly, exact, rounded=None):
    """Enumerate all positive triangulations on the cyclic boundary.

    For a simple source polygon, recursively splitting the oriented ring and
    requiring every triangle strictly positive exactly tiles it by winding
    number: interior edges cancel, so no exterior or overlap can be positive.
    No Steiner points, tangent diagonals or lost boundary events are allowed.
    """
    k = max(range(3), key=lambda i: abs(n[i]))
    perimeter = {edge(v, poly[i-1]) for i, v in enumerate(poly)}

    @lru_cache(None)
    def triangle(i, j, k0):
        t = (poly[i], poly[j], poly[k0])
        m = norm(coordinates(exact, t))
        if m[k]*n[k] <= 0:
            return None
        if rounded is None:
            return t, 1
        a = quality(exact, t, n)
        b = quality(rounded, t, n)
        if a is None or b is None:
            return None
        return t, min(a[0], b[0])

    @lru_cache(None)
    def enumerate_range(i, j):
        if j - i == 1:
            return [((), math.inf)]
        results = []
        for mid in range(i+1, j):
            candidate = triangle(i, mid, j)
            if not candidate:
                continue
            t, h = candidate
            for before, h0 in enumerate_range(i, mid):
                for after, h1 in enumerate_range(mid, j):
                    results.append((before + after + (t,), min(h, h0, h1)))
        return results

    def key(candidate):
        triangles, height = candidate
        diagonals = {edge(i, j) for t in triangles for i, j, _ in rotations(t)}
        return -height, sorted(diagonals - perimeter)

    options = enumerate_range(0, len(poly)-1)
    need(options, "no constrained triangulation")
    result = min(options, key=key)[0]
    need(len(result) == len(poly)-2, "lost event")
    return result


def canonical_slots(seam):
    """Allocate solely from the pinned ranges, retirement set and ordered cut.

    Both callers lock the original donor and verify the directed seam
    first. Never infer semantic order from a candidate dense table,
    inverse or active coordinates: these can be permuted together.
    """
    events = iter(e.pid for e in seam)
    stem = tuple(next(events) if v in p.RETIRED else v for v in STEM_POINTS)
    child = tuple(v for v in PRICKLE_POINTS if v not in p.RETIRED)
    return (*stem, *child, *events)


def graft(d, seam):
    p.lock(d)
    p.verify_cut(d, seam)
    dense = canonical_slots(seam)
    exact = {v: d.pos[v] for v in KEEP}
    rounded = exact.copy()
    for e in seam:
        exact[e.pid] = e.pt
        rounded[e.pid] = tuple(map(round32, e.pt))

    # Retired caps are not part of the active shell. Their exact volume
    # contribution is retained for the inclusion-exclusion check.
    tris = {f: d.tri[f] for f in RETAINED}
    fragment, interior = {}, {}
    source = {**dict(enumerate(d.pos)), **exact}
    child, spine = range(9648, 9960), range(9648)
    for f in (*p.CROSSED, *p.SIDE):
        n = norm(p.xyz(d, f))
        outside, inside = split(d, seam, f)
        area = [0, 0, 0]
        pieces = [[], []]
        for wanted,regions in enumerate((outside,inside)):
            for region in regions:
                tiles = tile(n, region, source, None if wanted else rounded)
                pieces[wanted].extend(tiles)
                for triangle in tiles:
                    points = coordinates(source, triangle)
                    m = norm(points)
                    area = [a+c for a,c in zip(area,m)]
                    need(dot(n,m) > 0, "inverted area")
                # The cut is complete. Test a strict interior witness on
                # every connected disk, not merely once for each donor.
                sample = tuple(Q(sum(v),3) for v in
                               zip(*coordinates(source,tiles[0])))
                need(side(d, child if f in p.SPINE else spine, sample) == wanted,
                     "parent region misclassified")
        kept, removed = map(tuple,pieces)
        need(tuple(area) == n, "area partition")
        for index, t in enumerate(kept):
            tag = f'P0:{f}:{index}'
            fragment[tag] = f
            tris[tag] = t
        interior[f] = removed
    return Mesh(exact, rounded, tris, dense, fragment, interior)


def topology(m, seam):
    """Indexed, opposite half-edges and a single cyclic link at every vertex."""
    incident, links = {}, defaultdict(dict)
    for f, tri in m.tri.items():
        need(len(set(tri)) == 3 and set(tri) <= m.exact.keys(), "orphan corner")
        for i, j, k in rotations(tri):
            need((i, j) not in incident, "duplicate directed edge")
            incident[i, j] = f
            links[i][j] = k
    need(all((v, u) in incident for u, v in incident), "open edge")
    need(set(links) == set(m.exact), "unused point")
    adjacent = {v: tuple(link) for v, link in links.items()}
    for link in links.values():
        start = j = next(iter(link))
        while j in link:
            j = link.pop(j)
        need(j == start and not link, "bow-tie link")
    seen, todo = set(), [seam[0].pid]
    while todo:
        i = todo.pop()
        if i not in seen:
            seen.add(i)
            todo.extend(adjacent[i])
    need(seen == set(m.exact), 'disconnected surface')
    for i, e in enumerate(seam):
        k = seam[i-1].pid, e.pid
        need(m.fragment.get(incident[k]) in p.SPINE and
             m.fragment.get(incident[k[::-1]]) in p.CHILD, "seam direction")
    counts = [len(m.exact), len(incident)//2, len(m.tri)]
    need(counts == [4993, 14973, 9982] and counts[0]-counts[1]+counts[2] == 2,
         "sphere counts")
    return counts


def audit_id_types(m):
    """Reject equal-valued noncanonical IDs before geometry comparisons."""
    def is_id(v):
        return type(v) is int or type(v) is str

    need(all(is_id(v) for pos in (m.exact, m.rounded) for v in pos),
         "mesh position ID type")
    need(all(is_id(f) and all(is_id(v) for v in t) for f,t in m.tri.items()),
         "mesh face ID type")
    need(all(type(f) is str and type(parent) is int for f,parent in m.fragment.items()),
         "mesh fragment ID type")
    need(all(type(f) is int and all(is_id(v) for t in patch for v in t)
             for f,patch in m.interior.items()), "mesh interior ID type")


def audit(d, seam, m):
    p.lock(d)
    p.verify_cut(d, seam)
    audit_id_types(m)
    ids = {e.pid for e in seam}
    need(m.exact.keys() == m.rounded.keys() == set(KEEP) | ids, "active provenance")
    need(set(m.dense) == m.exact.keys() and len(m.dense) == len(m.exact), "bijection")
    expected = canonical_slots(seam)
    need(type(m.dense) is tuple and m.dense == expected and
         all(type(actual) is type(wanted) for actual, wanted in zip(m.dense, expected)),
         "dense slot provenance")
    need(all(m.exact[v] == m.rounded[v] == d.pos[v] for v in KEEP), "moved corner")
    need(m.tri.keys() == set(RETAINED) | m.fragment.keys() and
         all(m.tri[f] == d.tri[f] for f in RETAINED), "retained face order")
    need(set(m.fragment.values()) == set(m.interior) == set(p.CROSSED + p.SIDE)
         and len(m.fragment) == 108 and sum(f in p.SPINE for f in m.fragment.values()) == 53,
         "source patch counts")
    need(not set(m.fragment) & set(PARENTS), "retired face alias")
    # Neither volume nor global topology detects a permutation of IDs
    # between neighboring donors. Replay every kept and removed polygon,
    # binding directed triangle order to the exact parent and its slot.
    source = {**dict(enumerate(d.pos)), **m.exact}
    for f in (*p.CROSSED,*p.SIDE):
        n = norm(p.xyz(d,f))
        outside,inside = split(d,seam,f)
        kept = tuple(t for poly in outside for t in tile(n,poly,source,m.rounded))
        removed = tuple(t for poly in inside for t in tile(n,poly,source))
        need(removed == m.interior[f], "interior provenance")
        for j,t in enumerate(kept):
            tag = f'P0:{f}:{j}'
            need(m.fragment.get(tag) == f and m.tri.get(tag) == t,
                 "fragment provenance")
    # Retiring the buried patch must not hide any unrelated old support.
    need({v for f in m.fragment for v in m.tri[f] if type(v) is int} ==
         set(p.RIMS[0]) | set(p.RIMS[1]), "expanded support")
    need(all(m.dense[v] == v for v in (*range(432,456), *range(552,576))),
         "moved guard")
    drift = []
    for e in seam:
        need(m.exact[e.pid] == e.pt and m.rounded[e.pid] == tuple(map(round32, e.pt)),
             "rounding")
        drift.append(dist2(m.exact[e.pid], m.rounded[e.pid]))
    need(max(drift) <= DELTA**2, "drift")
    rims(seam, m)
    counts = topology(m, seam)
    results = {}
    for key, pos in (("exact", m.exact), ("rounded", m.rounded)):
        metrics = {}
        for tag, f in m.fragment.items():
            measure = quality(pos, m.tri[tag], norm(p.xyz(d, f)))
            need(measure, "fragment orientation or quality")
            need(all(p.within(pos[i]) for i in m.tri[tag]), "slab")
            metrics[tag] = measure
        results[key] = [op((m[k], f) for f, m in metrics.items())
                        for k, op in enumerate((min, min, max))]

    full = {**dict(enumerate(d.pos)), **m.exact}
    volume = [sum(vol6(d.pos, d.tri[f]) for f in r)
              for r in (range(9648), range(9648, 9960))]
    overlap = sum(vol6(d.pos, d.tri[f]) for f in p.BURIED)
    overlap += sum(vol6(full, t) for removed in m.interior.values() for t in removed)
    exact = sum(vol6(m.exact, t) for t in m.tri.values())
    rounded = sum(vol6(m.rounded, t) for t in m.tri.values())
    delta = sum(abs(vol6(m.exact, m.tri[f]) - vol6(m.rounded, m.tri[f]))
                for f in m.fragment)
    need(min(volume) > overlap > 0 and exact + overlap == sum(volume), "inclusion")
    need(max(volume) < rounded < sum(volume) and abs(rounded-exact) <= delta, "volume")
    return dict(counts=counts, maxDrift2=max(drift), metrics=results,
                volume6=[*volume, overlap, exact, rounded, delta])

def rims(seam, m):
    """Both new annuli must reproduce the exact ordered outer and inner rims."""
    for side_id, (rim, donors) in enumerate(zip(p.RIMS, (p.SPINE, p.CHILD))):
        edges = Counter((a, b) for t, f in m.fragment.items() if f in donors
                        for a, b, _ in rotations(m.tri[t]))
        need(all(v == 1 for v in edges.values()), "annulus duplicate")
        border = {key for key in edges if key[::-1] not in edges}
        inner = tuple(e.pid for e in seam)
        if side_id:
            inner = inner[::-1]
        expected = {(s[i-1], v) for s in (rim, inner) for i, v in enumerate(s)}
        need(border == expected, "annulus directed rims")


def at(a, direction, t):
    return tuple(z + t*v for z, v in zip(a, direction))


def point_line_segment(x, a, b):
    d = sub(b, a)
    t = min(1, max(0, Q(dot(sub(x, a), d), dot(d, d))))
    return dist2(x, at(a, d, t))


def segment_segment(a, b, c, d):
    # Stationary point of the convex two-parameter square, plus all edges.
    u, v, w = sub(b, a), sub(d, c), sub(a, c)
    uu, vv, uv = dot(u, u), dot(v, v), dot(u, v)
    uw, vw = dot(u, w), dot(v, w)
    denom = uu*vv - uv*uv
    if denom:
        s, t = Q(uv*vw - vv*uw, denom), Q(uu*vw - uv*uw, denom)
        if 0 <= s <= 1 and 0 <= t <= 1:
            return dist2(at(a, u, s), at(c, v, t))
    return min(point_line_segment(p0, q0, q1) for p0, q0, q1 in
               ((a,c,d), (b,c,d), (c,a,b), (d,a,b)))


def segment_triangle(a, b, t):
    # Clip the segment to the triangular prism normal to t. Orthogonal
    # projection leaves the three side tests invariant, including parallelism.
    n, u = norm(t), sub(b, a)
    val = min(segment_segment(a, b, c, d) for c, d, _ in rotations(t))
    lo, hi = 0, 1
    for c, d, _ in rotations(t):
        axis = cross(n, sub(d, c))
        slope, h = dot(u, axis), dot(sub(a, c), axis)
        if slope > 0:
            lo = max(lo, Q(-h, slope))
        elif slope < 0:
            hi = min(hi, Q(-h, slope))
        elif h < 0:
            return val
        if lo > hi:
            return val
    h, slope = dot(n, sub(a, t[0])), dot(n, u)
    z = min(hi, max(lo, Q(-h, slope))) if slope else lo
    return min(val, Q((h + z*slope)**2, dot(n, n)))


def throat(d, pos, tris):
    """Squared clearance to every face, with exact axis rejection."""
    # P0's first untouched full circle is row 4. Prove a solid path through the
    # submerged cap center to the preserved row 5 (two rows beyond the last affected ring).
    a = d.pos[4982]
    b = tuple(Q(sum(pos[i][k] for i in range(4886, 4898)), 12) for k in range(3))
    box = tuple((min(x, y), max(x, y)) for x, y in zip(a, b))
    mesh = p.Donor(pos, tris, ())
    tip = pos[4983]
    outside = at(tip, sub(tip, b), Q(1, 10))
    need(all(dot(norm(coordinates(pos, tris[f])), sub(outside, tip)) > 0
             for f in range(9937, 9960, 2)), "not beyond tip")
    need([side(mesh, tris, q) for q in (a, b, outside)] == [1, 1, 0], "witness")
    best = face = None
    for f, tri in tris.items():
        t = coordinates(pos, tri)
        if best is not None and any(
                max(0, min(axis)-hi, lo-max(axis))**2 >= best
                for (lo, hi), axis in zip(box, zip(*t))):
            continue
        dist = segment_triangle(a, b, t)
        if best is None or dist < best:
            best, face = dist, f
    need(best > Q(B**2, 10000**2), "sub-0.1 mm throat")
    return best, face


def receipt():
    d = p.donor()
    seam = p.cut(d)
    m = graft(d, seam)
    validation = audit(d, seam, m)
    radii = [throat(d, pos, m.tri) for pos in (m.exact, m.rounded)]
    return dict(blob=p.BLOB, geometry=p.GEOMETRY, protected=p.lock(d), scale=B,
                candidates=p.CANDIDATES, delta=DELTA, cut=seam,
                keys=[0, .5, 1], signedRims=p.RIMS, retained=RETAINED,
                retiredFaces=sorted(p.BURIED), retiredPoints=sorted(p.RETIRED),
                emitted=[[v, m.rounded[v]] for v in m.dense if type(v) is str],
                slots=m.dense, inverse=[[v, i] for i, v in enumerate(m.dense)],
                fragment=[[f, m.fragment[f], m.tri[f]] for f in m.fragment],
                internal=sorted(m.interior.items()), checks=validation,
                throat2=radii)


if __name__ == "__main__":
    print(p.serialize(receipt()))
