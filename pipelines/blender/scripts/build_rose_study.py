"""Build a self-contained Blender 4.5 rose study from one packed static pose."""

import argparse
from collections import Counter
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sys
import tempfile

import bpy
import numpy as np


FORMAT = "lc-rose-blender-study/1"
SOURCE_FRAME = "RH_Y_UP_Z_FRONT"
ROLE_COUNTS = dict(stem=1, rachis=3, leaflet=15, collar=1, petal=42, sepal=5)
PARENT_ROLE = dict(stem=None, rachis="stem", leaflet="rachis", collar="stem",
                   petal="collar", sepal="collar")
BUFFERS = ("positions", "normals", "triangles", "chartUv", "botanicalUv")
MAX_RNA_COUNT = (1 << 31) - 1
MAX_F32 = float(np.finfo(np.float32).max)
CHART_UV = "LC Chart"
BOTANICAL_UV = "LC Botanical"
PIGMENT = "LC Pigment"
AUTHORED_NORMAL = "LC Authored Normal"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, f"scene.json: duplicate key {key!r}")
        result[key] = value
    return result


def reject_constant(token):
    raise ValueError(f"scene.json: invalid JSON constant {token}")


def record(value, required, where, optional=()):
    require(isinstance(value, dict), f"{where}: expected an object")
    missing = set(required) - value.keys()
    unexpected = value.keys() - set(required) - set(optional)
    require(not (missing or unexpected),
            f"{where}: missing keys {sorted(missing)}, unexpected keys {sorted(unexpected)}")
    return value


def text(value, where):
    require(isinstance(value, str) and value.strip() and "\0" not in value,
            f"{where}: expected nonempty text without NUL")
    value.encode("utf-8")  # Reject unpaired surrogate escapes before writing Blender strings.
    return value


def number(value, where, lower=-math.inf, upper=math.inf):
    require(type(value) in (int, float) and lower <= value <= upper and math.isfinite(value),
            f"{where}: invalid number")
    return value


def integer(value, where, lower, upper):
    require(type(value) is int and lower <= value <= upper, f"{where}: invalid integer")
    return value


def triple(value, where, lower, upper):
    require(isinstance(value, list) and len(value) == 3, f"{where}: expected three numbers")
    return tuple(number(item, where, lower, upper) for item in value)


def validate_materials(materials):
    for role, entry in record(materials, ROLE_COUNTS, "materials").items():
        where = f"materials.{role}"
        record(entry, ("base", "tip", "roughness", "translucency"), where)
        for field in ("base", "tip"):
            triple(entry[field], f"{where}.{field}", 0, 1)
        for field in ("roughness", "translucency"):
            number(entry[field], f"{where}.{field}", 0, 1)


