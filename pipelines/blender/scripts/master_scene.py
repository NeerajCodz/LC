"""Build and verify the editable Blender 4.5 projection of a validated CORE-002 v2 scene."""

from __future__ import annotations

from array import array
from collections import Counter
from hashlib import sha256
from itertools import chain
import json
from math import isclose, isfinite
import sys
from typing import TYPE_CHECKING

import bpy
from mathutils import Matrix, Quaternion, Vector

if TYPE_CHECKING:
    from lc_authored_scene import DecodedMesh, DecodedScene

_ASSETS = "LC Assets"
_DIAGNOSTICS = "LC Diagnostics"
_FRAME = "RH_Z_UP_NEG_Y_FRONT"
_IDENTITY = {"translation": (0, 0, 0), "rotationXYZW": (0, 0, 0, 1)}
_UV = "UVMap"
_COLOR = "lc_color"
_TEXTURE_INPUTS = {
    "baseColor": ("Base Color", "sRGB"),
    "roughness": ("Roughness", "Non-Color"),
}
_SHADER_DEFAULTS = {
    "Metallic": 0.0,
    "IOR": 1.5,
    "Diffuse Roughness": 0.0,
    "Subsurface Weight": 0.0,
    "Specular IOR Level": 0.5,
    "Specular Tint": (1.0, 1.0, 1.0, 1.0),
    "Anisotropic": 0.0,
    "Transmission Weight": 0.0,
    "Coat Weight": 0.0,
    "Sheen Weight": 0.0,
    "Emission Strength": 0.0,
    "Thin Film Thickness": 0.0,
}
# Preserve authored directions and chart data independently of Blender's split
# normal encoding, corner UVs, and renderer-derived tangents.
_ATTRIBUTES = (
    ("lc_normal", "FLOAT_VECTOR", "vector", "normal"),
    ("lc_tangent", "FLOAT_VECTOR", "vector", "tangent"),
    ("lc_tangent_sign", "FLOAT", "value", "tangentSign"),
    ("lc_uv", "FLOAT2", "vector", "pointUv"),
    (_COLOR, "FLOAT_COLOR", "color", "color"),
)


class MasterSceneError(ValueError):
    """The requested projection is unsupported or the Blender data does not match it."""


def _require(condition, path, reason):
    if not condition:
        raise MasterSceneError(f"{path}: {reason}")


def _json(value):
    return json.dumps(value, allow_nan=False, sort_keys=True, separators=(",", ":"))


def _profile(decoded: DecodedScene):
    source = decoded.descriptor
    _require(source["schemaVersion"] == 2, "$.schemaVersion",
             f"unsupported CORE-002 version {source['schemaVersion']}; expected 2")
    _require(bpy.app.version[:2] == (4, 5), "Blender API",
             f"unsupported Blender version {bpy.app.version_string}; expected 4.5.x")
    for mesh in source["snapshot"]["meshes"]:
        motion = mesh["motion"]
        if motion["kind"] == "shape-key":
            _require(motion["target"] == "flare", f"mesh {mesh['id']!r}",
                     f"unsupported editable shape-key target {motion['target']!r}; expected flare")
    return source


def _axes(row):
    # Right-handed +90 degrees about X. SourceToLocal, including any reflection
    # and winding/sign repair, already happened in the Core reader.
    x, y, z = row
    return x, -z, y


def _frame(frame):
    x, y, z, w = frame["rotationXYZW"]
    return _axes(frame["translation"]), (w, x, -z, y)


def _matrix(frame):
    translation, rotation = _frame(frame)
    return Matrix.LocRotScale(translation, Quaternion(rotation), None)


def _name(prefix, identifier):
    # Blender's display name is bounded in bytes; the full ID is a separate property.
    label = identifier.encode("utf-8")[:40].decode("utf-8", errors="ignore")
    return f"{prefix} | {label}"


def _collection(parent, name, **metadata):
    collection = bpy.data.collections.new(name)
    parent.children.link(collection)
    _tag(collection, **metadata)
    return collection


def _tag(block, **metadata):
    for key, value in metadata.items():
        block[f"lc_{key}"] = value


def _object(collection, name, data=None, **metadata):
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    _tag(obj, **metadata)
    if data is None:
        obj.empty_display_type = "PLAIN_AXES"
        obj.empty_display_size = 0.025
    return obj


