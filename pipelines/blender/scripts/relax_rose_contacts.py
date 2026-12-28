"""Try a local, open-key Rose petal correction in Blender; dry-run by default.

Open the original .blend with --disable-autoexec and --python-exit-code 1.
Pass --input PACKED_OPEN_DIR after --. Optional --output NEW.blend writes
only a passing candidate for the default pair. The ykhhtrt preset is diagnostic only.
"""

import argparse
from dataclasses import dataclass
import json
import os
from pathlib import Path
import sys

import numpy as np

if __package__:
    from . import audit_rose_contacts as audit
else:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import audit_rose_contacts as audit


TARGET = ("awtyljp", "vjmggob")
OPEN_DIGEST = "1789d10b4a498266214871a74a1a2ffbdceb8fd7fc013eed02f8e63712dbcc1c"
BASELINE = {
    "transverseCrossing": (12, (6337, 2399)),
    "nearContact": (14, (2689, 2398)),
    "ambiguousOrCoplanar": (0, None),
}
_DIAGNOSTIC_PAIR = ("ykhhtrt", "qjpxvgn")
_TARGET_PRESETS = {
    TARGET[0]: (TARGET, BASELINE),
    _DIAGNOSTIC_PAIR[0]: (_DIAGNOSTIC_PAIR, {
        "transverseCrossing": (132, (3457, 2356)),
        "nearContact": (453, (2977, 2068)),
        "ambiguousOrCoplanar": (0, None),
    }),
}
WIDTH, ROWS = 49, 39  # head.mjs shell: 48 columns × 38 longitudinal cells.
SUPPORT_M = 0.002
AMPLITUDES_M = (0.000125, -0.000125, 0.000250, -0.000250, 0.000375, -0.000375)
MAX_STATION_FRACTION = 0.05
THICKNESS_GUARD_M = 5e-9  # Float32 coordinate writeback, not a tissue tolerance.
MIN_FACE_AREA_RATIO = 0.9
MIN_FACE_NORMAL_DOT = 0.75


class Refused(ValueError):
    """The source or an acceptance condition did not match this prototype."""


def require(condition, reason):
    if not condition:
        raise Refused(reason)


def contacts(a, b, face_ids=None, self_indices=None):
    """Collect evidence in stable polygon order; ignore only expected self incidence."""
    counts = [0] * len(audit.CATEGORIES)
    first = [None] * len(counts)
    crossing_faces = []
    for ia, ib in audit.candidates(a, b):
        if self_indices is not None:
            own, changed = self_indices
            # If both sides changed, visit their unordered face pair only once.
            keep = (face_ids[ia] < ib) | ~changed[ib]
            ia, ib = ia[keep], ib[keep]
        if not len(ia):
            continue
        labels = audit.classify(a, b, ia, ib)
        if self_indices is not None:
            shared = (own[face_ids[ia], :, None] == own[ib, None, :]).any(axis=(1, 2))
            labels[shared & (labels != audit.CROSSING)] = audit.NONE
        for kind in range(len(counts)):
            selected = labels == kind
            if selected.any():
                counts[kind] += int(selected.sum())
                left = ia[selected] if face_ids is None else face_ids[ia[selected]]
                if kind == audit.CROSSING and face_ids is None:
                    crossing_faces.append(left)
                stride = len(b.triangles)
                witness = divmod(int(np.min(left * stride + ib[selected])), stride)
                if first[kind] is None or witness < first[kind]:
                    first[kind] = witness
    return dict(zip(audit.CATEGORIES, zip(counts, first))), crossing_faces


def has_contact(report):
    return any(count for count, _ in report.values())


def patch_weights(local, stations, anchor_width, radius):
    """Compact smoothstep support on the paired midpoints; freeze both basal rows."""
    front, back = np.split(local.astype(np.float64), 2)
    mid = (front + back) * 0.5
    distance = np.linalg.norm(mid[:, None] - mid[stations], axis=2).min(axis=1)
    w = np.clip(1 - distance / radius, 0, 1)
    require(not w[:anchor_width].any(), "contact support reaches the authored basal row")
    direction = (front[stations] - back[stations]).sum(axis=0)
    length = np.linalg.norm(direction)
    require(length > 0, "contact stations do not define a signed skin direction")
    return (w * w * (3 - 2 * w))[:, None] * (direction / length)