def validate_organs(organs):
    require(isinstance(organs, list) and len(organs) == sum(ROLE_COUNTS.values()),
            "organs: expected all 67 rose study organs")
    indexed = {}
    for i, organ in enumerate(organs):
        record(organ, ("id", "role", "parent", "translation", "attachment", "lineage", "buffers"),
               f"organs[{i}]", optional=("symmetry",))
        organ_id = text(organ["id"], f"organs[{i}].id")
        where = f"organ {organ_id!r}"
        require(organ_id not in indexed, f"{where}: duplicate ID")
        indexed[organ_id] = organ
        role = text(organ["role"], f"{where}.role")
        require(role in ROLE_COUNTS, f"{where}: unknown role {role!r}")
        translation = triple(organ["translation"], f"{where}.translation", -MAX_F32, MAX_F32)
        text(organ["lineage"], f"{where}.lineage")
        parent = organ["parent"]
        attachment = organ["attachment"]
        if parent is None:
            require(role == "stem" and attachment is None and not any(translation),
                    f"{where}: expected a stem root at the cut-base origin with no attachment")
        else:
            text(parent, f"{where}.parent")
            attach_where = f"{where}.attachment"
            record(attachment, ("kind", "carrier", "axialFraction", "azimuthRad"), attach_where)
            require(attachment["kind"] == "inserts-on" and attachment["carrier"] == parent,
                    f"{attach_where}: expected insertion on {parent!r}")
            number(attachment["axialFraction"], f"{attach_where}.axialFraction", 0, 1)
            number(attachment["azimuthRad"], f"{attach_where}.azimuthRad")
        symmetric = role in ("petal", "sepal")
        require(("symmetry" in organ) == symmetric, f"{where}: unexpected or missing symmetry")
        if symmetric:
            symmetry = record(organ["symmetry"], ("group", "member"), f"{where}.symmetry")
            text(symmetry["group"], f"{where}.symmetry.group")
            integer(symmetry["member"], f"{where}.symmetry.member", 0, MAX_RNA_COUNT)

    require(Counter(o["role"] for o in organs) == ROLE_COUNTS, "organs: wrong counts by role")
    require(sum(o["parent"] is None for o in organs) == 1, "organs: expected one root")
    ordered = {}
    visiting = set()

    def visit(organ):
        organ_id, parent = organ["id"], organ["parent"]
        if organ_id in ordered:
            return
        require(organ_id not in visiting, f"organ {organ_id!r}: parent cycle")
        if parent is not None:
            require(parent in indexed, f"organ {organ_id!r}: missing parent {parent!r}")
            visiting.add(organ_id)
            visit(indexed[parent])
            visiting.remove(organ_id)
            require(indexed[parent]["role"] == PARENT_ROLE[organ["role"]],
                    f"organ {organ_id!r}: invalid parent role")
        ordered[organ_id] = organ

    for organ in organs:
        visit(organ)
    return ordered.values()


def validate_layout(organs, geometry_bytes):
    ranges = []
    for organ in organs:
        where = f"organ {organ['id']!r}.buffers"
        descriptors = record(organ["buffers"], BUFFERS, where, optional=("pigment",))
        for name, descriptor in descriptors.items():
            field = f"{where}.{name}"
            record(descriptor, ("offset", "count"), field)
            offset = integer(descriptor["offset"], f"{field}.offset", 0, geometry_bytes)
            count = integer(descriptor["count"], f"{field}.count", 1, MAX_RNA_COUNT)
            end = offset + 4 * count
            require(offset % 4 == 0 and end <= geometry_bytes, f"{field}: invalid byte range")
            ranges.append((offset, end, field))
        xyz = descriptors["positions"]["count"]
        corners = descriptors["triangles"]["count"]
        require(xyz >= 9 and xyz % 3 == 0 and descriptors["normals"]["count"] == xyz,
                f"{where}: invalid position or normal count")
        require(corners >= 3 and corners % 3 == 0, f"{where}: invalid triangle count")
        for layer in ("chartUv", "botanicalUv"):
            require(descriptors[layer]["count"] == 2 * corners,
                    f"{where}.{layer}: expected two UV scalars per triangle corner")
        if "pigment" in descriptors:
            require(descriptors["pigment"]["count"] == xyz,
                    f"{where}.pigment: expected three color scalars per vertex")

    cursor = 0
    for start, end, field in sorted(ranges):
        require(start == cursor, f"{field}: byte range gap or overlap at byte {cursor}")
        cursor = end
    require(cursor == geometry_bytes, "geometry.bin: unreferenced trailing data")


