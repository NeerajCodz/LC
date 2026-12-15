"""Synthetic, exact-coordinate checks for the offline Rose endpoint kernels."""

import unittest
from fractions import Fraction as Q
from importlib.util import find_spec

MODULE = "packages.species.src.rose.joint_endpoints"
AXIS = (0, 1, 0)
RADIUS = Q(1, 512)
NATIVE_Y = Q(1, 8)


def fixture(size):
    """A dyadic, convex XZ polygon, ordered so the source facets face out."""
    quarter = size // 4
    ring = []
    for i in range(size):
        quadrant, index = divmod(i, quarter)
        t = Q(index, quarter)
        a, b = (1 - t*t) / (1 + t*t), 2*t / (1 + t*t)
        x, z = ((a, -b), (-b, -a), (-a, b), (b, a))[quadrant]
        ring.append(tuple(Q(round(r * RADIUS * (1 << 22)), 1 << 22) for r in (x, z)))
    native = [(x, NATIVE_Y, z) for x, z in ring]
    donor = [(x, NATIVE_Y + Q(1, 256), z) for x, z in ring]
    radial = [(x / RADIUS, 0, z / RADIUS) for x, z in ring]
    ids = tuple(f"native-{i}" for i in range(size))
    faces = tuple((f"donor-front-{i}", f"donor-back-{i}") for i in range(size))
    return ids, native, donor, AXIS, radial, faces


def decoded(point):
    return tuple(Q(x, point[3]) for x in point[:3])


def boundary(faces):
    directed = {(a, b) for f in faces for a, b in zip(f, f[1:] + f[:1], strict=True)}
    return directed - {(b, a) for a, b in directed}


