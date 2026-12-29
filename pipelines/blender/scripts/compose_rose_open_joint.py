"""Compose or independently verify the one pinned, private, static Rose open study.

Run Blender --background --factory-startup --disable-autoexec --python-exit-code 1
--python this_script.py -- --seated S0.blend --study-a S1.blend --joined J0.blend
--seated-input PACK (--output NEW.blend | --verify EXISTING.blend).

The versioned JSON receipt has mode \"compose\" or \"verify\", status \"passed\" or
\"refused\", and a boolean savedChanges (true only after exclusive publication).
candidateSha256 identifies the reopened bytes, not necessarily a passing file;
outputSha256 exists only on publication. A refusal exits nonzero and retains
available measurements. No union, rig, simulation, render or export is run.
"""

import argparse
from dataclasses import dataclass
import json
from pathlib import Path
import sys
import tempfile

import bpy
import numpy as np

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import audit_rose_seated_contact_composition as seated
    import build_rose_study as build
    import compose_rose_open_joint_geometry as geometry
    import join_rose_crown as joint
    from verify_rose_study import read_attr
else:
    from . import audit_rose_seated_contact_composition as seated
    from . import build_rose_study as build
    from . import compose_rose_open_joint_geometry as geometry
    from . import join_rose_crown as joint
    from .verify_rose_study import read_attr

saved, contact, audit, require = seated.saved, seated.contact, seated.audit, seated.require
PAIR = seated.PAIR
PETAL, PEER = PAIR
STEM, COLLAR = joint.STEM_ID, joint.COLLAR_ID
STUDY_A_SHA = "ae50ffa4d7730d5c30dfdfc7c37702ad8d90b3e87e374bc8566863dfa265e5ee"
JOINED_SHA = "34b81873ea29ad59ec631c11125e40d722f5a8c1e96e4a362a73762c795691d7"
FOOTPRINT_SHA = "b1060fef214b56829e18296acdd5745d6c3661bfab354aadda906b04f91796be"
COORDINATE_SHA = "5662d14e6222b7335724abee4e78d80c42cacacdad8c44c3d73d3703495e37bf"
BLENDER_HASH = b"4b433dc91dcc"
ACTIVE = "LC Rose Study"
ARCHIVE = "Rose · Original stem source"
FORMAT = "lc-rose-open-joint-composition/1"
LIMITS = (
    "The six native prickles are kept separate; only the stem–crown component is welded.",
    "The basal gate samples both authored basal rows against the welded exterior. Radial inset is not the nearest-surface distance or whole-organ containment.",
    "The floating-point target check is full-pair; the other contact checks screen only the touched faces against the named active surfaces and self. This is not global clearance or an independent exact intersection certificate.",
    "Corner checks concern decoded normals and authored channels, not packed normal encoding, tangents or visual acceptance.",
    "Static local authoring only: no Boolean rerun, motion, web interchange, render or publication approval.",
)


def attr_digest(collection, field, dtype=np.int32, width=1):
    return seated.array_sha256(read_attr(collection, field, dtype, width))


def same_words(a, b):
    return np.array_equal(a.view(np.uint32), b.view(np.uint32))


@dataclass(slots=True)
class MeshState:
    sample: contact.MeshSample
    fields: dict


def capture_mesh(mesh, matrix):
    floats = lambda data, field, width: attr_digest(data, field, np.float32, width)
    mesh.calc_loop_triangles()
    faces = read_attr(mesh.loop_triangles, "vertices", np.int32, 3)
    points = read_attr(mesh.vertices, "co", np.float32, 3)
    corners = read_attr(mesh.corner_normals, "vector", np.float32, 3)
    uv, normal, pigment = joint.source_fields(mesh, pigment=build.PIGMENT in mesh.attributes)
    fields = {
        "edges": attr_digest(mesh.edges, "vertices", width=2),
        "loopVertices": attr_digest(mesh.loops, "vertex_index"),
        "loopEdges": attr_digest(mesh.loops, "edge_index"),
        "polygonLoopStart": attr_digest(mesh.polygons, "loop_start"),
        "polygonLoopTotal": attr_digest(mesh.polygons, "loop_total"),
        "tessellation": seated.array_sha256(faces),
        "smoothing": attr_digest(mesh.polygons, "use_smooth", np.bool_),
        "sharpEdges": attr_digest(mesh.edges, "use_edge_sharp", np.bool_),
        "materialIndex": attr_digest(mesh.polygons, "material_index"),
        "materials": tuple(mat.name for mat in mesh.materials),
        "uvLayers": (mesh.uv_layers.active_index, tuple(
            (layer.name, layer.active_render, layer.active_clone) for layer in mesh.uv_layers)),
        "uvWords": tuple(floats(layer, "vector", 2) for layer in uv),
        "authoredNormals": floats(normal, "vector", 3),
        "customNormals": bool(mesh.has_custom_normals),
        "pigment": None if pigment is None else floats(pigment, "color", 4),
        "activeColor": getattr(mesh.color_attributes.active_color, "name", None),
    }
    return MeshState(contact.MeshSample(points, faces, matrix, corners), fields)


