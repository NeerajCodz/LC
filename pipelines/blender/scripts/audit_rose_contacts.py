"""Audit the adjacent petal layers of one original, editable Rose pose.

Open the original .blend in Blender background mode with --disable-autoexec
and --python-exit-code 1, then run this script with --input PACKED_POSE_DIR.
Repeat for bud, half-open and open. Repeat --pair ID ID to select a subset.
Only a JSON receipt is written (stdout); the opened file is not changed.
"""

import argparse
from dataclasses import dataclass
from itertools import product
import json
from pathlib import Path
import sys

import numpy as np


# graph.mjs symmetry groups, in the authored head.mjs order (outer to inner).
WHORLS = (("lgbqrla", 7), ("ftsmchj", 8), ("zexgshv", 7), ("smtrrrp", 8),
          ("gzjaoxn", 7), ("ftycvmo", 5))
LINEAGE = "Independent authored garden rose study v1"
POSES = {0: "bud", 0.5: "half-open", 1: "open"}
NEAR_M = 5e-5  # A review radius, not an authored or biological clearance target.
GUARD_M = 5e-8  # Conservative deadband for the static floating-point diagnostic.
LEAF_SIZE = 8
CATEGORIES = ("transverseCrossing", "nearContact", "ambiguousOrCoplanar")
CROSSING, NEAR, AMBIGUOUS, NONE = range(4)


def dot(a, b):
    return np.einsum("...i,...i->...", a, b)


@dataclass(slots=True)
class Node:
    bounds: tuple
    extent: float
    children: tuple = ()
    faces: np.ndarray | None = None


def build_bvh(low, high, centers, faces):
    lo, hi = low[faces].min(axis=0), high[faces].max(axis=0)
    span = hi - lo
    axis = int(span.argmax())
    node = Node((*lo, *hi), span[axis])
    if len(faces) <= LEAF_SIZE:
        node.faces = np.full(LEAF_SIZE, -1, dtype=np.intp)
        node.faces[:len(faces)] = faces
    else:
        mid = len(faces) // 2
        faces = faces[np.argpartition(centers[faces, axis], mid)]
        node.children = (build_bvh(low, high, centers, faces[:mid]),
                         build_bvh(low, high, centers, faces[mid:]))
    return node


class Surface:
    def __init__(self, triangles):
        self.triangles = triangles
        edges = np.roll(triangles, -1, axis=1) - triangles
        normals = np.cross(edges[:, 0], -edges[:, 2])
        area2 = np.linalg.norm(normals, axis=1)
        if not np.all(np.isfinite(area2) & (area2 > 0)):
            raise ValueError("contact audit requires finite nondegenerate triangles")
        self.normals = normals / area2[:, None]
        self.well_shaped = area2 > GUARD_M * np.linalg.norm(edges, axis=2).max(axis=1)
        self.low, self.high = triangles.min(axis=1), triangles.max(axis=1)
        self.tree = build_bvh(self.low, self.high, (self.low + self.high) * 0.5,
                              np.arange(len(triangles)))


def overlaps(a, b, pad):
    return (a[0] <= b[3] + pad and b[0] <= a[3] + pad
            and a[1] <= b[4] + pad and b[1] <= a[4] + pad
            and a[2] <= b[5] + pad and b[2] <= a[5] + pad)


def screen_leaves(a, b, left, right, pad):
    ia, ib = np.stack(left), np.stack(right)
    keep = (ia[:, :, None] >= 0) & (ib[:, None, :] >= 0)
    for axis in range(3):
        keep &= a.low[ia, axis][:, :, None] <= b.high[ib, axis][:, None, :] + pad
        keep &= b.low[ib, axis][:, None, :] <= a.high[ia, axis][:, :, None] + pad
    r, i, j = np.nonzero(keep)
    return ia[r, i], ib[r, j]


