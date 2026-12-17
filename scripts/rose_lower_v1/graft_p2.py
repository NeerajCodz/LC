"""Original-input isolated union. Explicit sparse semantic IDs, dense slots only at export.

The public lower donor is static and represented as integer ticks at 2^-85 m.
New seam positions have two realizations: exact rational ticks and directly
rounded binary32 ticks. This module does not rebind normals, UV or material.
"""
from collections import Counter, defaultdict
from fractions import Fraction as Q
from functools import lru_cache
import math
from typing import NamedTuple

from ..rose_p1 import lower_p1 as p
from ..rose_p1.lower_p1 import B, need, dot, sub, norm, cross, rotations


def support(site):
    parents = tuple(range(9648)) + tuple(site.FACES)
    retired = site.SPINE | site.CHILD
    retained = tuple(f for f in parents if f not in retired)
    keep = tuple(i for i in (*range(4826), *site.VERTICES) if i not in site.RETIRED)
    return parents, retained, keep


class Mesh(NamedTuple):
    exact: dict
    rounded: dict
    tri: dict
    dense: tuple
    fragment: dict
    interior: dict


def ulp(x):
    """Positive, normal local seam coordinates only, including exact power ties."""
    need(B >> 12 <= x < B, "outside local seam domain")
    return 1 << (int(x).bit_length() - 24)


def round32(x):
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


def split(d, seam, f, site=p):
    """Walk the cut, then the original positively oriented parent boundary."""
    left = f in site.SPINE
    starts = {i for i, e in enumerate(seam) if f in e.sectors[1].faces}
    start, = (i for i in starts if (i-1) % len(seam) not in starts)
    chain = [seam[(start+i) % len(seam)] for i in range(len(starts)+1)]
    if not left:
        chain.reverse()
    border = []
    for i, j, _ in rotations(d.tri[f]):
        border.append(i)
        for e in [chain[0], chain[-1]]:
            if set(e.edge) == {i, j}:
                border.append(e.pid)
    need(len(border) == 5, "not two distinct boundary crossings")

    def close(seq):
        first, last = (border.index(e.pid) for e in [seq[0], seq[-1]])
        between = (border + border)[last+1:first + 5*(first <= last)]
        need(between and all(type(i) is int for i in between), "exterior traversal")
        return tuple([e.pid for e in seq] + between)

    outside, inside = close(chain), close(chain[::-1])
    need(not set(outside) & site.RETIRED and
         set(inside) & set(d.tri[f]) == set(d.tri[f]) & site.RETIRED, "retirement")
    return outside, inside


def quality(pos, tri, n, *, delta=B >> 28):
    points = coordinates(pos, tri)
    m = norm(points)
    twice = dot(m, m)
    cosine = dot(n, m)
    if cosine <= 0 or cosine*cosine*100 < 99*dot(n, n)*twice:
        return None
    edges = [dist2(x, y) for x, y, _ in rotations(points)]
    smallest, largest = min(edges), max(edges)
    h2 = Q(twice, largest)
    if smallest <= (64*delta)**2 or h2 <= (32*delta)**2:
        return None
    return h2, smallest, Q(largest, h2)


def tile(n, poly, exact, rounded=None, *, delta=B >> 28):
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
        a = quality(exact, t, n, delta=delta)
        b = quality(rounded, t, n, delta=delta)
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


def graft(d, seam, site=p):
    site.lock(d)
    site.verify_cut(d, seam)
    # Donor arrays and IDs never change. Dense active slots are separately
    # invertible. Preserve every surviving spine slot, fill its retired holes
    # with distinct new seam IDs and append the active prickle and seam tail.
    _, retained, keep = support(site)
    holes = len(set(range(4826)) & site.RETIRED)
    ids = [e.pid for e in seam]
    dense = tuple(sorted([*keep, *ids], key=rank))
    it = iter(ids)
    dense = tuple(next(it) if i in site.RETIRED else i for i in range(4826)) + tuple(
        i for i in dense if rank(i) >= 4826 and i not in ids[:holes])
    exact = {v: d.pos[v] for v in keep}
    rounded = exact.copy()
    for e in seam:
        exact[e.pid] = e.pt
        rounded[e.pid] = tuple(map(round32, e.pt))

    # Retired caps are not part of the active shell. Their exact volume
    # contribution is retained for the inclusion-exclusion check.
    tris = {f: d.tri[f] for f in retained}
    fragment, interior = {}, {}
    source = {**dict(enumerate(d.pos)), **exact}
    child, spine = site.FACES, range(9648)
    for f in (*site.CROSSED, *site.SIDE):
        n = norm(p.xyz(d, f))
        outside, inside = split(d, seam, f, site=site)
        kept = tile(n, outside, source, rounded, delta=site.DELTA)
        removed = tile(n, inside, source)
        area = [0, 0, 0]
        for wanted, tiles in ((0, kept), (1, removed)):
            for triangle in tiles:
                points = coordinates(source, triangle)
                m = norm(points)
                area = [a+c for a, c in zip(area, m)]
                need(dot(n, m) > 0, "inverted area")
            # One strict triangle interior sample suffices for each connected
            # region: there is no other intersection in this donor.
            sample = tuple(Q(sum(v), 3) for v in zip(*coordinates(source, tiles[0])))
            need(side(d, child if f in site.SPINE else spine, sample) == wanted,
                 "parent region misclassified")
        need(tuple(area) == n, "area partition")
        for index, t in enumerate(kept):
            tag = f'{site.TAG}:{f}:{index}'
            fragment[tag] = f
            tris[tag] = t
        interior[f] = removed
    return Mesh(exact, rounded, tris, dense, fragment, interior)