@dataclass(slots=True)
class SceneState:
    meshes: dict
    owners: dict
    materials: tuple
    scene_metadata: tuple
    collections: dict

    def samples(self):
        return {key: mesh.sample for key, mesh in self.meshes.items() if key != ARCHIVE}


def matrix_words(matrix):
    return tuple(map(tuple, matrix))


def native_tissue_fields(material):
    """Authored surface settings outside the existing socket and graph validators."""
    fields = {}
    material_fields = (
        "surface_render_method", "displacement_method", "use_transparency_overlap",
        "use_backface_culling", "use_backface_culling_shadow", "use_backface_culling_lightprobe_volume",
        "use_transparent_shadow", "use_raytrace_refraction", "use_sss_translucency",
        "thickness_mode", "use_thickness_from_shadow",
    )
    fields.update((f"Material.{key}", getattr(material, key)) for key in material_fields)
    # Accessing material.cycles creates a stored ID property group on read.
    # Resolve the effective setting from its stored override or pinned RNA default.
    key = "use_bump_map_correction"
    default = material.bl_rna.properties["cycles"].fixed_type.properties[key].default
    cycles = material.get("cycles")
    fields[f"Cycles.{key}"] = default if cycles is None else cycles.get(key, default)
    shader_fields = {
        "ShaderNodeBsdfPrincipled": ("distribution", "subsurface_method"),
        "ShaderNodeMixRGB": ("use_alpha", "use_clamp"),
        "ShaderNodeUVMap": ("from_instancer",),
    }
    for node in material.node_tree.nodes:
        for key in shader_fields.get(node.bl_idname, ()):
            fields[f"{node.bl_idname}.{key}"] = getattr(node, key)
    return fields