def candidates(a, b):
    # Blender's BVHTree.overlap applies its own triangle-intersection predicate
    # even with epsilon. Use inclusive AABB nodes instead so no such predicate
    # can discard a near, boundary-only or coplanar candidate before classification.
    pad = NEAR_M + GUARD_M
    stack = [(a.tree, b.tree)]
    left, right = [], []
    while stack:
        x, y = stack.pop()
        if not overlaps(x.bounds, y.bounds, pad):
            continue
        if x.children and (not y.children or x.extent >= y.extent):
            stack.extend((child, y) for child in x.children)
        elif y.children:
            stack.extend((x, child) for child in y.children)
        else:
            left.append(x.faces)
            right.append(y.faces)
            if len(left) == 128:
                yield screen_leaves(a, b, left, right, pad)
                left.clear()
                right.clear()
    if left:
        yield screen_leaves(a, b, left, right, pad)


def section_interval(triangles, signed, axis):
    # Only called for triangles that bracket zero. Interpolate each inclusive
    # edge crossing, then project the section onto the planes' common line.
    end = np.roll(signed, -1, axis=1)
    hit = ((signed <= 0) & (end >= 0)) | ((end <= 0) & (signed >= 0))
    denom = signed - end
    t = np.divide(signed, denom, out=np.zeros_like(signed), where=hit & (denom != 0))
    projected = dot(triangles, axis[:, None, :])
    values = projected + t * (np.roll(projected, -1, axis=1) - projected)
    return np.min(values, axis=1, where=hit, initial=np.inf), np.max(
        values, axis=1, where=hit, initial=-np.inf)


def vertex_distances2(points, triangles, edges, normals, signed):
    """Minimum vertex-to-face or vertex-to-edge distance, for each pair."""
    offset = points[:, :, None, :] - triangles[:, None, :, :]
    inward = np.cross(normals[:, None, :], edges)
    inside = np.all(dot(offset, inward[:, None, :, :]) >= 0, axis=2)
    face = np.min(signed * signed, axis=1, where=inside, initial=np.inf)
    t = np.clip(dot(offset, edges[:, None, :, :]) / dot(edges, edges)[:, None, :], 0, 1)
    delta = offset - t[..., None] * edges[:, None, :, :]
    return np.minimum(face, dot(delta, delta).min(axis=(1, 2)))


def distance2(a, b, na, nb, da, db):
    # For disjoint triangles the minimum is a vertex/face or edge/edge feature
    # pair. Check endpoint/edge separately, then the interior line minima.
    ea = np.roll(a, -1, axis=1) - a
    eb = np.roll(b, -1, axis=1) - b
    vertices = np.minimum(vertex_distances2(a, b, eb, nb, da),
                          vertex_distances2(b, a, ea, na, db))
    u, v = ea[:, :, None, :], eb[:, None, :, :]
    w = b[:, None, :, :] - a[:, :, None, :]
    axis = np.cross(u, v)
    denom = dot(axis, axis)
    s = dot(np.cross(w, v), axis)
    t = dot(np.cross(w, u), axis)
    inside = (denom > 0) & (s >= 0) & (s <= denom) & (t >= 0) & (t <= denom)
    height = dot(w, axis)
    edge = np.divide(height * height, denom, out=np.full_like(denom, np.inf), where=inside)
    return np.minimum(vertices, edge.min(axis=(1, 2)))