def _place(obj, parent, frame):
    obj.parent = parent
    obj.rotation_mode = "QUATERNION"
    obj.location, obj.rotation_quaternion = _frame(frame)


def _sample(instance):
    return {key: instance[key] for key in ("stage", "bloom", "growth", "timeSeconds")}


def _texture_refs(material, images):
    status = "unbound" if images is None else "packed"
    return [dict(texture, status=status) for texture in material["textures"]]


def _make_image(binding, data):
    # Use Blender's binary pack API on the pinned bytes. Switching off the
    # generated source discards its 1x1 buffer; no image filepath is ever set.
    image = bpy.data.images.new(_name("Map", binding.ref), 1, 1, alpha=True)
    image.source = "FILE"
    image.pack(data=data, data_len=len(data))
    image.colorspace_settings.name = _TEXTURE_INPUTS[binding.role][1]
    image.alpha_mode = "STRAIGHT"
    _tag(image, texture_ref=binding.ref, texture_role=binding.role)
    return image


def _make_material(number, record, images):
    mat = bpy.data.materials.new(_name(f"Material {number}", record["id"]))
    refs = _texture_refs(record, images)
    _tag(mat, material=record["id"], color_encoding=record["colorEncoding"], texture_refs=_json(refs))
    mat.use_fake_user = True  # A declared but unused palette entry must survive saving.
    mat.diffuse_color = record["baseColor"]
    mat.roughness = record["roughness"]
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    shader = tree.nodes.new("ShaderNodeBsdfPrincipled")
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    output.location.x = 360
    shader.inputs["Base Color"].default_value = record["baseColor"]
    shader.inputs["Roughness"].default_value = record["roughness"]
    shader.inputs["Alpha"].default_value = record["baseColor"][3]
    for socket, value in _SHADER_DEFAULTS.items():
        shader.inputs[socket].default_value = value
    tree.links.new(shader.outputs["BSDF"], output.inputs["Surface"])
    if images is not None and refs:
        uv = tree.nodes.new("ShaderNodeUVMap")
        uv.uv_map = _UV
        uv.location = (-580, 0)
        for row, ref in enumerate(refs):
            role = ref["role"]
            texture = tree.nodes.new("ShaderNodeTexImage")
            texture.label = role
            texture.location = (-340, -300 * row)
            texture.projection = "FLAT"
            texture.interpolation = "Linear"
            texture.extension = "REPEAT"
            texture.image = images[ref["ref"]]
            _tag(texture, texture_ref=ref["ref"], texture_role=role)
            tree.links.new(uv.outputs["UV"], texture.inputs["Vector"])
            tree.links.new(texture.outputs["Color"], shader.inputs[_TEXTURE_INPUTS[role][0]])
    return mat


def _authored_attributes(mesh: DecodedMesh):
    return (
        chain.from_iterable(map(_axes, mesh.normals)),
        chain.from_iterable(_axes(row[:3]) for row in mesh.tangents),
        (row[3] for row in mesh.tangents),
        chain.from_iterable(mesh.uv),
        chain.from_iterable(mesh.colors),
    )


def _endpoint(mesh: DecodedMesh):
    return (_axes(tuple(a + b for a, b in zip(point, delta, strict=True)))
            for point, delta in zip(mesh.positions, mesh.deltas, strict=True))


def _point_attribute(data, name, data_type, field, values):
    attr = data.attributes.new(name, data_type, "POINT")
    attr.data.foreach_set(field, array("f", values))


def _make_mesh(name, mesh, motion, material):
    data = bpy.data.meshes.new(name)
    _tag(data, mesh=mesh.identifier, organ=mesh.organ_id, motion=_json(motion))
    data.from_pydata(tuple(map(_axes, mesh.positions)), (), mesh.triangles, shade_flat=False)
    data.materials.append(material)
    for (attr, kind, field, _), values in zip(_ATTRIBUTES, _authored_attributes(mesh), strict=True):
        _point_attribute(data, attr, kind, field, values)
    data.color_attributes.active_color_name = _COLOR
    data.color_attributes.default_color_name = _COLOR
    uv = data.uv_layers.new(name=_UV, do_init=False)
    uv.active = True
    uv.active_render = True
    uv.uv.foreach_set("vector", array("f", chain.from_iterable(
        mesh.uv[index] for index in chain.from_iterable(mesh.triangles))))
    data.normals_split_custom_set_from_vertices(tuple(map(_axes, mesh.normals)))
    if mesh.deltas is not None:
        _point_attribute(data, "lc_flare_delta", "FLOAT_VECTOR", "vector",
                         chain.from_iterable(map(_axes, mesh.deltas)))
    data.update()
    return data


