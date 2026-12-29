"""Export a private static GLB and independent Blender witness for one pinned welded Rose."""

import argparse
from collections import Counter
from contextlib import ExitStack
import json
import os
from pathlib import Path
import sys
import tempfile

import bpy
import io_scene_gltf2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_rose_study import FORMAT as STUDY_FORMAT, PARENT_ROLE, ROLE_COUNTS, SOURCE_FRAME, require
from export_rose_study import digest, linked, material_surface, portable_material, ramp
from join_rose_crown import COLLAR_ID, PIGMENT, SOURCES, STEM_ID, UV_NAMES
from verify_rose_study import read_attr


FORMAT = "lc-rose-joined-glb-source/1"
PROFILE = "lc-rose-joined-static-opaque/1"
INPUT_SHA = "2e3eaebbda66fbe617807905efabff84500f2e214dda00cc93a8548420dcf703"
SEATED_GEOMETRY_SHA = "ba5d56d0a7fb2927e5c09c7a2950521fa65248d5bb0bd4b440e5c1495bfbce84"
BLENDER_HASH = "4b433dc91dcc"
GLTF_ADDON_VERSION = "4.5.51"
ACTIVE = "LC Rose Study"
ARCHIVED_STEM = "Rose · Original stem source"
COLOR_LAYER = "LC Welded Rose Portable Color"
WELDED_VERTICES, WELDED_POLYGONS, WELDED_TRIANGLES = 6344, 12495, 12660
LAYOUT = {
    "primitiveMode": 4,
    "attributes": ["POSITION", "NORMAL", "TEXCOORD_0", "TEXCOORD_1", "COLOR_0"],
    "uvLayers": UV_NAMES,
    "uvPolicy": "Stock Blender glTF exporter maps UV to (u, 1-v); no post-export edits.",
    "normalPolicy": "Decoded Blender corner normals, rounded to four decimal places and normalized by stock export.",
    "tangentPolicy": "omitted",
    "sharedAccessors": False,
}
MATERIAL_POLICY = (
    "Opaque, single-sided core metallic-roughness PBR; keeps native roughness and uses linear COLOR_0 "
    "from native point pigment or the authored base/tip ramp evaluated at clamped botanical V per corner. "
    "The original Principled/Translucent mix weight is recorded but not transferred. No textures, "
    "translucency, normal mapping, Cycles parity, or appearance approval."
)
# A proper rotation, not a reflection. The same conversion applies to world and local matrices.
TO_Y_UP = np.array(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def private_destination(path, suffix):
    require(path.suffix.lower() == suffix and (os.name != "nt" or (":" not in path.name and not path.is_reserved())),
            f"expected a new {suffix} destination")
    directory = path.parent.resolve(strict=True)
    require(directory.is_dir() and not any(os.path.lexists(p / ".git") for p in (directory, *directory.parents)),
            "outputs must be in existing private directories outside Git checkouts")
    output = directory / path.name
    require(not os.path.lexists(output), f"refusing to overwrite {output}")
    return output


def check_runtime(flags):
    require(bpy.app.background and bpy.app.version == (4, 5, 18)
            and bpy.app.build_hash == BLENDER_HASH.encode() and io_scene_gltf2.get_version_string() == GLTF_ADDON_VERSION,
            "requires headless Blender 4.5.18 LTS (4b433dc91dcc) with bundled glTF 4.5.51")
    require({"--factory-startup", "--disable-autoexec", "--offline-mode"}.issubset(flags)
            and not bpy.app.online_access and not bpy.context.preferences.filepaths.use_scripts_auto_execute
            and not bpy.data.filepath,
            "start without an open file, with --factory-startup --disable-autoexec --offline-mode")


def parent_id(obj):
    return obj.parent["lc_organ_id"] if obj.parent is not None else None


def collect_source(scene):
    units = scene.unit_settings
    require(len(bpy.data.scenes) == len(scene.view_layers) == 1 and scene.world is None
            and units.system == "METRIC" and units.scale_length == 1 and units.length_unit == "METERS"
            and not (bpy.data.actions or bpy.data.libraries or bpy.data.images or bpy.data.texts)
            and scene.get("lc_source_format") == STUDY_FORMAT and scene.get("lc_source_frame") == SOURCE_FRAME
            and scene.get("lc_units") == "m" and scene.get("lc_geometry_sha256") == SEATED_GEOMETRY_SHA
            and scene.get("lc_seed") == 1234 and scene.get("lc_bloom") == 1
            and scene.get("lc_crown_joint") == "Blender Exact UNION; seated collar and isolated stem axis only",
            "expected the original self-contained, static metre-scale welded study")
    require(set(scene.collection.children.keys()) == {ACTIVE, SOURCES} and not scene.collection.objects,
            "expected just the active study and hidden native source collections")
    active, archive = (scene.collection.children[name] for name in (ACTIVE, SOURCES))
    require(not (active.hide_viewport or active.hide_render or active.children or archive.children)
            and archive.hide_viewport and archive.hide_render, "native archive must be hidden")
    objects = {obj["lc_organ_id"]: obj for obj in scene.objects if "lc_organ_id" in obj}
    require(Counter(obj["lc_role"] for obj in objects.values()) == ROLE_COUNTS
            and len(scene.objects) == len(objects) + 1, "expected 67 authored owners and one passive stem archive")
    stem, collar, archived_stem = objects[STEM_ID], objects[COLLAR_ID], archive.objects.get(ARCHIVED_STEM)
    require(archived_stem is not None and archived_stem.get("lc_source_organ_id") == STEM_ID
            and archived_stem.get("lc_source_role") == "stem" and archived_stem.parent is None
            and set(archive.objects) == {collar, archived_stem}
            and set(active.objects) == set(objects.values()) - {collar}
            and stem.get("lc_crown_joint_collar_id") == COLLAR_ID and collar.parent == stem,
            "expected both archive surfaces and the authored stem–collar link")
    for obj in objects.values():
        ident, role = obj["lc_organ_id"], obj["lc_role"]
        require(obj.parent == objects.get(parent_id(obj))
                and (obj.parent["lc_role"] if obj.parent else None) == PARENT_ROLE[role]
                and obj.type == "MESH" and obj.data.users == 1 and not obj.modifiers and not obj.constraints
                and not (obj.animation_data or obj.data.shape_keys) and obj.data.has_custom_normals
                and len(obj.material_slots) == (2 if ident == STEM_ID else 1)
                and all(slot.link == "DATA" and slot.material for slot in obj.material_slots),
                f"{ident}: expected an authored static parent link and native material slots")
    require(set(stem.data.materials) == {archived_stem.data.materials[0], collar.data.materials[0]}
            and len(stem.data.vertices) == WELDED_VERTICES and len(stem.data.polygons) == WELDED_POLYGONS,
            "active stem has lost the pinned welded geometry or either donor material")
    return objects, active, archived_stem


def converted_matrix(matrix):
    value = np.asarray(matrix, dtype=np.float64)
    require(np.array_equal(value[:3, :3], np.eye(3)), "expected an authored translation-only frame")
    return TO_Y_UP @ value @ TO_Y_UP.T


def node_receipt(obj):
    return {
        "id": obj["lc_organ_id"], "parentId": parent_id(obj), "name": obj.name,
        "role": obj["lc_role"], "lineage": obj["lc_lineage"],
        "localMatrix": converted_matrix(obj.matrix_local).ravel().tolist(),
        "worldMatrix": converted_matrix(obj.matrix_world).ravel().tolist(), "mesh": None,
    }


def stage_carrier(objects, active):
    # Replace only the hidden collar's representation. It stays archived and
    # unselected; every staged child still points to the same authored parent ID.
    collar = objects[COLLAR_ID]
    original_name = collar.name
    collar.name = "LC hidden original collar surface"
    carrier = bpy.data.objects.new(original_name, None)
    active.objects.link(carrier)
    for key in ("lc_organ_id", "lc_role", "lc_lineage"):
        carrier[key] = collar[key]
    carrier.parent = collar.parent
    carrier.matrix_parent_inverse = collar.matrix_parent_inverse
    carrier.matrix_basis = collar.matrix_basis
    for child in tuple(collar.children):
        child.parent = carrier
    objects[COLLAR_ID] = carrier


def material_mapping(source):
    mix = material_surface(source, "MIX_SHADER")
    surface = linked(mix.inputs[1], "BSDF_PRINCIPLED")
    backlight = linked(mix.inputs[2], "BSDF_TRANSLUCENT")
    color = surface.inputs["Base Color"].links[0].from_node
    require(color == linked(backlight.inputs["Color"], color.type), f"{source.name}: native color must drive both lobes")
    roughness = surface.inputs["Roughness"].default_value
    mix_weight = mix.inputs[0].default_value
    require(0 <= roughness <= 1 and 0 <= mix_weight <= 1
            and not surface.inputs["Roughness"].is_linked and not mix.inputs[0].is_linked,
            f"{source.name}: expected authored scalar roughness and translucency mix")
    if color.type == "VERTEX_COLOR":
        require(color.layer_name == PIGMENT, f"{source.name}: expected the native point pigment layer")
        palette = None
    else:
        require(color.type == "MIX_RGB" and color.blend_type == "MIX",
                f"{source.name}: expected the native botanical palette ramp")
        split = linked(color.inputs[0], "SEPXYZ")
        require(linked(split.inputs["Vector"], "UVMAP").uv_map == UV_NAMES[1]
                and color.inputs[0].links[0].from_socket.name == "Y"
                and not (color.inputs[1].is_linked or color.inputs[2].is_linked),
                f"{source.name}: expected the palette ramp along native botanical V")
        palette = tuple(tuple(color.inputs[index].default_value[:3]) for index in (1, 2))
    label = source.name.removeprefix("LC Rose · ")
    portable = portable_material(label, COLOR_LAYER, roughness)
    result = {
        "sourceMaterial": source.name,
        "colorSource": "authored-point-pigment" if palette is None else "authored-botanical-v-ramp",
        "baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0, "roughnessFactor": roughness,
        "alphaMode": "OPAQUE", "doubleSided": False, "sourceTranslucencyMix": mix_weight,
    }
    if palette is not None:
        result["sourceBaseLinear"], result["sourceTipLinear"] = palette
    return portable, result, palette


def stage_color(mesh, slot_maps, botanical, vertex_indices):
    rgba = np.empty((len(mesh.loops), 4), dtype=np.float32)
    rgba[:, 3] = 1
    # The bundled exporter uses a single COLOR_0 binding per mesh. A shared
    # corner layer preserves the different stem and crown palettes at their seam.
    if len(slot_maps) > 1:
        faces = read_attr(mesh.polygons, "material_index", np.int32, 1).ravel()
        sizes = read_attr(mesh.polygons, "loop_total", np.int32, 1).ravel()
        corner_slots = np.repeat(faces, sizes)
        require(set(np.unique(corner_slots)) == set(range(len(slot_maps))), f"{mesh.name}: unused or invalid material slot")
    for slot, (_, _, palette) in enumerate(slot_maps):
        corners = slice(None) if len(slot_maps) == 1 else corner_slots == slot
        if palette is None:
            pigment = mesh.color_attributes.get(PIGMENT)
            require(pigment and pigment.domain == "POINT" and pigment.data_type == "FLOAT_COLOR",
                    f"{mesh.name}: missing native linear point pigment")
            colors = read_attr(pigment.data, "color", np.float32, 4)[vertex_indices[corners]]
            require(np.all(colors[:, 3] == 1), f"{mesh.name}: expected opaque native pigment in this slot")
            rgba[corners, :3] = colors[:, :3]
        else:
            rgba[corners, :3] = ramp(np.clip(botanical[corners, 1], 0, 1), *palette)
    require(np.isfinite(rgba).all() and rgba.min() >= 0 and rgba.max() <= 1,
            f"{mesh.name}: invalid portable linear colors")
    color = mesh.color_attributes.new(name=COLOR_LAYER, type="FLOAT_COLOR", domain="CORNER")
    require(color.name == COLOR_LAYER, f"{mesh.name}: unexpected existing portable color layer")
    color.data.foreach_set("color", rgba.ravel())
    return rgba[:, :3]


def xyz_to_y_up(values):
    swizzled = values[:, [0, 2, 1]]
    swizzled[:, 2] *= -1
    return swizzled


def extrema(rows, translation=0):
    return {"min": (rows.min(axis=0) + translation).tolist(), "max": (rows.max(axis=0) + translation).tolist()}


def union_bounds(bounds):
    return {"min": np.min([row["min"] for row in bounds], axis=0).tolist(),
            "max": np.max([row["max"] for row in bounds], axis=0).tolist()}


def signs(values, tolerance):
    positive = int(np.count_nonzero(values > tolerance))
    negative = int(np.count_nonzero(values < -tolerance))
    return {"positive": positive, "negative": negative, "zero": len(values) - positive - negative}


def primitive_receipt(ordinal, slot, material, points, normals, uv, color, origin):
    a, b, c = points.transpose(1, 0, 2)
    face = np.cross(b - a, c - a)
    winding = signs(np.einsum("ij,ij->i", face, normals.sum(axis=1)), 1e-16)
    winding["signedVolumeM3"] = float(np.einsum("ij,ij->", a, np.cross(b, c)) / 6)
    winding["uvOrientation"] = []
    for layer in uv:
        a, b, c = layer.transpose(1, 0, 2)
        ab, ac = b - a, c - a
        winding["uvOrientation"].append(signs(ab[:, 0] * ac[:, 1] - ab[:, 1] * ac[:, 0], 1e-12))
    lengths = np.linalg.norm(normals, axis=2)
    return {
        "primitiveIndex": ordinal, "slot": slot, "material": material.name, "triangles": len(points),
        "boundsM": extrema(points.reshape(-1, 3)), "worldBoundsM": extrema(points.reshape(-1, 3), origin),
        "winding": winding, "uvBounds": [extrema(layer.reshape(-1, 2)) for layer in uv],
        "normalLengthRange": [float(lengths.min()), float(lengths.max())],
        "colorBounds": extrema(color.reshape(-1, 3)),
    }


def stage_mesh(obj, origin, material_maps):
    mesh = obj.data
    require(tuple(mesh.uv_layers.keys()) == UV_NAMES and mesh.uv_layers.active_index == 0
            and mesh.uv_layers[0].active_render, f"{obj.name}: expected chart then botanical UV layers")
    uv = [read_attr(layer.uv, "vector", np.float32, 2) for layer in mesh.uv_layers]
    vertex_indices = read_attr(mesh.loops, "vertex_index", np.int32, 1).ravel()
    slot_maps = []
    for source in mesh.materials:
        if source.name not in material_maps:
            material_maps[source.name] = material_mapping(source)
        slot_maps.append(material_maps[source.name])
    color = stage_color(mesh, slot_maps, uv[1], vertex_indices)
    for slot, (material, _, _) in enumerate(slot_maps):
        mesh.materials[slot] = material

    # Read Blender tessellation and decoded corner data, never exported bytes.
    mesh.calc_loop_triangles()
    triangles = mesh.loop_triangles
    if obj["lc_organ_id"] == STEM_ID:
        require(len(triangles) == WELDED_TRIANGLES, "welded stem tessellation changed")
    loops = read_attr(triangles, "loops", np.int32, 3)
    slots = read_attr(triangles, "material_index", np.int32, 1).ravel()
    require(set(np.unique(slots)) == set(range(len(slot_maps))), f"{obj.name}: tessellation did not preserve material regions")
    points = xyz_to_y_up(read_attr(mesh.vertices, "co", np.float32, 3)).astype(np.float64)
    normals = read_attr(mesh.corner_normals, "vector", np.float32, 3)
    require(np.isfinite(points).all() and np.isfinite(normals).all()
            and all(np.isfinite(layer).all() for layer in uv), f"{obj.name}: nonfinite source geometry")
    # Stock normals are rounded in Blender space before normalization and swizzle.
    np.round(normals, 4, out=normals)
    magnitude = np.linalg.norm(normals, axis=1, keepdims=True)
    require(np.all(magnitude > 0), f"{obj.name}: missing source corner normals")
    normals /= magnitude
    normals = xyz_to_y_up(normals).astype(np.float64)
    for layer in uv:
        layer[:, 1] = 1 - layer[:, 1]
    uv = [layer.astype(np.float64) for layer in uv]
    primitives = []
    # Stock 4.5.51 buckets triangles by ascending used material slot. Since all
    # slots are populated, slot and primitiveIndex coincide here independently.
    for slot, (material, _, _) in enumerate(slot_maps):
        corners = loops if len(slot_maps) == 1 else loops[slots == slot]
        primitives.append(primitive_receipt(slot, slot, material, points[vertex_indices[corners]],
                                           normals[corners], [layer[corners] for layer in uv], color[corners], origin))
    return {"boundsM": union_bounds([row["boundsM"] for row in primitives]),
            "worldBoundsM": union_bounds([row["worldBoundsM"] for row in primitives]), "primitives": primitives}


def stage_source(source):
    require(bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False) == {"FINISHED"}
            and source.samefile(bpy.data.filepath), "could not open the pinned input with auto-execution disabled")
    scene, view_layer = bpy.context.scene, bpy.context.view_layer
    view_layer.update()
    objects, active, archived_stem = collect_source(scene)
    nodes = {ident: node_receipt(objects[ident]) for ident in sorted(objects)}
    excluded = [{"name": archived_stem.name, "ownerId": STEM_ID, "surface": "original-stem"},
                {"name": nodes[COLLAR_ID]["name"], "ownerId": COLLAR_ID, "surface": "original-collar"}]
    stage_carrier(objects, active)
    view_layer.update()
    material_maps = {}
    for ident, node in nodes.items():
        obj = objects[ident]
        require(node_receipt(obj) == node and (obj.type == "EMPTY") == (ident == COLLAR_ID),
                f"{ident}: staging changed the authored parent link, transform, or identity")
        if obj.type == "MESH":
            origin = np.asarray(node["worldMatrix"], dtype=np.float64).reshape(4, 4)[:3, 3]
            node["mesh"] = stage_mesh(obj, origin, material_maps)
    for obj in view_layer.objects:
        obj.select_set(False)
    for obj in objects.values():
        obj.select_set(True)
    require(set(bpy.context.selected_objects) == set(objects.values()), "cannot isolate the exact staged export owners")
    view_layer.objects.active = objects[STEM_ID]

    meshes = [node["mesh"] for node in nodes.values() if node["mesh"] is not None]
    primitives = [primitive for mesh in meshes for primitive in mesh["primitives"]]
    scene["lc_glb_profile"] = PROFILE
    scene["lc_source_blend_sha256"] = INPUT_SHA
    return {
        "format": FORMAT, "profile": PROFILE, "status": "exported", "units": "m", "frame": SOURCE_FRAME,
        "inputBlendSha256": INPUT_SHA, "sourceGeometrySha256": SEATED_GEOMETRY_SHA,
        "blender": {"version": bpy.app.version_string, "buildHash": BLENDER_HASH, "gltfAddonVersion": GLTF_ADDON_VERSION},
        "policy": {"private": True, "static": True, "factoryStartup": True, "autoexec": False,
                   "onlineAccess": False, "savedBlend": False, "material": MATERIAL_POLICY},
        "excludedSurfaces": excluded, "layout": LAYOUT, "nodes": list(nodes.values()),
        "materials": {material.name: row for material, row, _ in material_maps.values()},
        "boundsM": union_bounds([mesh["worldBoundsM"] for mesh in meshes]),
        "counts": {"nodes": len(nodes), "meshes": len(meshes), "primitives": len(primitives),
                   "parentLinks": sum(node["parentId"] is not None for node in nodes.values()),
                   "triangles": sum(row["triangles"] for row in primitives)},
    }