def validate_mesh(arrays, where, world_origin):
    points = arrays["positions"].reshape(-1, 3)
    lo = points.min(axis=0).astype(np.float64) + world_origin
    hi = points.max(axis=0).astype(np.float64) + world_origin
    require(((lo >= -MAX_F32) & (hi <= MAX_F32)).all(), f"{where}: non-finite positions or bounds")
    normals = arrays["normals"].reshape(-1, 3)
    length2 = np.einsum("ij,ij->i", normals, normals, dtype=np.float64)
    require((np.abs(length2 - 1) <= 2e-6).all(), f"{where}: expected finite unit normals")
    for name in ("chartUv", "botanicalUv", "pigment"):
        if name in arrays:
            values = arrays[name]
            require(0 <= values.min() and values.max() <= 1,
                    f"{where}.{name}: expected finite values in [0, 1]")

    count = len(points)
    indices = arrays["triangles"]
    require(indices.max() < count, f"{where}: triangle index outside the position buffer")
    triangles = indices.reshape(-1, 3).astype(np.int64)
    a, b, c = triangles.T
    require(((a != b) & (b != c) & (c != a)).all(), f"{where}: repeated index within a triangle")
    points = points.astype(np.float64)
    anchor = points[a]
    cross = np.cross(points[b] - anchor, points[c] - anchor)
    require(np.any(cross != 0, axis=1).all(), f"{where}: zero-area triangle")
    require(len(np.unique(np.sort(triangles, axis=1), axis=0)) == len(triangles),
            f"{where}: duplicate triangle")
    require(np.bincount(triangles.ravel(), minlength=count).all(), f"{where}: unused vertex")

    # The authored shells are sealed and consistently wound by index. Check the
    # physical edges, not coincident coordinates (which must not be welded).
    edges = np.empty((3, len(triangles)), dtype=np.int64)
    for column, start, end in zip(edges, (a, b, c), (b, c, a)):
        column[:] = 2 * (np.minimum(start, end) * count + np.maximum(start, end)) + (start > end)
    edges = edges.ravel()
    edges.sort()
    require(len(edges) % 2 == 0 and (edges[::2] % 2 == 0).all()
            and (edges[::2] + 1 == edges[1::2]).all()
            and (edges[1:-1:2] < edges[2::2]).all(),
            f"{where}: unsealed edge or inconsistent winding")


def read_study(directory):
    with (directory / "scene.json").open(encoding="utf-8") as source:
        header = record(json.load(source, object_pairs_hook=unique_object, parse_constant=reject_constant),
                        ("format", "seed", "bloom", "units", "frame", "geometrySha256",
                         "geometryBytes", "materials", "organs"), "scene.json")
    require(header["format"] == FORMAT, f"scene.json: expected format {FORMAT}")
    integer(header["seed"], "scene.json.seed", 1234, 1234)
    require(type(header["bloom"]) in (int, float) and header["bloom"] in (0, 0.5, 1),
            "scene.json: bloom must be 0, 0.5 or 1")
    require(header["units"] == "m" and header["frame"] == SOURCE_FRAME,
            f"scene.json: expected metres in frame {SOURCE_FRAME}")
    digest = header["geometrySha256"]
    require(isinstance(digest, str) and re.fullmatch(r"[0-9a-f]{64}", digest),
            "scene.json.geometrySha256: expected a lowercase SHA-256 digest")
    size = integer(header["geometryBytes"], "scene.json.geometryBytes", 1, sys.maxsize)
    validate_materials(header["materials"])
    organs = validate_organs(header["organs"])
    validate_layout(organs, size)

    binary = (directory / "geometry.bin").read_bytes()
    require(len(binary) == size, "geometry.bin: byte size does not match scene.json")
    require(hashlib.sha256(binary).hexdigest() == digest, "geometry.bin: SHA-256 mismatch")
    origins = {None: np.zeros(3, dtype=np.float64)}
    for organ in organs:
        arrays = {name: np.frombuffer(binary, dtype="<u4" if name == "triangles" else "<f4",
                                      count=span["count"], offset=span["offset"])
                  for name, span in organ["buffers"].items()}
        organ_id = organ["id"]
        where = f"organ {organ_id!r}"
        origin = origins[organ["parent"]] + organ["translation"]
        require((np.abs(origin) <= MAX_F32).all(), f"{where}: non-finite world origin")
        validate_mesh(arrays, where, origin)
        origins[organ_id] = origin
        organ["buffers"] = arrays
    return header, organs


