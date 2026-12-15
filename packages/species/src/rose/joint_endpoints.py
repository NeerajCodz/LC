"""Offline, input-driven Rose endpoint construction in rooted SI metres.

The two builders produce open endpoint meshes only. They do not supply source
geometry, bridge the ends, establish physical clearance, or change the web
evaluator. Run the synthetic checks from the repo root with
python3 -B -m unittest discover -s tests/species -p test_rose_joint_endpoints.py.
"""

from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from fractions import Fraction as Q
from math import lcm

Scalar = int | float | Q
Vec = tuple[Q, Q, Q]
Point = tuple[int, int, int, int]
Face = tuple[str, str, str]
PointRows = Sequence[Sequence[Scalar]]

_DEPTH = Q(70, 10**6)
_EXTENTS = (Q(1, 128), Q(1, 4), Q(1, 128))
_CAST_ERRORS = (Q(1, 1 << 32), Q(1, 1 << 27), Q(1, 1 << 32))


@dataclass(frozen=True)
class Guide:
    """A new point's exact pre-offset guide and caller-owned source facet IDs.

    Weights are on the local first facet for a fine guide and the local
    second facet (the last donor ID) for a coarse guide. The first donor of
    a coarse guide is the adjacent sector's incident facet.
    """

    source_point: Point
    donors: tuple[str, ...]
    weights: Vec
    angular: Q
    depth: Q


@dataclass(frozen=True)
class Endpoint:
    """Independent reference and binary32 arrays keyed by physical vertex ID.

    Values are primitive integer homogeneous points (x, y, z, w), w > 0.
    For the binary32 mapping each x/w, y/w, z/w is exactly representable.
    Fine-rim IDs are in sector order, not necessarily boundary edge order.
    """

    reference: dict[str, Point]
    float32: dict[str, Point]
    faces: tuple[Face, ...]
    native_rim: tuple[str, ...]
    fine_rim: tuple[str, ...]
    band_rim: tuple[str, ...]
    guides: dict[str, Guide]


def _require(ok, reason):
    if not ok:
        raise ValueError(reason)


def _vec(values: Sequence[Scalar]) -> Vec:
    x, y, z = (Q(t) for t in values)
    return x, y, z


def _add(a: Vec, b: Vec) -> Vec:
    return a[0] + b[0], a[1] + b[1], a[2] + b[2]


def _sub(a: Vec, b: Vec) -> Vec:
    return a[0] - b[0], a[1] - b[1], a[2] - b[2]


def _scale(v: Vec, s: Q) -> Vec:
    return v[0]*s, v[1]*s, v[2]*s


def _mix(a: Vec, b: Vec, t: Q) -> Vec:
    return _add(_scale(a, 1 - t), _scale(b, t))


def _dot(a: Vec, b: Vec) -> Q:
    return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]


def _cross(a: Vec, b: Vec) -> Vec:
    return a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]


