"""Author and independently reopen one private editable R4 relative shape key."""

import argparse
from array import array
import importlib.util
import json
from math import isfinite
from pathlib import Path
import sys

import bpy
from mathutils import Matrix


# Reuse the historical pilot's neutral R4 parser, identity attributes and seam
# oracle without changing the pilot or writing Python caches into the checkout.
sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location(
    "lc_tulip_r4_static_pilot", HERE.parent / "original-r4-blender-pilot" / "blender-pilot.py"
)
static = importlib.util.module_from_spec(spec)
spec.loader.exec_module(static)
require = static.require

COMMIT = "8fcd0d01d8b6dd7132c3b0ff57efc465e066c87d"
NEUTRAL_SHA256 = "f03b971ab83f8386062f45e76f980ebfed1d39e8780cf7fe0686a53f81151c98"
MESH_NAME = "Original Tulip R4 | editable cup study"
KEY_NAME = "cup-inward-2"
WEIGHTS = [0.25, 0.5, 0.75, 0, 1]
SOURCE_SCHEMA = "lc.tulip-r4-editable-key-source/1"
READBACK_SCHEMA = "lc.tulip-r4-editable-key-readback/1"
SCOPE = "Five independent weights on original above-ground authored-R geometry. No timeline, lifecycle, calibrated scale, or between-sample evidence. Private local study only."


def rotate(p):
    return array("f", (v for x, y, z in static.triples(p) for v in (x, -z, y)))


def authored(p):
    return [v for x, y, z in static.triples(p) for v in (x, z, -y)]


def words_equal(a, b):
    return memoryview(a).cast("B") == memoryview(b).cast("B")


def coordinates(elements):
    co = array("f", [0]) * (3 * len(elements))
    elements.foreach_get("co", co)
    return co


def triangle_order(mesh, triangles):
    require(len(mesh.vertices) == static.VERTEX_COUNT
            and len(mesh.polygons) == static.FACE_COUNT and len(mesh.loops) == len(triangles),
            "wrong R4 mesh dimensions")
    observed = array("i", [0]) * len(triangles)
    mesh.loops.foreach_get("vertex_index", observed)
    require(observed == triangles and all(poly.loop_total == 3 and poly.loop_start == 3 * i
                                          for i, poly in enumerate(mesh.polygons)),
            "ordered R4 triangle winding differs")


def edge_order(mesh):
    ordered = array("i", [0]) * (2 * len(mesh.edges))
    mesh.edges.foreach_get("vertices", ordered)
    return ordered


def identity_codes(mesh):
    codes = []
    for name, domain in static.ATTRIBUTES.values():
        values = mesh.attributes.get(name)
        require(values and values.domain == domain and values.data_type == "INT",
                f"missing evaluated identity: {name}")
        data = array("i", [0]) * len(values.data)
        values.data.foreach_get("value", data)
        codes.append(data)
    return codes


def load_source(directory, key_sha256):
    source, basis, triangles = static.read_source(directory / "neutral-r4.json", NEUTRAL_SHA256)
    path = directory / "key-source.json"
    require(static.digest(path) == key_sha256, "exact key source SHA-256 mismatch")
    key = json.loads(path.read_bytes())
    require(key["schema"] == SOURCE_SCHEMA and key["sourceCommit"] == COMMIT
            and key["neutralSha256"] == NEUTRAL_SHA256 and key["key"] == KEY_NAME
            and key["weights"] == WEIGHTS, "wrong pinned Tulip key or weights")
    positions = key["positions"]
    require(len(positions) == len(basis)
            and all(type(v) in (int, float) and isfinite(v) for v in positions),
            "invalid target coordinates")
    target = array("f", positions)
    require(all(v == x for v, x in zip(positions, target, strict=True)),
            "target coordinates are not exact Float32 values")
    target = rotate(target)
    protected = key["protectedIndices"]
    require(len(protected) == static.VERTEX_COUNT - 5426
            and all(type(i) is int and 0 <= i < static.VERTEX_COUNT for i in protected)
            and protected == sorted(set(protected)), "invalid ordered protected index set")
    base_bytes, target_bytes = memoryview(basis).cast("B"), memoryview(target).cast("B")
    n = 3 * basis.itemsize
    actual = [i for i in range(static.VERTEX_COUNT)
              if base_bytes[n * i:n * (i + 1)] == target_bytes[n * i:n * (i + 1)]]
    require(actual == protected, "target changed a protected index or missed a free one")
    pins = set(protected)
    require(all(i in pins for seam in source["seams"] for i in seam["rim"]),
            "unprotected welded seam")
    return source, basis, target, triangles, protected


