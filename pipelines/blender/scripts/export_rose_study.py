"""Export or reimport a private, unreviewed Rose static-pose GLB diagnostic."""

import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import sys
import tempfile

import bpy
import io_scene_gltf2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_rose_study import BOTANICAL_UV, CHART_UV, PIGMENT, read_study, require, to_blender_xyz
from verify_rose_study import read_attr


PROFILE = "lc-rose-static-glb-diagnostic/2"
PORTABLE_COLOR = "LC Portable Color"
LIMITS = {"positionM": 5e-8, "normalDotMin": 0.9999, "uv": 1e-7,
          "importedColorLinear": 5e-3}
MATERIAL_SCOPE = ("Opaque core metallic-roughness PBR, non-metal, with authored linear pigment "
                  "or botanical base-to-tip color as COLOR_0. Omits the Blender Principled + "
                  "Translucent backlight mix; not calibrated or an appearance match.")


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def study_metadata(header):
    return {"lc_source_format": header["format"], "lc_source_frame": header["frame"],
            "lc_units": header["units"], "lc_seed": header["seed"], "lc_bloom": header["bloom"],
            "lc_geometry_sha256": header["geometrySha256"]}


def compare_scene(header, organs, imported):
    scene = bpy.context.scene
    for key, value in study_metadata(header).items():
        require(scene.get(key) == value, f"scene: {key} differs from packed input")
    require(not bpy.data.libraries and not bpy.data.images and not bpy.data.actions,
            "expected self-contained static meshes without images")
    objects = {obj.get("lc_organ_id"): obj for obj in scene.objects if obj.type == "MESH"}
    require(set(objects) == {organ["id"] for organ in organs}
            and len(objects) == len(scene.objects), "expected exactly the source mesh owners")
    bpy.context.view_layer.update()
    origins = {None: np.zeros(3)}
    low, high = np.full(3, np.inf), np.full(3, -np.inf)
    local_error = world_error = uv_error = color_error = 0.0
    min_dot = 1.0
    triangle_count = vertex_count = 0
    for organ in organs:
        organ_id, parent, arrays = organ["id"], organ["parent"], organ["buffers"]
        obj = objects[organ_id]
        mesh = obj.data
        require(obj.parent == objects.get(parent) and obj.get("lc_role") == organ["role"]
                and obj.get("lc_lineage") == organ["lineage"], f"{organ_id}: hierarchy or extras")
        require(mesh.users == 1 and mesh.shape_keys is None and not obj.modifiers
                and len(mesh.materials) == 1 and mesh.materials[0] is not None,
                f"{organ_id}: expected one independent fixed mesh and material")
        translation = np.asarray(organ["translation"])[[0, 2, 1]] * [1, -1, 1]
        local, world = np.asarray(obj.matrix_local), np.asarray(obj.matrix_world)
        require(np.max(np.abs(local[:3, :3] - np.eye(3))) <= 1e-7
                and np.max(np.abs(world[:3, :3] - np.eye(3))) <= 1e-7
                and np.linalg.norm(local[:3, 3] - translation) <= LIMITS["positionM"],
                f"{organ_id}: parent-local rigid frame in metres")
        origins[organ_id] = expected_origin = origins[parent] + translation
        source_indices = arrays["triangles"]
        observed_indices = read_attr(mesh.loops, "vertex_index", np.int32, 1).ravel()
        require(len(observed_indices) == len(source_indices)
                and len(mesh.polygons) * 3 == len(source_indices)
                and np.all(read_attr(mesh.polygons, "loop_total", np.int32, 1) == 3),
                f"{organ_id}: triangle count or mode")
        points = read_attr(mesh.vertices, "co", np.float32, 3)
        source_points = to_blender_xyz(arrays["positions"])
        if not imported:
            require(np.array_equal(points, source_points)
                    and np.array_equal(observed_indices, source_indices),
                    f"{organ_id}: edited source geometry or triangle order")
        # The importer may renumber/split vertices, not the ordered triangle corners.
        observed = points[observed_indices].astype(np.float64)
        expected = source_points[source_indices].astype(np.float64)
        drift = float(np.max(np.linalg.norm(observed - expected, axis=1)))
        require(drift <= LIMITS["positionM"], f"{organ_id}: ordered local corner drift {drift} m")
        local_error = max(local_error, drift)
        observed = observed @ world[:3, :3].T + world[:3, 3]
        drift = float(np.max(np.linalg.norm(observed - (expected + expected_origin), axis=1)))
        require(drift <= LIMITS["positionM"], f"{organ_id}: ordered world corner drift {drift} m")
        world_error = max(world_error, drift)
        low = np.minimum(low, observed.min(axis=0))
        high = np.maximum(high, observed.max(axis=0))

        require(mesh.has_custom_normals, f"{organ_id}: missing custom normals")
        normal = read_attr(mesh.corner_normals, "vector", np.float32, 3).astype(np.float64)
        expected_normal = to_blender_xyz(arrays["normals"])[source_indices].astype(np.float64)
        length = np.linalg.norm(normal, axis=1)
        require(np.max(np.abs(length - 1)) <= 2e-6, f"{organ_id}: non-unit corner normals")
        dot = float(np.min(np.sum(normal * expected_normal, axis=1) /
                           (length * np.linalg.norm(expected_normal, axis=1))))
        require(dot >= LIMITS["normalDotMin"], f"{organ_id}: minimum normal dot {dot}")
        min_dot = min(min_dot, dot)

        require(len(mesh.uv_layers) == 2, f"{organ_id}: expected two UV layers")
        if not imported:
            require(mesh.uv_layers[0].name == CHART_UV and mesh.uv_layers.active_index == 0
                    and mesh.uv_layers[0].active_render and mesh.uv_layers[1].name == BOTANICAL_UV,
                    f"{organ_id}: expected active chart first, then botanical UVs")
        for layer, channel in zip(mesh.uv_layers, ("chartUv", "botanicalUv")):
            uv = read_attr(layer.uv, "vector", np.float32, 2)
            error = float(np.max(np.abs(uv - arrays[channel].reshape(-1, 2))))
            require(error <= (LIMITS["uv"] if imported else 0),
                    f"{organ_id}: {channel} round-trip error {error}")
            uv_error = max(uv_error, error)
        if imported:
            palette = header["materials"][organ["role"]]
            material = mesh.materials[0]
            surface = material_surface(material, "BSDF_PRINCIPLED")
            require(material.use_backface_culling and surface.inputs["Metallic"].default_value == 0
                    and abs(surface.inputs["Roughness"].default_value - palette["roughness"]) <= 1e-6,
                    f"{organ_id}: imported opaque PBR surface parameters")
            require(len(mesh.color_attributes) == 1, f"{organ_id}: missing imported color")
            color = mesh.color_attributes[0]
            require(color.domain == "CORNER", f"{organ_id}: expected corner color on reimport")
            rgba = read_attr(color.data, "color", np.float32, 4)
            rgb = (arrays["pigment"].reshape(-1, 3)[source_indices] if "pigment" in arrays
                   else ramp(arrays["botanicalUv"].reshape(-1, 2)[:, 1],
                             palette["base"], palette["tip"]))
            error = float(np.max(np.abs(rgba[:, :3] - rgb)))
            # Blender's importer stores COLOR_0 as BYTE_COLOR, not float color.
            require(error <= LIMITS["importedColorLinear"] and np.all(rgba[:, 3] == 1),
                    f"{organ_id}: imported color error {error}")
            color_error = max(color_error, error)
        vertex_count += len(points)
        triangle_count += len(mesh.polygons)
    # Report neutral, RH Y-up bounds, not the Blender storage basis.
    receipt = {"organs": len(objects), "parentLinks": len(objects) - 1,
               "vertices": vertex_count, "triangles": triangle_count,
               "boundsM": {"min": [low[0], low[2], -high[1]],
                           "max": [high[0], high[2], -low[1]]},
               "maxLocalCornerErrorM": local_error, "maxWorldCornerErrorM": world_error,
               "minNormalDot": min_dot, "maxUvError": uv_error}
    if imported:
        receipt["maxImportedColorErrorLinear"] = color_error
    return objects, receipt