def displace(local, weights, amplitude):
    shift = weights * amplitude
    candidate = (local.reshape(2, *shift.shape) + shift).astype(np.float32)
    return candidate.reshape(local.shape)


def normals_and_area(triangles):
    edge0 = triangles[:, 1] - triangles[:, 0]
    edge1 = triangles[:, 2] - triangles[:, 0]
    cross = np.cross(edge0, edge1)
    return cross, np.linalg.norm(cross, axis=1)


def count_new_folded_edges(faces, old_normals, new_normals, vertex_count):
    edges = np.sort(faces[:, (0, 1, 1, 2, 2, 0)].reshape(-1, 2), axis=1).astype(np.int64)
    ids = edges[:, 0] * vertex_count + edges[:, 1]
    order = np.argsort(ids)
    shared = ids[order[:-1]] == ids[order[1:]]
    left, right = order[:-1][shared] // 3, order[1:][shared] // 3
    # Adjacent faces share their whole edge. Reject new nearly antiparallel
    # folds, which the nonincident surface test cannot distinguish from that edge.
    old = audit.dot(old_normals[left], old_normals[right])
    new = audit.dot(new_normals[left], new_normals[right])
    return int(np.count_nonzero((old > -0.9999) & (new <= -0.9999)))


def geometry_evidence(before, after, faces, anchor_width, limit):
    front, back = np.split(before.astype(np.float64), 2)
    new_front, new_back = np.split(after.astype(np.float64), 2)
    moves = np.linalg.norm(after.astype(np.float64) - before, axis=1)
    moved = moves > 0
    require(np.array_equal(*np.split(moved, 2)) and moved.any(),
            "expected a nonzero edit with matched paired-skin stations")
    require(moved.sum() <= MAX_STATION_FRACTION * len(before), "local support is too large")
    require(np.array_equal(front[:anchor_width], new_front[:anchor_width])
            and np.array_equal(back[:anchor_width], new_back[:anchor_width]), "basal row moved")
    error = float(np.linalg.norm((new_front - new_back) - (front - back), axis=1).max())
    require(error <= THICKNESS_GUARD_M, "paired-skin thickness vector changed")
    max_move = float(moves.max())
    require(max_move <= limit + THICKNESS_GUARD_M, "local displacement exceeded its bound")
    old_normal, old_area = normals_and_area(before[faces].astype(np.float64))
    new_normal, new_area = normals_and_area(after[faces].astype(np.float64))
    require(np.all(np.isfinite(new_area) & (new_area > 0)), "degenerate or non-finite face")
    face_ratio = float(np.min(new_area / old_area))
    face_dot = float(np.min(audit.dot(old_normal, new_normal) / (old_area * new_area)))
    require(face_ratio >= MIN_FACE_AREA_RATIO and face_dot >= MIN_FACE_NORMAL_DOT,
            "face area or orientation fell outside the edit budget")
    folds = count_new_folded_edges(faces, old_normal / old_area[:, None],
                                  new_normal / new_area[:, None], len(before))
    require(folds == 0, "new nearly folded physical edge")
    return {"movedVertices": int(moved.sum()), "movedFaces": int(moved[faces].any(axis=1).sum()),
            "maxMovementM": max_move, "maxPairedSkinVectorErrorM": error,
            "minFaceAreaRatio": face_ratio, "minFaceNormalCosine": face_dot,
            "newNearlyFoldedEdges": folds, "basalRowsUnchanged": True}, moved


@dataclass(slots=True)
class MeshSample:
    local: np.ndarray
    faces: np.ndarray
    matrix: np.ndarray
    custom_normals: np.ndarray | None = None

    def world(self):
        return self.local.astype(np.float64) @ self.matrix[:3, :3].T + self.matrix[:3, 3]

    def surface(self):
        return audit.Surface(self.world()[self.faces])


