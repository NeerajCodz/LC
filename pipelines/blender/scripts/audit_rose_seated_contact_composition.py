"""Diagnose the exact saved Rose Study A patch on the pinned unjoined seated-open study.

Run with Blender --background --factory-startup --disable-autoexec
--python-exit-code 1 --python this_script.py -- --open-input ORIGINAL_PACK
--study-a SAVED_STUDY_A --seated-input SEATED_PACK --seated-blend SEATED_BLEND.
No Blender asset is saved by default. Optional --output NEW.blend stages and
reopens a separate unjoined candidate before publishing to a fresh private path
outside Git checkouts and the input packs. The final line is a JSON receipt.
"""

import argparse
from contextlib import nullcontext
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile

import numpy as np

if __package__:
    from . import verify_rose_contact_study as saved
else:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import verify_rose_contact_study as saved


audit, contact, require = saved.audit, saved.contact, saved.require
PAIR = saved.PAIR
SEATED_GEOMETRY_SHA = "ba5d56d0a7fb2927e5c09c7a2950521fa65248d5bb0bd4b440e5c1495bfbce84"
SEATED_MANIFEST_SHA = "4a452793e8e22fc81ba81a07519393266b8752933d23c9d30102bbf44468e60b"
SEATED_BLEND_SHA = "399f0ebee8140f66226323b906e3b044c8e1969c8785f9a42240c2975be76648"
DONOR_BLEND_SHA = "d29857bace065350a5ae7bc877f5beb78f2805be36af407d300186653acda25d"
FORMAT = "lc-rose-seated-contact-composition/1"
LINEAGE_SUFFIX = {
    "collar": "; fitted collar insertion band (revision 2)",
    "petal": "; fixed basal rims from bloom 0.5 (revision 2)",
    "sepal": "; fixed basal rims from bloom 0.5 (revision 2)",
}


def file_sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def array_sha256(*arrays):
    digest = hashlib.sha256()
    for array in arrays:
        digest.update(np.ascontiguousarray(array))
    return digest.hexdigest()


def bind_files(files):
    for label, path, digest in files:
        require(file_sha256(path) == digest, f"{label}: exact pinned SHA-256 differs")


def private_output(path, input_packs):
    require(path.suffix.lower() == ".blend"
            and (os.name != "nt" or (":" not in path.name and not path.is_reserved())),
            "--output must name a .blend file")
    directory = path.parent.resolve()
    require(directory.is_dir(), "--output must be in an existing private directory")
    require(not any(os.path.lexists(parent / ".git") for parent in (directory, *directory.parents)),
            "--output must be outside Git checkouts")
    require(not any(directory.is_relative_to(pack) for pack in input_packs),
            "--output must be outside the pinned input packs")
    output = directory / path.name
    require(not os.path.lexists(output), f"refusing to overwrite {output}")
    return output


def publish_candidate(staged, output):
    # Match build.save_new_blend's no-replace publish, without serializing the
    # scene again: only the bytes that passed the disk readback may escape staging.
    try:
        if os.name == "nt":
            staged.rename(output)
        else:
            os.link(staged, output)
    except FileExistsError:
        raise ValueError(f"refusing to overwrite {output}") from None


def open_blend(bpy, path):
    require(path.suffix.lower() == ".blend", "expected a saved .blend input")
    try:
        loaded = bpy.ops.wm.open_mainfile(filepath=str(path), use_scripts=False)
    except RuntimeError:
        raise ValueError("could not open the .blend with scripts disabled") from None
    require(loaded == {"FINISHED"}, "could not open the .blend with scripts disabled")


def pack_frames(organs):
    origins = {None: np.zeros(3)}
    for organ_id, organ in organs.items():
        x, y, z = organ["translation"]
        shift = np.array((x, -z, y))
        world = np.eye(4)
        world[:3, 3] = origins[organ["parent"]] + shift
        origins[organ_id] = world[:3, 3]
        yield organ_id, shift, world