def to_blender_xyz(values):
    # A +90° rotation about X: source +Y goes to +Z, +Z goes to -Y.
    # Determinant +1, so triangle and UV corner order stay unchanged.
    values = values.reshape(-1, 3)
    result = np.empty(values.shape, dtype=np.float32)
    result[:, 0] = values[:, 0]
    np.negative(values[:, 2], out=result[:, 1])
    result[:, 2] = values[:, 1]
    return result


def make_mesh(name, arrays):
    mesh = bpy.data.meshes.new(name)
    positions = to_blender_xyz(arrays["positions"])
    source_indices = arrays["triangles"]
    indices = source_indices.view("<i4").astype(np.int32, copy=False)
    face_count = len(indices) // 3
    mesh.vertices.add(len(positions))
    mesh.vertices.foreach_set("co", positions.ravel())
    mesh.loops.add(len(indices))
    mesh.loops.foreach_set("vertex_index", indices)
    mesh.polygons.add(face_count)
    # In Blender 4.5 the corner range ends at the next start (or total loops);
    # loop_total is derived and read-only.
    mesh.polygons.foreach_set("loop_start", np.arange(0, len(indices), 3, dtype=np.int32))
    mesh.polygons.foreach_set("use_smooth", np.ones(face_count, dtype=np.bool_))
    mesh.update(calc_edges=True)

    for layer_name, source in ((CHART_UV, "chartUv"), (BOTANICAL_UV, "botanicalUv")):
        layer = mesh.uv_layers.new(name=layer_name, do_init=False)
        layer.uv.foreach_set("vector", arrays[source].astype(np.float32, copy=False))
    mesh.uv_layers.active_index = 0
    mesh.uv_layers[CHART_UV].active_render = True

    if "pigment" in arrays:
        rgba = np.empty((len(positions), 4), dtype=np.float32)
        rgba[:, :3] = arrays["pigment"].reshape(-1, 3)
        rgba[:, 3] = 1
        color = mesh.color_attributes.new(name=PIGMENT, type="FLOAT_COLOR", domain="POINT")
        color.data.foreach_set("color", rgba.ravel())
        mesh.color_attributes.active_color = color

    normals = to_blender_xyz(arrays["normals"])
    # Keep lossless point normals for editing/export as well as Blender's packed
    # custom split normals for shading. Neither representation splits vertices.
    normal = mesh.attributes.new(name=AUTHORED_NORMAL, type="FLOAT_VECTOR", domain="POINT")
    normal.data.foreach_set("vector", normals.ravel())
    mesh.normals_split_custom_set_from_vertices(normals)
    return mesh


def make_material(role, palette, has_pigment):
    material = bpy.data.materials.new(f"LC Rose · {role}")
    base = (*palette["base"], 1)
    tip = (*palette["tip"], 1)
    material.diffuse_color = base
    material.roughness = palette["roughness"]
    material["lc_base_linear"] = [float(v) for v in palette["base"]]
    material["lc_tip_linear"] = [float(v) for v in palette["tip"]]
    material["lc_roughness"] = float(palette["roughness"])
    material["lc_translucency"] = float(palette["translucency"])
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()

    def node(kind, x, y):
        item = nodes.new(kind)
        item.location = (x, y)
        return item

    if has_pigment:
        color = node("ShaderNodeVertexColor", -240, 110)
        color.layer_name = PIGMENT
    else:
        uv = node("ShaderNodeUVMap", -640, 110)
        uv.uv_map = BOTANICAL_UV
        split = node("ShaderNodeSeparateXYZ", -440, 110)
        color = node("ShaderNodeMixRGB", -240, 110)
        color.label = "Authored linear base → tip"
        color.inputs[1].default_value = base
        color.inputs[2].default_value = tip
        links.new(uv.outputs["UV"], split.inputs["Vector"])
        links.new(split.outputs["Y"], color.inputs[0])

    surface = node("ShaderNodeBsdfPrincipled", 0, 160)
    surface.inputs["Base Color"].default_value = base
    surface.inputs["Roughness"].default_value = palette["roughness"]
    # Diffuse backlighting is a study shader approximation, not calibrated SSS.
    backlight = node("ShaderNodeBsdfTranslucent", 0, -470)
    links.new(color.outputs["Color"], surface.inputs["Base Color"])
    links.new(color.outputs["Color"], backlight.inputs["Color"])
    mix = node("ShaderNodeMixShader", 350, 160)
    mix.label = "Authored translucency (approximation)"
    mix.inputs[0].default_value = palette["translucency"]
    links.new(surface.outputs["BSDF"], mix.inputs[1])
    links.new(backlight.outputs["BSDF"], mix.inputs[2])
    output = node("ShaderNodeOutputMaterial", 560, 160)
    links.new(mix.outputs["Shader"], output.inputs["Surface"])
    return material