def affected_contacts(before, after, organs, changed, *, target=TARGET):
    """Refuse any non-target contact on the touched faces, even a pre-existing one."""
    face_ids = np.flatnonzero(changed)
    old_patch = audit.Surface(before.world()[before.faces[face_ids]])
    new_patch = audit.Surface(after.world()[after.faces[face_ids]])
    tests = []
    screened = 0
    for organ_id, organ in organs.items():
        if organ_id in target:
            continue
        screened += 1
        xyz = organ.world()
        bounds = (*xyz.min(axis=0), *xyz.max(axis=0))
        if not (audit.overlaps(old_patch.tree.bounds, bounds, audit.NEAR_M + audit.GUARD_M)
                or audit.overlaps(new_patch.tree.bounds, bounds, audit.NEAR_M + audit.GUARD_M)):
            continue
        other = audit.Surface(xyz[organ.faces])
        tests.append((organ_id, contacts(old_patch, other, face_ids)[0],
                      contacts(new_patch, other, face_ids)[0]))
    incidence = before.faces, changed
    tests.append((target[0], contacts(old_patch, before.surface(), face_ids, incidence)[0],
                  contacts(new_patch, after.surface(), face_ids, incidence)[0]))
    conflicts = [{"organId": organ_id, "before": old, "after": new}
                 for organ_id, old, new in tests if has_contact(old) or has_contact(new)]
    return {"otherOrganPairsScreened": screened,
            "otherOrganPairsNarrowPhase": len(tests) - 1,
            "nonTargetFaceContactConflicts": conflicts,
            "selfContactCompared": True}


def orient_custom_normals(before, after):
    old, _ = normals_and_area(before.local[before.faces].astype(np.float64))
    new, _ = normals_and_area(after.local[after.faces].astype(np.float64))
    old_dots = audit.dot(old[:, None, :], before.custom_normals.reshape(-1, 3, 3))
    new_dots = audit.dot(new[:, None, :], after.custom_normals.reshape(-1, 3, 3))
    require(np.all(np.isfinite(new_dots)), "non-finite evaluated corner normal")
    failures = int(np.count_nonzero((old_dots > 0) & (new_dots <= 0)))
    require(failures == 0, "new evaluated face/corner normal disagreement")
    return failures


