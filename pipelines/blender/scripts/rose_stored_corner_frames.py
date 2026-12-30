"""Detached chart-local corner frames, not MikkTSpace or an export profile."""

from math import copysign, isfinite, isqrt, ldexp
from operator import index
from struct import Struct, error as StructError


_FLOAT = Struct("<f")
_WORD_SHIFT = 149  # All finite binary32 words are integer multiples of 2**-149.


class CornerFrameError(ValueError):
    """A face or corner cannot supply the specified stored frame."""

    def __init__(self, owner, slot, face, corner, reason):
        self.owner, self.slot, self.face, self.corner = owner, slot, face, corner
        location = f"owner {owner!r} slot {slot} face {face}"
        if corner is not None:
            location += f" corner {corner}"
        super().__init__(f"{location}: {reason}")


def _width(row):
    try:
        return len(row)
    except TypeError:
        return -1


def _attribute(row, width, name, location):
    if _width(row) != width:
        raise CornerFrameError(*location, f"expected {name} width {width}")
    words = []
    for value in row:
        try:
            decoded, = _FLOAT.unpack(_FLOAT.pack(value))
        except (TypeError, OverflowError, StructError) as exc:
            raise CornerFrameError(*location, f"{name} is not a finite decoded binary32 word") from exc
        if not isfinite(decoded) or decoded != value:
            raise CornerFrameError(*location, f"{name} is not a finite decoded binary32 word")
        words.append(int(ldexp(decoded, _WORD_SHIFT)))
    return tuple(words)


def _dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _cross(a, b):
    ax, ay, az = a
    bx, by, bz = b
    return ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx


def _unit_word(component, length_squared):
    if not component:
        return 0.0
    # Compute the exact binary32 rounding of component / sqrt(length_squared).
    # Squared comparisons give the exponent and round-to-nearest-even without
    # approximating the projection, underflowing its length, or double rounding.
    squared = component * component
    exponent = (squared.bit_length() - length_squared.bit_length()) // 2
    if squared << (-2 * exponent) < length_squared:
        exponent -= 1
    shift = min(23 - exponent, _WORD_SHIFT)
    scaled = squared << (2 * shift)
    mantissa = isqrt(scaled // length_squared)
    midpoint_delta = (scaled << 2) - (2 * mantissa + 1) ** 2 * length_squared
    if midpoint_delta > 0 or (midpoint_delta == 0 and mantissa & 1):
        mantissa += 1
    return ldexp(-mantissa if component < 0 else mantissa, -shift)


def _iter_frames(positions, normals, chart_uvs, triangles, owner, slot):
    draw_count = min(len(positions), len(normals), len(chart_uvs))
    decoded = {}
    for face, triangle in enumerate(triangles):
        if _width(triangle) != 3:
            raise CornerFrameError(owner, slot, face, None, "expected a triangle of three draw indices")
        rows = []
        for corner, draw in enumerate(triangle):
            try:
                draw = index(draw)
            except TypeError as exc:
                raise CornerFrameError(owner, slot, face, corner, "expected an integer draw index") from exc
            if not 0 <= draw < draw_count:
                raise CornerFrameError(owner, slot, face, corner, f"draw index {draw} has no complete attribute row")
            if draw not in decoded:
                location = owner, slot, face, corner
                decoded[draw] = (_attribute(positions[draw], 3, "POSITION", location),
                                 _attribute(normals[draw], 3, "NORMAL", location),
                                 _attribute(chart_uvs[draw], 2, "chart UV", location))
            rows.append(decoded[draw])
        (a, na, (ua, va)), (b, nb, (ub, vb)), (c, nc, (uc, vc)) = rows
        ab_u, ab_v, ac_u, ac_v = ub - ua, vb - va, uc - ua, vc - va
        determinant = ab_u * ac_v - ab_v * ac_u
        if not determinant:
            raise CornerFrameError(owner, slot, face, None, "stored chart UV determinant is zero")
        chart_sign = 1 if determinant > 0 else -1
        ab = tuple(end - start for start, end in zip(a, b))
        ac = tuple(end - start for start, end in zip(a, c))
        face_normal = _cross(ab, ac)
        if not any(face_normal):
            raise CornerFrameError(owner, slot, face, None, "geometric triangle has zero area")
        # Discard only positive scale factors. Keep the UV determinant sign
        # in both derivatives, since both increasing chart axes matter.
        du = tuple(chart_sign * (x * ac_v - y * ab_v) for x, y in zip(ab, ac))
        dv = tuple(chart_sign * (y * ab_u - x * ac_u) for x, y in zip(ab, ac))
        frames = []
        for corner, normal in enumerate((na, nb, nc)):
            facing = _dot(face_normal, normal)
            if not facing:
                raise CornerFrameError(owner, slot, face, corner, "stored normal has zero face-facing dot")
            w = chart_sign if facing > 0 else -chart_sign
            # N × (du × N) projects without rewriting or renormalizing N.
            # Nonzero facing puts N outside the triangle plane, so its
            # projection of the nonzero in-plane derivative cannot vanish.
            projected = _cross(normal, _cross(du, normal))
            length_squared = _dot(projected, projected)
            tangent = tuple(_unit_word(component, length_squared) for component in projected)
            tangent_words = tuple(int(ldexp(component, _WORD_SHIFT)) for component in tangent)
            if w * _dot(_cross(normal, tangent_words), dv) <= 0:
                raise CornerFrameError(owner, slot, face, corner,
                                       "binary32 tangent loses signed bitangent alignment with chart dP/dV")
            frames.append((*tangent, float(w)))
        yield tuple(frames)


def build_corner_frames(positions, normals, chart_uvs, triangles, *, owner, slot):
    """Return three (x, y, z, w) binary32 rows per triangle in corner order.

    Attributes are sequences of decoded binary32 values by primitive-local draw
    index. The chart is already in its stored orientation. XYZ is projected
    dP/dU, normalized and rounded to nearest-even binary32. W is the stored UV
    determinant sign times the geometric-face/corner-normal facing sign; the
    stored row must still orient the bitangent toward increasing V.
    Face numbers in errors are zero-based ordinals in the triangle sequence.
    """
    return tuple(_iter_frames(positions, normals, chart_uvs, triangles, owner, slot))


def verify_corner_frames(positions, normals, chart_uvs, triangles, frames, *, owner, slot):
    """Reject any supplied frame that differs from the canonical stored row."""
    face_count, frame_count = len(triangles), _width(frames)
    if frame_count != face_count:
        raise CornerFrameError(owner, slot, max(0, min(face_count, frame_count)), None,
                               "expected one frame group per triangle")
    for face, expected in enumerate(_iter_frames(positions, normals, chart_uvs, triangles, owner, slot)):
        actual = frames[face]
        if _width(actual) != 3:
            raise CornerFrameError(owner, slot, face, None, "expected three corner frames")
        for corner, (row, canonical) in enumerate(zip(actual, expected)):
            if _width(row) != 4 or tuple(row) != canonical or any(
                value == 0 and copysign(1.0, value) < 0 for value in row
            ):
                raise CornerFrameError(owner, slot, face, corner,
                                       "frame differs from the canonical stored chart derivative")


def remap_corner_frames(triangles, frames):
    """Return (remapped_triangles, draw_rows) for already built or verified frames.

    Each draw row is (original draw index, frame). Identical rows share the
    first remapped index; differing frames split, without touching attributes.
    """
    draw_indices = {}
    draw_rows = []
    remapped = []
    for triangle, corner_frames in zip(triangles, frames, strict=True):
        indices = []
        for draw, frame in zip(triangle, corner_frames, strict=True):
            row = index(draw), tuple(frame)
            remapped_index = draw_indices.get(row)
            if remapped_index is None:
                remapped_index = len(draw_rows)
                draw_indices[row] = remapped_index
                draw_rows.append(row)
            indices.append(remapped_index)
        remapped.append(tuple(indices))
    return tuple(remapped), tuple(draw_rows)
