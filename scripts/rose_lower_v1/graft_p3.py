"""Original-input P3 union. Explicit sparse semantic IDs, dense slots only at export.

The public lower donor is static and represented as integer ticks at 2^-85 m.
New seam positions have two realizations: exact rational ticks and directly
rounded binary32 ticks. This module does not rebind normals, UV or material.
"""
from collections import Counter, defaultdict
from fractions import Fraction as Q
from functools import lru_cache
import math
from typing import NamedTuple

from . import lower_p3 as p
from .lower_p3 import B, need, dot, sub, norm, cross, rotations

# The actual P3 guard has |x|<2^-6, y in [0.12477,0.13941] and
# |z|<2^-7 metres. One full Y ULP bounds the norm of direct rounding.
DELTA = B >> 26
PARENTS = tuple(range(9648)) + tuple(range(10584, 10896))
RETAINED = tuple(f for f in PARENTS if f not in p.SPINE | p.CHILD)
KEEP = tuple(i for i in (*range(4826), *range(5300, 5458)) if i not in p.RETIRED)


class Mesh(NamedTuple):
    exact: dict
    rounded: dict
    tri: dict
    dense: tuple
    fragment: dict
    interior: dict


def ulp(x):
    """Normal local coordinates, including negative components and power ties."""
    need(B >> 30 <= abs(x) < B >> 2, "outside local P3 domain")
    return 1 << (int(abs(x)).bit_length() - 24)


def round32(x):
    if x < 0:
        return -round32(-x)
    step = ulp(x)
    q, r = divmod(x.numerator, x.denominator * step)
    rem = 2*r - x.denominator * step
    return (q + (rem > 0 or (rem == 0 and q % 2 == 1))) * step


def vertex_label(v):
    return p.original_label(v,5774) or p.seam_label(v)


def position_labels(pos):
    need(type(pos) is dict and all(vertex_label(v) for v in pos),
         "vertex label")


def check_mesh_labels(mesh):
    # Validate each identity at its stored location. Testing membership in a
    # canonical set first can silently erase identities like False or str subclasses.
    for pos in (mesh.exact,mesh.rounded):
        position_labels(pos)
    need(type(mesh.dense) is tuple and all(vertex_label(v) for v in mesh.dense),
         "slot label")
    need(type(mesh.tri) is dict and
         all(p.original_label(f,11520) or type(f) is str for f in mesh.tri),
         "surface face label")
    need(type(mesh.fragment) is dict and all(type(f) is str for f in mesh.fragment),
         "fragment face label")
    need(all(p.original_label(f,11520) for f in mesh.fragment.values()),
         "fragment parent label")
    need(type(mesh.interior) is dict and
         all(p.original_label(f,11520) for f in mesh.interior),
         "interior face label")
    for faces in mesh.interior.values():
        need(type(faces) is tuple, "interior corner label")
    for corners in (*mesh.tri.values(),*(t for arr in mesh.interior.values() for t in arr)):
        need(type(corners) is tuple and len(corners) == 3 and
             all(vertex_label(v) for v in corners), "triangle corner label")