def build_scene(decoded: DecodedScene, *, texture_bindings=None, read_texture=None) -> dict:
    """Construct the active master in an empty startup scene from Core and optional pinned PNG bytes."""
    source = _profile(decoded)
    scene = bpy.context.scene
    _require(not scene.objects and not scene.collection.children, "scene", "expected empty startup scene")
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    assets = _collection(scene.collection, _ASSETS, scope="assets", definition=source["definitionId"],
                         source_frame=source["graph"]["coordinateFrame"], frame=_FRAME)
    _collection(scene.collection, _DIAGNOSTICS, scope="diagnostics")
    images = None if texture_bindings is None else {
        ref: _make_image(binding, read_texture(binding)) for ref, binding in texture_bindings.items()}
    materials = {record["id"]: _make_material(number, record, images)
                 for number, record in enumerate(source["materials"], 1)}
    nodes = source["graph"]["nodes"]
    mesh_records = source["snapshot"]["meshes"]
    static = {}
    for i, instance in enumerate(source["instances"], 1):
        instance_id = instance["id"]
        prefix = f"I{i}"
        name = _name(prefix, instance_id)
        collection = _collection(assets, name, instance=instance_id)
        root = _object(collection, name, kind="instance", instance=instance_id, sample=_json(_sample(instance)))
        _place(root, None, instance["frame"])
        organ_objects = {node["id"]: _object(collection, _name(f"{prefix} O{j}", node["id"]),
                                             kind="organ", instance=instance_id, organ=node["id"],
                                             role=node["role"], lineage=node["lineage"], node=_json(node))
                         for j, node in enumerate(nodes, 1)}
        poses = {pose["organId"]: pose["frame"] for pose in instance["poses"]}
        for node in nodes:
            organ = node["id"]
            _place(organ_objects[organ], organ_objects.get(node["parent"], root), poses.get(organ, node["frame"]))
        for j, (mesh, record) in enumerate(zip(decoded.geometry, mesh_records, strict=True), 1):
            data = static.get(mesh.identifier)
            if data is None:
                data_prefix = f"M{j}" if mesh.deltas is None else f"{prefix} M{j}"
                data = _make_mesh(_name(data_prefix, mesh.identifier), mesh, record["motion"], materials[mesh.material_id])
                if mesh.deltas is None:
                    static[mesh.identifier] = data
            obj = _object(collection, _name(f"{prefix} M{j}", mesh.identifier), data, kind="mesh",
                          instance=instance_id, mesh=mesh.identifier, organ=mesh.organ_id)
            _place(obj, organ_objects[mesh.organ_id], _IDENTITY)
            if mesh.deltas is not None:
                # Shape key state is shared by all users of one mesh datablock.
                # Give each instance its own Basis/flare and leave the key at rest.
                basis = obj.shape_key_add(name="Basis", from_mix=False)
                key = obj.shape_key_add(name="flare", from_mix=False)
                key.relative_key = basis
                key.interpolation = "KEY_LINEAR"
                key.data.foreach_set("co", array("f", chain.from_iterable(_endpoint(mesh))))
    return verify_scene(decoded, texture_bindings=texture_bindings)


def _meta(block, path, **expected):
    for key, value in expected.items():
        _require(block.get(f"lc_{key}") == value, path, f"unexpected lc_{key}")


def _index(blocks, key, path):
    result = {}
    for block in blocks:
        identifier = key(block)
        _require(identifier not in result, path, f"duplicate identity {identifier!r}")
        result[identifier] = block
    return result