def capture_scene(header, organs, *, joined):
    scene, view_layer = bpy.context.scene, bpy.context.view_layer
    expected_collections = {ACTIVE, joint.SOURCES} if joined else {ACTIVE}
    require(len(bpy.data.scenes) == len(scene.view_layers) == 1 and scene.world is None
            and not scene.animation_data and not bpy.data.actions and not bpy.data.libraries
            and not bpy.data.texts and not bpy.data.images and not scene.collection.objects
            and set(scene.collection.children.keys()) == set(bpy.data.collections.keys()) == expected_collections
            and scene.unit_settings.system == "METRIC" and scene.unit_settings.scale_length == 1
            and scene.unit_settings.length_unit == "METERS", "scene layout or static metre-scale scope differs")
    for field, prop in (("format", "source_format"), ("frame", "source_frame"), ("units", "units"),
                        ("geometrySha256", "geometry_sha256"), ("seed", "seed"), ("bloom", "bloom")):
        require(scene.get(f"lc_{prop}") == header[field], f"scene {prop} differs from the pinned seated pack")
    join_properties = {"lc_crown_joint": "Blender Exact UNION; seated collar and isolated stem axis only",
                       "lc_crown_joint_input_sha256": seated.SEATED_BLEND_SHA}
    require(all(scene.get(k) == (v if joined else None) for k, v in join_properties.items()),
            "stored join marker or seated lineage differs")
    count = len(organs) + int(joined)
    by_id = {obj.get("lc_organ_id"): obj for obj in scene.objects if "lc_organ_id" in obj}
    require(len(organs) == 67 and by_id.keys() == organs.keys()
            and count == len(scene.objects) == len(bpy.data.objects) == len(bpy.data.meshes),
            "expected 67 organ owners and only the existing stem archive in the joined scene")
    require(sum(organ["parent"] is not None for organ in organs.values()) == 66,
            "expected 66 botanical parent links")
    archive = scene.objects.get(ARCHIVE) if joined else None
    if joined:
        require(archive is not None and "lc_organ_id" not in archive
                and archive.get("lc_source_organ_id") == STEM and archive.get("lc_source_role") == "stem"
                and archive.parent is None and by_id[STEM].get("lc_crown_joint_collar_id") == COLLAR,
                "expected the passive stem archive and original collar reference")
    objects = {**by_id, ARCHIVE: archive} if joined else by_id
    scene_meta, _, metadata, materials = seated.seated_metadata(bpy, objects)
    collection_state = {}
    for name in expected_collections:
        collection = scene.collection.children[name]
        layer = view_layer.layer_collection.children[name]
        hidden = name == joint.SOURCES
        require(not collection.children and collection.hide_render == collection.hide_viewport == hidden
                and not layer.exclude and not layer.hide_viewport, f"{name}: collection visibility differs")
        collection_state[name] = (tuple(sorted(collection.objects.keys())), dict(collection.items()),
                                  collection.hide_render, collection.hide_viewport, collection.hide_select)
    view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    meshes, owners, seen_roles = {}, {}, set()
    for key, obj in objects.items():
        organ = organs[STEM if key == ARCHIVE else key]
        role = organ["role"]
        hidden = joined and key in (COLLAR, ARCHIVE)
        require(obj.type == "MESH" and obj.mode == "OBJECT" and obj.parent_type == "OBJECT"
                and obj.parent == by_id.get(organ["parent"]) and not obj.animation_data
                and not obj.constraints and not obj.modifiers and obj.library is None,
                f"{key}: parent or static owner state differs")
        require((key == ARCHIVE or obj.get("lc_role") == role) and obj.get("lc_lineage") == organ["lineage"],
                f"{key}: organ role or seated lineage differs")
        require(tuple(c.name for c in obj.users_collection) == ((joint.SOURCES if hidden else ACTIVE),)
                and not obj.hide_viewport and not obj.hide_render and not obj.hide_get()
                and obj.visible_get() != hidden, f"{key}: active/archived visibility differs")
        mesh = obj.data
        require(mesh.users == 1 and mesh.library is None and mesh.shape_keys is None
                and not mesh.animation_data and mesh.has_custom_normals, f"{key}: mesh editing scope differs")
        donors = (organ, organs[COLLAR]) if joined and key == STEM else (organ,)
        require(tuple(slot.material.name if slot.material else None for slot in obj.material_slots)
                == tuple(f"LC Rose · {donor['role']}" for donor in donors)
                and all(slot.link == "DATA" for slot in obj.material_slots), f"{key}: material slots differ")
        for material, donor in zip(mesh.materials, donors, strict=True):
            r = donor["role"]
            if r not in seen_roles:
                saved.material_fields(material, r, header["materials"][r], "pigment" in donor["buffers"], build)
                seen_roles.add(r)
        matrix = np.asarray(obj.matrix_world, dtype=np.float64)
        state = capture_mesh(mesh, matrix)
        if not hidden:
            evaluated = obj.evaluated_get(depsgraph)
            data = evaluated.data
            require(np.array_equal(matrix, np.asarray(evaluated.matrix_world, dtype=np.float64))
                    and same_words(state.sample.local, read_attr(data.vertices, "co", np.float32, 3))
                    and same_words(state.sample.custom_normals, read_attr(data.corner_normals, "vector", np.float32, 3)),
                    f"{key}: edit/evaluated positions, matrix or corner normals differ")
        owners[key] = (metadata[key], matrix_words(obj.matrix_parent_inverse), matrix_words(matrix),
                       obj.hide_select, obj.active_material_index,
                       obj.visible_camera, obj.visible_diffuse, obj.visible_glossy, obj.visible_transmission,
                       obj.visible_volume_scatter, obj.visible_shadow)
        meshes[key] = state
    require(seen_roles == set(build.ROLE_COUNTS) and len(seen_roles) == len(bpy.data.materials),
            "unexpected tissue material datablocks")
    native = {mat.name: native_tissue_fields(mat) for mat in bpy.data.materials}
    return objects, SceneState(meshes, owners, (materials, native), scene_meta, collection_state)


