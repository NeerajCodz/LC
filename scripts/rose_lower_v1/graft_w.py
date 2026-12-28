"""Original-input proximal stem/rachis union. Explicit sparse semantic IDs, dense slots only at export.

The public lower donor is static and represented as integer ticks at 2^-85 m.
New seam positions have two realizations: exact rational ticks and directly
rounded binary32 ticks. This module does not rebind normals, UV or material.
"""
from collections import Counter, defaultdict
from fractions import Fraction as Q
from functools import lru_cache
import math
from typing import NamedTuple

from . import lower_wyx as p
from .lower_wyx import B, S, R, need, dot, sub, norm, cross, rotations

# The full graft slab is below 0.125 m in Y and 0.0078125 m in X and Z.
DELTA = B >> 27
STEP = B >> 31, B >> 27, B >> 31
PARENTS = p.HOST_F + p.CHILD_F
RETAINED = tuple(f for f in PARENTS if f not in p.SPINE | p.CHILD)
STEM_POINTS = tuple(map(S,range(4826)))
RACHIS_POINTS = tuple(map(R,range(614)))
KEEP = tuple(i for i in STEM_POINTS+RACHIS_POINTS if i not in p.RETIRED)


class Mesh(NamedTuple):
    exact: dict
    rounded: dict
    tri: dict
    dense: tuple
    fragment: dict
    interior: dict


def round32(x):
    """Exact signed nearest-even in source ticks, including tiny values.

    Inputs are finite and local, in metres scaled up by B. A subnormal step
    is 2^-149 * B. Use integers when possible, including all actual events.
    """
    if x == 0:
        return 0
    if x < 0:
        return -round32(-x)
    need(x < B, 'out of local rounding domain')
    k = x.numerator.bit_length() - x.denominator.bit_length()
    k -= x < Q(2)**k
    step = Q(2)**max(k-23,85-149)
    q, r = divmod(x,step)
    result = step*(q + (2*r > step or (2*r == step and q%2)))
    return result.numerator if result.denominator==1 else result


