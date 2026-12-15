"""Synthetic exact checks for logical chart arithmetic, not specimen geometry."""

import importlib.util
import unittest
from fractions import Fraction as Q


class ExactChartInteger(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(
            importlib.util.find_spec("rose_chart_integer"),
            "exact logical chart predicates are not implemented",
        )
        import rose_chart_integer
        self.k = rose_chart_integer

    def test_common_scales_preserve_exact_xy_and_the_72_cuts(self):
        points = {"origin": (0, 0), "q": (Q(1, 11), Q(2, 17)), "top": (1, 1)}
        integer, wx, hy = self.k.encode_coordinates(points)
        self.assertEqual((wx, hy), (792, 17))
        self.assertEqual(integer, {"origin": (0, 0), "q": (72, 2), "top": (792, 17)})
        self.assertEqual({key: (Q(x, wx), Q(y, hy)) for key, (x, y) in integer.items()}, points)

    def test_malformed_or_nonexact_xy_are_rejected(self):
        for points in ({}, {"a": (0.5, 0)}, {"a": (1, Q(3, 2))}, {"a": (0,)}, {"a": (True, 0)}):
            with self.subTest(points=points), self.assertRaises(ValueError):
                self.k.encode_coordinates(points)

    def test_section_interpolates_the_exact_barycentric_weights(self):
        triangle = ((0, 0), (8, 2), (8, 12))
        half = Q(1, 2)
        self.assertEqual(
            self.k.vertical_section(triangle, Q(1, 3), 12, 12),
            ((Q(1, 12), (half, half, 0)), (half, (half, 0, half))),
        )
        self.assertEqual(
            self.k.vertical_section(triangle[::-1], Q(1, 3), 12, 12),
            ((Q(1, 12), (0, half, half)), (half, (half, 0, half))),
        )

    def test_section_distinguishes_a_vertex_a_vertical_edge_and_a_miss(self):
        triangle = ((0, 0), (8, 2), (8, 12))
        self.assertEqual(self.k.vertical_section(triangle, 0, 12, 12), ((0, (1, 0, 0)),))
        self.assertEqual(
            self.k.vertical_section(triangle, Q(2, 3), 12, 12),
            ((Q(1, 6), (0, 1, 0)), (1, (0, 0, 1))),
        )
        self.assertEqual(self.k.vertical_section(triangle, 1, 12, 12), ())

    def test_a_query_through_a_vertex_does_not_duplicate_it(self):
        self.assertEqual(
            self.k.vertical_section(((0, 0), (12, 0), (4, 4)), Q(1, 3), 12, 12),
            ((0, (Q(2, 3), Q(1, 3), 0)), (Q(1, 3), (0, 0, 1))),
        )

    def test_sections_reject_bad_grid_or_non_triangles(self):
        legal = ((0, 0), (8, 2), (8, 12))
        bad = (
            (legal, Q(1, 7), 12, 12),
            (legal, -1, 12, 12),
            (legal, 0.5, 12, 12),
            (legal, 0, 0, 12),
            (legal, 0, 12, -12),
            (legal[:2], 0, 12, 12),
            (((0, 0), (6, 6), (12, 12)), 0, 12, 12),
            (((0, 0), (6, 6), (6, 6)), 0, 12, 12),
            (((0, 0), (6, 6), (13, 3)), 0, 12, 12),
        )
        for args in bad:
            with self.subTest(args=args), self.assertRaises(ValueError):
                self.k.vertical_section(*args)

    @staticmethod
    def average_fixture():
        return {"l": (0, Q(1, 4)), "r": (1, Q(3, 4)), "m": (Q(1, 2), Q(1, 2))}

    def test_original_uniform_means_check_both_axes(self):
        points = self.average_fixture()
        expected_encoding = ({"l": (0, 1), "r": (72, 3), "m": (36, 2)}, 72, 4)
        self.assertEqual(
            self.k.verify_uniform_averages(points, ("m",), {"m": ("r", "l")}),
            (*expected_encoding, 2),
        )
        self.assertEqual(self.k.verify_uniform_averages(points, (), {}), (*expected_encoding, 0))

    def test_even_an_arbitrarily_small_average_residual_fails(self):
        points = self.average_fixture()
        points["m"] = (Q(1, 2), Q(1, 2) + Q(1, 10**70))
        with self.assertRaises(ValueError):
            self.k.verify_uniform_averages(points, ("m",), {"m": ("r", "l")})

    def test_malformed_interior_adjacency_does_not_vacuously_pass(self):
        points = self.average_fixture()
        for interior, neighbors in (
            (("m",), {}),
            (("m",), {"m": ()}),
            (("m",), {"m": ("r", "r")}),
            (("m",), {"m": ("m",)}),
            (("m",), {"m": ("missing",)}),
            (("missing",), {"missing": ("r",)}),
            (("m", "m"), {"m": ("r", "l")}),
        ):
            with self.subTest(interior=interior, neighbors=neighbors), self.assertRaises(ValueError):
                self.k.verify_uniform_averages(points, interior, neighbors)


if __name__ == "__main__":
    unittest.main()