def linked(socket, node_type):
    require(len(socket.links) == 1 and socket.links[0].from_node.type == node_type,
            f"{socket.node.name}: expected {node_type} linked to {socket.name}")
    return socket.links[0].from_node


def material_surface(material, node_type):
    require(material.use_nodes, f"{material.name}: expected node material")
    output = next((node for node in material.node_tree.nodes
                   if node.type == "OUTPUT_MATERIAL" and node.is_active_output), None)
    require(output is not None, f"{material.name}: missing active material output")
    return linked(output.inputs["Surface"], node_type)


def ramp(t, base, tip):
    base, tip = np.asarray(base, dtype=np.float32), np.asarray(tip, dtype=np.float32)
    return base + t[:, None] * (tip - base)


def portable_material(role, color_name, roughness):
    material = bpy.data.materials.new(f"LC Rose portable · {role}")
    material.use_nodes = True
    material.use_backface_culling = True
    surface = material_surface(material, "BSDF_PRINCIPLED")
    surface.inputs["Base Color"].default_value = (1, 1, 1, 1)
    surface.inputs["Metallic"].default_value = 0
    surface.inputs["Roughness"].default_value = roughness
    tree = material.node_tree
    color = tree.nodes.new("ShaderNodeVertexColor")
    color.layer_name = color_name
    tree.links.new(color.outputs["Color"], surface.inputs["Base Color"])
    return material