def _local(obj, parent, frame, path):
    _require(obj.parent == parent and obj.parent_type == "OBJECT" and obj.matrix_parent_inverse.is_identity,
             path, "parent or parent inverse mismatch")
    _require(obj.animation_data is None and not obj.constraints and not obj.modifiers
             and obj.instance_type == "NONE" and not obj.hide_viewport and not obj.hide_render,
             path, "unexpected animation, modifier, constraint, instancing, or visibility override")
    pos, rotation = _frame(frame)
    location = list(obj.location)
    quaternion = list(obj.rotation_quaternion)
    _require(all(map(isfinite, location)) and all(map(isfinite, quaternion)), path, "nonfinite local transform")
    _require(obj.rotation_mode == "QUATERNION" and location == list(array("f", pos))
             and quaternion == list(array("f", rotation))
             and tuple(obj.scale) == (1, 1, 1) and tuple(obj.delta_scale) == (1, 1, 1)
             and tuple(obj.delta_location) == (0, 0, 0) and tuple(obj.delta_rotation_quaternion) == (1, 0, 0, 0),
             path, "local transform mismatch")
    return {"translation": location, "rotationWXYZ": quaternion}


def _observe_image(image, binding):
    path = f"image {binding.ref!r}"
    _meta(image, path, texture_ref=binding.ref, texture_role=binding.role)
    _require(image.source == "FILE" and image.type == "IMAGE" and not image.filepath
             and not image.is_multiview and len(image.tiles) == 1 and image.tiles[0].number == 1001
             and len(image.packed_files) == 1 and not image.packed_files[0].filepath,
             path, "expected one packed still image with no external path")
    packed = image.packed_files[0].packed_file
    _require(packed is not None and packed.size == binding.byte_length, path, "packed byte length mismatch")
    digest = sha256(packed.data).hexdigest()
    _require(digest == binding.sha256, path, "packed PNG bytes mismatch")
    # Size invokes Blender's image decoder, after the packed layout and bytes
    # have been checked so readback cannot rely on an external image.
    width, height = image.size
    color_space = image.colorspace_settings.name
    _require((width, height) == (binding.width, binding.height) and image.file_format == "PNG",
             path, "packed PNG does not decode at the pinned dimensions")
    _require(color_space == _TEXTURE_INPUTS[binding.role][1] and image.alpha_mode == "STRAIGHT",
             path, "image color space or alpha interpretation mismatch")
    return {"bytes": packed.size, "sha256": digest, "width": width, "height": height, "colorSpace": color_space}


def _expect_link(source, target, path):
    links = target.links
    _require(len(links) == 1 and links[0].is_valid and not links[0].is_muted
             and links[0].from_socket == source and links[0].to_socket == target,
             path, "unexpected shader connection")


def _observed_material(mat, source, images, image_reports):
    path = f"material {source['id']!r}"
    refs = _texture_refs(source, images)
    bound = refs if images is not None else ()
    _meta(mat, path, color_encoding=source["colorEncoding"], texture_refs=_json(refs))
    tree = mat.node_tree
    _require(mat.use_nodes and mat.animation_data is None and tree is not None
             and tree.animation_data is None and len(tree.links) == 1 + 2 * len(bound),
             path, "unexpected Principled material or link count")
    nodes = _index(tree.nodes, lambda node: (
        node.bl_idname, node.get("lc_texture_role") if node.bl_idname == "ShaderNodeTexImage" else None), path)
    expected = {("ShaderNodeBsdfPrincipled", None), ("ShaderNodeOutputMaterial", None)}
    if bound:
        expected.add(("ShaderNodeUVMap", None))
        expected.update(("ShaderNodeTexImage", ref["role"]) for ref in bound)
    _require(nodes.keys() == expected and not any(node.mute for node in nodes.values()),
             path, "unexpected or muted shader nodes")
    shader = nodes["ShaderNodeBsdfPrincipled", None]
    output = nodes["ShaderNodeOutputMaterial", None]
    _require(output.is_active_output and output.target == "ALL", path, "unexpected material output")
    _expect_link(shader.outputs["BSDF"], output.inputs["Surface"], path)
    textures = json.loads(mat["lc_texture_refs"])
    if bound:
        uv = nodes["ShaderNodeUVMap", None]
        _require(uv.uv_map == _UV and not uv.from_instancer, path, "unexpected UV map source")
        for ref in textures:
            role = ref["role"]
            target = shader.inputs[_TEXTURE_INPUTS[role][0]]
            texture = nodes["ShaderNodeTexImage", role]
            texture_path = f"{path}/{role}"
            _meta(texture, texture_path, texture_ref=ref["ref"])
            _require(texture.image == images[ref["ref"]] and texture.projection == "FLAT"
                     and texture.interpolation == "Linear" and texture.extension == "REPEAT",
                     texture_path, "unexpected image binding or sampling")
            _expect_link(uv.outputs["UV"], texture.inputs["Vector"], texture_path)
            _expect_link(texture.outputs["Color"], target, texture_path)
            ref.update(image_reports[ref["ref"]], uvMap=uv.uv_map, socket=target.name)
    base_color = list(shader.inputs["Base Color"].default_value)
    roughness = shader.inputs["Roughness"].default_value
    alpha = shader.inputs["Alpha"].default_value
    defaults = {}
    for socket, expected in _SHADER_DEFAULTS.items():
        value = shader.inputs[socket].default_value
        defaults[socket] = tuple(value) if isinstance(expected, tuple) else value
    _require(base_color == list(array("f", source["baseColor"])) and list(mat.diffuse_color) == base_color
             and roughness == mat.roughness == array("f", [source["roughness"]])[0]
             and alpha == base_color[3] and defaults == _SHADER_DEFAULTS, path, "shader values mismatch")
    return {"id": mat["lc_material"], "shader": shader.bl_idname, "baseColor": base_color,
            "colorEncoding": mat["lc_color_encoding"], "roughness": roughness, "alpha": alpha,
            "adapterShaderDefaults": {socket: list(value) if isinstance(value, tuple) else value
                                      for socket, value in defaults.items()},
            "textures": textures,
            "textureBinding": "packed-native" if bound else "logical-unbound" if refs else "not-applicable"}