def capture_pose(header, organs, candidate=None, baseline=None, *, moved_id=TARGET[0]):
    import bpy
    from build_rose_study import AUTHORED_NORMAL, BOTANICAL_UV, CHART_UV, to_blender_xyz
    from verify_rose_study import read_attr

    scene = bpy.context.scene
    for name, prop in (("format", "source_format"), ("frame", "source_frame"),
                       ("units", "units"), ("geometrySha256", "geometry_sha256"),
                       ("seed", "seed"), ("bloom", "bloom")):
        require(scene.get(f"lc_{prop}") == header[name], f"original scene {name} differs")
    require(bpy.data.filepath and not bpy.data.actions and not bpy.data.libraries and not bpy.data.texts
            and scene.unit_settings.system == "METRIC" and scene.unit_settings.scale_length == 1,
            "expected the original independent static Blender study in metres")
    collection = scene.collection.children.get("LC Rose Study")
    require(collection is not None, "missing original Rose collection")
    objects = {obj.get("lc_organ_id"): obj for obj in collection.all_objects if obj.type == "MESH"}
    require(objects.keys() == {organ["id"] for organ in organs}
            and len(objects) == len(scene.objects) == len(collection.all_objects),
            "source organ IDs differ")

    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    state = {}
    origins = {None: np.zeros(3)}
    for organ in organs:
        organ_id, parent = organ["id"], organ["parent"]
        obj = objects[organ_id]
        mesh = obj.data
        require(obj.parent == objects.get(parent) and obj.get("lc_role") == organ["role"]
                and obj.get("lc_lineage") == organ["lineage"] == audit.LINEAGE
                and not obj.constraints and not obj.animation_data and not obj.modifiers
                and mesh.users == 1 and mesh.shape_keys is None, f"{organ_id}: original graph differs")
        for field in ("attachment", "symmetry"):
            prop = obj.get(f"lc_{field}")
            require((None if prop is None else prop.to_dict()) == organ.get(field),
                    f"{organ_id}: original {field} differs")
        x, y, z = organ["translation"]
        origins[organ_id] = origins[parent] + (x, -z, y)
        evaluated = obj.evaluated_get(depsgraph)
        world = np.asarray(evaluated.matrix_world, dtype=np.float64)
        require(np.array_equal(world[:3, :3], np.eye(3))
                and np.linalg.norm(world[:3, 3] - origins[organ_id]) <= audit.GUARD_M
                and (baseline is None or np.array_equal(world, baseline[organ_id].matrix)),
                f"{organ_id}: original world anchor differs")

        arrays = organ["buffers"]
        is_target = organ_id == moved_id
        expected = candidate if is_target and candidate is not None else to_blender_xyz(arrays["positions"])
        local = read_attr(mesh.vertices, "co", np.float32, 3)
        data = evaluated.data
        evaluated_local = read_attr(data.vertices, "co", np.float32, 3)
        require(np.array_equal(local, expected) and np.array_equal(evaluated_local, local),
                f"{organ_id}: positions differ in edit mesh or evaluated mesh")
        faces = arrays["triangles"].reshape(-1, 3)
        for view in (mesh, data):
            indices = read_attr(view.loops, "vertex_index", np.int32, 1).ravel()
            require(np.array_equal(indices, faces.ravel())
                    and np.all(read_attr(view.polygons, "loop_total", np.int32, 1) == 3),
                    f"{organ_id}: physical triangle connectivity differs")
            require(view.uv_layers.keys() == [CHART_UV, BOTANICAL_UV]
                    and view.uv_layers.active.name == CHART_UV and view.uv_layers[CHART_UV].active_render,
                    f"{organ_id}: chart selection or UV layers differ")
            for layer, source in ((CHART_UV, "chartUv"), (BOTANICAL_UV, "botanicalUv")):
                uv = read_attr(view.uv_layers[layer].uv, "vector", np.float32, 2)
                require(np.array_equal(uv.ravel(), arrays[source]), f"{organ_id}: corner UV split differs")
            if is_target:
                edges = read_attr(view.edges, "vertices", np.int32, 2)
                require(len(edges) * 2 == len(faces) * 3, "target contains non-shell edges")
                edges = np.sort(edges, axis=1)
                expected_edges = np.unique(np.sort(faces[:, (0, 1, 1, 2, 2, 0)].reshape(-1, 2), axis=1),
                                           axis=0)
                require(np.array_equal(edges[np.lexsort((edges[:, 1], edges[:, 0]))], expected_edges),
                        "target physical edges differ from the sealed source")
                normal = view.attributes.get(AUTHORED_NORMAL)
                require(view.has_custom_normals and normal is not None and normal.domain == "POINT"
                        and normal.data_type == "FLOAT_VECTOR"
                        and np.array_equal(read_attr(normal.data, "vector", np.float32, 3),
                                           to_blender_xyz(arrays["normals"])), "source normal data differ")
        normals = read_attr(data.corner_normals, "vector", np.float32, 3) if is_target else None
        state[organ_id] = MeshSample(evaluated_local, faces, world, normals)
    return objects, state


def check_shell(sample):
    half = WIDTH * ROWS
    skin_faces = (WIDTH - 1) * (ROWS - 1) * 2
    require(len(sample.local) == 2 * half
            and np.array_equal(sample.faces[skin_faces:2 * skin_faces],
                               sample.faces[:skin_faces, (0, 2, 1)] + half),
            "target does not carry the expected indexed paired skins")


