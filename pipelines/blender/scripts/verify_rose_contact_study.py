"""Verify the saved open contact study without writing or regenerating it.

Open the candidate with Blender --background --disable-autoexec, then pass
--python-exit-code 1 --python this_script.py -- --input ORIGINAL_OPEN_PACK.
The verifier reads the loaded file again from disk, never unsaved edits.
The seated pack and the unmodified open .blend are not this candidate.
"""

import argparse
import hashlib
import json
from pathlib import Path
import sys

import numpy as np

if __package__:
    from . import audit_rose_contacts as audit
    from . import relax_rose_contacts as contact
else:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import audit_rose_contacts as audit
    import relax_rose_contacts as contact


# Pinned to the already saved study A, not to the current generator defaults
# or to claims supplied by the .blend. The manifest also binds non-buffer data.
PAIR = ("awtyljp", "vjmggob")
OPEN_SHA = "1789d10b4a498266214871a74a1a2ffbdceb8fd7fc013eed02f8e63712dbcc1c"
MANIFEST_SHA = "3319b1f26f5f5b575a23d4db3c51ef5c334e9da44b3eeb9cefb6014b54455732"
BASELINE = {"transverseCrossing": (12, (6337, 2399)), "nearContact": (14, (2689, 2398)),
            "ambiguousOrCoplanar": (0, None)}
MARKER = "lc_contact_correction"
RADIUS_M, OFFSET_M = 0.002, 0.000250
WIDTH, ROWS = 49, 39
STATIONS = WIDTH * ROWS
EXPECTED_VERTICES, EXPECTED_FACES = 64, 174
FRAME_ATOL_M = 5e-8
PATCH_ATOL_M = 5e-9
MATERIAL_ATOL = 1e-6
NORMAL_LENGTH_ATOL = 2e-6
UNCHANGED_NORMAL_COSINE = 0.9999
EDITED_FAN_NORMAL_COSINE = 0.75

LIMITATIONS = (
    "Original, unseated bloom-1 key only; stationary basal rows are not a seating or weld claim.",
    "Floating-point classifier shared with the contact audit, not independent exact predicates. "
    "Target pair is checked in full; only faces touched by the patch are screened against other "
    "organs and self. Expected non-crossing self incidence at shared vertices is ignored.",
    "No whole-organ containment, penetration depth, global clearance, interpolation or motion claim.",
    "Exact point normals and angular bounds for decoded corner normals, not raw packed normal "
    "encoding, tangent frames, shading/render equivalence, or exhaustive shader defaults.",
    "Content checks are not deployment, specimen identity, provenance of a particular file copy, "
    "botanical calibration, rights or publication approval.",
)


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def verify_manifest(path):
    raw = (path / "scene.json").read_bytes()
    require(hashlib.sha256(raw).hexdigest() == MANIFEST_SHA,
            "expected the exact original unseated open-pack manifest")


def verify_marker(raw, parse_json):
    require(isinstance(raw, str), "missing saved contact-study marker on edited petal")
    expected = {"sourceDigest": OPEN_SHA, "pair": list(PAIR),
                "supportRadiusM": RADIUS_M, "signedOffsetM": OFFSET_M}
    require(parse_json(raw) == expected, "saved contact-study parameters do not match study A")


def check_regular_shell(local, faces):
    """Exact row-major front grid, reversed paired skin, and ordered closed rim."""
    require(local.shape == (2 * STATIONS, 3), "target paired-skin vertex layout differs")
    grid = np.arange(STATIONS).reshape(ROWS, WIDTH)
    a, b, c, d = (grid[:-1, :-1], grid[:-1, 1:], grid[1:, :-1], grid[1:, 1:])
    skin = np.stack((a, b, d, a, d, c), axis=-1).reshape(-1, 3)
    boundary = zip(grid[0, :-1], grid[0, 1:], grid[-1, :0:-1], grid[-1, -2::-1])
    sides = zip(grid[:-1, -1], grid[1:, -1], grid[1:, 0], grid[:-1, 0])
    rim = [(end, start, start + STATIONS, end, start + STATIONS, end + STATIONS)
           for row in (*boundary, *sides) for start, end in (row[:2], row[2:])]
    expected = np.concatenate((skin, skin[:, (0, 2, 1)] + STATIONS,
                               np.asarray(rim).reshape(-1, 3)))
    require(np.array_equal(faces, expected), "target regular paired-skin winding or sealed rim differs")