def _read_field(items, field, expected, path, typecode="f"):
    wanted = array(typecode, expected)
    actual = array(typecode, [0]) * len(wanted)
    items.foreach_get(field, actual)
    _require(actual == wanted and all(map(isfinite, actual)), path, "ordered values mismatch or not representable")
    return actual


def _digest(values):
    # Canonical little-endian, with equivalent signed zeros represented identically.
    if values.typecode == "f":
        values = array("f", (value or 0.0 for value in values))
    elif sys.byteorder != "little":
        values = values[:]
    if sys.byteorder != "little":
        values.byteswap()
    return sha256(values).hexdigest()


def _observe_attribute(data, name, kind, field, values, path):
    attr = data.attributes.get(name)
    path = f"{path}/{name}"
    _require(attr is not None and attr.domain == "POINT" and attr.data_type == kind,
             path, "attribute missing or type/domain mismatch")
    return _digest(_read_field(attr.data, field, values, path))


def _bounds(points, path):
    lo, hi = [float("inf")] * 3, [float("-inf")] * 3
    for point in points:
        _require(all(map(isfinite, point)), path, "nonfinite Blender bounds")
        for axis, value in enumerate(point):
            lo[axis] = min(lo[axis], value)
            hi[axis] = max(hi[axis], value)
    _require(all(map(isfinite, lo)), path, "missing Blender bounds")
    return {"min": lo, "max": hi}


def _union(bounds):
    return {key: [choose(item[key][axis] for item in bounds) for axis in range(3)]
            for key, choose in (("min", min), ("max", max))}


def _observe_keys(data, mesh, positions, path):
    keys = data.shape_keys
    if mesh.deltas is None:
        _require(keys is None, path, "static mesh has shape keys")
        return {"status": "not-applicable", "reason": "static mesh"}
    _require(keys is not None and keys.use_relative and keys.animation_data is None
             and list(keys.key_blocks.keys()) == ["Basis", "flare"], path, "unexpected shape-key structure")
    basis, flare = keys.key_blocks
    _require(keys.reference_key == basis and flare.relative_key == basis and flare.value == 0
             and flare.slider_min == 0 and flare.slider_max == 1 and flare.interpolation == "KEY_LINEAR"
             and not flare.mute and not flare.vertex_group, path, "unexpected flare settings")
    basis_values = _read_field(basis.data, "co", positions, f"{path}/Basis")
    endpoint = _read_field(flare.data, "co", chain.from_iterable(_endpoint(mesh)), f"{path}/flare")
    deltas = _observe_attribute(data, "lc_flare_delta", "FLOAT_VECTOR", "vector",
                                chain.from_iterable(map(_axes, mesh.deltas)), path)
    return {"status": "editable-key", "basis": basis.name, "name": flare.name, "value": flare.value,
            "relativeKey": flare.relative_key.name, "interpolation": flare.interpolation,
            "sliderRange": [flare.slider_min, flare.slider_max], "muted": flare.mute,
            "basisSha256": _digest(basis_values), "endpointSha256": _digest(endpoint), "deltaSha256": deltas}