def check_pack_correspondence(original, seated):
    require(original.keys() == seated.keys(), "seating changed the organ IDs")
    for organ_id, organ in seated.items():
        prior = original[organ_id]
        for field in ("role", "parent", "translation", "attachment", "symmetry"):
            require(organ.get(field) == prior.get(field), f"{organ_id}: seating changed {field}")
        require(organ["lineage"] == prior["lineage"] + LINEAGE_SUFFIX.get(organ["role"], ""),
                f"{organ_id}: expected the exact seated revision-2 lineage")

    for organ_id, (group, member) in zip(PAIR, (("ftsmchj", 3), ("zexgshv", 1))):
        organ = seated[organ_id]
        require(organ["role"] == "petal" and organ["symmetry"] == {"group": group, "member": member},
                f"{organ_id}: target symmetry differs")
        a, b = original[organ_id]["buffers"], organ["buffers"]
        require(a.keys() == b.keys(), f"{organ_id}: seating changed the buffer layout")
        for field in ("triangles", "chartUv", "botanicalUv", "pigment"):
            if field in a:
                require(np.array_equal(a[field], b[field]), f"{organ_id}: seating changed {field}")
        # Retain S0's authored normals, which were recomputed during seating.


def check_seated_positions(local, evaluated, expected, organ_id, *, exact=False):
    if exact:
        # Compare the stored float32 bits, including the untouched coordinates.
        local, evaluated, expected = (array.view(np.uint32) for array in (local, evaluated, expected))
    require(np.array_equal(local, expected) and np.array_equal(local, evaluated),
            f"{organ_id}: seated positions differ in the edit or evaluated mesh")


def capture_seated(bpy, build, read_attr, header, organs, baseline=None, candidate=None, *, persisted=False):
    scene = bpy.context.scene
    for field, prop in (("format", "source_format"), ("frame", "source_frame"), ("units", "units"),
                        ("geometrySha256", "geometry_sha256"), ("seed", "seed"), ("bloom", "bloom")):
        require(scene.get(f"lc_{prop}") == header[field], f"seated scene {prop} differs from its pack")
    require(len(bpy.data.scenes) == 1 and scene.world is None and not scene.animation_data
            and not bpy.data.actions and not bpy.data.libraries and not bpy.data.texts and not bpy.data.images
            and scene.unit_settings.system == "METRIC" and scene.unit_settings.scale_length == 1
            and scene.unit_settings.length_unit == "METERS" and "lc_crown_joint" not in scene,
            "expected the unjoined static seated scene in metres")
    collection = scene.collection.children.get("LC Rose Study")
    require(collection is not None and len(scene.collection.children) == len(bpy.data.collections) == 1
            and not scene.collection.objects and not collection.children, "seated collection links differ")
    objects = {obj.get("lc_organ_id"): obj for obj in collection.objects if obj.type == "MESH"}
    require(objects.keys() == organs.keys() and len(objects) == len(collection.objects) == len(scene.objects)
            == len(bpy.data.objects) == len(bpy.data.meshes), "seated organ ownership graph differs")

    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    state, materials = {}, {}
    first = PAIR[0]
    identity = np.eye(4)
    for organ_id, shift, expected_world in pack_frames(organs):
        organ = organs[organ_id]
        parent, role, arrays = organ["parent"], organ["role"], organ["buffers"]
        obj = objects[organ_id]
        mesh = obj.data
        require(obj.parent == objects.get(parent) and obj.parent_type == "OBJECT"
                and obj.get("lc_role") == role and obj.get("lc_lineage") == organ["lineage"]
                and not obj.constraints and not obj.modifiers and not obj.animation_data
                and not mesh.animation_data and mesh.users == 1 and mesh.shape_keys is None
                and not obj.hide_render and not obj.hide_viewport and not obj.hide_get()
                and saved.MARKER not in obj, f"{organ_id}: seated graph, visibility or edit marker differs")
        for field in ("attachment", "symmetry"):
            prop = obj.get(f"lc_{field}")
            require((prop is None and organ.get(field) is None)
                    or (hasattr(prop, "to_dict") and prop.to_dict() == organ.get(field)),
                    f"{organ_id}: seated {field} differs")

        evaluated = obj.evaluated_get(depsgraph)
        data = evaluated.data
        matrix = np.asarray(evaluated.matrix_world, dtype=np.float64)
        basis = np.asarray(obj.matrix_basis, dtype=np.float64)
        require(np.array_equal(np.asarray(obj.matrix_parent_inverse), identity)
                and np.array_equal(np.asarray(obj.matrix_world), matrix)
                and np.array_equal(basis[:3, :3], identity[:3, :3])
                and np.array_equal(matrix[:3, :3], identity[:3, :3])
                and np.linalg.norm(basis[:3, 3] - shift) <= saved.FRAME_ATOL_M
                and np.linalg.norm(matrix[:3, 3] - expected_world[:3, 3]) <= saved.FRAME_ATOL_M
                and (baseline is None or np.array_equal(matrix, baseline[organ_id].matrix)),
                f"{organ_id}: seated rigid frame differs")
        local = read_attr(mesh.vertices, "co", np.float32, 3)
        editing = candidate is not None and organ_id == first
        if editing:
            expected = candidate
        elif baseline is not None:
            expected = baseline[organ_id].local
        else:
            expected = build.to_blender_xyz(arrays["positions"])
        check_seated_positions(local, read_attr(data.vertices, "co", np.float32, 3), expected, organ_id,
                               exact=persisted)
        faces = arrays["triangles"].reshape(-1, 3)
        for view in (mesh,) if mesh == data else (mesh, data):
            wanted = saved.mesh_fields(view, arrays, faces, organ_id, build, read_attr)
            require(len(view.materials) == 1 and view.materials[0] is not None
                    and view.materials[0].original == mesh.materials[0], f"{organ_id}: seated material slot differs")
        material = mesh.materials[0]
        require(len(obj.material_slots) == 1 and obj.material_slots[0].link == "DATA"
                and obj.material_slots[0].material == material, f"{organ_id}: seated material ownership differs")
        if role not in materials:
            saved.material_fields(material, role, header["materials"][role], "pigment" in arrays, build)
            materials[role] = material
        require(material == materials[role], f"{organ_id}: seated material link differs")
        actual = read_attr(data.corner_normals, "vector", np.float32, 3)
        if mesh != data:
            require(np.array_equal(actual, read_attr(mesh.corner_normals, "vector", np.float32, 3)),
                    f"{organ_id}: seated edit and evaluated corner normals differ")
        sample = contact.MeshSample(local, faces, matrix, actual)
        if not editing:
            saved.corner_normal_evidence(wanted, actual.astype(np.float64), sample, sample, None)
            if baseline is not None:
                require(np.array_equal(actual, baseline[organ_id].custom_normals),
                        f"{organ_id}: an unedited owner's decoded normals changed")
        state[organ_id] = sample
    require(len(materials) == len(bpy.data.materials), "unexpected seated material datablocks")
    return objects, state