def verify_patch(before, observed, faces, crossing_faces):
    """Measure persisted deltas against the original; never generate replacement coordinates."""
    require(observed.shape == before.shape and np.isfinite(observed).all(),
            "edited petal positions are missing or not finite")
    stations = np.unique(faces[crossing_faces] % STATIONS)
    front, back = np.split(before.astype(np.float64), 2)
    mid = (front + back) * 0.5
    distance = np.linalg.norm(mid[:, None] - mid[stations], axis=2).min(axis=1)
    support = distance < RADIUS_M
    require(not support[:WIDTH].any(), "trusted patch support reaches a basal row")
    expected_mask = np.tile(support, 2)
    moved = np.any(observed != before, axis=1)
    require(np.array_equal(moved, expected_mask), "unexpected patch: exact paired vertex mask differs")
    touched_faces = moved[faces].any(axis=1)
    require(int(moved.sum()) == EXPECTED_VERTICES and int(touched_faces.sum()) == EXPECTED_FACES,
            "unexpected patch: saved vertex or triangle footprint differs from study A")

    delta_front, delta_back = np.split(observed.astype(np.float64), 2)
    delta_front -= front
    delta_back -= back
    skin_error = float(np.linalg.norm(delta_front - delta_back, axis=1).max())
    require(skin_error <= PATCH_ATOL_M, "paired-skin thickness vector changed")
    axis = (front[stations] - back[stations]).sum(axis=0)
    axis /= np.linalg.norm(axis)
    delta = np.stack((delta_front[support], delta_back[support]))
    projected = delta @ axis
    lateral = float(np.linalg.norm(delta - projected[..., None] * axis, axis=-1).max())
    t = 1 - distance[support] / RADIUS_M
    profile_error = float(np.max(np.abs(projected - OFFSET_M * t**2 * (3 - 2 * t))))
    max_move = float(np.linalg.norm(delta, axis=-1).max())
    require(lateral <= PATCH_ATOL_M and profile_error <= PATCH_ATOL_M
            and abs(max_move - OFFSET_M) <= PATCH_ATOL_M,
            "unexpected patch: persisted direction, magnitude or falloff differs from study A")

    old, old_area = contact.normals_and_area(before[faces].astype(np.float64))
    new, new_area = contact.normals_and_area(observed[faces].astype(np.float64))
    area_ratio = float((new_area / old_area).min())
    require(area_ratio >= 0.9, "affected triangle areas fell outside the edit budget")
    old /= old_area[:, None]
    new /= new_area[:, None]
    face_dot = float(audit.dot(old, new).min())
    require(face_dot >= 0.75, "affected triangle orientation fell outside the edit budget")
    require(contact.count_new_folded_edges(faces, old, new, len(before)) == 0,
            "edit introduced a nearly folded physical edge")
    return moved, touched_faces, {
        "movedVertices": int(moved.sum()), "movedFaces": int(touched_faces.sum()),
        "maxMovementM": max_move, "maxPairedSkinVectorErrorM": skin_error,
        "maxLateralDisplacementM": lateral, "maxSignedProfileErrorM": profile_error,
        "minFaceAreaRatio": area_ratio, "minFaceNormalCosine": face_dot,
        "basalRowsUnchanged": True, "newNearlyFoldedEdges": 0,
    }