def inspect(scene, source, basis, target, triangles, key_sha256):
    require(scene.unit_settings.system == "NONE" and scene.unit_settings.scale_length == 1,
            "authored R must remain unscaled")
    require(len(scene.objects) == len(bpy.data.objects) == len(bpy.data.meshes) == 1,
            "expected only the editable welded R4 mesh")
    obj = next(iter(scene.objects))
    require(obj.type == "MESH" and obj.parent is None and not obj.modifiers and not obj.constraints
            and obj.matrix_world == Matrix.Identity(4) and not obj.show_only_shape_key,
            "unexpected mesh stack, isolation or object transform")
    mesh = obj.data
    require(obj.name == mesh.name == MESH_NAME and mesh.users == 1
            and not bpy.data.libraries and scene["lc_scope"] == SCOPE,
            "expected one local editable study")
    require(mesh["lc_source_commit"] == COMMIT and mesh["lc_neutral_sha256"] == NEUTRAL_SHA256
            and mesh["lc_key_sha256"] == key_sha256 and mesh["lc_stage"] == static.STAGE
            and mesh["lc_units"] == static.UNIT, "saved mesh source binding differs")
    keys = mesh.shape_keys
    require(keys and keys.use_relative and [block.name for block in keys.key_blocks] == ["Basis", KEY_NAME]
            and len(bpy.data.shape_keys) == 1, "expected Basis plus one relative key")
    base, key = keys.key_blocks
    require(keys.reference_key == base and key.relative_key == base and key.value == 0
            and key.slider_min == 0 and key.slider_max == 1 and not key.mute and not key.vertex_group,
            "relative key must start at neutral with full [0,1] weight and no mask")
    require(not bpy.data.actions and not scene.timeline_markers
            and all(getattr(idblock, "animation_data", None) is None
                    for idblock in (scene, obj, mesh, keys)), "unexpected timeline, driver or action")
    require(words_equal(coordinates(mesh.vertices), basis)
            and words_equal(coordinates(base.data), basis)
            and words_equal(coordinates(key.data), target), "stored Float32 mesh or key blocks differ")
    triangle_order(mesh, triangles)
    identities = static.read_identities(mesh, source)
    require(mesh["lc_seams_json"] == static.canonical(source["seams"]), "stored seam witness mismatch")
    ownership = json.loads(mesh["lc_seams_json"])
    summary = static.inspect_topology(mesh, basis, triangles, identities, ownership)
    static.inspect_topology(mesh, target, triangles, identities, ownership)
    return obj, summary


def create(blend, source, basis, target, triangles, key_sha256):
    require(not blend.exists(), "private .blend already exists")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "NONE"
    scene.unit_settings.scale_length = 1
    scene["lc_scope"] = SCOPE
    mesh = bpy.data.meshes.new(MESH_NAME)
    mesh.from_pydata(list(static.triples(basis)), [], list(static.triples(triangles)))
    mesh["lc_source_commit"] = COMMIT
    mesh["lc_neutral_sha256"] = NEUTRAL_SHA256
    mesh["lc_key_sha256"] = key_sha256
    mesh["lc_stage"] = static.STAGE
    mesh["lc_units"] = static.UNIT
    static.store_identities(mesh, source)
    obj = bpy.data.objects.new(MESH_NAME, mesh)
    scene.collection.objects.link(obj)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    obj.shape_key_add(name="Basis", from_mix=False)
    key = obj.shape_key_add(name=KEY_NAME, from_mix=False)
    mesh.shape_keys.use_relative = True
    key.data.foreach_set("co", target)
    obj.active_shape_key_index = 1
    bpy.context.view_layer.update()
    inspect(scene, source, basis, target, triangles, key_sha256)
    require(bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=False) == {"FINISHED"},
            "Blender save failed")