def compare_materials(expected, actual):
    metadata, native = expected
    observed_metadata, observed_native = actual
    require(metadata == observed_metadata, "tissue metadata or socket inputs differ")
    for name, fields in native.items():
        for key, value in fields.items():
            observed = observed_native[name].get(key)
            require(observed == value, f"{name}: native tissue {key} differs ({observed!r} != {value!r})")


def compare_mesh(label, expected, actual, *, positions=True, corners=True):
    for field, value in expected.fields.items():
        require(actual.fields[field] == value, f"{label}: {field} differs")
    if positions:
        require(same_words(expected.sample.local, actual.sample.local), f"{label}: Float32 position words differ")
    if corners:
        require(same_words(expected.sample.custom_normals, actual.sample.custom_normals),
                f"{label}: decoded corner-normal words differ")


def compare_scene(expected, actual, *, patch=False):
    require(expected.scene_metadata == actual.scene_metadata and expected.collections == actual.collections,
            "scene or collection metadata differs")
    compare_materials(expected.materials, actual.materials)
    for key, owner in expected.owners.items():
        require(owner == actual.owners[key], f"{key}: owner metadata, attributes or transforms differ")
        changed = patch and key == PETAL
        compare_mesh(key, expected.meshes[key], actual.meshes[key], positions=not changed, corners=not changed)


def prove_join_lineage(base, joined):
    compare_materials(base.materials, joined.materials)
    for key, owner in base.owners.items():
        if key == STEM:
            other = joined.owners[key]
            require(owner[1:] == other[1:] and owner[0][0][0] == other[0][0][0]
                    and {**owner[0][0][1], "lc_crown_joint_collar_id": COLLAR} == other[0][0][1],
                    "J0 active stem transform or owner fields differ from S0")
        else:
            require(owner == joined.owners[key], f"{key}: J0 owner or transform differs from S0")
            compare_mesh(key, base.meshes[key], joined.meshes[key])
    compare_mesh(ARCHIVE, base.meshes[STEM], joined.meshes[ARCHIVE])
    src_owner, archived_owner = base.owners[STEM], joined.owners[ARCHIVE]
    src_metadata, archived_metadata = src_owner[0], archived_owner[0]
    props = {k: v for k, v in src_metadata[0][1].items() if k not in ("lc_organ_id", "lc_role")}
    props.update(lc_source_organ_id=STEM, lc_source_role="stem")
    require(src_owner[1:] == archived_owner[1:] and src_metadata[1:] == archived_metadata[1:]
            and archived_metadata[0] == (ARCHIVE, props), "original stem archive changed beyond its archival label")


def prove_patch(before, donor, receipt):
    s0, s1 = before.meshes[PETAL].sample, donor.meshes[PETAL].sample
    saved.check_regular_shell(s0.local, s0.faces)
    static, crossings = contact.contacts(s0.surface(), before.meshes[PEER].sample.surface())
    receipt["targetBefore"] = static
    require(static == saved.BASELINE, "S0 does not reproduce the pinned target baseline")
    moved, touched, metrics = saved.verify_patch(s0.local, s1.local, s0.faces, np.unique(np.concatenate(crossings)))
    ids, faces = np.flatnonzero(moved), np.flatnonzero(touched)
    indices, words = ids.astype("<u4"), s1.local[ids].astype("<f4", copy=False)
    footprint = seated.array_sha256(indices, faces.astype("<u4"))
    coordinates = seated.array_sha256(indices, words)
    receipt["patch"] = {**metrics, "footprintSha256": footprint, "coordinateSha256": coordinates,
                        "coordinateEncoding": "Float32", "movementLimitM": saved.OFFSET_M}
    require(footprint == FOOTPRINT_SHA and coordinates == COORDINATE_SHA
            and metrics["maxMovementM"] <= saved.OFFSET_M and metrics["maxPairedSkinVectorErrorM"] == 0
            and same_words(s0.local[~moved], s1.local[~moved]),
            "S1 is not exactly the pinned patch words, strict movement cap and unchanged paired vector")
    fan = seated.fan_vertices(s0.faces, touched, len(s0.local))
    basal_ids = np.r_[0:saved.WIDTH, saved.STATIONS:saved.STATIONS + saved.WIDTH]
    basal_faces = np.isin(s0.faces, basal_ids).any(axis=1)
    protected_fan = seated.fan_vertices(s0.faces, basal_faces, len(s0.local))
    require(not np.any(protected_fan & fan) and same_words(s0.local[basal_ids], s1.local[basal_ids])
            and same_words(s0.custom_normals[~fan[s0.faces.ravel()]], s1.custom_normals[~fan[s0.faces.ravel()]]),
            "S1 changes basal words, overlaps their corner fan, or changes nonpatch decoded corner words")
    contact.orient_custom_normals(s0, s1)
    receipt["patch"].update(basalWordsUnchanged=True, basalCornerFanDisjoint=True,
                            nonpatchDecodedCornerWordsUnchanged=True)
    return ids, touched


