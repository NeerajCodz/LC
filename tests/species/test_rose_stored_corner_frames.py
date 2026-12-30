"""Synthetic controls for the detached Rose stored-chart frame candidate."""

from math import sqrt
from pathlib import Path
import struct
import sys
import unittest

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipelines.blender.scripts.rose_stored_corner_frames import (
    CornerFrameError,
    build_corner_frames,
    remap_corner_frames,
    verify_corner_frames,
)


CONTEXT = {"owner": "synthetic-fan", "slot": 1}
XY_TRIANGLE = ((0, 0, 0), (1, 0, 0), (0, 1, 0))
Z_NORMAL = (0, 0, 1)
FLAT_NORMALS = (Z_NORMAL,) * 3
TRIANGLE = ((0, 1, 2),)
X_TANGENT = (1, 0, 0, -1)


def binary32(value):
    return struct.unpack("<f", struct.pack("<f", value))[0]


def stored_chart(authored):
    return tuple((binary32(u), binary32(1 + binary32(-binary32(v)))) for u, v in authored)


def frame_words(frames):
    return tuple(tuple(struct.pack("<4f", *corner) for corner in face) for face in frames)


def mirrored_fan():
    # Both geometric faces point +Z. Their stored charts have opposite winding,
    # while vertex 1's explicit smooth normal points below the geometric plane.
    return (
        ((0, 0, 0), (2, 0, 0), (0, 3, 0), (-2, 0, 0), (0, -3, 0)),
        (Z_NORMAL, (binary32(3 / 5), 0, binary32(-4 / 5)),
         (0, binary32(3 / 5), binary32(4 / 5)), Z_NORMAL, Z_NORMAL),
        stored_chart(((0, 0), (0.5, 0), (0, 0.5), (0, 0.5), (0.5, 0))),
        ((0, 1, 2), (0, 3, 4)),
    )


class RoseStoredCornerFrames(unittest.TestCase):
    def assert_ground_truth(self, inputs, expected):
        self.assertEqual(frame_words(build_corner_frames(*inputs, **CONTEXT)), frame_words(expected))
        verify_corner_frames(*inputs, expected, **CONTEXT)

    def assert_rejected_at(self, operation, args, face, corner):
        with self.assertRaises(CornerFrameError) as raised:
            operation(*args, **CONTEXT)
        error = raised.exception
        self.assertEqual((error.owner, error.slot, error.face, error.corner),
                         (CONTEXT["owner"], CONTEXT["slot"], face, corner))

    def test_mirrored_stored_chart_uses_each_explicit_smooth_normal(self):
        # Increasing stored U runs +X on face 0 and -Y on face 1. At
        # corner (0,1), +X projects along (4,0,3), with the facing sign
        # reversed by the downward smooth normal. Draw index 0 needs both signs.
        tilted = (binary32(4 / 5), 0, binary32(3 / 5), 1)
        minus_y = (0, -1, 0, 1)
        self.assert_ground_truth(mirrored_fan(), ((X_TANGENT, tilted, X_TANGENT), (minus_y,) * 3))

    def test_float32_v_cancellation_reverses_a_nonzero_winding(self):
        h, s = 2 ** -24, 2 ** -20
        # For ideal 1-v the determinant is +s*h/16; stored V steps of
        # -h and -2h instead give -s*h/4. On the unit XY triangle, the
        # latter makes increasing U point along (2,-1,0), not (7,-5,0).
        chart = stored_chart(((0, 0), (s / 2, 5 * h / 4), (3 * s / 4, 7 * h / 4)))
        self.assertEqual(chart, ((0, 1), (s / 2, 1 - h), (3 * s / 4, 1 - 2 * h)))
        tangent = (binary32(2 / sqrt(5)), binary32(-1 / sqrt(5)), 0, -1)
        self.assert_ground_truth((XY_TRIANGLE, FLAT_NORMALS, chart, TRIANGLE), ((tangent,) * 3,))

    def test_rejects_rank_deficient_geometry_and_rank_deficient_stored_chart(self):
        h = 2 ** -24
        # The authored UVs have nonzero signed area. The converted points
        # remain distinct but lie exactly on one line after V cancellation.
        collapsed = stored_chart(((0, 0), (0.25, 3 * h / 4), (0.5, 9 * h / 4)))
        self.assertEqual(collapsed, ((0, 1), (0.25, 1 - h), (0.5, 1 - 2 * h)))
        cases = (
            ("collinear geometry", ((0, 0, 0), (1, 0, 0), (2, 0, 0)), stored_chart(((0, 0), (1, 0), (0, 1)))),
            ("collinear stored chart", XY_TRIANGLE, collapsed),
        )
        for label, positions, chart in cases:
            with self.subTest(label=label):
                inputs = (positions, FLAT_NORMALS, chart, TRIANGLE)
                self.assert_rejected_at(build_corner_frames, inputs, 0, None)
                self.assert_rejected_at(verify_corner_frames, (*inputs, ((X_TANGENT,) * 3,)), 0, None)

    def test_rejects_unorientable_corner_even_with_nonzero_projected_tangent(self):
        # On this chart dP/dU points +X and is already perpendicular to
        # the +Y normal at corner 1. But the face-normal dot product is zero.
        inputs = (XY_TRIANGLE, (Z_NORMAL, (0, 1, 0), Z_NORMAL),
                  stored_chart(((0, 0), (1, 0), (0, 1))), TRIANGLE)
        self.assert_rejected_at(build_corner_frames, inputs, 0, 1)
        self.assert_rejected_at(verify_corner_frames, (*inputs, ((X_TANGENT,) * 3,)), 0, 1)

    def test_verifier_rejects_wrong_direction_wrong_sign_and_noncanonical_zero(self):
        inputs = mirrored_fan()
        first = (X_TANGENT, (binary32(4 / 5), 0, binary32(3 / 5), 1), X_TANGENT)
        canonical = (0, -1, 0, 1)
        # The rotated tangent is still transverse to +Z with the correct
        # bitangent-side sign; checking only orthogonality/sign would pass it.
        rotated = (binary32(sqrt(0.5)), binary32(-sqrt(0.5)), 0, 1)
        for label, changed in (("direction", rotated), ("sign", (0, -1, 0, -1)),
                               ("zero word", (-0.0, -1, 0, 1))):
            with self.subTest(label=label):
                frames = (first, (canonical, changed, canonical))
                self.assert_rejected_at(verify_corner_frames, (*inputs, frames), 1, 1)

    def test_replay_is_word_identical_and_remap_splits_only_incompatible_corners(self):
        positions, normals, chart, triangles = mirrored_fan()
        triangles += triangles[:1]
        inputs = (positions, normals, chart, triangles)
        frames = build_corner_frames(*inputs, **CONTEXT)
        remapped, rows = remap_corner_frames(triangles, frames)
        self.assertEqual(remapped, ((0, 1, 2), (3, 4, 5), (0, 1, 2)))
        self.assertEqual(tuple(draw for draw, _ in rows), (0, 1, 2, 0, 3, 4))
        self.assertEqual((rows[0][1], rows[3][1]), (X_TANGENT, (0, -1, 0, 1)))
        replay = build_corner_frames(*inputs, **CONTEXT)
        self.assertEqual(frame_words(replay), frame_words(frames))
        self.assertEqual(remap_corner_frames(triangles, replay), (remapped, rows))


if __name__ == "__main__":
    unittest.main()