def substitute_materials(header, organs, objects):
    portable = {}
    for organ in organs:
        organ_id, role = organ["id"], organ["role"]
        mesh, palette = objects[organ_id].data, header["materials"][role]
        mix = material_surface(mesh.materials[0], "MIX_SHADER")
        diffuse = linked(mix.inputs[1], "BSDF_PRINCIPLED")
        backlight = linked(mix.inputs[2], "BSDF_TRANSLUCENT")
        roughness = diffuse.inputs["Roughness"].default_value
        require(abs(roughness - palette["roughness"]) <= 1e-6
                and abs(mix.inputs[0].default_value - palette["translucency"]) <= 1e-6,
                f"{organ_id}: source surface parameters differ from packed input")
        if "pigment" in organ["buffers"]:
            pigment = linked(diffuse.inputs["Base Color"], "VERTEX_COLOR")
            require(pigment == linked(backlight.inputs["Color"], "VERTEX_COLOR")
                    and pigment.layer_name == PIGMENT, f"{organ_id}: source pigment link")
            color = mesh.color_attributes[PIGMENT]
            rgba = read_attr(color.data, "color", np.float32, 4)
            require(color.domain == "POINT" and color.data_type == "FLOAT_COLOR"
                    and np.array_equal(rgba[:, :3].ravel(), organ["buffers"]["pigment"])
                    and np.all(rgba[:, 3] == 1), f"{organ_id}: source pigment data")
            color_name = PIGMENT
        else:
            rgb = linked(diffuse.inputs["Base Color"], "MIX_RGB")
            split = linked(rgb.inputs[0], "SEPXYZ")
            uv = linked(split.inputs[0], "UVMAP")
            base, tip = (rgb.inputs[i].default_value[:3] for i in (1, 2))
            require(rgb == linked(backlight.inputs["Color"], "MIX_RGB") and rgb.blend_type == "MIX"
                    and uv.uv_map == BOTANICAL_UV and rgb.inputs[0].links[0].from_socket.name == "Y"
                    and np.allclose(base, palette["base"], atol=1e-7, rtol=0)
                    and np.allclose(tip, palette["tip"], atol=1e-7, rtol=0),
                    f"{organ_id}: source botanical ramp")
            t = organ["buffers"]["botanicalUv"].reshape(-1, 2)[:, 1]
            rgba = np.ones((len(t), 4), dtype=np.float32)
            rgba[:, :3] = ramp(t, base, tip)
            color = mesh.color_attributes.new(name=PORTABLE_COLOR, type="FLOAT_COLOR", domain="CORNER")
            color.data.foreach_set("color", rgba.ravel())
            color_name = color.name
        key = role, color_name
        if key not in portable:
            portable[key] = portable_material(role, color_name, roughness)
        mesh.materials[0] = portable[key]