def _observe_mesh(data, mesh, motion, material, path):
    _meta(data, path, mesh=mesh.identifier, organ=mesh.organ_id, motion=_json(motion))
    _require(len(data.vertices) == len(mesh.positions) and len(data.polygons) == len(mesh.triangles)
             and len(data.loops) == 3 * len(mesh.triangles), path, "mesh topology counts mismatch")
    _require(list(data.materials) == [material], path, "material datablock slots mismatch")
    _require(all(poly.use_smooth and poly.material_index == 0 and poly.loop_start == 3 * i and poly.loop_total == 3
                 for i, poly in enumerate(data.polygons)), path, "face ranges, shading or material indices mismatch")
    _require(all(0 < poly.area < float("inf") for poly in data.polygons), path,
             "triangle area not representable in Blender mesh storage")
    edges = {tuple(sorted(pair)) for a, b, c in mesh.triangles for pair in ((a, b), (b, c), (c, a))}
    _require(len(data.edges) == len(edges), path, "mesh edge count mismatch")
    for edge in data.edges:
        pair = tuple(sorted(edge.vertices))
        _require(pair in edges, path, "mesh edges mismatch")
        edges.remove(pair)
    indices = _read_field(data.loops, "vertex_index", chain.from_iterable(mesh.triangles), f"{path}/indices", "i")
    positions = _read_field(data.vertices, "co", chain.from_iterable(map(_axes, mesh.positions)), f"{path}/positions")
    components = iter(positions)
    points = tuple(zip(components, components, components, strict=True))
    attributes = {label: _observe_attribute(data, attr, kind, field, values, path)
                  for (attr, kind, field, label), values in zip(_ATTRIBUTES, _authored_attributes(mesh), strict=True)}
    _require(list(data.uv_layers.keys()) == [_UV] and data.uv_layers[_UV].active
             and data.uv_layers[_UV].active_render, path, "UV layer mismatch")
    _require(list(data.color_attributes.keys()) == [_COLOR]
             and data.color_attributes.active_color_name == _COLOR
             and data.color_attributes.default_color_name == _COLOR, path, "color layer mismatch")
    loop_uv = _read_field(data.uv_layers[_UV].uv, "vector", chain.from_iterable(mesh.uv[i] for i in indices), f"{path}/UVMap")
    _require(data.has_custom_normals and len(data.corner_normals) == len(indices), path, "missing split custom normals")
    for normal, i in zip(data.corner_normals, indices, strict=True):
        # Blender encodes corner normals in a quantized local basis. The named
        # point normal above, not this approximated corner value, is authoritative.
        _require(all(isclose(a, b, abs_tol=3e-4) for a, b in zip(normal.vector, _axes(mesh.normals[i]), strict=True)),
                 path, "decoded corner normals mismatch")
    motion_data = _observe_keys(data, mesh, positions, path)
    fields = {"position": _digest(positions), "indices": _digest(indices), "cornerUv": _digest(loop_uv), **attributes}
    return points, {"id": data["lc_mesh"], "organId": data["lc_organ"], "vertexCount": len(data.vertices),
                    "indexCount": len(indices), "triangleCount": len(data.polygons),
                    "materialSlots": [slot["lc_material"] for slot in data.materials],
                    "localBounds": _bounds(points, path), "orderedSha256": fields,
                    "sourceMotion": json.loads(data["lc_motion"]), "shapeKey": motion_data}


def _object_identity(obj):
    kind = obj.get("lc_kind")
    field = {"instance": "lc_instance", "organ": "lc_organ", "mesh": "lc_mesh"}.get(kind)
    return kind, obj.get(field) if field else None


def _world(obj, expected, depsgraph, path):
    actual = obj.evaluated_get(depsgraph).matrix_world
    _require(all(isfinite(a) and isfinite(b) and isclose(a, b, rel_tol=2e-6, abs_tol=2e-7)
                 for a, b in zip(chain.from_iterable(actual), chain.from_iterable(expected), strict=True)),
             path, "world transform mismatch")
    return actual