def rank(v):
    # Original numeric namespace first, then the new seam in physical order.
    if p.original_label(v,5774):
        return v
    need(p.seam_label(v),"seam label")
    return 5774 + int(v.split(':')[1])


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
    need(len(outside) == (2 if f == 5365 else 1) and len(inside) == 1,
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


def precision(d,seam):
    """Check the full measured guard before triangulating. No per-face tuning."""
    box = tuple((min(v),max(v)) for v in zip(*(d.pos[i] for i in p.GUARD)))
    step = tuple(1 << (max(map(abs,v)).bit_length()-24) for v in box)
    need(step == (B >> 30, B >> 26, B >> 31) and dot(step,step) < 4*DELTA**2,
         "roundoff enclosure")
    exact = tuple(e.pt for e in seam)
    cast = tuple(tuple(map(round32,pt)) for pt in exact)
    for a,b in zip(exact,cast,strict=True):
        for x,y,u,(lo,hi) in zip(a,b,step,box,strict=True):
            need(lo <= x <= hi and lo <= y <= hi and 2*abs(x-y) <= u,
                 "outside rounding envelope")
    minima = []
    for pts in (exact,cast):
        d2,i = min((dist2(q,pts[(k+1)%46]),k) for k,q in enumerate(pts))
        need(i == 34 and d2 > (64*DELTA)**2, "mandatory edge")
        minima.append((d2,i))
    return dict(box=box,ulp=step,seam2=minima,maxDrift2=max(map(dist2,exact,cast)))


def graft(d, seam):
    p.lock(d)
    p.verify_cut(d, seam)
    precision(d,seam)
    # Donor arrays and IDs never change. Dense active slots are separately
    # invertible. Preserve every surviving spine slot, fill its six holes
    # with distinct new seam IDs and append the active prickle and seam tail.
    ids = [e.pid for e in seam]
    dense = tuple(sorted([*KEEP, *ids], key=rank))
    it = iter(ids)
    dense = tuple(next(it) if i in p.RETIRED else i for i in range(4826)) + tuple(
        i for i in dense if rank(i) >= 4826 and i not in ids[:6])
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
    child, spine = range(10584, 10896), range(9648)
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
            tag = f'P3:{f}:{index}'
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
    need(counts == [4996, 14982, 9988] and counts[0]-counts[1]+counts[2] == 2,
         "sphere counts")
    return counts


def audit(d, seam, m):
    p.lock(d)
    p.verify_cut(d, seam)
    check_mesh_labels(m)
    ids = {e.pid for e in seam}
    need(m.exact.keys() == m.rounded.keys() == set(KEEP) | ids, "active provenance")
    need(set(m.dense) == m.exact.keys() and len(m.dense) == len(m.exact), "bijection")
    # A bijection alone permits trading seam and child slots without
    # disturbing any retained stem index. Bind the entire inverse ordering
    # independently of the constructor's rank sort.
    order = list(range(4826))
    for i,k in enumerate((2657,2658,2659,2681,2682,2683)):
        order[k] = seam[i].pid
    order.extend(v for v in range(5300,5458) if v not in p.RETIRED)
    order.extend(e.pid for e in seam[6:])
    need(m.dense == tuple(order), "slot order")
    inverse = {v: i for i, v in enumerate(m.dense)}
    need(all(m.dense[inverse[v]] == v and (v >= 4826 or inverse[v] == v)
             for v in KEEP), "spine order")
    need(all(m.exact[v] == m.rounded[v] == d.pos[v] for v in KEEP), "moved corner")
    need(m.tri.keys() == set(RETAINED) | m.fragment.keys() and
         all(m.tri[f] == d.tri[f] for f in RETAINED), "retained face order")
    need(set(m.fragment.values()) == set(m.interior) == set(p.CROSSED + p.SIDE)
         and len(m.fragment) == 118 and sum(f in p.SPINE for f in m.fragment.values()) == 59,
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
            tag = f'P3:{f}:{j}'
            need(m.fragment.get(tag) == f and m.tri.get(tag) == t,
                 "fragment provenance")
    # Retiring the buried patch must not hide any unrelated old support.
    need({v for f in m.fragment for v in m.tri[f] if type(v) is int} ==
         set(p.RIMS[0]) | set(p.RIMS[1]), "expanded support")
    need(all(m.dense[v] == v for v in (*range(2592,2616), *range(2736,2760))),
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
              for r in (range(9648), range(10584, 10896))]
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


def throat(d, pos, tris, *, row):
    """Exact passage from buried near center to each untouched row 4/5."""
    need(row in (4,5), "unexpected throat end")
    a = d.pos[5456]
    start = 5300 + 12*row
    b = tuple(Q(sum(pos[i][k] for i in range(start,start+12)),12) for k in range(3))
    box = tuple((min(x, y), max(x, y)) for x, y in zip(a, b))
    mesh = p.Donor(pos, tris, ())
    tip = pos[5457]
    outside = at(tip, sub(tip, b), Q(1, 10))
    need(all(dot(norm(coordinates(pos, tris[f])), sub(outside, tip)) > 0
             for f in range(10873, 10896, 2)), "not beyond tip")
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
    radii = {str(row): [throat(d, pos, m.tri, row=row) for pos in (m.exact, m.rounded)]
             for row in (4,5)}
    emitted = [[e.pid, m.rounded[e.pid]] for e in seam]
    return dict(blob=p.BLOB, geometry=p.GEOMETRY, protected=p.lock(d), scale=B,
                candidates=p.CANDIDATES, precision=precision(d,seam), delta=DELTA, cut=seam,
                keys=[0, .5, 1], signedRims=p.RIMS, retained=RETAINED,
                retiredFaces=sorted(p.BURIED), retiredPoints=sorted(p.RETIRED),
                emitted=emitted,
                slots=m.dense, inverse=[[v, i] for i, v in enumerate(m.dense)],
                fragment=[[f, m.fragment[f], m.tri[f]] for f in m.fragment],
                internal=sorted(m.interior.items()), checks=validation,
                throat2=radii)


if __name__ == "__main__":
    print(p.serialize(receipt()))