class JointEndpoints(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(find_spec(MODULE), "Rose endpoint kernels are not implemented")
        from packages.species.src.rose import joint_endpoints
        self.k = joint_endpoints

    def test_stem_builds_fixed_quadratic_strip_from_caller_data(self):
        ids, native, *args = fixture(24)
        result = self.k.build_stem_endpoint(ids, native, *args)
        self.assertEqual((len(result.reference), len(result.float32), len(result.faces)), (120, 120, 144))
        self.assertEqual(len(result.band_rim), 24)
        self.assertEqual(len(result.fine_rim), 72)
        for label, point in zip(ids, native, strict=True):
            self.assertEqual(decoded(result.reference[label]), point)
            self.assertEqual(result.reference[label], result.float32[label])
        self.assertEqual(result.faces[0], (ids[0], ids[1], result.band_rim[1]))
        self.assertEqual(result.faces[-1][-1], result.fine_rim[0])
        band = result.band_rim[0]
        self.assertEqual(decoded(result.reference[band]), (RADIUS + Q("4.375e-6"), NATIVE_Y + Q("70e-6"), 0))
        self.assertEqual(decoded(result.reference[result.fine_rim[0]]),
                         (RADIUS + Q("17.5e-6"), NATIVE_Y + Q("140e-6"), 0))
        self.assertEqual(result.guides[band].donors, ("donor-front-23", "donor-back-0"))
        self.assertEqual(result.guides[result.fine_rim[1]].donors, ("donor-front-0",))
        self.assertEqual(decoded(result.float32[band]),
                         (Q(4203699, 1 << 31), Q(4196653, 1 << 25), 0))
        self.assertEqual(self.k.build_stem_endpoint(ids, native, *args), result)

    def test_crown_builds_fixed_inset_and_preserves_donor_wrap(self):
        ids, native, *args = fixture(36)
        result = self.k.build_crown_endpoint(ids, native, *args)
        self.assertEqual((len(result.reference), len(result.float32), len(result.faces)), (108, 108, 108))
        self.assertEqual(result.band_rim, ())
        self.assertEqual(len(result.fine_rim), 72)
        for label, point in zip(ids, native, strict=True):
            self.assertEqual(decoded(result.reference[label]), point)
            self.assertEqual(result.reference[label], result.float32[label])
        first, mid = result.fine_rim[:2]
        self.assertEqual(decoded(result.reference[first]), (RADIUS - Q("4.375e-6"), NATIVE_Y + Q("70e-6"), 0))
        x, _, z = native[1]
        self.assertEqual(decoded(result.reference[mid]), (
            (x + RADIUS) / 2 * (1 - Q("9.84375e-6") / RADIUS),
            NATIVE_Y + Q("105e-6"),
            z / 2 * (1 - Q("9.84375e-6") / RADIUS),
        ))
        self.assertEqual(result.faces[1], (mid, ids[1], ids[0]))
        self.assertEqual(result.faces[-3], (result.fine_rim[-1], first, ids[0]))
        self.assertEqual(result.guides[first].donors, ("donor-front-35", "donor-back-0"))
        self.assertEqual(result.guides[mid].donors, ("donor-front-0",))

    def test_stem_and_crown_keep_opposing_fine_winding_and_all_rim_links(self):
        for build, size, sign in ((self.k.build_stem_endpoint, 24, 1),
                                  (self.k.build_crown_endpoint, 36, -1)):
            inputs = fixture(size)
            result = build(*inputs)
            n, f = inputs[0], result.fine_rim
            wanted = {(n[i], n[(i + sign) % size]) for i in range(size)}
            wanted |= {(f[i], f[(i - sign) % 72]) for i in range(72)}
            self.assertEqual(boundary(result.faces), wanted)
            bad = (result.faces[0][::-1], *result.faces[1:])
            with self.assertRaises(ValueError):
                self.k._check_topology(bad, n, f, result.band_rim, reverse_native=sign < 0)
            with self.assertRaises(ValueError):
                self.k._check_topology(result.faces[:-1], n, f, result.band_rim, reverse_native=sign < 0)

    def test_piecewise_exact_chart_keeps_the_old_diagonal(self):
        chart = self.k._Chart((0, 0, 0), (1, 0, 0), (0, 4, 1), (1, 2, 0), AXIS)
        self.assertEqual(chart.at(Q(1, 3), Q(1, 3))[:2], ((Q(1, 3), Q(1, 3), 0), (0,)))
        self.assertEqual(chart.at(Q(1, 3), Q(1))[:2], ((Q(1, 3), 1, Q(1, 12)), (1,)))
        self.assertEqual(chart.at(Q(1, 3), Q(2, 3))[1], (0, 1))
        with self.assertRaises(ValueError):
            chart.at(Q(1, 3), Q(5))

    def test_binary32_is_rounded_once_even_on_a_binary64_double_rounding_trap(self):
        r = self.k.round_binary32
        tie = 1 + Q(1, 1 << 24)
        delta = Q(1, 1 << 80)
        self.assertEqual(r(tie), 1)
        self.assertEqual(r(tie - delta), 1)
        self.assertEqual(r(tie + delta), 1 + Q(1, 1 << 23))
        self.assertEqual(r(-tie - delta), -1 - Q(1, 1 << 23))
        self.assertEqual(r(Q(1, 1 << 150)), 0)
        self.assertEqual(r(Q(3, 1 << 150)), Q(1, 1 << 148))

    def test_invalid_or_aliased_inputs_fail_closed(self):
        args = fixture(24)
        n, x, p, axis, z, d = args
        with self.assertRaises(ValueError):
            self.k.build_stem_endpoint((n[0], *n[:-1]), x, p, axis, z, d)
        with self.assertRaises(ValueError):
            self.k.build_stem_endpoint(("stem-band/0", *n[1:]), x, p, axis, z, d)
        with self.assertRaises(ValueError):
            self.k.build_stem_endpoint(n, x, p, axis, [axis, *z[1:]], d)
        with self.assertRaises(ValueError):
            self.k.build_stem_endpoint(n, x, p, axis, z, [(d[1][0], d[0][1]), *d[1:]])
        with self.assertRaises(ValueError):
            self.k.build_stem_endpoint(n, [(Q(1, 513), NATIVE_Y, 0), *x[1:]], p, axis, z, d)
        with self.assertRaises(ValueError):
            self.k.build_stem_endpoint(n, x, x, axis, z, d)
        with self.assertRaises(ValueError):
            self.k.build_stem_endpoint(n, x, p, axis, [(-1, 0, 0), *z[1:]], d)


    def test_distinct_ids_cannot_alias_in_reference_or_after_rounding(self):
        n, x, p, axis, z, d = fixture(36)
        with self.assertRaisesRegex(ValueError, "coincident endpoint positions in reference"):
            self.k.build_crown_endpoint(n, [x[0], x[0], *x[2:]], [p[0], p[0], *p[2:]],
                                        axis, [z[0], z[0], *z[2:]], d)
        # Native samples differ by one binary32 step. The inset reduces their
        # difference to one eighth of that step: reference distinct, cast equal.
        step = Q(1, 1 << 32)
        x[1] = (x[0][0] + step, *x[0][1:])
        p[1] = (p[0][0] + step, *p[0][1:])
        z[1] = (1 + 7 * step / (8 * Q("4.375e-6")), 0, 0)
        with self.assertRaisesRegex(ValueError, "coincident endpoint positions in binary32"):
            self.k.build_crown_endpoint(n, x, p, axis, z, d)

    def test_three_distinct_positions_cannot_form_a_zero_area_face(self):
        n, x, p, axis, z, d = fixture(36)
        # Adjacent native points now share one XZ position but have different
        # along-axis depths. The midpoint's blended radial is zero, leaving
        # the two native points and their fine midpoint distinct but collinear.
        step = Q(1, 1 << 12)
        x[1] = (x[0][0], x[0][1] + step, 0)
        p[1] = (p[0][0], p[0][1] + step, 0)
        z[1] = (-1, 0, 0)
        with self.assertRaisesRegex(ValueError, "endpoint face has zero area in reference"):
            self.k.build_crown_endpoint(n, x, p, axis, z, d)

        # This time the fine point leaves the line in exact geometry, but the
        # displacement is too small to survive a single binary32 rounding.
        z[1] = (-1 + 2 * Q(1, 1 << 36) / Q("9.84375e-6"), 0, 0)
        with self.assertRaisesRegex(ValueError, "endpoint face has zero area in binary32"):
            self.k.build_crown_endpoint(n, x, p, axis, z, d)


if __name__ == "__main__":
    unittest.main()