def mesh_fields(view, arrays, faces, label, build, read_attr):
    indices = read_attr(view.loops, "vertex_index", np.int32, 1).ravel()
    require(np.array_equal(indices, faces.ravel()) and len(view.polygons) == len(faces)
            and np.all(read_attr(view.polygons, "loop_total", np.int32, 1) == 3)
            and np.all(read_attr(view.polygons, "use_smooth", np.bool_, 1))
            and not np.any(read_attr(view.polygons, "material_index", np.int32, 1)),
            f"{label}: indexed triangles, winding, smoothing or material assignment differs")
    edges = read_attr(view.edges, "vertices", np.int32, 2)
    expected = np.unique(np.sort(faces[:, (0, 1, 1, 2, 2, 0)].reshape(-1, 2), axis=1), axis=0)
    edges.sort(axis=1)
    require(np.array_equal(edges[np.lexsort((edges[:, 1], edges[:, 0]))], expected),
            f"{label}: physical edge links differ")
    require(view.uv_layers.keys() == [build.CHART_UV, build.BOTANICAL_UV]
            and view.uv_layers.active_index == 0 and view.uv_layers[0].active_render,
            f"{label}: corner UV layers or chart selection differs")
    for uv, name in zip(view.uv_layers, ("chartUv", "botanicalUv")):
        require(np.array_equal(read_attr(uv.uv, "vector", np.float32, 2).ravel(), arrays[name]),
                f"{label}: {name} corner values differ")

    pigment = view.color_attributes.get(build.PIGMENT)
    has_pigment = "pigment" in arrays
    require(len(view.color_attributes) == int(has_pigment) and (pigment is not None) == has_pigment,
            f"{label}: pigment attribute layout differs")
    if has_pigment:
        require(pigment == view.color_attributes.active_color
                and pigment.domain == "POINT" and pigment.data_type == "FLOAT_COLOR",
                f"{label}: pigment interpretation differs")
        rgba = read_attr(pigment.data, "color", np.float32, 4)
        require(np.array_equal(rgba[:, :3].ravel(), arrays["pigment"]) and np.all(rgba[:, 3] == 1),
                f"{label}: authored pigment values differ")

    normal = view.attributes.get(build.AUTHORED_NORMAL)
    wanted = build.to_blender_xyz(arrays["normals"])
    require(view.has_custom_normals and normal is not None and normal.domain == "POINT"
            and normal.data_type == "FLOAT_VECTOR"
            and np.array_equal(read_attr(normal.data, "vector", np.float32, 3), wanted),
            f"{label}: authored point normals or custom corner normals differ")
    return wanted


def corner_normal_evidence(wanted, actual, original, saved, moved):
    length = np.linalg.norm(actual, axis=1)
    require(np.all(np.abs(length - 1) <= NORMAL_LENGTH_ATOL), "non-unit or non-finite corner normal")
    ids = saved.faces.ravel()
    authored = wanted[ids]
    cosine = audit.dot(authored, actual) / (np.linalg.norm(authored, axis=1) * length)
    if moved is None:
        minimum = float(cosine.min())
        require(minimum >= UNCHANGED_NORMAL_COSINE, "unchanged corner normal direction differs")
        return minimum, None

    # Blender decodes packed custom normals in a geometric fan basis. Even
    # unedited faces can have affected corner normals at a touched fan vertex.
    fan = np.zeros(len(moved), dtype=bool)
    fan[saved.faces[moved[saved.faces].any(axis=1)]] = True
    affected = fan[ids]
    minimum = float(cosine[~affected].min())
    edited_minimum = float(cosine[affected].min())
    require(minimum >= UNCHANGED_NORMAL_COSINE and edited_minimum >= EDITED_FAN_NORMAL_COSINE,
            "saved corner normal direction fell outside its fan budget")
    old, area = contact.normals_and_area(original.local[saved.faces].astype(np.float64))
    new, _ = contact.normals_and_area(saved.local[saved.faces].astype(np.float64))
    # Only assert the sign when the authored (not decoded) original has margin
    # for the unchanged custom-normal tolerance. Do not claim marginal signs.
    old_dot = audit.dot((old / area[:, None])[:, None, :], authored.reshape(-1, 3, 3))
    new_dot = audit.dot(new[:, None, :], actual.reshape(-1, 3, 3))
    require(not np.any((old_dot > np.sqrt(2 * (1 - UNCHANGED_NORMAL_COSINE))) & (new_dot <= 0)),
            "saved geometry introduced a robust face/corner normal reversal")
    return minimum, edited_minimum