def correct_tangent_handedness(path):
    # The seated /1 exports retained Blender's chart handedness after flipping
    # V. Reflection changes the bitangent sign, not the tangent direction.
    # Patch the isolated TANGENT accessors in staging, before hashing or publishing.
    with path.open("r+b") as file:
        magic, version, length = struct.unpack("<4sII", file.read(12))
        size, chunk = struct.unpack("<I4s", file.read(8))
        require(magic == b"glTF" and version == 2 and length == os.fstat(file.fileno()).st_size
                and chunk == b"JSON" and size % 4 == 0 and 28 + size <= length,
                "unexpected stock GLB container")
        manifest = json.loads(file.read(size))
        size, chunk = struct.unpack("<I4s", file.read(8))
        binary = file.tell()
        buffers = manifest["buffers"]
        require(chunk == b"BIN\0" and size % 4 == 0 and binary + size == length
                and len(buffers) == 1 and "uri" not in buffers[0]
                and 0 <= size - buffers[0]["byteLength"] <= 3
                and not any(manifest.get(key) for key in ("extensionsUsed", "extensionsRequired",
                                                          "images", "skins", "animations")),
                "expected one embedded static geometry buffer")

        spans = []
        views = manifest["bufferViews"]
        for view in views:
            start = view.get("byteOffset", 0)
            end = start + view["byteLength"]
            require(view["buffer"] == 0 and start % 4 == 0 and 0 <= start < end <= buffers[0]["byteLength"],
                    "invalid stock GLB buffer view")
            spans.append((start, end))
        ordered = sorted(spans)
        require(all(a[1] <= b[0] for a, b in zip(ordered, ordered[1:])),
                "overlapping stock GLB buffer views")

        accessors = manifest["accessors"]
        view_uses = Counter(accessor.get("bufferView") for accessor in accessors)
        meshes = manifest["meshes"]
        require(meshes and all(len(mesh["primitives"]) == 1 for mesh in meshes),
                "expected one primitive per Rose mesh")
        primitives = [mesh["primitives"][0] for mesh in meshes]
        accessor_uses = Counter(index for primitive in primitives
                                for index in (*primitive["attributes"].values(), primitive["indices"]))

        def read_accessor(index, kind, width, dtypes):
            accessor = accessors[index]
            view = accessor["bufferView"]
            start, end = spans[view]
            require(accessor["type"] == kind and accessor["componentType"] in dtypes
                    and not accessor.get("normalized", False) and "sparse" not in accessor
                    and accessor.get("byteOffset", 0) == 0 and "byteStride" not in views[view],
                    f"unexpected stock GLB accessor layout: {index}")
            dtype = np.dtype(dtypes[accessor["componentType"]])
            count = accessor["count"]
            require(count > 0 and count * width * dtype.itemsize == end - start,
                    f"invalid stock GLB accessor size: {index}")
            values = np.empty((count, width), dtype=dtype)
            file.seek(binary + start)
            require(file.readinto(values) == values.nbytes, f"short stock GLB accessor: {index}")
            return values

        floats, indices = {5126: "<f4"}, {5123: "<u2", 5125: "<u4"}
        for mesh_index, primitive in enumerate(primitives):
            label = f"stock GLB mesh {mesh_index}"
            attributes = primitive["attributes"]
            channel = attributes["TANGENT"]
            view = accessors[channel]["bufferView"]
            require(primitive.get("mode", 4) == 4 and "targets" not in primitive
                    and accessor_uses[channel] == 1 and view_uses[view] == 1,
                    f"{label}: expected triangles and an isolated tangent accessor")
            tangent = read_accessor(channel, "VEC4", 4, floats)
            chart = read_accessor(attributes["TEXCOORD_0"], "VEC2", 2, floats)
            corners = read_accessor(primitive["indices"], "SCALAR", 1, indices)
            require(corners.size % 3 == 0 and corners.max() < len(chart) == len(tangent),
                    f"{label}: invalid chart or triangle indices")
            uv = chart.astype(np.float64)[corners.reshape(-1, 3)]
            ab, ac = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
            orientation = np.sign(ab[:, 0] * ac[:, 1] - ab[:, 1] * ac[:, 0])
            w = tangent[:, 3]
            require(np.all(np.abs(orientation) == 1) and np.all(np.abs(w) == 1)
                    and np.all(w[corners.reshape(-1, 3)] == -orientation[:, None]),
                    f"{label}: expected regular UV triangles and uniformly opposite stock tangent signs")
            w *= -1
            file.seek(binary + spans[view][0])
            require(file.write(tangent) == tangent.nbytes, f"{label}: short tangent write")


def export(args, header, organs, scene_hash):
    require(bpy.app.background and bpy.data.filepath, "open the saved source .blend in background Blender")
    output = args.output.absolute()
    require(output.suffix.lower() == ".glb" and output.parent.is_dir(), "expected NEW.glb in an existing directory")
    require(not os.path.lexists(output), f"refusing to overwrite {output}")

    source = Path(bpy.data.filepath).resolve(strict=True)
    require(source.is_file(), f"expected a saved source file: {source}")
    source_hash = digest(source)
    # Reopen the on-disk source instead of using Blender's session-wide dirty flag.
    require(bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False) == {"FINISHED"},
            f"could not reopen source .blend: {source}")
    require(bpy.data.filepath and source.samefile(bpy.data.filepath),
            f"Blender did not reopen the same source file: {source}")
    require(digest(source) == source_hash, f"source .blend changed while reopening: {source}")

    unit = bpy.context.scene.unit_settings
    require(unit.system == "METRIC" and unit.scale_length == 1, "expected authored metre scale")
    objects, receipt = compare_scene(header, organs, imported=False)
    substitute_materials(header, organs, objects)
    scene = bpy.context.scene
    scene["lc_glb_profile"] = PROFILE
    scene["lc_source_blend_sha256"] = source_hash
    scene["lc_source_scene_sha256"] = scene_hash
    scene["lc_blender_version"] = bpy.app.version_string
    scene["lc_gltf_addon_version"] = io_scene_gltf2.get_version_string()
    with tempfile.TemporaryDirectory(prefix=".lc-rose-glb-", dir=output.parent) as directory:
        staged = Path(directory) / "rose.glb"
        result = bpy.ops.export_scene.gltf(
            filepath=str(staged), export_format="GLB", use_active_scene=True,
            export_yup=True, export_extras=True, export_hierarchy_flatten_objs=False,
            export_texcoords=True, export_normals=True, export_tangents=True,
            export_materials="EXPORT", export_vertex_color="MATERIAL", export_all_vertex_colors=False,
            export_attributes=False, export_apply=False, export_animations=False,
            export_skins=False, export_morph=False, export_cameras=False, export_lights=False,
            export_use_gltfpack=False, export_draco_mesh_compression_enable=False,
        )
        require(result == {"FINISHED"} and staged.is_file(), "stock exporter did not produce a GLB")
        correct_tangent_handedness(staged)
        glb_hash = digest(staged)
        byte_count = staged.stat().st_size
        if os.name == "nt":
            staged.rename(output)
        else:
            os.link(staged, output)
    return {**receipt, "status": "exported", "stage": "Blender export", "glbBytes": byte_count,
            "glbSha256": glb_hash, "sourceBlendSha256": source_hash,
            "tangentCorrection": "TANGENT.w negated to match V-flipped TEXCOORD_0"}


