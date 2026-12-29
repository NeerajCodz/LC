"""Stored geometry gates for the private Rose open joint composition."""

import math
from types import SimpleNamespace

from mathutils.bvhtree import BVHTree
import numpy as np

if __package__:
    from . import join_rose_crown as joint
    from .verify_rose_contact_study import require
else:
    import join_rose_crown as joint
    from verify_rose_contact_study import require

JOINT_COUNTS = {"vertices": 5396, "faces": 10623, "edges": 16017}
PRICKLE_VERTICES, PRICKLE_FACES = 158, 312
BASAL_COUNT, RADIAL_INSET_M = 4306, 0.000020


def component(mesh, indexed, index):
    """Read one component of the stored mesh; don't reconstruct or run Boolean."""
    vertices, polygons = indexed.components[index], indexed.face_components[index]
    vertex_map = {v: i for i, v in enumerate(vertices)}
    face_map = {f: i for i, f in enumerate(polygons)}
    points = [indexed.points[v] for v in vertices]
    faces = [tuple(vertex_map[v] for v in indexed.faces[f]) for f in polygons]
    edges = [SimpleNamespace(vertices=tuple(vertex_map[v] for v in edge.vertices))
             for edge in mesh.edges if edge.vertices[0] in vertex_map]
    triangles = [SimpleNamespace(vertices=tuple(vertex_map[v] for v in tri.vertices),
                                 polygon_index=face_map[tri.polygon_index])
                 for tri in mesh.loop_triangles if tri.polygon_index in face_map]
    view = SimpleNamespace(edges=edges, loop_triangles=triangles, calc_loop_triangles=lambda: None)
    return view, joint.Indexed(points, faces, [vertices], [polygons])


def joined_geometry(stem, archive):
    mesh, native = stem.data, archive.data
    joined, source = joint.Indexed.read(mesh), joint.Indexed.read(native)
    require(list(map(len, joined.components)) == [JOINT_COUNTS["vertices"]] + [PRICKLE_VERTICES] * 6
            and list(map(len, source.components)) == [4826] + [PRICKLE_VERTICES] * 6,
            "expected the stored welded component plus six native prickle shells")
    mesh.calc_loop_triangles()
    view, primary = component(mesh, joined, 0)
    result = joint.measure(view, primary, check_overlap=True)
    require(joint.closed(result) and all(result[k] == n for k, n in JOINT_COUNTS.items()),
            f"stored welded component failed topology gates: {result}")
    require(result["vertices"] - result["edges"] + result["faces"] == 2,
            "welded component does not have the expected Euler characteristic")

    src_uv, src_normal, src_pigment = joint.source_fields(native, pigment=True)
    dst_uv, dst_normal, dst_pigment = joint.source_fields(mesh, pigment=True)
    for i in range(1, 7):
        sv, dv = source.components[i], joined.components[i]
        sf, df = source.face_components[i], joined.face_components[i]
        require(len(sf) == len(df) == PRICKLE_FACES, f"prickle {i}: face count differs")
        mapping = dict(zip(sv, dv, strict=True))
        require(all(source.points[a] == joined.points[b]
                    and tuple(src_normal[a].vector) == tuple(dst_normal[b].vector)
                    and tuple(src_pigment[a].color) == tuple(dst_pigment[b].color) for a, b in mapping.items()),
                f"prickle {i}: positions, authored normals or pigment differ from archived source")
        for a, b in zip(sf, df, strict=True):
            old, new = native.polygons[a], mesh.polygons[b]
            require(tuple(mapping[v] for v in source.faces[a]) == joined.faces[b]
                    and native.materials[old.material_index] == mesh.materials[new.material_index]
                    and old.use_smooth == new.use_smooth and all(
                        tuple(old_layer[k].vector) == tuple(new_layer[l].vector)
                        for old_layer, new_layer in zip(src_uv, dst_uv, strict=True)
                        for k, l in zip(old.loop_indices, new.loop_indices, strict=True)),
                    f"prickle {i}: winding, face material, smoothing or corner UVs differ")
    points = np.asarray(primary.points, dtype=np.float64)
    matrix = np.asarray(stem.matrix_world, dtype=np.float64)
    points = points @ matrix[:3, :3].T + matrix[:3, 3]
    triangles = np.asarray([tri.vertices for tri in view.loop_triangles], dtype=np.intp)
    return {"weldedComponent": result, "activeStemComponents": len(joined.components),
            "nativePrickleShellsUnchanged": 6,
            "weldedTessellationTriangles": len(triangles)}, points, triangles