def _homogeneous(p: Vec) -> Point:
    x, y, z = p
    w = lcm(x.denominator, y.denominator, z.denominator)
    return (x.numerator * (w//x.denominator), y.numerator * (w//y.denominator),
            z.numerator * (w//z.denominator), w)


def _pow2(e: int) -> Q:
    return Q(1 << e) if e >= 0 else Q(1, 1 << -e)


def round_binary32(value: Scalar) -> Q:
    """Return one exact round-to-nearest, ties-to-even binary32 result.

    Return a single rational zero for either sign of zero. Reject results
    outside the finite binary32 range rather than constructing infinity.
    """
    r = Q(value)
    if r == 0:
        return Q(0)
    x = abs(r)
    k = x.numerator.bit_length() - x.denominator.bit_length()
    if x < _pow2(k):
        k -= 1
    _require(k <= 127, "coordinate outside finite binary32 range")
    quantum = _pow2(max(-149, k - 23))
    emitted = round(x / quantum) * quantum
    _require(emitted < _pow2(128), "coordinate outside finite binary32 range")
    return -emitted if r < 0 else emitted


def _round_point(p: Vec) -> Vec:
    return round_binary32(p[0]), round_binary32(p[1]), round_binary32(p[2])


class _Chart:
    """The exact two-facet source chart, with the native diagonal retained."""

    def __init__(self, x, y, p, q, axis):
        self.x, self.y, self.p, self.q = map(_vec, (x, y, p, q))
        self.axis = _vec(axis)
        self.i, self.j = _sub(self.p, self.x), _sub(self.q, self.y)
        self.wi, self.wj = _dot(self.axis, self.i), _dot(self.axis, self.j)
        _require(self.wi > 0 and self.wj > 0, "nonpositive source meridian depth")

    def at(self, angular: Q, depth: Q) -> tuple[Vec, tuple[int, ...], Vec]:
        f, d = Q(angular), Q(depth)
        _require(0 <= f <= 1 and 0 <= d <= (1-f)*self.wi + f*self.wj,
                 "guide is outside the source chart")
        origin = _mix(self.x, self.y, f)
        diagonal_depth = f * self.wj
        if d <= diagonal_depth:
            k = d / self.wj
            point = _add(origin, _scale(self.j, k))
            weights = (1-f, f-k, k)
            tags = (0, 1) if d == diagonal_depth else (0,)
            source = (self.x, self.y, self.q)
        else:
            k = (d - diagonal_depth) / self.wi
            point = _add(_add(origin, _scale(self.j, f)), _scale(self.i, k))
            weights = (1-f-k, f, k)
            tags = (1,)
            source = (self.x, self.q, self.p)
        recomposed = _add(_add(_scale(source[0], weights[0]), _scale(source[1], weights[1])),
                         _scale(source[2], weights[2]))
        _require(min(weights) >= 0 and sum(weights) == 1 and recomposed == point and
                 _dot(self.axis, _sub(point, origin)) == d, "guide is not bound to its source chart")
        return point, tags, weights


def _edges(row):
    return zip(row, row[1:] + row[:1], strict=True)


def _check_topology(faces, native, fine, band, *, reverse_native):
    rings = {v: label for label, row in enumerate((native, fine, band)) for v in row}
    _require(len(rings) == len(native) + len(fine) + len(band), "vertex IDs overlap")
    face_edges = {}
    links = defaultdict(dict)
    for k, face in enumerate(faces):
        _require(len(face) == len(set(face)) == 3 and all(v in rings for v in face) and
                 len({rings[v] for v in face}) == 2, "invalid endpoint face")
        for edge in _edges(face):
            _require(edge not in face_edges, "same directed edge appears twice")
            face_edges[edge] = k
        for i, u in enumerate(face):
            v, w = face[(i+1) % 3], face[(i+2) % 3]
            _require(v not in links[u], "ambiguous oriented vertex link")
            links[u][v] = w
    expected = set(_edges(native[::-1] if reverse_native else native))
    expected.update(_edges(fine if reverse_native else fine[::-1]))
    boundary = {(a, b) for a, b in face_edges if (b, a) not in face_edges}
    _require(boundary == expected and links.keys() == rings.keys(), "wrong endpoint boundary")
    adjacent = defaultdict(set)
    within = across = 0
    per_sector = 3 if reverse_native else 6
    for (a, b), f in face_edges.items():
        g = face_edges.get((b, a))
        if g is not None and f < g:
            adjacent[f].add(g)
            adjacent[g].add(f)
            within += f//per_sector == g//per_sector
            across += f//per_sector != g//per_sector
    _require((within, across) == ((72, 36) if reverse_native else (120, 48)),
             "wrong endpoint hinge distribution")
    visited, work = {0}, [0]
    while work:
        more = adjacent[work.pop()] - visited
        visited.update(more)
        work.extend(more)
    _require(len(visited) == len(faces), "disconnected endpoint")
    bound_neighbors = defaultdict(set)
    for a, b in boundary:
        bound_neighbors[a].add(b)
        bound_neighbors[b].add(a)
    for key, link in links.items():
        starts, ends = link.keys() - set(link.values()), set(link.values()) - link.keys()
        if key in bound_neighbors:
            _require(len(starts) == len(ends) == 1 and starts | ends == bound_neighbors[key],
                     "invalid boundary vertex link")
            start, end = next(iter(starts)), next(iter(ends))
        else:
            _require(not starts and not ends, "open interior vertex link")
            start = end = next(iter(link))
        seen = set()
        while start in link and start not in seen:
            seen.add(start)
            start = link[start]
        _require(start == end and seen == link.keys(), "split vertex link")


def _check_geometry(points, faces, encoding):
    _require(len(set(points.values())) == len(points), f"coincident endpoint positions in {encoding}")
    for face in faces:
        a, b, c = (points[v] for v in face)
        # Clear the positive homogeneous denominators of both edge vectors.
        u = tuple(b[k]*a[3] - a[k]*b[3] for k in range(3))
        v = tuple(c[k]*a[3] - a[k]*c[3] for k in range(3))
        _require(any(u[i]*v[j] != u[j]*v[i] for i, j in ((0, 1), (1, 2), (2, 0))),
                 f"endpoint face has zero area in {encoding}")


def _build(rim_ids, native, source, axis, radial, donor_ids, *, crown):
    count = 36 if crown else 24
    _require(len(rim_ids) == len(native) == len(source) == len(radial) == len(donor_ids) == count,
             f"endpoint requires exactly {count} source sectors")
    rim = tuple(rim_ids)
    fine = tuple(f"{'crown' if crown else 'stem'}-fine/{i}" for i in range(72))
    band = () if crown else tuple(f"stem-band/{i}" for i in range(count))
    _require(all(isinstance(i, str) and i for i in rim) and
             len(set(rim + fine + band)) == len(rim + fine + band), "invalid or aliased vertex IDs")
    _require(all(len(p) == 2 for p in donor_ids), "each sector requires two source facet IDs")
    ids = tuple(i for pair in donor_ids for i in pair)
    _require(all(isinstance(i, str) and i for i in ids) and len(set(ids)) == 2*count,
             "invalid or aliased source facet IDs")
    n = _vec(axis)
    x, p, z = (tuple(map(_vec, values)) for values in (native, source, radial))
    _require(any(n) and all(any(v) and _dot(n, v) == 0 for v in z),
             "radial vectors must be nonzero and perpendicular to the source axis")
    _require(all(_round_point(v) == v for v in x), "native points must already be exact binary32")
    reference = {label: _homogeneous(v) for label, v in zip(rim, x, strict=True)}
    emitted = reference.copy()
    guides = {}
    faces = []
    for i, a in enumerate(rim):
        j = (i+1) % count
        b = rim[j]
        chart = _Chart(x[i], x[j], p[i], p[j], n)
        if crown:
            u, v, w = (fine[(2*i+r) % 72] for r in range(3))
            stations = ((u, Q(0), _DEPTH), (v, Q(1, 2), 3*_DEPTH/2))
            faces.extend(((v, w, b), (v, b, a), (v, a, u)))
        else:
            for normal in (_cross(_sub(chart.y, chart.x), chart.j),
                           _cross(_sub(chart.q, chart.x), chart.i)):
                _require(all(_dot(v, normal) > 0 for v in (z[i], z[j])),
                         "stem direction must face out of both source facets")
            u, v, w, t = (fine[(3*i+r) % 72] for r in range(4))
            r, s = band[i], band[j]
            stations = ((r, Q(0), _DEPTH), (u, Q(0), 2*_DEPTH),
                        (v, Q(1, 3), 5*_DEPTH/2), (w, Q(2, 3), 5*_DEPTH/2))
            faces.extend(((a, b, s), (a, s, r), (r, v, u), (r, w, v), (r, t, w), (r, s, t)))
        for label, angular, depth in stations:
            q, tags, weights = chart.at(angular, depth)
            if angular:
                _require(tags == (0,) and min(weights) > 0 and depth < angular*chart.wj,
                         "fine guide is not strictly inside its source facet")
                own = (donor_ids[i][0],)
            else:
                own = (donor_ids[(i-1) % count][0], donor_ids[i][1])
            lift = _scale(_mix(z[i], z[j], angular), depth*depth / (16*_DEPTH))
            point = _sub(q, lift) if crown else _add(q, lift)
            _require(_dot(n, _sub(point, q)) == 0 and
                     all(abs(v) < bound for v, bound in zip(point, _EXTENTS, strict=True)),
                     "offset is outside the endpoint emission frame")
            actual = _round_point(point)
            _require(all(abs(u-v) <= e for u, v, e in zip(point, actual, _CAST_ERRORS, strict=True)),
                     "offset is outside the exact binary32 error bound")
            reference[label], emitted[label] = _homogeneous(point), _homogeneous(actual)
            guides[label] = Guide(_homogeneous(q), own, weights, angular, depth)
    frozen_faces = tuple(faces)
    _check_topology(frozen_faces, rim, fine, band, reverse_native=crown)
    _check_geometry(reference, frozen_faces, "reference")
    _check_geometry(emitted, frozen_faces, "binary32")
    return Endpoint(reference, emitted, frozen_faces, rim, fine, band, guides)


def build_stem_endpoint(rim_ids: Sequence[str], native: PointRows, source: PointRows,
                        axis: Sequence[Scalar], radial: PointRows,
                        donor_ids: Sequence[tuple[str, str]]) -> Endpoint:
    """Build 24 native → 24 band → 72 fine vertices with a quadratic outset.

    Pass ordered native/far-meridian points and a caller-qualified source
    frame in metres. Use the established near-unit axis/radials from source
    preparation; this kernel neither normalizes them nor infers the axis.
    For sector i the two IDs identify triangles (X_i, X_next, P_next) and
    (X_i, P_next, P_i), with X from native and P from source. Inputs are
    caller-owned; this module does not load or embed specimen source data.
    """
    return _build(rim_ids, native, source, axis, radial, donor_ids, crown=False)


def build_crown_endpoint(rim_ids: Sequence[str], native: PointRows, source: PointRows,
                         axis: Sequence[Scalar], radial: PointRows,
                         donor_ids: Sequence[tuple[str, str]]) -> Endpoint:
    """Build 36 native → 72 fine vertices with a quadratic inset.

    Uses the same source convention as the stem. The native/fine boundary
    winding is the opposite of that of the stem endpoint. Radials must point
    outward in the caller-qualified crown source frame: the kernel subtracts
    their offset and does not infer crown polarity from the two source facets.
    """
    return _build(rim_ids, native, source, axis, radial, donor_ids, crown=True)