def verify_import(args, header, organs, scene_hash):
    require(not bpy.data.filepath, "use a fresh Blender process without opening a .blend for verify")
    require(args.glb.suffix.lower() == ".glb", "--glb must be a .glb file")
    glb_hash, source_hash = digest(args.glb), digest(args.source_blend)
    require(bpy.ops.wm.read_factory_settings(use_empty=True) == {"FINISHED"}, "could not clear Blender")
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1
    result = bpy.ops.import_scene.gltf(filepath=str(args.glb.absolute()), merge_vertices=False,
                                       import_shading="NORMALS", import_scene_extras=True)
    require(result == {"FINISHED"}, "stock importer did not complete")
    scene = bpy.context.scene
    require(scene.get("lc_glb_profile") == PROFILE and scene.get("lc_source_scene_sha256") == scene_hash
            and scene.get("lc_source_blend_sha256") == source_hash, "imported source hash or profile mismatch")
    require(re.fullmatch(r"\d+\.\d+\.\d+.*", scene.get("lc_blender_version", ""))
            and re.fullmatch(r"\d+\.\d+\.\d+", scene.get("lc_gltf_addon_version", "")),
            "missing exporting tool versions")
    _, receipt = compare_scene(header, organs, imported=True)
    return {**receipt, "status": "passed", "stage": "Blender structural reimport", "glbSha256": glb_hash,
            "sourceBlendSha256": source_hash, "tangents": "not imported by stock Blender mesh importer",
            "exportBlenderVersion": scene["lc_blender_version"], "exportAddonVersion": scene["lc_gltf_addon_version"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="mode", required=True)
    command = modes.add_parser("export", help="run in background with the source .blend open; reloads it from disk")
    command.add_argument("--input", required=True, type=Path, help="packed source directory")
    command.add_argument("--output", required=True, type=Path, help="new local .glb")
    command = modes.add_parser("verify", help="run in a fresh process without a .blend open")
    command.add_argument("--input", required=True, type=Path, help="packed source directory")
    command.add_argument("--glb", required=True, type=Path, help="exported local .glb")
    command.add_argument("--source-blend", required=True, type=Path, help="original .blend, read only for hashing")
    cli = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(cli)
    header, organs = read_study(args.input)
    scene_hash = digest(args.input / "scene.json")
    receipt = (export if args.mode == "export" else verify_import)(args, header, organs, scene_hash)
    print(json.dumps({**receipt, "profile": PROFILE, "review": "unreviewed static pose",
                      "bloom": header["bloom"], "sourceSceneSha256": scene_hash,
                      "geometrySha256": header["geometrySha256"], "toolVersion": bpy.app.version_string,
                      "gltfAddonVersion": io_scene_gltf2.get_version_string(), "limits": LIMITS,
                      "units": "m", "frame": "RH_Y_UP_Z_FRONT", "winding": "original CCW",
                      "material": MATERIAL_SCOPE, "textures": [], "clips": [],
                      "khronosValidator": "not run by this tool",
                      "unsupported": ["interpolated bloom", "live wind/contact", "translucent tissue response",
                                      "normal-map parity", "other portable profiles"]}, allow_nan=False), flush=True)


if __name__ == "__main__":
    main()