def rank(v):
    if type(v) is str:
        return 6698 + int(v.rsplit(':',1)[1])
    return v[1] if v[0]==p.STEM else 5774 + v[1]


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
    need(len(outside) == (2 if f in (S(2722),S(2725)) else 1) and len(inside) == 1,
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
    """Optimize the positive triangulations on the cyclic boundary.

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
        # Seam-to-seam chords can create a sliver or a false bridge across
        # a returning cut. Only the actual boundary intervals are eligible.
        if any(type(a) is str and type(b) is str and edge(a,b) not in perimeter
               for a,b,_ in rotations(t)):
            return None
        a = quality(exact, t, n)
        b = quality(rounded, t, n)
        if a is None or b is None:
            return None
        return t, min(a[0], b[0])

    @lru_cache(None)
    def best(i,j):
        if j==i+1:
            return (), math.inf
        winner = None
        for mid in range(i+1,j):
            candidate = triangle(i,mid,j)
            if not candidate:
                continue
            t,h = candidate
            before,after = best(i,mid),best(mid,j)
            if before is None or after is None:
                continue
            # A stable first-midpoint tie break applies within every interval.
            height = min(h,before[1],after[1])
            if winner is None or height>winner[1]:
                winner = before[0] + after[0] + (t,), height
        return winner

    result = best(0,len(poly)-1)
    need(result is not None and len(result[0])==len(poly)-2, 'no constrained triangulation')
    return result[0]


def canonical_slots(seam):
    """Allocate solely from the pinned ranges, retirement set and ordered cut.

    Both callers lock the original donor and verify the directed seam
    first. Never infer semantic order from a candidate dense table,
    inverse or active coordinates: these can be permuted together.
    """
    events = iter(e.pid for e in seam)
    stem = tuple(next(events) if v in p.RETIRED else v for v in STEM_POINTS)
    child = tuple(v for v in RACHIS_POINTS if v not in p.RETIRED)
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
    source = {**d.pos, **exact}
    child, spine = p.CHILD_F, p.HOST_F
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
            tag = p.tag(f,index)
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
    need(counts == [5441, 16317, 10878] and counts[0]-counts[1]+counts[2] == 2,
         "sphere counts")
    return counts


def audit_id_types(m):
    """Bare numbers, booleans and value-equal subclasses are not IDs."""
    def is_id(v):
        return p.original(v) or type(v) is str

    def triangle(t):
        return type(t) is tuple and len(t)==3 and all(map(is_id,t))

    need(type(m) is Mesh and all(type(x) is dict for x in
         (m.exact,m.rounded,m.tri,m.fragment,m.interior)), 'mesh records')
    need(all(is_id(v) and type(q) is tuple and len(q)==3 and
             all(type(x) is (Q if type(v) is str else int) for x in q)
             for v,q in m.exact.items()) and all(is_id(v) and p.integer_point(q)
             for v,q in m.rounded.items()), 'mesh position ID or coordinate type')
    need(all(is_id(f) and triangle(t) for f,t in m.tri.items()), 'mesh face ID type')
    need(all(type(f) is str and p.original(parent) for f,parent in m.fragment.items()),
         'mesh fragment ID type')
    need(all(p.original(f) and type(patch) is tuple and all(map(triangle,patch))
             for f,patch in m.interior.items()), 'mesh interior ID type')
    need(type(m.dense) is tuple and all(map(is_id,m.dense)), 'mesh slot ID type')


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
         and len(m.fragment) == 118 and sum(f in p.SPINE for f in m.fragment.values()) == 59,
         "source patch counts")
    need([sum(len(patch) for f,patch in m.interior.items() if f in group)
          for group in (p.SPINE,p.CHILD)]==[51,59], 'retired accounting')
    need(not set(m.fragment) & set(PARENTS), "retired face alias")
    # Neither volume nor global topology detects a permutation of IDs
    # between neighboring donors. Replay every kept and removed polygon,
    # binding directed triangle order to the exact parent and its slot.
    source = {**d.pos, **m.exact}
    expected_tags = []
    for f in (*p.CROSSED,*p.SIDE):
        n = norm(p.xyz(d,f))
        outside,inside = split(d,seam,f)
        kept = tuple(t for poly in outside for t in tile(n,poly,source,m.rounded))
        removed = tuple(t for poly in inside for t in tile(n,poly,source))
        need(removed == m.interior[f], "interior provenance")
        for j,t in enumerate(kept):
            tag = p.tag(f,j)
            expected_tags.append(tag)
            need(m.fragment.get(tag) == f and m.tri.get(tag) == t,
                 "fragment provenance")
    need(tuple(m.tri)==(*RETAINED,*expected_tags) and list(m.fragment)==expected_tags,
         'canonical face sequence')
    # Retiring the buried patch must not hide any unrelated old support.
    need({v for f in m.fragment for v in m.tri[f] if p.original(v)} ==
         set(p.RIMS[0]) | set(p.RIMS[1]), "expanded support")
    need(all(m.dense[v] == S(v) for v in (*range(1272,1296), *range(1416,1440), *p.PROTECTED_V)),
         "moved guard")
    drift = []
    for e in seam:
        need(m.exact[e.pid] == e.pt and m.rounded[e.pid] == tuple(map(round32, e.pt)),
             "rounding")
        drift.append(dist2(m.exact[e.pid], m.rounded[e.pid]))
    need(4*max(drift) <= dot(STEP,STEP) < 4*DELTA**2, "drift")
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

    full = {**d.pos, **m.exact}
    volume = [sum(vol6(d.pos, d.tri[f]) for f in r)
              for r in (p.HOST_F, p.CHILD_F)]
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
    """Prove an interior tube from the retired basal center to the guarded ring."""
    a = d.pos[R(612)]
    b = tuple(Q(sum(pos[R(i)][k] for i in range(60,72)),12) for k in range(3))
    box = tuple((min(x,y),max(x,y)) for x,y in zip(a,b))
    mesh = p.Donor(pos,tris,())
    # The upper guard's extremal point plus 1 mm is strictly exterior.
    highest = max(pos.values(),key=lambda x:x[1])
    outside = at(highest,(0,B,0),Q(1,1000))
    need(side(d,p.HOST_F,a)==1 and side(d,p.HOST_F,b)==0 and side(d,p.CHILD_F,b)==1,
         'throat source sides')
    need([side(mesh,tris,q) for q in (a,b,outside)]==[1,1,0],'throat winding')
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
                keys=[0, .5, 1], biological=[o[:3] for o in d.owners],
                component=[p.STEM,p.RACHIS], signedRims=p.RIMS, retained=RETAINED,
                retiredFaces=sorted(p.BURIED), retiredPoints=sorted(p.RETIRED),
                emitted=[[v, m.rounded[v]] for v in m.dense if type(v) is str],
                slots=m.dense, inverse=[[v, i] for i, v in enumerate(m.dense)],
                fragment=[[f, m.fragment[f], m.tri[f]] for f in m.fragment],
                internal=sorted(m.interior.items()), checks=validation,
                throat2=radii)


if __name__ == "__main__":
    print(p.serialize(receipt()))