def seated_metadata(bpy, objects):
    """Snapshot metadata and tissue parameters at their stored precision."""
    def value(raw):
        if hasattr(raw, "to_dict"):
            return raw.to_dict()
        if hasattr(raw, "to_list"):
            return raw.to_list()
        if raw is None or isinstance(raw, (str, int, float)):
            return raw
        return tuple(raw)

    def owner(data):
        return data.name, {key: value(raw) for key, raw in data.items()}

    scene = bpy.context.scene
    return (
        owner(scene), owner(scene.collection.children["LC Rose Study"]),
        {organ_id: (owner(obj), owner(obj.data), tuple(map(tuple, obj.matrix_basis)),
                    {attr.name: (attr.domain, attr.data_type) for attr in obj.data.attributes})
         for organ_id, obj in objects.items()},
        {material.name: (owner(material), owner(material.node_tree), tuple(material.diffuse_color), material.roughness,
                         {node.name: (node.label, tuple(node.location),
                                      tuple((socket.identifier, value(socket.default_value)) for socket in node.inputs
                                            if hasattr(socket, "default_value")))
                          for node in material.node_tree.nodes})
         for material in bpy.data.materials},
    )


def fan_vertices(faces, face_mask, vertex_count):
    vertices = np.zeros(vertex_count, dtype=bool)
    vertices[faces[face_mask]] = True
    return vertices