def export_glb(path):
    result = bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=True, use_visible=True, use_active_scene=True,
        use_mesh_edges=False, use_mesh_vertices=False,
        export_yup=True, export_extras=True, export_hierarchy_flatten_objs=False,
        export_hierarchy_full_collections=False, export_apply=False, export_gn_mesh=False,
        export_texcoords=True, export_normals=True, export_tangents=False, export_shared_accessors=False,
        export_materials="EXPORT", export_vertex_color="MATERIAL", export_all_vertex_colors=False,
        export_attributes=False, export_animations=False, export_skins=False, export_morph=False,
        export_cameras=False, export_lights=False, export_use_gltfpack=False,
        export_draco_mesh_compression_enable=False, will_save_settings=False,
    )
    require(result == {"FINISHED"} and path.is_file(), "stock Blender exporter did not write a GLB")


def publish(staged_glb, glb, staged_receipt, receipt):
    # Both staged files are already complete. Link without replacement, and
    # undo only our own GLB if publication of the separately addressed receipt fails.
    os.link(staged_glb, glb)
    try:
        os.link(staged_receipt, receipt)
    except OSError:
        if glb.exists() and glb.samefile(staged_glb):
            glb.unlink()
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__, usage=(
        "blender --background --factory-startup --disable-autoexec --offline-mode --python-exit-code 1 "
        "--python %(prog)s -- --input EXACT_WELDED.blend --glb NEW.glb --receipt NEW.json"))
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--glb", type=Path, required=True)
    parser.add_argument("--receipt", type=Path, required=True)
    flags = sys.argv[1:]
    index = flags.index("--") if "--" in flags else len(flags)
    args = parser.parse_args(flags[index + 1:])
    flags = flags[:index]
    check_runtime(flags)
    source = args.input.resolve(strict=True)
    require(source.is_file() and source.suffix.lower() == ".blend" and digest(source) == INPUT_SHA,
            "input .blend must match the exact pinned welded open Rose SHA-256")
    glb = private_destination(args.glb, ".glb")
    receipt = private_destination(args.receipt, ".json")
    witness = stage_source(source)
    with ExitStack() as staging:
        staged_glb = Path(staging.enter_context(tempfile.TemporaryDirectory(prefix=".lc-rose-", dir=glb.parent))) / glb.name
        staged_receipt = (Path(staging.enter_context(tempfile.TemporaryDirectory(prefix=".lc-rose-", dir=receipt.parent)))
                          / receipt.name)
        export_glb(staged_glb)
        require(digest(source) == INPUT_SHA, "pinned input bytes changed during export")
        witness["inputBytesUnchanged"] = True
        witness["glb"] = {"sha256": digest(staged_glb), "byteLength": staged_glb.stat().st_size}
        with staged_receipt.open("w", encoding="utf-8", newline="\n") as file:
            json.dump(witness, file, ensure_ascii=False, allow_nan=False, indent=2)
            file.write("\n")
        publish(staged_glb, glb, staged_receipt, receipt)
    print(json.dumps({"status": "exported", "profile": PROFILE, "glb": witness["glb"]}), flush=True)


if __name__ == "__main__":
    main()