def _verify_instance(collection, instance, nodes, decoded, materials, observed, depsgraph):
    instance_id = collection["lc_instance"]
    path = f"instance {instance_id!r}"
    _require(not collection.children, path, "unexpected nested collections")
    objects = _index(collection.objects, _object_identity, path)
    expected = {("instance", instance_id)} | {("organ", node["id"]) for node in nodes} | {
        ("mesh", mesh.identifier) for mesh in decoded.geometry}
    _require(objects.keys() == expected, path, "object identities or counts mismatch")
    _require(all(obj.get("lc_instance") == instance_id and tuple(obj.users_collection) == (collection,)
                 and obj.type == ("MESH" if kind == "mesh" else "EMPTY")
                 for (kind, _), obj in objects.items()), path, "object kind or collection membership mismatch")
    root = objects["instance", instance_id]
    _meta(root, path, sample=_json(_sample(instance)))
    local = _local(root, None, instance["frame"], path)
    world_root = _matrix(instance["frame"])
    _world(root, world_root, depsgraph, path)
    poses = {pose["organId"]: pose["frame"] for pose in instance["poses"]}
    frames = {node["id"]: (node["parent"], poses.get(node["id"], node["frame"])) for node in nodes}
    worlds = {None: world_root}

    def organ_world(identifier):
        if identifier not in worlds:
            parent, frame = frames[identifier]
            worlds[identifier] = organ_world(parent) @ _matrix(frame)
        return worlds[identifier]

    organs = []
    for node in nodes:
        identifier, parent = node["id"], node["parent"]
        organ = objects["organ", identifier]
        organ_path = f"{path}/organ {identifier!r}"
        _meta(organ, organ_path, role=node["role"], lineage=node["lineage"], node=_json(node))
        organ_local = _local(organ, root if parent is None else objects["organ", parent], frames[identifier][1], organ_path)
        _world(organ, organ_world(identifier), depsgraph, organ_path)
        organs.append({"id": organ["lc_organ"], "role": organ["lc_role"], "lineage": organ["lc_lineage"],
                       "parentOrganId": organ.parent.get("lc_organ"),
                       "pose": "replacement" if identifier in poses else "graph-local", "local": organ_local})

    bindings = []
    for mesh, record in zip(decoded.geometry, decoded.descriptor["snapshot"]["meshes"], strict=True):
        obj = objects["mesh", mesh.identifier]
        mesh_path = f"{path}/mesh {mesh.identifier!r}"
        _meta(obj, mesh_path, organ=mesh.organ_id)
        _local(obj, objects["organ", mesh.organ_id], _IDENTITY, mesh_path)
        material = materials[mesh.material_id]
        _require(len(obj.material_slots) == 1 and obj.material_slots[0].link == "DATA"
                 and obj.material_slots[0].material == material, mesh_path, "object material slot mismatch")
        owner = None if mesh.deltas is None else instance_id
        key = mesh.identifier, owner
        data = obj.data
        if key in observed:
            stored, points, _ = observed[key]
            _require(data == stored, mesh_path, "unchanged static meshes must share their exact source datablock")
        else:
            points, snapshot = _observe_mesh(data, mesh, record["motion"], material, mesh_path)
            observed[key] = data, points if owner is None else None, snapshot
        matrix = _world(obj, organ_world(mesh.organ_id), depsgraph, mesh_path)
        bindings.append({"id": obj["lc_mesh"], "organId": obj.parent["lc_organ"], "datablockOwnerInstanceId": owner,
                         "worldBounds": _bounds((matrix @ Vector(point) for point in points), mesh_path)})
    return {"id": root["lc_instance"], "sample": json.loads(root["lc_sample"]), "local": local, "organs": organs,
            "meshes": bindings, "worldBounds": _union([binding["worldBounds"] for binding in bindings])}