def prove_candidate(path, header, organs, donor, joined, weld, touched, receipt):
    file_sha = seated.file_sha256(path)
    seated.open_blend(bpy, path)
    receipt.update(reopenedAutoexecDisabled=True, candidateSha256=file_sha)
    objects, candidate = capture_scene(header, organs, joined=True)
    compare_scene(joined, candidate, patch=True)
    compare_mesh(PETAL, donor.meshes[PETAL], candidate.meshes[PETAL])
    joined_result, points, triangles = geometry.joined_geometry(objects[STEM], objects[ARCHIVE])
    receipt["weldedTopology"] = joined_result
    require(joined_result == weld, "welded component or prickle topology differs from J0")
    samples = candidate.samples()
    origin = samples[COLLAR].matrix[:3, 3]
    basal = geometry.basal_inset(organs, samples, origin, points, triangles)
    receipt["basalSeating"] = basal
    before, after = joined.meshes[PETAL].sample, samples[PETAL]
    target = contact.contacts(after.surface(), samples[PEER].surface())[0]
    receipt["targetAfter"] = target
    screen = contact.affected_contacts(before, after, {k: v for k, v in samples.items() if k != COLLAR}, touched)
    receipt["touchedFaceScreen"] = {**screen, "hiddenCollarAndArchiveExcluded": True,
                                    "activeStemSurfaceIncluded": STEM,
                                    "includesWeldedExteriorAndSixPrickles": True}
    failures = []
    if basal["basalPoints"] != geometry.BASAL_COUNT or basal["firstFailure"] is not None:
        failures.append("basal seating failed (see basalSeating for measured exceptions)")
    if contact.has_contact(target):
        failures.append("target pair has residual contact (see targetAfter)")
    if screen["otherOrganPairsScreened"] != 64 or screen["nonTargetFaceContactConflicts"]:
        failures.append("active touched-face contact failed (see touchedFaceScreen)")
    require(not failures, "; ".join(failures))
    require(seated.file_sha256(path) == file_sha, "candidate bytes changed during disk verification")
    receipt.update(candidateBytesUnchanged=True, organOwners=67, parentLinks=66,
                   nonpatchOwnerMeshFieldsUnchanged=66, archiveAndHiddenCollarUnchanged=True,
                   nativeMaterialSettingsMatchJ0=True, patchPositionWordsAndDecodedCornersMatchS1=True)
    return file_sha


def stage_candidate(objects, joined, donor, ids, path, receipt):
    mesh = objects[PETAL].data
    before, after = joined.meshes[PETAL].sample, donor.meshes[PETAL].sample
    try:
        for index in ids:
            mesh.vertices[int(index)].co = after.local[index]
        mesh.update()
        require(same_words(read_attr(mesh.vertices, "co", np.float32, 3), after.local),
                "64-vertex write did not exactly reproduce S1 position words")
        result = bpy.ops.wm.save_as_mainfile(filepath=str(path), check_existing=False, relative_remap=False, copy=True)
        require(result == {"FINISHED"}, "Blender could not stage the private candidate")
    finally:
        for index in ids:
            mesh.vertices[int(index)].co = before.local[index]
        mesh.update()
        bpy.context.view_layer.update()
        restored = capture_mesh(mesh, before.matrix)
        compare_mesh("restored J0 target", joined.meshes[PETAL], restored)
        receipt["joinedTargetRestoredInMemory"] = True