def readback(blend, receipt, source, basis, target, triangles, protected, key_sha256, blender):
    require(not receipt.exists(), "private readback already exists")
    blend_sha256 = static.digest(blend)
    require(bpy.ops.wm.open_mainfile(filepath=str(blend), load_ui=False, use_scripts=False) == {"FINISHED"},
            "clean Blender reopen failed")
    obj, mesh = inspect(bpy.context.scene, source, basis, target, triangles, key_sha256)
    ordered_edges = edge_order(obj.data)
    identities = identity_codes(obj.data)
    key = obj.data.shape_keys.key_blocks[KEY_NAME]
    samples = []
    for weight in WEIGHTS:
        key.value = weight
        require(key.value == weight, f"sample weight clamped: {weight}")
        depsgraph = bpy.context.evaluated_depsgraph_get()
        evaluated = obj.evaluated_get(depsgraph)
        sampled = evaluated.to_mesh(preserve_all_data_layers=True, depsgraph=depsgraph)
        try:
            triangle_order(sampled, triangles)
            require(edge_order(sampled) == ordered_edges and identity_codes(sampled) == identities,
                    f"evaluated edges, IDs or owners changed at {weight}")
            p = coordinates(sampled.vertices)
            require(all(isfinite(x) for x in p), f"nonfinite evaluated coordinate at {weight}")
            # A relative multiply-add can canonicalize zero without moving the point.
            # The two stored key blocks and saved mesh separately require exact words.
            require(all(p[3*i + k] == basis[3*i + k] for i in protected for k in range(3)),
                    f"evaluated protected coordinate changed at {weight}")
            samples.append({"weight": weight, "positions": authored(p)})
        finally:
            evaluated.to_mesh_clear()
    result = {
        "schema": READBACK_SCHEMA, "blender": blender, "sourceCommit": COMMIT,
        "neutralSha256": NEUTRAL_SHA256, "keySha256": key_sha256, "blendSha256": blend_sha256,
        "exactStoredBasis": True, "exactStoredTarget": True, "exactOrderedTopology": True,
        "exactOrderedIdentities": True, "exactSeamWitnesses": True, "noAnimationData": True,
        "mesh": mesh, "samples": samples,
    }
    with receipt.open("x", encoding="utf-8") as stream:
        json.dump(result, stream, allow_nan=False, separators=(",", ":"))
        stream.write("\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("create", "readback"))
    parser.add_argument("--directory", required=True, type=Path)
    parser.add_argument("--key-sha256", required=True)
    parser.add_argument("--blender-role", required=True, choices=(static.ROLE,))
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    version, build = tuple(bpy.app.version), bpy.app.build_hash.decode("ascii")
    require(bpy.app.background and sys.platform == "win32"
            and (version, build) == (static.VERSION, static.BUILD_HASH),
            f"expected background Windows Blender {static.VERSION}/{static.BUILD_HASH}, got {version}/{build}")
    directory = args.directory.resolve(strict=True)
    require(not str(directory).startswith("\\\\") and directory.is_dir()
            and not any((d / ".git").exists() for d in (directory, *directory.parents)),
            "private output must be local and outside Git checkouts")
    source, basis, target, triangles, protected = load_source(directory, args.key_sha256)
    blend = directory / "tulip-r4-cup-inward-2.blend"
    if args.command == "create":
        create(blend, source, basis, target, triangles, args.key_sha256)
    else:
        readback(blend, directory / "key-readback.json", source, basis, target, triangles, protected,
                 args.key_sha256, {"role": args.blender_role, "version": version, "buildHash": build})


if __name__ == "__main__":
    main()