def protect_overlap(unseated, seated, faces, touched):
    # Both skins' basal rows are protected even where seating did not move them.
    seating_changes = np.any(unseated != seated, axis=1)
    roots = seating_changes.copy()
    roots[:saved.WIDTH] = True
    roots[saved.STATIONS:saved.STATIONS + saved.WIDTH] = True
    anchor_faces = roots[faces].any(axis=1)
    protected_fan = fan_vertices(faces, anchor_faces, len(roots))
    patch_fan = fan_vertices(faces, touched, len(roots))
    require(not np.any(patch_fan & protected_fan),
            "Study A's touched triangles meet a basal or seating-altered corner-normal fan")
    require(np.array_equal(unseated[patch_fan], seated[patch_fan]),
            "Study A's touched triangles do not have identical original coordinates")
    return patch_fan, {
        "seatingAlteredVertices": int(seating_changes.sum()),
        "protectedVerticesIncludingBasalRows": int(roots.sum()),
        "incidentFaces": int(anchor_faces.sum()),
        "protectedFanVertices": int(protected_fan.sum()),
        "protectedFanFaces": int(protected_fan[faces].any(axis=1).sum()),
    }


def prove_patch(build, seated_organs, baseline, evaluated, moved, touched, patch_fan, evidence, *,
                fixed_surface=None):
    first, second = PAIR
    before, after = baseline[first], evaluated[first]
    geometry, measured_moved = contact.geometry_evidence(before.local, after.local, before.faces,
                                                         saved.WIDTH, saved.OFFSET_M)
    require(np.array_equal(measured_moved, moved) and np.array_equal(measured_moved[before.faces].any(axis=1), touched),
            "evaluated patch footprint differs from the saved donor")
    evidence["geometry"] = geometry
    if fixed_surface is None:
        fixed_surface = evaluated[second].surface()
    evidence["targetAfter"] = contact.contacts(after.surface(), fixed_surface)[0]
    evidence["nonTarget"] = contact.affected_contacts(before, after, evaluated, touched, target=PAIR)
    require(evidence["nonTarget"]["otherOrganPairsScreened"] == 65, "expected all 65 non-target seated organs")
    corners_outside_patch = ~patch_fan[before.faces.ravel()]
    require(np.array_equal(before.custom_normals[corners_outside_patch], after.custom_normals[corners_outside_patch]),
            "the edit changed decoded corner normals outside the Study A fan")
    wanted = build.to_blender_xyz(seated_organs[first]["buffers"]["normals"])
    unchanged, edited = saved.corner_normal_evidence(wanted, after.custom_normals.astype(np.float64),
                                                     before, after, moved)
    geometry.update(minUnchangedCornerNormalCosine=unchanged, minEditedFanCornerNormalCosine=edited,
                    newEvaluatedCornerNormalDisagreements=contact.orient_custom_normals(before, after))
    require(not contact.has_contact(evidence["targetAfter"]), "seated target contact remains after the donor patch")
    require(not evidence["nonTarget"]["nonTargetFaceContactConflicts"],
            "a touched face has a non-target or self-contact conflict before or after the donor patch")
    return after.custom_normals