def build_scene(header, organs):
    require(bpy.ops.wm.read_factory_settings(use_empty=True) == {"FINISHED"},
            "Blender could not initialize an empty scene")
    scene = bpy.context.scene
    scene.name = "LC Rose Study"
    scene.world = None
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1
    scene.unit_settings.length_unit = "METERS"
    scene["lc_source_format"] = header["format"]
    scene["lc_source_frame"] = header["frame"]
    scene["lc_units"] = header["units"]
    scene["lc_seed"] = header["seed"]
    scene["lc_bloom"] = float(header["bloom"])
    scene["lc_geometry_sha256"] = header["geometrySha256"]
    collection = bpy.data.collections.new("LC Rose Study")
    scene.collection.children.link(collection)

    objects, materials = {}, {}
    for organ in organs:
        organ_id, role, parent = organ["id"], organ["role"], organ["parent"]
        arrays = organ["buffers"]
        name = f"Rose · {role} · {organ_id}"
        mesh = make_mesh(name, arrays)
        key = (role, "pigment" in arrays)
        if key not in materials:
            materials[key] = make_material(role, header["materials"][role], key[1])
        mesh.materials.append(materials[key])
        obj = bpy.data.objects.new(name, mesh)
        collection.objects.link(obj)
        if parent is not None:
            obj.parent = objects[parent]
            obj["lc_attachment"] = organ["attachment"]
        if "symmetry" in organ:
            obj["lc_symmetry"] = organ["symmetry"]
        obj["lc_organ_id"] = organ_id
        obj["lc_role"] = role
        obj["lc_lineage"] = organ["lineage"]
        # On a fresh object the parent inverse, rotation and scale are identity.
        # Axes and authored crown tilt are already baked into positions/normals.
        x, y, z = organ["translation"]
        obj.location = (x, -z, y)
        objects[organ_id] = obj


def save_new_blend(output):
    # Stage alongside the destination: never expose a partial file or overwrite
    # a destination that appeared after the initial CLI check.
    with tempfile.TemporaryDirectory(prefix=".lc-rose-", dir=output.parent) as staging:
        staged = Path(staging) / "rose.blend"
        saved = bpy.ops.wm.save_as_mainfile(filepath=str(staged), check_existing=False, copy=True)
        require(saved == {"FINISHED"}, "Blender could not save the study")
        if os.name == "nt":
            staged.rename(output)  # Windows rename fails if the destination exists.
        else:
            os.link(staged, output)  # POSIX rename would replace an existing destination.


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, usage="blender -b --python %(prog)s -- --input DIR --output NEW.blend")
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    output = args.output.absolute()
    require(output.suffix.lower() == ".blend", "--output must have a .blend extension")
    require(output.parent.is_dir(), f"--output parent directory does not exist: {output.parent}")
    require(not os.path.lexists(output), f"refusing to overwrite {output}")
    header, organs = read_study(args.input)
    build_scene(header, organs)
    save_new_blend(output)
    print(json.dumps({"output": str(output), "bloom": header["bloom"], "organs": len(organs),
                      "geometrySha256": header["geometrySha256"]}), flush=True)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, OverflowError, TypeError) as error:
        print(f"Rose study import: {error}", file=sys.stderr, flush=True)
        sys.exit(1)