def material_fields(material, role, palette, has_pigment, build):
    label = f"{role}: authored material"
    base, tip = (*palette["base"], 1), (*palette["tip"], 1)
    rough, translucency = palette["roughness"], palette["translucency"]

    def same(actual, expected):
        return actual is not None and np.shape(actual) == np.shape(expected) and np.allclose(
            actual, expected, atol=MATERIAL_ATOL, rtol=0)

    require(material.name == f"LC Rose · {role}" and not material.animation_data
            and material.use_nodes and material.node_tree is not None
            and not material.node_tree.animation_data and same(material.diffuse_color, base)
            and same(material.roughness, rough) and same(material.get("lc_base_linear"), base[:3])
            and same(material.get("lc_tip_linear"), tip[:3])
            and same(material.get("lc_roughness"), rough)
            and same(material.get("lc_translucency"), translucency), f"{label} settings differ")
    tree = material.node_tree
    nodes = {node.type: node for node in tree.nodes}
    common = {"BSDF_PRINCIPLED", "BSDF_TRANSLUCENT", "MIX_SHADER", "OUTPUT_MATERIAL"}
    color_types = {"VERTEX_COLOR"} if has_pigment else {"UVMAP", "SEPXYZ", "MIX_RGB"}
    require(nodes.keys() == common | color_types and len(tree.nodes) == len(nodes)
            and not any(node.mute for node in tree.nodes), f"{label} nodes differ")
    surface, backlight = nodes["BSDF_PRINCIPLED"], nodes["BSDF_TRANSLUCENT"]
    mix, output = nodes["MIX_SHADER"], nodes["OUTPUT_MATERIAL"]
    require(output.is_active_output and output.target == "ALL"
            and same(surface.inputs["Base Color"].default_value, base)
            and same(surface.inputs["Roughness"].default_value, rough)
            and same(surface.inputs["Metallic"].default_value, 0)
            and same(surface.inputs["Alpha"].default_value, 1)
            and same(mix.inputs[0].default_value, translucency), f"{label} shading inputs differ")
    if has_pigment:
        color = nodes["VERTEX_COLOR"]
        require(color.layer_name == build.PIGMENT, f"{label} pigment binding differs")
        links = []
    else:
        uv, split, color = nodes["UVMAP"], nodes["SEPXYZ"], nodes["MIX_RGB"]
        require(uv.uv_map == build.BOTANICAL_UV and color.blend_type == "MIX"
                and same(color.inputs[1].default_value, base)
                and same(color.inputs[2].default_value, tip), f"{label} UV ramp differs")
        links = [(uv.outputs["UV"], split.inputs["Vector"]), (split.outputs["Y"], color.inputs[0])]
    links += [(color.outputs["Color"], surface.inputs["Base Color"]),
              (color.outputs["Color"], backlight.inputs["Color"]),
              (surface.outputs["BSDF"], mix.inputs[1]), (backlight.outputs["BSDF"], mix.inputs[2]),
              (mix.outputs["Shader"], output.inputs["Surface"])]
    require(len(tree.links) == len(links) and all(
        len(sink.links) == 1 and sink.links[0].from_socket == source
        and sink.links[0].is_valid and not sink.links[0].is_muted for source, sink in links),
        f"{label} node links differ")