def topology(m, seam, site=p):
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
        need(m.fragment.get(incident[k]) in site.SPINE and
             m.fragment.get(incident[k[::-1]]) in site.CHILD, "seam direction")
    counts = [len(m.exact), len(incident)//2, len(m.tri)]
    need(tuple(counts) == site.COUNTS and counts[0]-counts[1]+counts[2] == 2,
         "sphere counts")
    return counts


def audit(d, seam, m, site=p):
    site.lock(d)
    site.verify_cut(d, seam)
    parents, retained, keep = support(site)
    ids = {e.pid for e in seam}
    need(m.exact.keys() == m.rounded.keys() == set(keep) | ids, "active provenance")
    need(set(m.dense) == m.exact.keys() and len(m.dense) == len(m.exact), "bijection")
    inverse = {v: i for i, v in enumerate(m.dense)}
    need(all(m.dense[inverse[v]] == v and (v >= 4826 or inverse[v] == v)
             for v in keep), "spine order")
    need(all(m.exact[v] == m.rounded[v] == d.pos[v] for v in keep), "moved corner")
    need(m.tri.keys() == set(retained) | m.fragment.keys() and
         all(m.tri[f] == d.tri[f] for f in retained), "retained face order")
    need(set(m.fragment.values()) == set(m.interior) == set(site.CROSSED + site.SIDE)
         and len(m.fragment) == 2*site.N + sum(map(len,site.RIMS))
         and sum(f in site.SPINE for f in m.fragment.values()) == site.N + len(site.RIMS[0]),
         "source patch counts")
    need(not set(m.fragment) & set(parents), "retired face alias")
    drift = []
    for e in seam:
        need(m.exact[e.pid] == e.pt and m.rounded[e.pid] == tuple(map(round32, e.pt)),
             "rounding")
        drift.append(dist2(m.exact[e.pid], m.rounded[e.pid]))
    need(max(drift) <= site.DELTA**2, "drift")
    rims(seam, m, site=site)
    counts = topology(m, seam, site=site)
    results = {}
    for key, pos in (("exact", m.exact), ("rounded", m.rounded)):
        metrics = {}
        for tag, f in m.fragment.items():
            measure = quality(pos, m.tri[tag], norm(p.xyz(d, f)), delta=site.DELTA)
            need(measure, "fragment orientation or quality")
            need(all(site.SLAB[0]*B <= 10**6*pos[i][1] <= site.SLAB[1]*B for i in m.tri[tag]), "slab")
            metrics[tag] = measure
        results[key] = [op((m[k], f) for f, m in metrics.items())
                        for k, op in enumerate((min, min, max))]

    # Guard fragment labels, interior witnesses and slot assignments as well as
    # the aggregate/shape checks; equal area alone cannot establish provenance.
    need(m == graft(d, seam, site=site), "noncanonical donor provenance")
    full = {**dict(enumerate(d.pos)), **m.exact}
    volume = [sum(vol6(d.pos, d.tri[f]) for f in r)
              for r in (range(9648), site.FACES)]
    overlap = sum(vol6(d.pos, d.tri[f]) for f in site.BURIED)
    overlap += sum(vol6(full, t) for removed in m.interior.values() for t in removed)
    exact = sum(vol6(m.exact, t) for t in m.tri.values())
    rounded = sum(vol6(m.rounded, t) for t in m.tri.values())
    delta = sum(abs(vol6(m.exact, m.tri[f]) - vol6(m.rounded, m.tri[f]))
                for f in m.fragment)
    need(min(volume) > overlap > 0 and exact + overlap == sum(volume), "inclusion")
    need(max(volume) < rounded < sum(volume) and abs(rounded-exact) <= delta, "volume")
    return dict(counts=counts, maxDrift2=max(drift), metrics=results,
                volume6=[*volume, overlap, exact, rounded, delta])

def rims(seam, m, site=p):
    """Both new annuli must reproduce the exact ordered outer and inner rims."""
    for side_id, (rim, donors) in enumerate(zip(site.RIMS, (site.SPINE, site.CHILD))):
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


def throat(d, pos, tris, site=p):
    """Squared clearance to every face, with exact axis rejection."""
    a = d.pos[site.VERTICES[-2]]
    row4 = site.VERTICES[48:60]
    b = tuple(Q(sum(pos[i][k] for i in row4), 12) for k in range(3))
    box = tuple((min(x, y), max(x, y)) for x, y in zip(a, b))
    mesh = p.Donor(pos, tris, ())
    tip = pos[site.VERTICES[-1]]
    outside = at(tip, sub(tip, b), Q(1, 10))
    need(all(dot(norm(coordinates(pos, tris[f])), sub(outside, tip)) > 0
             for f in site.FACES[-23::2]), "not beyond tip")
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


def receipt(site=p):
    _, retained, _ = support(site)
    d = p.donor()
    seam = site.cut(d)
    m = graft(d, seam, site=site)
    validation = audit(d, seam, m, site=site)
    radii = [throat(d, pos, m.tri, site=site) for pos in (m.exact, m.rounded)]
    return dict(blob=p.BLOB, geometry=p.GEOMETRY, scale=B, cut=seam,
                keys=[0, .5, 1], signedRims=site.RIMS, retained=retained,
                retiredFaces=sorted(site.BURIED), retiredPoints=sorted(site.RETIRED),
                emitted=[[v, m.rounded[v]] for v in m.dense if type(v) is str],
                slots=m.dense, inverse=[[v, i] for i, v in enumerate(m.dense)],
                fragment=[[f, m.fragment[f], m.tri[f]] for f in m.fragment],
                internal=sorted(m.interior.items()), checks=validation,
                throat2=radii)


if __name__ == "__main__":
    print(p.serialize(receipt()))