def classify(a, b, ia, ib):
    ta, tb = a.triangles[ia], b.triangles[ib]
    na, nb = a.normals[ia], b.normals[ib]
    da = dot(ta - tb[:, :1], nb[:, None, :])
    db = dot(tb - ta[:, :1], na[:, None, :])
    alo, ahi, blo, bhi = da.min(axis=1), da.max(axis=1), db.min(axis=1), db.max(axis=1)
    axis = np.cross(na, nb)
    sine = np.linalg.norm(axis, axis=1)
    result = np.full(len(ia), NONE, dtype=np.int8)
    section = np.flatnonzero((sine > 0) & (alo <= 0) & (ahi >= 0) & (blo <= 0) & (bhi >= 0))
    if len(section):
        direction = axis[section] / sine[section, None]
        origin = ta[section, :1]
        lo_a, hi_a = section_interval(ta[section] - origin, da[section], direction)
        lo_b, hi_b = section_interval(tb[section] - origin, db[section], direction)
        span = np.minimum(hi_a, hi_b) - np.maximum(lo_a, lo_b)
        # Only report an interior/interior segment when both triangles robustly
        # straddle and the section survives the angle-conditioned deadband.
        result[section[span >= 0]] = AMBIGUOUS
        strict = ((alo[section] < -GUARD_M) & (ahi[section] > GUARD_M)
                  & (blo[section] < -GUARD_M) & (bhi[section] > GUARD_M)
                  & (span * sine[section] > 2 * GUARD_M)
                  & a.well_shaped[ia[section]] & b.well_shaped[ib[section]])
        result[section[strict]] = CROSSING

    pending = np.flatnonzero(result == NONE)
    if len(pending):
        d2 = distance2(ta[pending], tb[pending], na[pending], nb[pending], da[pending], db[pending])
        result[pending[d2 <= NEAR_M ** 2]] = NEAR
        result[pending[d2 <= GUARD_M ** 2]] = AMBIGUOUS
    return result


def designated_pairs(groups, requested=()):
    pairs = [pair for outer, inner in zip(groups, groups[1:])
             for pair in product(sorted(outer), sorted(inner))]
    if not requested:
        return pairs
    allowed = {frozenset(pair) for pair in pairs}
    selected = {frozenset(pair) for pair in requested}
    if not selected <= allowed:
        raise ValueError("--pair must name two retained petals in neighboring authored whorls")
    return [pair for pair in pairs if frozenset(pair) in selected]


def audit_pairs(surfaces, pairs):
    rows = []
    for outer, inner in pairs:
        a, b = surfaces[outer], surfaces[inner]
        counts = [0] * len(CATEGORIES)
        witnesses = [None] * len(CATEGORIES)
        stride = len(b.triangles)
        for ia, ib in candidates(a, b):
            if not len(ia):
                continue
            classes = classify(a, b, ia, ib)
            for kind in range(len(CATEGORIES)):
                selected = classes == kind
                count = int(np.count_nonzero(selected))
                if count:
                    counts[kind] += count
                    first = divmod(int(np.min(ia[selected] * stride + ib[selected])), stride)
                    if witnesses[kind] is None or first < witnesses[kind]:
                        witnesses[kind] = first
        rows.append({"outerPetalId": outer, "innerPetalId": inner,
                     "trianglePairCounts": dict(zip(CATEGORIES, counts)),
                     "firstTrianglePairs": dict(zip(CATEGORIES, witnesses))})
    return rows


def world_triangles(local, indices, matrix_world):
    world = local @ matrix_world[:3, :3].T + matrix_world[:3, 3]
    return world[indices.reshape(-1, 3)]