def diagnose(bpy, build, read_attr, open_input, study_a, seated_input, seated_blend, receipt, *, staged=None):
    open_blend(bpy, study_a)
    donor_receipt = saved.verify(open_input)
    receipt["inputs"]["U1"]["verification"] = {
        "format": donor_receipt["format"], "status": donor_receipt["status"],
        "receiptSha256": hashlib.sha256(json.dumps(donor_receipt, sort_keys=True).encode("utf-8")).hexdigest(),
    }
    _, original_organs = build.read_study(open_input)
    original_organs = {organ["id"]: organ for organ in original_organs}
    donor_objects = {obj.get("lc_organ_id"): obj for obj in bpy.context.scene.objects}
    original, donor_frames = {}, {}
    for organ_id, _, world in pack_frames(original_organs):
        if organ_id not in PAIR:
            continue
        arrays = original_organs[organ_id]["buffers"]
        original[organ_id] = contact.MeshSample(build.to_blender_xyz(arrays["positions"]),
                                                arrays["triangles"].reshape(-1, 3), world)
        donor_frames[organ_id] = np.array(donor_objects[organ_id].matrix_world, dtype=np.float64)
    first, second = PAIR
    donor_local = read_attr(donor_objects[first].data.vertices, "co", np.float32, 3)
    u0 = original[first]
    original_contacts, crossings = contact.contacts(u0.surface(), original[second].surface())
    require(original_contacts == saved.BASELINE, "the original pack no longer reproduces Study A witnesses")
    moved, touched, donor_geometry = saved.verify_patch(u0.local, donor_local, u0.faces,
                                                        np.unique(np.concatenate(crossings)))
    vertex_ids = np.flatnonzero(moved)
    face_ids = np.flatnonzero(touched)
    coords = donor_local[vertex_ids]
    ids_le = vertex_ids.astype("<u4")
    delta = coords.astype("<f8") - u0.local[vertex_ids]
    receipt["patch"] = {
        "verifiedDonorGeometry": donor_geometry,
        "footprintSha256": array_sha256(ids_le, face_ids.astype("<u4")),
        "coordinateSha256": array_sha256(ids_le, coords.astype("<f4", copy=False)),
        "deltaSha256": array_sha256(ids_le, delta.astype("<f8", copy=False)),
    }

    header, seated_organs = build.read_study(seated_input)
    require(header["bloom"] == 1 and header["geometrySha256"] == SEATED_GEOMETRY_SHA,
            "expected the exact seated bloom-1 geometry")
    seated_organs = {organ["id"]: organ for organ in seated_organs}
    check_pack_correspondence(original_organs, seated_organs)
    open_blend(bpy, seated_blend)
    objects, baseline = capture_seated(bpy, build, read_attr, header, seated_organs)
    for organ_id in PAIR:
        target = baseline[organ_id]
        saved.check_regular_shell(target.local, target.faces)
        require(np.array_equal(original[organ_id].faces, target.faces)
                and np.array_equal(donor_frames[organ_id], target.matrix),
                f"{organ_id}: ordered shell or rigid frame differs from the verified original target")
    before, fixed = baseline[first], baseline[second]
    patch_fan, receipt["overlap"] = protect_overlap(u0.local, before.local, before.faces, touched)
    old_surface, fixed_surface = before.surface(), fixed.surface()
    receipt["targetBefore"] = contact.contacts(old_surface, fixed_surface)[0]
    left, right = saved.BASELINE["transverseCrossing"][1]
    for index, organ_id in zip((left, right), PAIR):
        old, seated = original[organ_id], baseline[organ_id]
        require(np.array_equal(old.local[old.faces[index]], seated.local[seated.faces[index]]),
                f"{organ_id}: the original crossing witness geometry changed during seating")
    require(audit.classify(old_surface, fixed_surface, np.array([left]), np.array([right]))[0]
            == audit.CROSSING, "the original crossing witness did not reproduce on seated geometry")
    receipt["reproducedOriginalCrossing"] = (left, right)

    candidate = before.local.copy()
    candidate[vertex_ids] = coords
    mesh = objects[first].data
    metadata = seated_metadata(bpy, objects) if staged is not None else None
    try:
        for index, coordinate in zip(vertex_ids, coords):
            mesh.vertices[int(index)].co = coordinate
        mesh.update()
        _, evaluated = capture_seated(bpy, build, read_attr, header, seated_organs, baseline, candidate)
        normals = prove_patch(build, seated_organs, baseline, evaluated, moved, touched, patch_fan, receipt,
                              fixed_surface=fixed_surface)
        del evaluated
        if staged is not None:
            try:
                build.save_new_blend(staged)
            except RuntimeError:
                raise ValueError("Blender could not stage the private candidate") from None
    finally:
        for index in vertex_ids:
            mesh.vertices[int(index)].co = before.local[index]
        mesh.update()
        bpy.context.view_layer.update()
        restored = objects[first].evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        require(np.array_equal(read_attr(mesh.vertices, "co", np.float32, 3), before.local)
                and np.array_equal(read_attr(restored.vertices, "co", np.float32, 3), before.local)
                and np.array_equal(read_attr(restored.corner_normals, "vector", np.float32, 3),
                                   before.custom_normals), "could not restore the original seated mesh in memory")
        receipt["inMemoryMeshRestored"] = True

    if staged is None:
        return None
    digest = file_sha256(staged)
    open_blend(bpy, staged)
    objects, reopened = capture_seated(bpy, build, read_attr, header, seated_organs, baseline, candidate, persisted=True)
    require(seated_metadata(bpy, objects) == metadata, "stored seated metadata or tissue parameters differ")
    proof = {}
    reopened_normals = prove_patch(build, seated_organs, baseline, reopened, moved, touched, patch_fan, proof)
    require(np.array_equal(reopened_normals, normals), "stored patch corner normals differ from the evaluated edit")
    proof.update(autoexecDisabled=True, seatedMetadataUnchanged=True)
    receipt["storedCandidate"] = proof
    return digest