def run(args, receipt):
    require(bpy.app.background and bpy.app.version == (4, 5, 18) and bpy.app.build_hash == BLENDER_HASH
            and not bpy.context.preferences.filepaths.use_scripts_auto_execute,
            "use headless Blender 4.5.18 LTS (4b433dc91dcc) with --disable-autoexec")
    pack = args.seated_input.resolve()
    s0, s1, j0 = (path.resolve() for path in (args.seated, args.study_a, args.joined))
    output = seated.private_output(args.output, (pack,)) if args.output else None
    verify = args.verify.resolve() if args.verify else None
    files = [("S0", s0, seated.SEATED_BLEND_SHA), ("S1", s1, STUDY_A_SHA), ("J0", j0, JOINED_SHA),
             ("seated geometry", pack / "geometry.bin", seated.SEATED_GEOMETRY_SHA),
             ("seated manifest", pack / "scene.json", seated.SEATED_MANIFEST_SHA)]
    seated.bind_files(files)
    receipt["inputs"] = {"S0": seated.SEATED_BLEND_SHA, "S1": STUDY_A_SHA, "J0": JOINED_SHA,
                         "seatedGeometry": seated.SEATED_GEOMETRY_SHA, "seatedManifest": seated.SEATED_MANIFEST_SHA}
    receipt["stage"] = "seated baseline reference"
    try:
        header, records = build.read_study(pack)
        organs = {organ["id"]: organ for organ in records}
        require(header["seed"] == 1234 and header["bloom"] == 1, "expected the seated open study")
        seated.open_blend(bpy, s0)
        seated.capture_seated(bpy, build, read_attr, header, organs, persisted=True)
        _, base = capture_scene(header, organs, joined=False)
        receipt["stage"] = "Study A patch reference"
        seated.open_blend(bpy, s1)
        _, donor = capture_scene(header, organs, joined=False)
        compare_scene(base, donor, patch=True)
        ids, touched = prove_patch(base, donor, receipt)
        receipt["stage"] = "original welded reference"
        seated.open_blend(bpy, j0)
        objects, joined = capture_scene(header, organs, joined=True)
        prove_join_lineage(base, joined)
        weld = geometry.joined_geometry(objects[STEM], objects[ARCHIVE])[0]
    finally:
        seated.bind_files(files)
        receipt["inputBytesUnchanged"] = True

    def verify_and_restore(path):
        receipt["stage"] = "independent disk readback"
        try:
            return prove_candidate(path, header, organs, donor, joined, weld, touched, receipt)
        finally:
            seated.open_blend(bpy, s1)
            _, restored = capture_scene(header, organs, joined=False)
            compare_scene(donor, restored)
            receipt["canonicalS1ReopenedAndUnchanged"] = True
            receipt["inputBytesUnchanged"] = False
            seated.bind_files(files)
            receipt["inputBytesUnchanged"] = True

    if output is None:
        verify_and_restore(verify)
        return
    with tempfile.TemporaryDirectory(prefix=".lc-rose-open-joint-", dir=output.parent) as staging:
        staged = Path(staging) / "candidate.blend"
        receipt["stage"] = "exclusive private staging"
        stage_candidate(objects, joined, donor, ids, staged, receipt)
        digest = verify_and_restore(staged)
        receipt["stage"] = "exclusive publish"
        require(seated.file_sha256(staged) == digest, "staged bytes changed after readback")
        seated.publish_candidate(staged, output)
        receipt.update(savedChanges=True, outputSha256=digest)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ("--seated", "--study-a", "--joined", "--seated-input"):
        parser.add_argument(option, required=True, type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--output", type=Path, help="new private sidecar; never overwrites")
    mode.add_argument("--verify", type=Path, help="check an existing sidecar without saving")
    if argv is None:
        argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(argv)
    receipt = {"format": FORMAT, "mode": "compose" if args.output else "verify", "status": "refused",
               "scope": "private static authored Rose open joint plus exact Study A patch",
               "stage": "toolchain and paths", "savedChanges": False, "inputBytesUnchanged": False,
               "canonicalS1ReopenedAndUnchanged": False,
               "bloom": 1, "seed": 1234, "targetPair": PAIR, "reviewRadiusM": audit.NEAR_M,
               "contactGuardM": audit.GUARD_M, "limits": LIMITS}
    try:
        run(args, receipt)
    except (ValueError, OSError, RuntimeError, OverflowError, TypeError, KeyError, AttributeError) as error:
        receipt["error"] = str(error)
        print(json.dumps(receipt, allow_nan=False), flush=True)
        return 1
    receipt.update(status="passed", stage="complete")
    print(json.dumps(receipt, allow_nan=False), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
