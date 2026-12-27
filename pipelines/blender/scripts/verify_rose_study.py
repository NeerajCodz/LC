"""Compare a reopened, unmodified study .blend against its neutral input.

Run from the Blender CLI with the saved file already open and --input pointing
at the original packed study directory. This does not save to the .blend.
"""

import argparse
import hashlib
import json
from pathlib import Path
import sys

import bpy
import numpy as np


def require(condition, description):
    if not condition:
        raise ValueError(description)


def read_attr(collection, field, dtype, width):
    out = np.empty((len(collection), width), dtype=dtype)
    collection.foreach_get(field, out.ravel())
    return out


def as_blender(a):
    # Neutral +Y up and +Z front -> Blender +Z up and -Y front.
    return a[..., [0, 2, 1]] * [1, -1, 1]


def verify(input_dir):
    source = json.loads((input_dir / "scene.json").read_text(encoding="utf-8"))
    binary = (input_dir / "geometry.bin").read_bytes()
    sha = hashlib.sha256(binary).hexdigest()
    require(sha == source["geometrySha256"], "input digest")
    scene = bpy.context.scene
    require(scene["lc_bloom"] == source["bloom"], "pose key")
    require(scene["lc_geometry_sha256"] == sha, "embedded input digest")
    require(scene.unit_settings.system == "METRIC" and scene.unit_settings.scale_length == 1,
            "authored metre scale")
    require(not bpy.data.libraries and not bpy.data.actions and not bpy.data.texts,
            "cannot depend on linked libraries, animation or embedded scripts")
    require(not any(i.source in {"FILE", "SEQUENCE", "MOVIE", "TILED"} for i in bpy.data.images),
            "cannot depend on external textures")
    require(not any(obj.type in {"CAMERA", "LIGHT"} for obj in scene.objects),
            "asset file must not contain the review setup")
    collection = bpy.data.collections["LC Rose Study"]
    objects = {obj["lc_organ_id"]: obj for obj in collection.all_objects if obj.type == "MESH"}
    owners = {record["id"]: record for record in source["organs"]}
    require(len(objects) == len(owners) == len(source["organs"]) == 67, "owner IDs and count")
    require(objects.keys() == owners.keys(), "owner identity")
    anchors = {}

    def anchor(id_):
        if id_ not in anchors:
            owner = owners[id_]
            parent = owner["parent"]
            origin = np.zeros(3) if parent is None else anchor(parent)
            anchors[id_] = origin + as_blender(np.asarray(owner["translation"]))
        return anchors[id_]

    max_position_error = 0.0
    min_corner_dot = 1.0
    max_tangent_length_error = max_tangent_normal_dot = 0.0
    vertices = triangles = tangent_corners = 0
    for id_, expected in owners.items():
        obj = objects[id_]
        mesh = obj.data
        parent = expected["parent"]
        require(obj.parent == (None if parent is None else objects[parent]), f"{id_}: parent link")
        require(obj["lc_role"] == expected["role"], f"{id_}: organ role")
        require(obj["lc_lineage"] == expected["lineage"], f"{id_}: authored/correction lineage")
        require(mesh.users == 1 and mesh.library is None and not obj.modifiers and mesh.shape_keys is None,
                f"{id_}: independent editable static mesh")
        require(len(mesh.materials) == 1 and mesh.materials[0] is not None, f"{id_}: material slot")
        require(np.array_equal(np.asarray(obj.matrix_world)[:3, :3], np.eye(3)), f"{id_}: world basis")
        require(mesh.uv_layers.active.name == "LC Chart" and mesh.uv_layers["LC Chart"].active_render,
                f"{id_}: active chart")

        def buffer(name, width, dtype="<f4"):
            decl = expected["buffers"][name]
            return np.frombuffer(binary, dtype=dtype, count=decl["count"],
                                 offset=decl["offset"]).reshape(-1, width)

        position = read_attr(mesh.vertices, "co", np.float32, 3)
        require(np.array_equal(position, as_blender(buffer("positions", 3))), f"{id_}: local points")
        world = position.astype(float) + np.asarray(obj.matrix_world.translation)
        expected_world = as_blender(buffer("positions", 3)) + anchor(id_)
        error = float(np.max(np.linalg.norm(world - expected_world, axis=1)))
        require(error <= 5e-8, f"{id_}: world point drift {error} m")
        max_position_error = max(max_position_error, error)
        ids = buffer("triangles", 1, "<u4").ravel()
        require(len(mesh.polygons) * 3 == len(ids), f"{id_}: triangles")
        require(np.array_equal(read_attr(mesh.polygons, "loop_total", np.int32, 1),
                               np.full((len(ids) // 3, 1), 3)), f"{id_}: non-triangle")
        require(np.array_equal(read_attr(mesh.loops, "vertex_index", np.int32, 1).ravel(), ids),
                f"{id_}: ordered winding and physical indices")
        for label, channel in (("LC Chart", "chartUv"), ("LC Botanical", "botanicalUv")):
            uv = read_attr(mesh.uv_layers[label].uv, "vector", np.float32, 2)
            require(np.array_equal(uv, buffer(channel, 2)), f"{id_}: {label}")
        raw = as_blender(buffer("normals", 3))[ids]
        actual = read_attr(mesh.corner_normals, "vector", np.float32, 3)
        require(mesh.has_custom_normals, f"{id_}: authored custom corner normals")
        dots = np.sum(raw * actual, axis=1) / np.linalg.norm(raw, axis=1) / np.linalg.norm(actual, axis=1)
        dot = float(np.min(dots))
        require(dot >= 0.9999, f"{id_}: corner normal direction drift {dot}")
        min_corner_dot = min(dot, min_corner_dot)

        chart = buffer("chartUv", 2).reshape(-1, 3, 2).astype(np.float64)
        u = chart[:, 1] - chart[:, 0]
        v = chart[:, 2] - chart[:, 0]
        orientation = np.sign(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0])
        require(np.all(orientation != 0), f"{id_}: degenerate chart triangle")
        mesh.calc_tangents(uvmap="LC Chart")
        tangent = read_attr(mesh.loops, "tangent", np.float32, 3)
        signs = read_attr(mesh.loops, "bitangent_sign", np.float32, 1).reshape(-1, 3)
        require(np.all(signs == orientation[:, None]), f"{id_}: tangent handedness")
        length_error = float(np.max(np.abs(np.linalg.norm(tangent, axis=1) - 1)))
        normal_dot = float(np.max(np.abs(np.sum(tangent * actual, axis=1))))
        require(length_error < 2e-6 and normal_dot < 2e-6, f"{id_}: invalid tangent frame")
        max_tangent_length_error = max(max_tangent_length_error, length_error)
        max_tangent_normal_dot = max(max_tangent_normal_dot, normal_dot)
        tangent_corners += len(tangent)
        mesh.free_tangents()

        pigment = mesh.color_attributes.get("LC Pigment")
        if "pigment" in expected["buffers"]:
            require(pigment is not None and pigment.domain == "POINT" and pigment.data_type == "FLOAT_COLOR",
                    f"{id_}: point pigment attribute")
            rgba = read_attr(pigment.data, "color", np.float32, 4)
            require(np.array_equal(rgba[:, :3], buffer("pigment", 3)) and np.all(rgba[:, 3] == 1),
                    f"{id_}: authored pigment values")
        else:
            require(pigment is None, f"{id_}: unexpected pigment")
        vertices += len(position)
        triangles += len(ids) // 3

    # Prove an actual in-memory edit in the reopened asset, without saving it.
    petal = next(obj for obj in objects.values() if obj["lc_role"] == "petal")
    root = next(obj for obj in objects.values() if obj.parent is None)
    original_root = root.data.vertices[0].co.copy()
    before = petal.data.vertices[0].co.x
    petal.data.vertices[0].co.x += 0.0001
    require(abs(petal.data.vertices[0].co.x - before - 0.0001) < 1e-8
            and root.data.vertices[0].co == original_root, "independent organ edit")
    print(json.dumps({"status": "passed", "bloom": source["bloom"], "organs": len(objects),
                      "vertices": vertices, "triangles": triangles,
                      "maxWorldPositionDriftM": max_position_error, "minCornerNormalCosine": min_corner_dot,
                      "tangentCorners": tangent_corners, "maxTangentLengthError": max_tangent_length_error,
                      "maxTangentNormalDot": max_tangent_normal_dot,
                      "geometrySha256": sha, "independentOrganEdit": True, "savedChanges": False}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    verify(args.input)


if __name__ == "__main__":
    main()
