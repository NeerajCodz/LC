"""Local, static Blender study and independent saved-mesh readback of original Tulip R4."""

import argparse
from array import array
from collections import Counter
from hashlib import file_digest, sha256
import json
from math import fsum, isfinite
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector


SCHEMA = "lc.tulip-r4-pilot/1"
STAGE = "stamens-original-R4"
UNIT = "authored-R"
VERSION = (4, 5, 18)
BUILD_HASH = "4b433dc91dcc"
ROLE = "local-candidate"
VERTEX_COUNT = 16731
FACE_COUNT = 33458
MESH_NAME = "Original Tulip R4 | welded shell"
OWNER_PREFIX = "tulip-original/"
SEAMS = {
    "leaf/lower": 32,
    "leaf/upper": 30,
    **{f"tepal/{whorl}/{slot}": 8 for whorl in ("outer", "inner") for slot in range(3)},
    "pistil": 32,
    **{f"stamen/{slot}": 6 for slot in range(6)},
}
SEAMS = {OWNER_PREFIX + owner: size for owner, size in SEAMS.items()}
OWNERS = {*SEAMS, *(OWNER_PREFIX + name for name in ("stem", "planting-cut", "receptacle"))}
ATTRIBUTES = {
    "vertexIds": ("lc_point_id", "POINT"),
    "vertexOwners": ("lc_point_owner", "POINT"),
    "faceIds": ("lc_face_id", "FACE"),
    "faceOwners": ("lc_face_owner", "FACE"),
}
VIEWS = {"whole-plant": (3, -7, 2.2), "head-macro": (2, -3, 7)}
LIMITATIONS = (
    "One editable welded mesh; organ identities are metadata, not separate objects. "
    "Above-ground authored-R geometry at one static construction checkpoint, not a life stage, "
    "cultivar or physical scale validation. Neutral authored lighting and material are not measured "
    "appearance or optics. Private inspection only; no asset or redistribution clearance."
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def canonical(value):
    return json.dumps(value, allow_nan=False, sort_keys=True, separators=(",", ":"))


def digest(path):
    with path.open("rb") as stream:
        return file_digest(stream, "sha256").hexdigest()


def triples(values):
    items = iter(values)
    return zip(items, items, items, strict=True)


def read_source(path, source_digest):
    raw = path.read_bytes()
    require(sha256(raw).hexdigest() == source_digest, "neutral source SHA-256 mismatch")
    source = json.loads(raw)
    require(source.get("schema") == SCHEMA, "wrong neutral schema")
    require(source.get("stage") == STAGE, "expected native original R4, not a donor checkpoint")
    require(source.get("authoredUnit") == UNIT, "wrong authored unit")

    positions = source["positions"]
    require(len(positions) == 3 * VERTEX_COUNT, "wrong original R4 point count")
    require(all(type(v) in (int, float) and isfinite(v) for v in positions),
            "nonfinite or nonnumeric authored position")
    # The neutral decimal encoding must decode to the original Float32 words.
    authored = array("f", positions)
    require(all(v == f for v, f in zip(positions, authored, strict=True)),
            "neutral coordinates are not exact Float32 values")
    # Proper rotation from authored Y-up to Blender Z-up, determinant +1, scale 1.
    coordinates = array("f", (v for x, y, z in triples(authored) for v in (x, -z, y)))
    triangles = source["triangles"]
    require(len(triangles) == 3 * FACE_COUNT, "wrong original R4 face count")
    require(all(type(i) is int and 0 <= i < VERTEX_COUNT for i in triangles),
            "invalid authored triangle index")

    for prefix, marker, size in (("vertex", "/v/", VERTEX_COUNT), ("face", "/f/", FACE_COUNT)):
        ids, owners = source[prefix + "Ids"], source[prefix + "Owners"]
        require(len(ids) == len(owners) == size and set(owners) == OWNERS,
                f"wrong R4 {prefix} identity/owner counts")
        require(all(type(i) is str and i.startswith(owner + marker)
                    for i, owner in zip(ids, owners, strict=True)) and len(set(ids)) == size,
                f"invalid or duplicate {prefix} IDs")
    seams = source["seams"]
    require([entry["owner"] for entry in seams] == list(SEAMS), "wrong R4 seam owners or order")
    for entry in seams:
        count = SEAMS[entry["owner"]]
        rim = entry["rim"]
        require(len(rim) == len(entry["edges"]) == count and len(set(rim)) == count
                and all(type(i) is int and 0 <= i < VERTEX_COUNT for i in rim),
                f"invalid seam rim for {entry['owner']}")
    return source, coordinates, array("i", triangles)


def lookup(source):
    return {key: sorted(set(source[key])) for key in ATTRIBUTES}


def store_identities(mesh, source):
    table = lookup(source)
    mesh["lc_lookup_json"] = canonical(table)
    mesh["lc_seams_json"] = canonical(source["seams"])
    for key, (name, domain) in ATTRIBUTES.items():
        codes = {value: i for i, value in enumerate(table[key])}
        attribute = mesh.attributes.new(name, "INT", domain)
        attribute.data.foreach_set("value", array("i", (codes[value] for value in source[key])))


def read_identities(mesh, source):
    table = json.loads(mesh["lc_lookup_json"])
    require(mesh["lc_lookup_json"] == canonical(lookup(source)), "canonical identity lookup mismatch")
    restored = {}
    for key, (name, domain) in ATTRIBUTES.items():
        attribute = mesh.attributes.get(name)
        size = len(source[key])
        require(attribute and attribute.data_type == "INT" and attribute.domain == domain
                and len(attribute.data) == size, f"missing or malformed {name} attribute")
        codes = array("i", [0]) * size
        attribute.data.foreach_get("value", codes)
        choices = table[key]
        require(all(0 <= i < len(choices) for i in codes), f"out-of-range {name} code")
        restored[key] = [choices[i] for i in codes]
        require(restored[key] == source[key], f"ordered {key} mismatch")
    return restored


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def inspect_topology(mesh, coordinates, triangles, identities, seams):
    points = list(triples(coordinates))
    directed = {}
    links = [{} for _ in points]
    volumes = []
    for face, (a, b, c) in enumerate(triples(triangles)):
        p, q, r = points[a], points[b], points[c]
        u = tuple(q[i] - p[i] for i in range(3))
        v = tuple(r[i] - p[i] for i in range(3))
        require(any(cross(u, v)), f"flat or collapsed triangle {face}")
        volumes.append(sum(x * y for x, y in zip(p, cross(q, r), strict=True)))
        for i, j, k in ((a, b, c), (b, c, a), (c, a, b)):
            require((i, j) not in directed, f"duplicate directed edge {i}->{j}")
            directed[i, j] = face
            links[i][j] = k

    require(all((b, a) in directed for a, b in directed), "open or inconsistently oriented shell")
    edges = {(a, b) for a, b in directed if a < b}
    actual_edges = {tuple(sorted(edge.vertices)) for edge in mesh.edges}
    require(len(mesh.edges) == len(edges) and actual_edges == edges,
            "stored mesh edges differ from oriented face edges")
    for link in links:
        require(len(link) >= 3, "unused or nonmanifold vertex")
        start = neighbor = next(iter(link))
        for step in range(len(link)):
            neighbor = link.get(neighbor)
            require(neighbor is not None and (neighbor == start) == (step == len(link) - 1),
                    "nonmanifold vertex link")

    seen, pending = {0}, [0]
    while pending:
        for neighbor in links[pending.pop()]:
            if neighbor not in seen:
                seen.add(neighbor)
                pending.append(neighbor)
    require(len(seen) == len(points), "expected one connected welded component")
    volume = fsum(volumes) / 6
    require(isfinite(volume) and volume > 0, "not outward oriented (reflected or reversed shell)")

    face_ids, face_owners = identities["faceIds"], identities["faceOwners"]
    witnessed = set()
    seam_counts = {}
    for seam in seams:
        owner, rim = seam["owner"], seam["rim"]
        retained_owner = OWNER_PREFIX + ("stem" if owner.startswith(OWNER_PREFIX + "leaf/") else "receptacle")
        for a, b, witness in zip(rim, rim[1:] + rim[:1], seam["edges"], strict=True):
            inserted, retained = directed.get((a, b)), directed.get((b, a))
            edge = (min(a, b), max(a, b))
            require(inserted is not None and retained is not None and edge not in witnessed
                    and face_ids[inserted] == witness["insertedFace"]
                    and face_ids[retained] == witness["retainedFace"]
                    and face_owners[inserted] == owner and face_owners[retained] == retained_owner,
                    f"invalid oriented seam witness for {owner} edge {a}->{b}")
            witnessed.add(edge)
        seam_counts[owner] = len(rim)
    require(witnessed == {
        (a, b) for a, b in edges
        if face_owners[directed[a, b]] != face_owners[directed[b, a]]
        and (face_owners[directed[a, b]] in SEAMS or face_owners[directed[b, a]] in SEAMS)
    }, "feature ownership boundary not accounted for by native seams")
    return {
        "vertices": len(points), "faces": len(mesh.polygons), "edges": len(edges),
        "components": 1, "signedVolume": volume, "ownerCounts": dict(Counter(face_owners)),
        "seamEdgeCounts": seam_counts,
    }


def inspect_mesh(scene, source, coordinates, triangles, source_digest):
    require(scene.unit_settings.system == "NONE" and scene.unit_settings.scale_length == 1,
            "authored-R is uncalibrated; the scene must not apply a unit scale")
    meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    require(len(meshes) == len(bpy.data.meshes) == 1, "expected one editable native R4 mesh")
    obj = meshes[0]
    mesh = obj.data
    require(obj.name == mesh.name == MESH_NAME and obj.parent is None and not obj.modifiers
            and mesh.shape_keys is None and obj.matrix_world == Matrix.Identity(4),
            "mesh identity, topology stack or unscaled object transform changed")
    require(mesh["lc_source_sha256"] == source_digest and mesh["lc_stage"] == STAGE
            and mesh["lc_units"] == UNIT, "saved source binding, stage or units mismatch")
    require(len(mesh.vertices) == VERTEX_COUNT and len(mesh.polygons) == FACE_COUNT
            and len(mesh.loops) == 3 * FACE_COUNT, "saved mesh dimensions mismatch")

    observed_coordinates = array("f", [0]) * len(coordinates)
    mesh.vertices.foreach_get("co", observed_coordinates)
    require(memoryview(observed_coordinates).cast("B") == memoryview(coordinates).cast("B"),
            "ordered Float32 positions differ from proper authored rotation")
    observed_triangles = array("i", [0]) * len(triangles)
    mesh.loops.foreach_get("vertex_index", observed_triangles)
    require(observed_triangles == triangles
            and all(poly.loop_start == 3 * i and poly.loop_total == 3
                    for i, poly in enumerate(mesh.polygons)), "ordered triangle winding differs")
    identities = read_identities(mesh, source)
    require(mesh["lc_seams_json"] == canonical(source["seams"]), "saved seam witnesses mismatch")
    result = inspect_topology(mesh, observed_coordinates, observed_triangles, identities,
                              json.loads(mesh["lc_seams_json"]))
    return {
        **result,
        "exactFloat32Positions": True, "exactOrderedTriangles": True,
        "exactPointIds": True, "exactPointOwners": True,
        "exactFaceIds": True, "exactFaceOwners": True, "exactSeamWitnesses": True,
    }


def extents(points):
    points = iter(points)
    low = list(next(points))
    high = low.copy()
    for point in points:
        for axis, value in enumerate(point):
            if value < low[axis]:
                low[axis] = value
            if value > high[axis]:
                high[axis] = value
    return Vector(low), Vector(high)


def add_camera(scene, name, points, direction):
    direction = Vector(direction).normalized()
    rotation = (-direction).to_track_quat("-Z", "Y")
    inverse = rotation.inverted()
    low, high = extents(inverse @ Vector(p) for p in points)
    size = high - low
    scale = 1.16 * max(size.x, size.y)
    camera = bpy.data.cameras.new(name)
    camera.type = "ORTHO"
    camera.ortho_scale = scale
    obj = bpy.data.objects.new(name, camera)
    obj.rotation_euler = rotation.to_euler()
    obj.location = rotation @ ((low + high) / 2) + direction * (2 * scale + size.z)
    scene.collection.objects.link(obj)
    return obj


def setup_study(scene, mesh, source, coordinates, triangles):
    points = list(triples(coordinates))
    head_owners = SEAMS.keys() - {OWNER_PREFIX + "leaf/lower", OWNER_PREFIX + "leaf/upper"}
    head_owners.add(OWNER_PREFIX + "receptacle")
    head_indices = {i for owner, tri in zip(source["faceOwners"], triples(triangles), strict=True)
                    if owner in head_owners for i in tri}
    scene.camera = add_camera(scene, "whole-plant", points, VIEWS["whole-plant"])
    add_camera(scene, "head-macro", (points[i] for i in sorted(head_indices)), VIEWS["head-macro"])

    material = bpy.data.materials.new("Authored neutral gray | not measured")
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    diffuse = tree.nodes.new("ShaderNodeBsdfDiffuse")
    diffuse.inputs["Color"].default_value = (0.34, 0.34, 0.34, 1)
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(diffuse.outputs["BSDF"], output.inputs["Surface"])
    mesh.materials.append(material)

    low, high = extents(points)
    target = (low + high) / 2
    span = (high - low).length
    for name, offset, power, size in (
        ("Neutral key", (0.82, -0.60, 1.04), 36, 0.9),
        ("Neutral fill", (-0.89, -0.3, 0.43), 18, 1.1),
        ("Neutral rim", (0.22, 0.78, 0.92), 30, 0.8),
    ):
        lamp = bpy.data.lights.new(name, "AREA")
        lamp.energy = power * span * span
        lamp.size = size * span
        obj = bpy.data.objects.new(name, lamp)
        obj.location = target + Vector(offset) * span
        obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(obj)
    scene.world = bpy.data.worlds.new("Neutral studio world")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (0.18, 0.18, 0.18, 1)
    background.inputs["Strength"].default_value = 0.35
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.cycles.seed = 0
    scene.render.resolution_x = scene.render.resolution_y = 768
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    scene["lc_study_limitations"] = LIMITATIONS


def create(args, source, coordinates, triangles):
    require(not args.blend.exists(), "study .blend already exists")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "NONE"
    scene.unit_settings.scale_length = 1
    mesh = bpy.data.meshes.new(MESH_NAME)
    mesh.from_pydata(list(triples(coordinates)), [], list(triples(triangles)))
    mesh["lc_source_sha256"] = args.source_sha256
    mesh["lc_stage"] = STAGE
    mesh["lc_units"] = UNIT
    store_identities(mesh, source)
    obj = bpy.data.objects.new(MESH_NAME, mesh)
    scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    inspect_mesh(scene, source, coordinates, triangles, args.source_sha256)
    setup_study(scene, mesh, source, coordinates, triangles)
    require(bpy.ops.wm.save_as_mainfile(filepath=str(args.blend)) == {"FINISHED"}, "Blender save failed")


def render_views(scene, directory):
    require(scene.render.engine == "CYCLES" and scene.cycles.device == "CPU", "not a CPU Cycles scene")
    require(not any((directory / f"{name}.{ext}").exists() for name in VIEWS for ext in ("exr", "png")),
            "study render output already exists")
    directory.mkdir(parents=True, exist_ok=True)
    settings = scene.render.image_settings
    images = []
    for name in VIEWS:
        camera = scene.objects.get(name)
        require(camera and camera.type == "CAMERA" and camera.data.type == "ORTHO", f"missing camera {name}")
        scene.camera = camera
        exr, png = directory / f"{name}.exr", directory / f"{name}.png"
        settings.file_format = "OPEN_EXR"
        settings.color_mode = "RGB"
        settings.color_depth = "32"
        settings.exr_codec = "ZIP"
        scene.render.filepath = str(exr)
        require(bpy.ops.render.render(write_still=True) == {"FINISHED"}, f"Cycles render failed: {name}")
        # Create the display PNG from this render's linear EXR, without rendering twice.
        image = bpy.data.images.load(str(exr), check_existing=False)
        try:
            settings.file_format = "PNG"
            settings.color_mode = "RGB"
            settings.color_depth = "8"
            image.save_render(filepath=str(png), scene=scene)
        finally:
            bpy.data.images.remove(image)
        images.append({
            "camera": name, "mode": "CYCLES_CPU", "orthographicScale": camera.data.ortho_scale,
            "cameraMatrixWorld": [list(row) for row in camera.matrix_world],
            "files": {p.suffix[1:]: {"name": p.name, "sha256": digest(p)} for p in (png, exr)},
        })
    return images


def readback(args, source, coordinates, triangles, blender):
    require(not args.receipt.exists(), "readback receipt already exists")
    blend_digest = digest(args.blend)
    require(bpy.ops.wm.open_mainfile(filepath=str(args.blend), load_ui=False, use_scripts=False) == {"FINISHED"},
            "clean Blender reopen failed")
    scene = bpy.context.scene
    require(scene["lc_study_limitations"] == LIMITATIONS, "saved study scope label mismatch")
    mesh = inspect_mesh(scene, source, coordinates, triangles, args.source_sha256)
    renders = render_views(scene, args.render_dir)
    receipt = {
        "schema": "lc.tulip-r4-blender-readback/1", "blender": blender,
        "sourceSha256": args.source_sha256, "blendSha256": blend_digest,
        "stage": STAGE, "authoredUnit": UNIT, "coordinateTransform": "(x, y, z) -> (x, -z, y)",
        "limitations": LIMITATIONS, "mesh": mesh, "renders": renders,
        "renderSettings": {
            "resolution": [scene.render.resolution_x, scene.render.resolution_y],
            "resolutionPercentage": scene.render.resolution_percentage,
            "samples": scene.cycles.samples, "denoising": scene.cycles.use_denoising,
            "viewTransform": scene.view_settings.view_transform,
        },
    }
    with args.receipt.open("x", encoding="utf-8") as stream:
        json.dump(receipt, stream, allow_nan=False, indent=2, sort_keys=True)
        stream.write("\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for command in ("create", "readback"):
        sub = commands.add_parser(command)
        sub.add_argument("--source", required=True, type=Path)
        sub.add_argument("--blend", required=True, type=Path)
        sub.add_argument("--source-sha256", required=True)
        sub.add_argument("--blender-role", required=True, choices=(ROLE,))
        if command == "readback":
            sub.add_argument("--receipt", required=True, type=Path)
            sub.add_argument("--render-dir", required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    require(bpy.app.background, "expected fresh background Blender processes")
    observed_version = tuple(bpy.app.version)
    observed_hash = bpy.app.build_hash.decode("ascii")
    require((observed_version, observed_hash) == (VERSION, BUILD_HASH),
            f"expected local candidate {VERSION} / {BUILD_HASH}, got {observed_version} / {observed_hash}")
    for name, value in vars(args).items():
        if isinstance(value, Path):
            setattr(args, name, value.resolve())
    require(args.source != args.blend and args.blend.suffix == ".blend", "expected distinct .blend output")
    source, positions, triangles = read_source(args.source, args.source_sha256)
    if args.command == "create":
        create(args, source, positions, triangles)
    else:
        readback(args, source, positions, triangles, {
            "role": args.blender_role, "version": list(observed_version), "buildHash": observed_hash,
        })


if __name__ == "__main__":
    main()