def verify(input_dir):
    import bpy
    if __package__:
        from . import build_rose_study as build
        from .verify_rose_study import read_attr
    else:
        import build_rose_study as build
        from verify_rose_study import read_attr

    candidate = Path(bpy.data.filepath)
    require(bpy.app.background and candidate.is_absolute()
            and candidate.suffix.lower() == ".blend" and candidate.is_file(),
            "open the saved candidate in a fresh headless Blender session")
    verify_manifest(input_dir)
    # BlendData.is_dirty comes from the window manager's save indicator, not
    # a reliable headless readback. Reload the CLI-selected path with autoexec
    # disabled, so a caller's in-memory changes cannot stand in for disk data.
    try:
        loaded = bpy.ops.wm.open_mainfile(filepath=str(candidate), use_scripts=False)
    except RuntimeError:
        raise ValueError("could not reopen the CLI-selected .blend") from None
    require(loaded == {"FINISHED"}, "could not reopen the CLI-selected .blend")
    header, organs = build.read_study(input_dir)
    require(header["bloom"] == 1 and header["geometrySha256"] == OPEN_SHA,
            "expected the pinned original open geometry")
    scene = bpy.context.scene
    for field, prop in (("format", "source_format"), ("frame", "source_frame"), ("units", "units"),
                        ("geometrySha256", "geometry_sha256"), ("seed", "seed"), ("bloom", "bloom")):
        require(scene.get(f"lc_{prop}") == header[field], f"saved scene {prop} differs from original pack")
    require(len(bpy.data.scenes) == 1 and scene.world is None and not scene.animation_data
            and not bpy.data.actions and not bpy.data.libraries and not bpy.data.texts and not bpy.data.images
            and scene.unit_settings.system == "METRIC" and scene.unit_settings.scale_length == 1
            and scene.unit_settings.length_unit == "METERS", "expected a self-contained static scene in metres")
    collection = scene.collection.children.get("LC Rose Study")
    require(collection is not None and len(scene.collection.children) == len(bpy.data.collections) == 1
            and not scene.collection.objects and not collection.children, "saved Rose collection links differ")
    objects = {obj.get("lc_organ_id"): obj for obj in collection.objects if obj.type == "MESH"}
    require(objects.keys() == {organ["id"] for organ in organs}
            and len(objects) == len(collection.objects) == len(scene.objects)
            == len(bpy.data.objects) == len(bpy.data.meshes), "saved organ ownership graph differs")
    verify_marker(objects[PAIR[0]].get(MARKER), lambda raw: json.loads(
        raw, object_pairs_hook=build.unique_object, parse_constant=build.reject_constant))

    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    before, saved, normals, materials = {}, {}, {}, {}
    origins = {None: np.zeros(3)}
    max_frame_error = 0.0
    for organ in organs:
        organ_id, parent, role = organ["id"], organ["parent"], organ["role"]
        obj, arrays = objects[organ_id], organ["buffers"]
        mesh = obj.data
        require(obj.parent == objects.get(parent) and obj.parent_type == "OBJECT"
                and obj.get("lc_role") == role and obj.get("lc_lineage") == organ["lineage"]
                and not obj.constraints and not obj.modifiers and not obj.animation_data
                and not mesh.animation_data and mesh.users == 1 and mesh.shape_keys is None
                and not obj.hide_render and not obj.hide_viewport and not obj.hide_get()
                and (organ_id == PAIR[0] or MARKER not in obj), f"{organ_id}: saved organ links or state differ")
        for field in ("attachment", "symmetry"):
            prop = obj.get(f"lc_{field}")
            require((prop is None and organ.get(field) is None)
                    or (hasattr(prop, "to_dict") and prop.to_dict() == organ.get(field)),
                    f"{organ_id}: saved {field} differs")
        x, y, z = organ["translation"]
        translation = np.array((x, -z, y))
        origins[organ_id] = origins[parent] + translation
        evaluated = obj.evaluated_get(depsgraph)
        local_matrix = np.asarray(obj.matrix_basis, dtype=np.float64)
        world = np.asarray(evaluated.matrix_world, dtype=np.float64)
        require(np.array_equal(np.asarray(obj.matrix_parent_inverse), np.eye(4))
                and np.array_equal(np.asarray(obj.matrix_world), world)
                and np.array_equal(local_matrix[:3, :3], np.eye(3))
                and np.array_equal(world[:3, :3], np.eye(3)), f"{organ_id}: rigid parent frame differs")
        frame_error = max(np.linalg.norm(local_matrix[:3, 3] - translation),
                          np.linalg.norm(world[:3, 3] - origins[organ_id]))
        require(frame_error <= FRAME_ATOL_M, f"{organ_id}: source anchors moved")
        max_frame_error = max(max_frame_error, float(frame_error))

        local = read_attr(mesh.vertices, "co", np.float32, 3)
        source = build.to_blender_xyz(arrays["positions"])
        faces = arrays["triangles"].reshape(-1, 3)
        require(local.shape == source.shape and np.array_equal(
            local, read_attr(evaluated.data.vertices, "co", np.float32, 3)),
            f"{organ_id}: persisted and evaluated vertices differ")
        if organ_id != PAIR[0]:
            require(np.array_equal(local, source), f"{organ_id}: positions changed outside the planned petal")
        expected_world = np.eye(4)
        expected_world[:3, 3] = origins[organ_id]
        before[organ_id] = contact.MeshSample(source, faces, expected_world)
        saved[organ_id] = contact.MeshSample(local, faces, world)
        # With no modifiers the depsgraph may use the same Mesh ID. In that
        # case checking it twice would only re-read identical arrays.
        for view in (mesh,) if mesh == evaluated.data else (mesh, evaluated.data):
            wanted = mesh_fields(view, arrays, faces, organ_id, build, read_attr)
            require(len(view.materials) == 1 and view.materials[0] is not None
                    and view.materials[0].original == mesh.materials[0], f"{organ_id}: material slot differs")
        material = mesh.materials[0]
        require(len(obj.material_slots) == 1 and obj.material_slots[0].link == "DATA"
                and obj.material_slots[0].material == material, f"{organ_id}: material ownership differs")
        if role not in materials:
            material_fields(material, role, header["materials"][role], "pigment" in arrays, build)
            materials[role] = material
        require(material == materials[role], f"{organ_id}: authored role material link differs")
        actual = read_attr(evaluated.data.corner_normals, "vector", np.float32, 3).astype(np.float64)
        require(np.array_equal(actual, read_attr(mesh.corner_normals, "vector", np.float32, 3)),
                f"{organ_id}: persisted and evaluated corner normals differ")
        normals[organ_id] = wanted, actual
    require(len(materials) == len(bpy.data.materials), "unexpected material datablocks")

    first, second = PAIR
    for organ_id in PAIR:
        check_regular_shell(before[organ_id].local, saved[organ_id].faces)
    baseline, witnesses = contact.contacts(before[first].surface(), before[second].surface())
    require(baseline == BASELINE, "original pack does not reproduce the trusted target contact witnesses")
    moved, touched, geometry = verify_patch(before[first].local, saved[first].local,
                                           saved[first].faces, np.unique(np.concatenate(witnesses)))
    after = contact.contacts(saved[first].surface(), saved[second].surface())[0]
    require(not contact.has_contact(after), "saved target pair still crosses, nearly touches or is ambiguous")
    neighbors = contact.affected_contacts(before[first], saved[first], saved, touched)
    require(not neighbors["nonTargetFaceContactConflicts"],
            "edited faces have a non-target organ or self-contact conflict")
    min_corner = 1.0
    for organ_id, (wanted, actual) in normals.items():
        minimum, edited = corner_normal_evidence(wanted, actual, before[organ_id], saved[organ_id],
                                                 moved if organ_id == first else None)
        min_corner = min(minimum, min_corner)
        if edited is not None:
            geometry["minEditedFanCornerNormalCosine"] = edited

    return {"format": "lc-rose-saved-contact-verification/1", "status": "passed", "bloom": 1,
            "sourceGeometrySha256": OPEN_SHA, "sourceManifestSha256": MANIFEST_SHA, "targetPair": PAIR,
            "supportRadiusM": RADIUS_M, "signedOffsetM": OFFSET_M, "organs": len(saved),
            "targetBefore": baseline, "targetAfter": after, "nonTarget": neighbors, "geometry": geometry,
            "maxAnchorErrorM": max_frame_error, "minUnchangedCornerNormalCosine": min_corner,
            "tolerances": {"anchorM": FRAME_ATOL_M, "patchM": PATCH_ATOL_M,
                           "contactReviewM": audit.NEAR_M, "contactGuardM": audit.GUARD_M,
                           "authoredAttributes": "exact float32 values", "material": MATERIAL_ATOL,
                           "cornerNormalLength": NORMAL_LENGTH_ATOL,
                           "unchangedCornerNormalMinCosine": UNCHANGED_NORMAL_COSINE,
                           "editedFanCornerNormalMinCosine": EDITED_FAN_NORMAL_COSINE},
            "savedChanges": False, "limitations": LIMITATIONS}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path, help="original unseated packed open pose")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    try:
        receipt = verify(args.input)
    except (ValueError, OSError) as error:
        reason = str(error) if isinstance(error, ValueError) else "could not read the original packed inputs"
        print(json.dumps({"format": "lc-rose-saved-contact-verification/1", "status": "refused",
                          "reason": reason, "savedChanges": False}), flush=True)
        raise SystemExit(1) from None
    print(json.dumps(receipt), flush=True)


if __name__ == "__main__":
    main()