def run(open_input, study_a, seated_input, seated_blend, receipt, *, output=None):
    import bpy
    if __package__:
        from . import build_rose_study as build
        from .verify_rose_study import read_attr
    else:
        import build_rose_study as build
        from verify_rose_study import read_attr

    require(bpy.app.background, "use a fresh headless Blender session")
    if output is not None:
        output = private_output(output, (open_input, seated_input))
    files = [
        ("U0 geometry", open_input / "geometry.bin", saved.OPEN_SHA),
        ("U0 manifest", open_input / "scene.json", saved.MANIFEST_SHA),
        ("U1 donor", study_a, DONOR_BLEND_SHA),
        ("S0 geometry", seated_input / "geometry.bin", SEATED_GEOMETRY_SHA),
        ("S0 manifest", seated_input / "scene.json", SEATED_MANIFEST_SHA),
        ("S0 scene", seated_blend, SEATED_BLEND_SHA),
    ]
    bind_files(files)
    receipt["inputs"] = {
        "U0": {"geometrySha256": saved.OPEN_SHA, "manifestSha256": saved.MANIFEST_SHA},
        "U1": {"blendSha256": DONOR_BLEND_SHA},
        "S0": {"geometrySha256": SEATED_GEOMETRY_SHA, "manifestSha256": SEATED_MANIFEST_SHA,
               "blendSha256": SEATED_BLEND_SHA},
    }
    staging = nullcontext() if output is None else tempfile.TemporaryDirectory(prefix=".lc-rose-seated-",
                                                                                dir=output.parent)
    with staging as directory:
        staged = Path(directory) / "seated-study-a.blend" if directory is not None else None
        try:
            digest = diagnose(bpy, build, read_attr, open_input, study_a, seated_input, seated_blend, receipt,
                              staged=staged)
        finally:
            bind_files(files)
            receipt["inputBytesUnchanged"] = True
        if staged is not None:
            require(file_sha256(staged) == digest, "staged candidate bytes changed after readback")
            publish_candidate(staged, output)
            receipt.update(savedChanges=True, output=str(output), outputSha256=digest)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ("--open-input", "--study-a", "--seated-input", "--seated-blend"):
        parser.add_argument(option, required=True, type=Path)
    parser.add_argument("--output", type=Path, help="optional fresh private .blend verified by reopening before publish")
    if argv is None:
        argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(argv)
    receipt = {"format": FORMAT, "bloom": 1, "seed": 1234, "targetPair": PAIR,
               "supportRadiusM": saved.RADIUS_M, "signedOffsetM": saved.OFFSET_M,
               "reviewRadiusM": audit.NEAR_M, "contactGuardM": audit.GUARD_M, "savedChanges": False,
               "scope": "In-memory static diagnosis on separate seated organs. Full target pair; only touched "
                        "faces against other organs and self. No crown union, independent exact predicates, "
                        "containment, global clearance, motion, export or approval."}
    try:
        run(args.open_input.resolve(), args.study_a.resolve(),
            args.seated_input.resolve(), args.seated_blend.resolve(), receipt, output=args.output)
    except (ValueError, OSError) as error:
        reason = str(error) if isinstance(error, ValueError) else (
            "could not read the pinned private inputs" if args.output is None
            else "could not access the pinned private inputs or stage and publish the private candidate")
        receipt.update(status="refused", reason=reason)
        print(json.dumps(receipt), flush=True)
        raise SystemExit(1) from None
    receipt["status"] = "passed"
    print(json.dumps(receipt), flush=True)


if __name__ == "__main__":
    main()
