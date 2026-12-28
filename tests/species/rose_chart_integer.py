"""Exact predicates for a logical unit-square chart, without specimen data.

These helpers do not build a chart, prove topology, or emit geometry.
"""

from fractions import Fraction as Q
from math import lcm


def _exact(value):
    if type(value) is int or isinstance(value, Q):
        return Q(value)
    raise ValueError("expected an integer or Fraction")


def encode_coordinates(points):
    """Represent exact chart points as integer pairs with positive XY scales."""
    if not points:
        raise ValueError("expected at least one chart point")
    exact = {}
    for key, point in points.items():
        x, y = map(_exact, point)
        if not (0 <= x <= 1 and 0 <= y <= 1):
            raise ValueError("chart point is outside the unit square")
        exact[key] = x, y
    # Preserve the 72 angular query stations as well as all input coordinates.
    wx = lcm(72, *(x.denominator for x, _ in exact.values()))
    hy = lcm(*(y.denominator for _, y in exact.values()))
    encoded = {
        key: (x.numerator * (wx // x.denominator), y.numerator * (hy // y.denominator))
        for key, (x, y) in exact.items()
    }
    return encoded, wx, hy


def vertical_section(triangle, theta, wx, hy):
    """Return sorted exact (height, barycentric weights) hits of one triangle."""
    if type(wx) is not int or type(hy) is not int or min(wx, hy) <= 0:
        raise ValueError("chart scales must be positive integers")
    x = _exact(theta) * wx
    if x.denominator != 1 or not 0 <= x <= wx:
        raise ValueError("chart query must belong to the scaled angular grid")
    x = x.numerator
    points = tuple(triangle)
    if len(points) != 3 or any(
        len(point) != 2 or type(point[0]) is not int or type(point[1]) is not int
        or not (0 <= point[0] <= wx and 0 <= point[1] <= hy)
        for point in points
    ):
        raise ValueError("expected three integer chart points on the scaled grid")
    (a, b), (c, d), (e, f) = points
    if (c - a) * (f - b) == (d - b) * (e - a):
        raise ValueError("expected a nondegenerate chart triangle")

    hits = {}
    for i, (px, py) in enumerate(points):
        if px == x:
            hits[Q(py, hy)] = tuple(Q(k == i) for k in range(3))
    for i, j in ((0, 1), (1, 2), (2, 0)):
        ax, ay = points[i]
        bx, by = points[j]
        if min(ax, bx) < x < max(ax, bx):
            t = Q(x - ax, bx - ax)
            h = ((1 - t) * ay + t * by) / hy
            hits[h] = tuple(1 - t if k == i else t if k == j else Q(0) for k in range(3))
    return tuple(sorted(hits.items()))


def verify_uniform_averages(points, interior, neighbors):
    """Verify both original, unscaled uniform averages for each supplied site."""
    encoded, wx, hy = encode_coordinates(points)
    keys = tuple(interior)
    if len(keys) != len(set(keys)):
        raise ValueError("interior sites must be distinct")
    for key in keys:
        adjacent = tuple(neighbors.get(key, ()))
        if (
            key not in encoded or not adjacent or len(adjacent) != len(set(adjacent))
            or key in adjacent or any(other not in encoded for other in adjacent)
        ):
            raise ValueError(f"invalid indexed neighbors for chart site {key!r}")
        for axis, value in enumerate(encoded[key]):
            if value * len(adjacent) != sum(encoded[other][axis] for other in adjacent):
                raise ValueError(f"nonzero uniform-average residual at {key!r}, axis {axis}")
    return encoded, wx, hy, 2 * len(keys)