def verify_scene(decoded: DecodedScene, *, texture_bindings=None) -> dict:
    """Observe the active scene against Core and optional pinned texture metadata, without source image files."""
    source = _profile(decoded)
    scene = bpy.context.scene
    _require(len(bpy.data.scenes) == 1 and not bpy.data.libraries and scene.camera is None
             and not bpy.data.cameras and not bpy.data.lights and not bpy.data.texts and not scene.collection.objects,
             "scene", "unexpected scene, linked library, camera, light, text or root object")
    _require(scene.unit_settings.system == "METRIC" and scene.unit_settings.scale_length == 1,
             "scene", "expected meter units")
    collections = {collection.name: collection for collection in scene.collection.children}
    _require(collections.keys() == {_ASSETS, _DIAGNOSTICS}, "scene", "asset and diagnostic roots mismatch")
    assets, diagnostics = collections[_ASSETS], collections[_DIAGNOSTICS]
    _meta(assets, _ASSETS, scope="assets", definition=source["definitionId"],
          source_frame=source["graph"]["coordinateFrame"], frame=_FRAME)
    _meta(diagnostics, _DIAGNOSTICS, scope="diagnostics")
    _require(not assets.objects and not diagnostics.objects and not diagnostics.children,
             "scene", "unexpected assets-root or diagnostic contents")
    instance_collections = _index(assets.children, lambda item: item.get("lc_instance"), _ASSETS)
    _require(instance_collections.keys() == {instance["id"] for instance in source["instances"]}, _ASSETS,
             "instance collection identities mismatch")
    _require(len(bpy.data.collections) == len(instance_collections) + 2 and len(bpy.data.objects) == len(scene.objects),
             "scene", "unowned collection or object")
    materials = _index(bpy.data.materials, lambda mat: mat.get("lc_material"), "materials")
    _require(materials.keys() == {record["id"] for record in source["materials"]}, "materials", "identities mismatch")
    images, image_reports = None, None
    if texture_bindings is not None:
        images = _index(bpy.data.images, lambda image: image.get("lc_texture_ref"), "images")
        _require(images.keys() == texture_bindings.keys(), "images", "unexpected, unbound, or missing image")
        image_reports = {ref: _observe_image(images[ref], binding) for ref, binding in texture_bindings.items()}
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    material_reports = [_observed_material(materials[record["id"]], record, images, image_reports)
                        for record in source["materials"]]
    nodes = source["graph"]["nodes"]
    observed = {}
    instances = [_verify_instance(instance_collections[item["id"]], item, nodes, decoded, materials, observed, depsgraph)
                 for item in source["instances"]]
    datablocks = {data.as_pointer() for data, _, _ in observed.values()}
    _require(len(datablocks) == len(observed) == len(bpy.data.meshes),
             "scene", "unexpected mesh datablock alias or unowned data")
    keys = [data.shape_keys.as_pointer() for data, _, _ in observed.values() if data.shape_keys is not None]
    _require(len(set(keys)) == len(keys) == len(bpy.data.shape_keys), "scene", "shape key datablocks are not independent")

    meshes = []
    instance_ids = [item["id"] for item in instances]
    for mesh in decoded.geometry:
        owners = [None] if mesh.deltas is None else instance_ids
        meshes.append({"id": mesh.identifier, "sharing": "exact-static" if mesh.deltas is None else "instance-local",
                       "datablocks": [dict(observed[mesh.identifier, owner][2], ownerInstanceId=owner) for owner in owners]})
    return {
        "schemaVersion": source["schemaVersion"], "definitionId": assets["lc_definition"],
        "coordinateFrame": assets["lc_frame"], "sourceCoordinateFrame": assets["lc_source_frame"], "lengthUnit": "m",
        "counts": {"instances": len(instances), "organObjects": sum(len(item["organs"]) for item in instances),
                   "organRoles": dict(Counter(organ["role"] for item in instances for organ in item["organs"])),
                   "meshObjects": sum(len(item["meshes"]) for item in instances), "meshDatablocks": len(datablocks),
                   "shapeKeyDatablocks": len(keys), "materials": len(materials), "objects": len(scene.objects),
                   "cameraObjects": 0, "lightObjects": 0, "diagnosticObjects": len(diagnostics.objects)},
        "bounds": _union([item["worldBounds"] for item in instances]),
        "instances": instances, "meshes": meshes, "materials": material_reports,
        "dispositions": {
            "motion": {"status": "not-applicable", "reason": "authored poses and editable rest keys; no motion evaluated"},
            "textureResolution": (
                {"status": "packed", "reason": "verified packed PNG bytes and editable UV-to-Principled connections"}
                if images else {"status": "unavailable", "reason": "only unbound logical references are supplied"}
                if any(item["textures"] for item in material_reports)
                else {"status": "not-applicable", "reason": "source has no logical texture references"}
            ),
            "opticalEquivalence": {
                "status": "unavailable",
                "reason": ("packed material inputs only; no renderer proof" if images
                           else "raw Principled inputs and vertex attributes only; no renderer proof"),
            },
            "crossJobCache": {"status": "unavailable", "reason": "sharing is scoped to exact static data within this master"},
        },
    }