def original_petals(input_dir, requested):
    import bpy

    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from build_rose_study import read_study, require, to_blender_xyz
    from verify_rose_study import read_attr

    header, organs = read_study(input_dir)
    scene = bpy.context.scene
    for field, prop in (("format", "source_format"), ("frame", "source_frame"),
                        ("units", "units"), ("geometrySha256", "geometry_sha256"),
                        ("seed", "seed"), ("bloom", "bloom")):
        require(scene.get(f"lc_{prop}") == header[field], f"scene {prop} differs from packed pose")
    require(bpy.data.filepath and not bpy.data.actions and not bpy.data.libraries
            and scene.unit_settings.system == "METRIC" and scene.unit_settings.scale_length == 1,
            "expected a saved, independent static Rose in authored metres")
    collection = scene.collection.children.get("LC Rose Study")
    require(collection is not None, "missing LC Rose Study collection")
    objects = {obj.get("lc_organ_id"): obj for obj in collection.all_objects if obj.type == "MESH"}
    require(objects.keys() == {organ["id"] for organ in organs} and len(objects) == len(scene.objects),
            "expected exactly one retained mesh per source organ")

    groups = {key: {} for key, _ in WHORLS}
    for organ in organs:
        require(organ["lineage"] == LINEAGE, "use the original uncorrected packed pose")
        if organ["role"] == "petal":
            group, member = organ["symmetry"]["group"], organ["symmetry"]["member"]
            require(group in groups and member not in groups[group], "unexpected petal layer or slot")
            groups[group][member] = organ["id"]
    require(all(groups[key].keys() == set(range(count)) for key, count in WHORLS),
            "packed petal layers do not match the six authored whorls")
    pairs = designated_pairs([groups[key].values() for key, _ in WHORLS], requested)
    selected = {organ_id for pair in pairs for organ_id in pair}

    bpy.context.view_layer.update()
    origins = {None: np.zeros(3)}
    surfaces = {}
    for organ in organs:
        organ_id, parent = organ["id"], organ["parent"]
        obj = objects[organ_id]
        mesh = obj.data
        require(obj.parent == objects.get(parent) and obj.get("lc_role") == organ["role"]
                and obj.get("lc_lineage") == LINEAGE and not obj.constraints and not obj.animation_data
                and mesh.users == 1 and mesh.shape_keys is None and not obj.modifiers,
                f"{organ_id}: expected the original static editable organ")
        x, y, z = organ["translation"]
        origins[organ_id] = origins[parent] + (x, -z, y)
        world = np.asarray(obj.matrix_world, dtype=np.float64)
        require(np.array_equal(world[:3, :3], np.eye(3))
                and np.linalg.norm(world[:3, 3] - origins[organ_id]) <= GUARD_M,
                f"{organ_id}: original world parent frame differs")
        if organ["role"] != "petal":
            continue
        symmetry = obj.get("lc_symmetry")
        require(symmetry is not None and symmetry.to_dict() == organ["symmetry"],
                f"{organ_id}: retained petal layer or slot differs")
        arrays = organ["buffers"]
        local = read_attr(mesh.vertices, "co", np.float32, 3)
        indices = read_attr(mesh.loops, "vertex_index", np.int32, 1).ravel()
        require(np.array_equal(local, to_blender_xyz(arrays["positions"]))
                and np.array_equal(indices, arrays["triangles"])
                and np.all(read_attr(mesh.polygons, "loop_total", np.int32, 1) == 3),
                f"{organ_id}: edited position or indexed triangle topology")
        if organ_id in selected:
            surfaces[organ_id] = Surface(world_triangles(local, indices, world))
    return header, surfaces, pairs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path, help="original packed pose directory")
    parser.add_argument("--pair", nargs=2, action="append", default=[], metavar="PETAL_ID")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    header, surfaces, pairs = original_petals(args.input, args.pair)
    rows = audit_pairs(surfaces, pairs)
    print(json.dumps({
        "format": "lc-rose-static-petal-contacts/1",
        "bloom": header["bloom"], "pose": POSES[header["bloom"]], "seed": header["seed"],
        "geometrySha256": header["geometrySha256"], "nearContactRadiusM": NEAR_M,
        "numericalGuardM": GUARD_M, "objectPairsTested": len(rows),
        "objectPairsWith": {kind: sum(row["trianglePairCounts"][kind] > 0 for row in rows)
                            for kind in CATEGORIES},
        "pairs": rows, "savedChanges": False,
        "scope": "Static Blender world-triangle surfaces; adjacent authored whorls only. "
                 "Triangle IDs are zero-based polygon indices, outer first. Category counts can "
                 "coexist within an object pair. Crossings require a well-resolved segment in "
                 "both triangle interiors. Near means a positive gap within the review radius, "
                 "outside the numerical guard. Ambiguous includes coplanarity, boundary touch "
                 "and unresolved close approaches. This floating-point audit does not certify "
                 "clearance, containment, penetration depth, motion or repairs.",
    }))


if __name__ == "__main__":
    main()