def basal_rows(organs, meshes):
    """Physical basal rows on both skins, identified by authored botanical V=0."""
    for organ_id, organ in organs.items():
        role = organ["role"]
        if role not in {"petal", "sepal"}:
            continue
        sample = meshes[organ_id]
        width, rows = (49, 39) if role == "petal" else (19, 33)
        half = width * rows
        v = organ["buffers"]["botanicalUv"].reshape(-1, 2)[:, 1]
        ids = np.unique(sample.faces.ravel()[v == 0])
        require(len(sample.local) == 2 * half
                and np.array_equal(ids, np.r_[0:width, half:half + width]),
                f"{organ_id}: expected two ordered authored basal rows")
        matrix = sample.matrix
        points = sample.local[ids].astype(np.float64) @ matrix[:3, :3].T + matrix[:3, 3]
        yield organ_id, ids, points


def basal_inset(organs, meshes, origin, points, triangles):
    """First outward radial hit on the welded exterior, matching authored seating.

    Use tagged Float32 stored points/frame in Float64 arithmetic. The separate
    nearest-surface distance uses Blender's BVH and is not the radial inset.
    """
    # Blender's +90° X conversion of the authored crown axis (head.mjs).
    axis = np.array((math.cos(0.44) * math.sin(0.083), -math.sin(0.44),
                     math.cos(0.44) * math.cos(0.083)))
    # The solver only needs transverse coordinates, but keep the authored axis.
    right = np.cross(axis, (0, -1, 0))
    right /= np.linalg.norm(right)
    front = np.cross(right, axis)
    frame = np.stack((right, axis, front), axis=1)
    points = (points - origin) @ frame
    tri = points[triangles]
    a, b, c = tri.transpose(1, 0, 2)
    normals = np.cross(b - a, c - a)
    heights = tri[:, :, 1]
    low, high = heights.min(axis=1), heights.max(axis=1)
    nearest_tree = BVHTree.FromPolygons(points.tolist(), triangles.tolist(), all_triangles=True)
    evidence = {"method": "first positive outward radial hit from authored crown axis",
                "basalPoints": 0, "requiredRadialInsetM": RADIAL_INSET_M,
                "misses": 0, "nonOutwardFirstHits": 0, "outside": 0,
                "belowRadialInset": 0, "nearestSurfaceMisses": 0,
                "minRadialInsetM": None, "minRadialInsetWitness": None, "firstFailure": None,
                "minNearestSurfaceDistanceM": None}
    for organ_id, vertex_ids, basal in basal_rows(organs, meshes):
        for index, point in zip(vertex_ids, (basal - origin) @ frame, strict=True):
            evidence["basalPoints"] += 1
            x, h, z = point
            r = math.hypot(x, z)
            ux, uz = x / r, z / r
            ids = np.flatnonzero((low <= h) & (h <= high))
            ai, bi, ci = a[ids], b[ids], c[ids]
            lateral = lambda p: p[:, 0] * uz - p[:, 2] * ux
            ax = lateral(ai)
            dh, eh = bi[:, 1] - ai[:, 1], ci[:, 1] - ai[:, 1]
            dl, el = lateral(bi) - ax, lateral(ci) - ax
            det = dh * el - eh * dl
            valid = det != 0
            u, v = np.full(len(ids), -1.0), np.full(len(ids), -1.0)
            np.divide((h - ai[:, 1]) * el + eh * ax, det, out=u, where=valid)
            np.divide(-dh * ax - (h - ai[:, 1]) * dl, det, out=v, where=valid)
            hit = (ai * (1 - u - v)[:, None] + bi * u[:, None] + ci * v[:, None]) @ (ux, 0, uz)
            # Same barycentric boundary allowance as the authored collar probe.
            admissible = valid & (u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9) & (hit > 0)
            witness = {"organId": organ_id, "vertexIndex": int(index)}
            failure = None
            if admissible.any():
                hit[~admissible] = np.inf
                nearest = int(hit.argmin())
                inset = float(hit[nearest] - r)
                outward = float(normals[ids[nearest]] @ (ux, 0, uz)) > 0
                evidence["nonOutwardFirstHits"] += int(not outward)
                evidence["outside"] += int(inset < 0)
                evidence["belowRadialInset"] += int(inset < RADIAL_INSET_M)
                current = evidence["minRadialInsetM"]
                if current is None or inset < current:
                    evidence.update(minRadialInsetM=inset, minRadialInsetWitness=witness)
                if not outward:
                    failure = "nonOutwardFirstHit"
                elif inset < RADIAL_INSET_M:
                    failure = "outside" if inset < 0 else "belowRadialInset"
            else:
                evidence["misses"] += 1
                failure = "missedWeldedExterior"
            distance = nearest_tree.find_nearest(tuple(point))[3]
            if distance is None or not math.isfinite(distance):
                evidence["nearestSurfaceMisses"] += 1
                failure = failure or "nearestSurfaceMiss"
            elif evidence["minNearestSurfaceDistanceM"] is None or distance < evidence["minNearestSurfaceDistanceM"]:
                evidence["minNearestSurfaceDistanceM"] = distance
            if failure and evidence["firstFailure"] is None:
                evidence["firstFailure"] = {**witness, "kind": failure}
    return evidence