def correct(input_dir, output, receipt, *, target_id=TARGET[0]):
    target, expected_baseline = _TARGET_PRESETS[target_id]
    moved_id, fixed_id = target
    if output is not None:
        require(target == TARGET, "--output is not allowed for the diagnostic-only target")
        require(output.suffix.lower() == ".blend" and output.parent.is_dir(),
                "--output must be a .blend in an existing private directory")
        require(not os.path.lexists(output), f"refusing to overwrite {output}")

    from build_rose_study import read_study, save_new_blend

    header, organs = read_study(input_dir)
    require(header["bloom"] == 1 and header["geometrySha256"] == OPEN_DIGEST,
            "use the original authored open-key pack from the static contact audit")
    objects, original = capture_pose(header, organs, moved_id=moved_id)
    before, opponent = original[moved_id], original[fixed_id]
    check_shell(before)
    fixed_surface = opponent.surface()
    baseline, witnesses = contacts(before.surface(), fixed_surface)
    receipt["targetBefore"] = baseline
    require(baseline == expected_baseline, "target does not reproduce the original open contact witnesses")
    stations = np.unique(before.faces[np.unique(np.concatenate(witnesses))] % (WIDTH * ROWS))
    weights = patch_weights(before.local, stations, WIDTH, SUPPORT_M)
    attempts = receipt["attempts"] = []
    for signed in AMPLITUDES_M:
        attempt = {"signedOffsetM": signed}
        attempts.append(attempt)
        proposed = MeshSample(displace(before.local, weights, signed), before.faces, before.matrix)
        try:
            geometry_evidence(before.local, proposed.local, before.faces, WIDTH, abs(signed))
        except Refused as error:
            attempt["refusal"] = str(error)
            continue
        after_contacts = contacts(proposed.surface(), fixed_surface)[0]
        attempt["targetAfter"] = after_contacts
        if not has_contact(after_contacts):
            break
    else:
        raise Refused("no bounded offset removed all crossing, near and ambiguous target witnesses")

    obj = objects[moved_id]
    mesh = obj.data
    try:
        mesh.vertices.foreach_set("co", proposed.local.ravel())
        mesh.update()
        _, evaluated = capture_pose(header, organs, proposed.local, original, moved_id=moved_id)
        after = evaluated[moved_id]
        evidence, moved = geometry_evidence(before.local, after.local, before.faces, WIDTH, abs(signed))
        receipt["geometry"] = evidence
        receipt["newEvaluatedCornerNormalDisagreements"] = orient_custom_normals(before, after)
        receipt["targetAfter"] = contacts(after.surface(), evaluated[fixed_id].surface())[0]
        require(not has_contact(receipt["targetAfter"]), "evaluated target contact remains")
        receipt["nonTarget"] = affected_contacts(before, after, evaluated, moved[before.faces].any(axis=1),
                                                  target=target)
        require(not receipt["nonTarget"]["nonTargetFaceContactConflicts"],
                "non-target or self-contact touches edited faces")
        receipt["retained"] = ["graph IDs, links and world anchors", "original open pose outside local offset",
                               "indexed sealed topology", "chart and botanical corner UVs", "authored normal data"]
        if output is not None:
            obj["lc_contact_correction"] = json.dumps({"sourceDigest": OPEN_DIGEST,
                "pair": TARGET, "supportRadiusM": SUPPORT_M, "signedOffsetM": signed})
            try:
                save_new_blend(output)
            finally:
                del obj["lc_contact_correction"]
            receipt.update(savedChanges=True, output=str(output))
    finally:
        mesh.vertices.foreach_set("co", before.local.ravel())
        mesh.update()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path, help="original packed open pose")
    parser.add_argument("--target", choices=tuple(_TARGET_PRESETS), default=TARGET[0],
                        help="preset moved organ ID (default: %(default)s; ykhhtrt is diagnostic only)")
    parser.add_argument("--output", type=Path, help="optional new private .blend for the default target only")
    if argv is None:
        argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(argv)
    target, _ = _TARGET_PRESETS[args.target]
    receipt = {"format": "lc-rose-static-petal-correction/1", "pose": "open", "targetPair": target,
               "sourceGeometrySha256": OPEN_DIGEST, "supportRadiusM": SUPPORT_M,
               "reviewRadiusM": audit.NEAR_M, "savedChanges": False,
               "scope": "Static evaluated surfaces, one petal patch. Non-target comparisons screen "
                        "touched triangles against all other petals (including nonadjacent whorls), "
                        "sepals and the remaining scene organs. Self-contact ignores expected shared-"
                        "vertex touch. This is not a containment, motion, global clearance or publication claim."}
    try:
        correct(args.input, args.output.absolute() if args.output is not None else None, receipt,
                target_id=args.target)
    except (ValueError, OSError) as error:
        receipt.update(status="refused", reason=str(error))
        print(json.dumps(receipt), flush=True)
        raise SystemExit(1) from None
    receipt["status"] = "accepted"
    print(json.dumps(receipt), flush=True)


if __name__ == "__main__":
    main()
