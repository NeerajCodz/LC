"""Private editable bristle comparison on the byte-pinned static all-bract mesh."""
import hashlib
import json
import math
import re
import sys
from pathlib import Path

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector


BUILD = "4b433dc91dcc"
BASELINE = "b6f1872d8602a98458ab3e5a26ff95870b4a5748a448a856d50a8bbf077c7da7"
REGIONS = ("stem", "pedicel", "calyx", "bud", "bract", "leaf")
SUBJECT = "Borage | static indexed carrier"
BRISTLES = "Bristles | toggle render visibility"
TAPER = (1.0, 0.52, 0.035)
MACRO_HEAD = "borage-original/cluster/2/"
MACRO_STALK = "borage-preview/stalk/2"
CONTRAST = 0.035
MIN_VISIBLE_STRANDS = 4


def digest(content):
    return hashlib.sha256(content).hexdigest()


def seal(value):
    return digest(json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode())


def read_pinned(path, expected):
    content = path.read_bytes()
    if digest(content) != expected:
        raise ValueError(f"Refusing altered native input: {path.name}")
    return json.loads(content)


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b, strict=True))


def pigment(owner, vertex):
    # Coordinates come from existing vertex charts. This is authored color,
    # not image projection or a change to carrier positions, normals, or faces.
    if owner.startswith("borage-fork/collar/") or re.fullmatch(r"borage-preview/stalk/[1-6]", owner):
        return (0.175, 0.072, 0.046)
    if owner.endswith(("/stem", "/leaf-node")) or owner == "borage-preview/stalk/0":
        return (0.142, 0.108, 0.052)
    if "/cyme/bract/" in owner or "/lower-leaf/" in owner:
        return (0.103, 0.174, 0.054)
    if "/faucal-scale/" in owner or owner.endswith("/filament"):
        return (0.61, 0.57, 0.42)
    if owner.endswith("/anther") or "/immature-staminal-pad/" in owner:
        return (0.038, 0.017, 0.047)
    if "/gynoecium/" in owner:
        return (0.19, 0.23, 0.103)
    if "/corolla/petal/" in owner or owner.endswith("/corolla/tube"):
        k = int(owner.split("/")[2])
        return (0.133 + 0.009 * k, 0.193 + 0.008 * k, 0.57)
    if "/young-corolla/" in owner or owner == "borage-original/cluster/6/corolla":
        return (0.20, 0.27, 0.105)

    green, wine = (0.135, 0.22, 0.064), (0.090, 0.031, 0.024)
    if vertex.startswith(owner + "/v/"):
        station = vertex[len(owner) + 3:].split("/")
        if len(station) == 3 and station[0] in {"outer", "roll"}:
            j = int(station[2])
            if owner == "borage-original/cluster/5/calyx":
                phase = 5 * (math.tau * j / 48 - 0.19)
                return mix(green, wine, (0.5 + 0.5 * math.cos(phase)) ** 11)
            if owner.startswith("borage-original/cluster/6/calyx/sepal/"):
                phase = math.tau * j / 20
                return mix(green, wine, (0.5 + 0.5 * math.cos(phase)) ** 18)
            if "/sepal/" in owner:
                center = 3 if owner.startswith("borage-original/cluster/4/") else 2
                return mix(green, wine, 0.82 if j == center else 0.06)
    return green


def material(name, color, roughness, color_attribute=None):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = mat.diffuse_color
    shader.inputs["Roughness"].default_value = roughness
    if color_attribute:
        vertex_colors = mat.node_tree.nodes.new("ShaderNodeVertexColor")
        vertex_colors.layer_name = color_attribute
        mat.node_tree.links.new(vertex_colors.outputs["Color"], shader.inputs["Base Color"])
    return mat


def make_subject(data, positions, triangles, collection):
    mesh = bpy.data.meshes.new(SUBJECT)
    mesh.from_pydata(positions.tolist(), (), triangles.tolist(), shade_flat=False)
    if mesh.validate(clean_customdata=False):
        raise ValueError("Native construction would repair, not preserve, the indexed carrier")
    vertices, face_owners = data["vertexIds"], data["faceOwners"]
    colors = [(*pigment(owner, vertices[i]), 1) for owner, face in zip(face_owners, triangles, strict=True) for i in face]
    mesh.color_attributes.new(name="Study pigment", type="FLOAT_COLOR", domain="CORNER").data.foreach_set(
        "color", np.asarray(colors, dtype=np.float32).ravel()
    )
    mesh.materials.append(material("Authored tissue pigment", (0.15, 0.19, 0.08), 0.61, "Study pigment"))
    owner_names = sorted(set(face_owners))
    owner_indices = {name: i for i, name in enumerate(owner_names)}
    put_attribute(mesh, "lc_owner", "INT", "FACE", "value", [owner_indices[o] for o in face_owners])
    mesh["lc_owner_names"] = json.dumps(owner_names)
    mesh["lc_baseline_sha256"] = BASELINE
    obj = bpy.data.objects.new(SUBJECT, mesh)
    collection.objects.link(obj)
    return obj


def put_attribute(data, name, kind, domain, prop, values):
    data.attributes.new(name=name, type=kind, domain=domain).data.foreach_set(prop, values)


def read_values(collection, prop, dtype, width=1):
    result = np.empty(len(collection) * width, dtype=dtype)
    collection.foreach_get(prop, result)
    return result if width == 1 else result.reshape((-1, width))


def hair_batches(samples):
    regions = np.asarray(samples["regions"])
    roots, bends, tips, bary = (
        np.asarray(samples[key], dtype=np.float32).reshape((-1, 3))
        for key in ("roots", "bends", "tips", "barycentric")
    )
    faces = np.asarray(samples["faceIndices"], dtype=np.int32)
    radius = np.asarray(samples["radii"], dtype=np.float32)
    if set(regions) != set(REGIONS) or len({len(x) for x in (regions, roots, bends, tips, bary, faces, radius)}) != 1:
        raise ValueError("Inconsistent neutral bristle buffers or region coverage")
    points = np.stack((roots, bends, tips), axis=1)
    radii = (radius[:, None] * np.asarray(TAPER)).astype(np.float32)
    for region in REGIONS:
        select = regions == region
        yield region, points[select], radii[select], faces[select], bary[select]


def make_hairs(samples, subject, collection):
    mat = material("Pale flax bristles", (0.72, 0.66, 0.52), 0.47)
    for region, points, radii, faces, bary in hair_batches(samples):
        name = f"Bristles | {region}"
        curves = bpy.data.hair_curves.new(name)
        curves.add_curves([3] * len(points))
        curves.set_types(type="CATMULL_ROM")
        curves.position_data.foreach_set("vector", points.ravel())
        put_attribute(curves, "radius", "FLOAT", "POINT", "value", radii.ravel())
        put_attribute(curves, "lc_source_face", "INT", "CURVE", "value", faces)
        put_attribute(curves, "lc_root_barycentric", "FLOAT_VECTOR", "CURVE", "vector", bary.ravel())
        curves.materials.append(mat)
        obj = bpy.data.objects.new(name, curves)
        obj.parent = subject
        collection.objects.link(obj)


def geometry_readback(positions, triangles, samples):
    subject = bpy.data.objects[SUBJECT]
    mesh = subject.data
    p = read_values(mesh.vertices, "co", np.float32, 3)
    index = read_values(mesh.loops, "vertex_index", np.int32).reshape((-1, 3))
    starts = read_values(mesh.polygons, "loop_start", np.int32)
    sizes = read_values(mesh.polygons, "loop_total", np.int32)
    if (p.tobytes() != positions.tobytes() or not np.array_equal(index, triangles)
            or not np.array_equal(starts, np.arange(0, 3 * len(triangles), 3)) or not np.all(sizes == 3)
            or subject.matrix_world != Matrix.Identity(4) or subject.modifiers):
        raise ValueError("Reopened carrier differs from pinned Float32 positions or ordered triangles")

    report = {}
    for region, points, radii, faces, bary in hair_batches(samples):
        obj = bpy.data.objects[f"Bristles | {region}"]
        curves = obj.data
        native = read_values(curves.position_data, "vector", np.float32, 3).reshape((-1, 3, 3))
        widths = read_values(curves.attributes["radius"].data, "value", np.float32).reshape((-1, 3))
        carriers = read_values(curves.attributes["lc_source_face"].data, "value", np.int32)
        weights = read_values(curves.attributes["lc_root_barycentric"].data, "vector", np.float32, 3)
        offsets = read_values(curves.curve_offset_data, "value", np.int32)
        if (obj.type != "CURVES" or obj.parent != subject or obj.matrix_world != Matrix.Identity(4)
                or obj.modifiers or not np.array_equal(offsets, np.arange(0, 3 * len(points) + 1, 3))
                or native.tobytes() != points.tobytes() or widths.tobytes() != radii.tobytes()
                or not np.array_equal(carriers, faces) or weights.tobytes() != bary.tobytes()
                or not np.all(np.isfinite(native)) or not np.all(np.diff(widths, axis=1) < 0)
                or not np.all(widths > 0) or not np.all((0 <= carriers) & (carriers < len(triangles)))
                or not np.all((0 <= weights) & (weights <= 1))
                or not np.all(np.abs(weights.sum(axis=1) - 1) <= 2e-7)):
            raise ValueError(f"Reopened {region} curves lost their topology, taper, or source anchors")
        segments = np.diff(native.astype(np.float64), axis=1)
        length = np.linalg.norm(segments, axis=2).sum(axis=1)
        if not np.all((length > 0) & (widths[:, 0] <= 0.055 * length)):
            raise ValueError(f"Reopened {region} geometry is too thick for fine bristles")
        expected_roots = np.einsum("ni,nij->nj", weights, p[index[carriers]], dtype=np.float64)
        root_error = np.linalg.norm(native[:, 0] - expected_roots, axis=1)
        max_error = float(root_error.max())
        if not max_error <= 1e-7:
            raise ValueError(f"Reopened {region} bristle roots left their actual native carrier: {max_error}")
        report[region] = {
            "curves": len(curves.curves), "control_points": len(curves.points),
            "max_root_error_authored_units": max_error,
            "base_radius_range_authored_units": [float(widths[:, 0].min()), float(widths[:, 0].max())],
            "maximum_base_radius_to_path_length": float((widths[:, 0] / length).max()),
            "positions_sha256": digest(native.tobytes()), "radii_sha256": digest(widths.tobytes()),
        }
    return {
        "vertices": len(p), "triangles": len(index),
        "carrier_position_f32le_sha256": digest(p.astype("<f4", copy=False).tobytes()),
        "carrier_index_u16le_sha256": digest(index.astype("<u2").tobytes()),
        "carrier_bounds_float32": {"min": p.min(axis=0).tolist(), "max": p.max(axis=0).tolist()},
        "radius_factors_root_bend_tip": TAPER, "by_region": report,
    }


def make_camera(collection, name, points, normal, up, resolution, margin):
    normal = Vector(normal).normalized()
    right = Vector(up).cross(normal).normalized()
    up = normal.cross(right)
    basis = Matrix((right, up, normal))
    projection = points @ np.asarray(basis, dtype=np.float64).T
    low, high = projection.min(axis=0), projection.max(axis=0)
    extent = high - low
    width, height = resolution
    ortho = margin * max(extent[0], extent[1] * width / height)
    center = Vector((low + high) / 2)
    center.z = high[2] + 0.75
    camera_data = bpy.data.cameras.new(name)
    camera_data.type = "ORTHO"
    # Ortho scale is the wider render dimension, not always horizontal.
    camera_data.ortho_scale = ortho * max(1, height / width)
    camera_data.clip_start = 0.001
    camera_data.clip_end = 5
    camera = bpy.data.objects.new(name, camera_data)
    camera.matrix_world = Matrix.Translation(basis.transposed() @ center) @ basis.transposed().to_4x4()
    collection.objects.link(camera)
    return camera


def world_and_lights(collection):
    world = bpy.data.worlds.new("Neutral overcast environment")
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    ambient = nodes["Background"]
    ambient.inputs["Color"].default_value = (0.29, 0.31, 0.31, 1)
    ambient.inputs["Strength"].default_value = 0.37
    background = nodes.new("ShaderNodeBackground")
    background.label = "Neutral unfocused backdrop"
    background.inputs["Color"].default_value = (0.051, 0.056, 0.052, 1)
    background.inputs["Strength"].default_value = 0.52
    ray, switch = nodes.new("ShaderNodeLightPath"), nodes.new("ShaderNodeMixShader")
    links.new(ray.outputs["Is Camera Ray"], switch.inputs[0])
    links.new(ambient.outputs[0], switch.inputs[1])
    links.new(background.outputs[0], switch.inputs[2])
    links.new(switch.outputs[0], nodes["World Output"].inputs["Surface"])
    for name, direction, energy, angle, color in (
        ("Soft daylight key", (-0.7, 1.2, 0.6), 1.50, 25, (1.0, 0.96, 0.90)),
        ("Open shade fill", (0.2, 0.4, -1.2), 0.45, 34, (0.90, 0.94, 1.0)),
        ("Diffuse rim", (1.0, 0.58, 0.40), 1.05, 24, (1.0, 0.98, 0.93)),
    ):
        data = bpy.data.lights.new(name, "SUN")
        data.energy, data.angle, data.color = energy, math.radians(angle), color
        obj = bpy.data.objects.new(name, data)
        obj.rotation_euler = (-Vector(direction)).to_track_quat("-Z", "Y").to_euler()
        collection.objects.link(obj)
    return world


def setup_scene(scene, collections, camera, world, resolution, samples):
    for col in collections:
        scene.collection.children.link(col)
    scene.world, scene.camera = world, camera
    render = scene.render
    render.engine = "CYCLES"
    render.resolution_x, render.resolution_y = resolution
    render.resolution_percentage = 100
    render.pixel_aspect_x = render.pixel_aspect_y = 1
    render.use_border = render.film_transparent = False
    render.image_settings.file_format = "PNG"
    render.image_settings.color_mode, render.image_settings.color_depth = "RGB", "8"
    render.dither_intensity = 0
    cycles = scene.cycles
    cycles.device, cycles.samples, cycles.seed = "CPU", samples, 95051
    cycles.use_animated_seed = cycles.use_adaptive_sampling = cycles.use_denoising = False
    scene.cycles_curves.shape = "THICK"
    scene.cycles_curves.subdivisions = 3
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "None"
    scene.view_settings.exposure, scene.view_settings.gamma = 0, 1
    render.filepath = "//"  # The paired PNGs are never the editable file's render target.


def camera_and_settings(scene):
    render, cycles, view = scene.render, scene.cycles, scene.view_settings
    camera = scene.camera
    lights = sorted((obj for obj in scene.objects if obj.type == "LIGHT"), key=lambda o: o.name)
    materials = {
        mat for obj in scene.objects if obj.type in {"MESH", "CURVES"} for mat in obj.data.materials
    }
    return {
        "camera": {"name": camera.name, "matrix_world": [list(row) for row in camera.matrix_world],
                   "type": camera.data.type, "ortho_scale": camera.data.ortho_scale,
                   "clip": [camera.data.clip_start, camera.data.clip_end]},
        "lights": [{"name": obj.name, "type": obj.data.type, "energy": obj.data.energy,
                    "angle": obj.data.angle, "color": list(obj.data.color),
                    "matrix_world": [list(row) for row in obj.matrix_world]} for obj in lights],
        "world": {n.name: {"color": list(n.inputs["Color"].default_value),
                           "strength": n.inputs["Strength"].default_value}
                  for n in scene.world.node_tree.nodes if n.type == "BACKGROUND"},
        "materials": {m.name: {"base_color": list(m.diffuse_color),
                               "roughness": m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value}
                      for m in sorted(materials, key=lambda mat: mat.name)},
        "frame": scene.frame_current, "engine": render.engine, "device": cycles.device,
        "samples": cycles.samples, "seed": cycles.seed, "animated_seed": cycles.use_animated_seed,
        "adaptive_sampling": cycles.use_adaptive_sampling, "denoising": cycles.use_denoising,
        "cycles_curves_shape": scene.cycles_curves.shape, "cycles_curves_subdivisions": scene.cycles_curves.subdivisions,
        "resolution_px": [render.resolution_x, render.resolution_y], "scale_pct": render.resolution_percentage,
        "pixel_aspect": [render.pixel_aspect_x, render.pixel_aspect_y], "border": render.use_border,
        "transparent": render.film_transparent, "file_format": render.image_settings.file_format,
        "color": [render.image_settings.color_mode, render.image_settings.color_depth],
        "display": scene.display_settings.display_device, "view_transform": view.view_transform,
        "look": view.look, "exposure": view.exposure, "gamma": view.gamma, "dither": render.dither_intensity,
    }


def render_pair(scene, hair, output, label):
    bpy.context.window.scene = scene
    settings = camera_and_settings(scene)
    rendered = {}
    for visible, tag in ((False, "without-bristles"), (True, "with-bristles")):
        path = output / f"{label}-{tag}.png"
        if path.exists():
            raise FileExistsError(f"Refusing to overwrite {path}")
        original = scene.render.filepath
        try:
            hair.hide_render = not visible
            scene.render.filepath = str(path)
            bpy.context.view_layer.update()
            if camera_and_settings(scene) != settings:
                raise RuntimeError("A non-hair camera, light, pigment, or render setting changed between controls")
            if bpy.ops.render.render(write_still=True) != {"FINISHED"}:
                raise RuntimeError(f"Could not render {path.name}")
        finally:
            scene.render.filepath = original
            hair.hide_render = False
        rendered[tag] = {"file": path.name, "sha256": digest(path.read_bytes())}
    return {"settings": settings, "settings_sha256": seal(settings), "renders": rendered}


def luminance(path, expected):
    image = bpy.data.images.load(str(path), check_existing=False)
    try:
        image.colorspace_settings.name = "Non-Color"  # Compare actual display PNG sample values.
        width, height = image.size
        if [width, height] != expected:
            raise ValueError(f"Unexpected render dimensions: {path.name}")
        rgba = np.empty(width * height * 4, dtype=np.float32)
        image.pixels.foreach_get(rgba)
        return rgba.reshape(height, width, 4)[:, :, :3] @ np.array((0.2126, 0.7152, 0.0722), np.float32)
    finally:
        bpy.data.images.remove(image)


def macro_contrast(scene, pair, output, owners):
    width, height = pair["settings"]["resolution_px"]
    without, with_hair = (
        luminance(output / pair["renders"][tag]["file"], [width, height])
        for tag in ("without-bristles", "with-bristles")
    )
    background = float(np.median(without[:12, :12]))
    delta = with_hair - without
    # Only count a brighter pixel over unchanged background, more than one
    # pixel from base tissue and along a projected strand. This rejects
    # silhouette AA differences or shading unrelated to the visible shafts.
    clear = np.abs(without - background) <= (1.5 / 255)
    interior = np.zeros_like(clear)
    interior[1:-1, 1:-1] = np.logical_and.reduce([
        clear[y:height - 2 + y, x:width - 2 + x] for y in range(3) for x in range(3)
    ])
    signal = interior & (delta >= CONTRAST)
    claimed = set()
    report = {}
    for region in ("calyx", "pedicel"):
        curves = bpy.data.objects[f"Bristles | {region}"].data
        points = read_values(curves.position_data, "vector", np.float32, 3).reshape((-1, 3, 3))
        faces = read_values(curves.attributes["lc_source_face"].data, "value", np.int32)
        witnesses = []
        for path, face in zip(points, faces, strict=True):
            owner = owners[face]
            if not (owner.startswith(MACRO_HEAD) if region == "calyx" else owner == MACRO_STALK):
                continue
            xy = [world_to_camera_view(scene, scene.camera, Vector(point)) for point in path]
            candidates = set()
            for a, b in zip(xy[:-1], xy[1:], strict=True):
                steps = max(2, math.ceil(2 * math.hypot(width * (a.x - b.x), height * (a.y - b.y))))
                for j in range(steps + 1):
                    q = a.lerp(b, j / steps)
                    x0, y0 = math.floor(q.x * width), math.floor(q.y * height)
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            x, y = x0 + dx, y0 + dy
                            if 0 <= x < width and 0 <= y < height and signal[y, x] and (x, y) not in claimed:
                                candidates.add((x, y))
            if not candidates:
                continue
            # Select one representative pixel, claim the whole local trace so
            # nearby/projectively overlapping strands cannot reuse the signal.
            x, y = max(candidates, key=lambda pixel: (delta[pixel[1], pixel[0]], pixel))
            witnesses.append({"source_face": int(face), "xy_from_lower_left": [x, y], "luma_gain": float(delta[y, x])})
            claimed.update(candidates)
        report[region] = {"visible_silhouette_witnesses": len(witnesses), "witnesses": witnesses}
    return {"gain_threshold_display_luma": CONTRAST, "minimum_distinct_witnesses_per_region": MIN_VISIBLE_STRANDS,
            "by_region": report, "accepted": all(r["visible_silhouette_witnesses"] >= MIN_VISIBLE_STRANDS for r in report.values())}


def main():
    if bpy.app.version != (4, 5, 18) or bpy.app.build_hash.decode("ascii") != BUILD:
        raise RuntimeError("Use pinned Blender 4.5.18 LTS, build " + BUILD)
    baseline, input_path, input_digest = sys.argv[sys.argv.index("--") + 1:]
    source, input_path = Path(baseline).resolve(), Path(input_path).resolve()
    output = input_path.parent
    report_path, blend = output / "review.json", output / "reference-bristles.blend"
    renders = [
        output / f"{view}-{tag}.png"
        for view in ("overview", "macro") for tag in ("without-bristles", "with-bristles")
    ]
    if output == source.parent or any(p.exists() for p in (report_path, blend, *renders)):
        raise FileExistsError("Refusing to overwrite the baseline or an existing study")
    data, samples = read_pinned(source, BASELINE), read_pinned(input_path, input_digest)
    if (data["schema"] != "lc-private-borage-original-cyme-bracts-v1"
            or samples["schema"] != "lc-private-borage-reference-bristles-v1"
            or samples["baselineSha256"] != BASELINE or samples["recipeSha256"] != digest(Path(__file__).read_bytes())):
        raise ValueError("Wrong bristle or baseline archive schema or renderer recipe")
    positions = np.asarray(data["position"], dtype=np.float32).reshape((-1, 3))
    triangles = np.asarray(data["index"], dtype=np.int32).reshape((-1, 3))
    if (len(positions), len(triangles)) != (46948, 93892):
        raise ValueError("Wrong attached carrier counts")

    overview = bpy.context.scene
    overview.name = "Borage | full attached cyme"
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(overview.collection.children):
        bpy.data.collections.remove(col)
    macro = bpy.data.scenes.new("Borage | mature calyx and pedicel macro")
    model, hair, rig = [bpy.data.collections.new(name) for name in ("Pinned static carrier", BRISTLES, "Cameras and daylight")]
    subject = make_subject(data, positions, triangles, model)
    make_hairs(samples, subject, hair)
    world = world_and_lights(rig)
    owners = np.asarray(data["vertexOwners"])
    ids = data["vertexIds"]
    proximal = positions[owners == "borage-original/subtending-shoot/stem"].mean(axis=0)
    apex = positions[owners == "borage-preview/stalk/0"].mean(axis=0)
    seat = positions[[v.startswith(MACRO_STALK + "/v/3/10/") for v in ids]].mean(axis=0)
    mature = np.array([o.startswith(MACRO_HEAD) for o in owners])
    calyx = np.array([o == MACRO_HEAD + "calyx" or o.startswith(MACRO_HEAD + "sepal/") for o in owners])
    context = (owners == MACRO_STALK) & (np.linalg.norm(positions - seat, axis=1) <= 0.103)
    flower_axis = Vector(positions[calyx].mean(axis=0) - seat).normalized()
    sightline = Vector((-1, 0.15, 0.60))
    sightline -= (sightline.dot(flower_axis) + 0.18) * flower_axis
    overview_size, macro_size = (840, 1040), (1200, 960)
    overview_cam = make_camera(rig, "Full attached cyme", positions, (-0.7, 0.16, 0.7), apex - proximal, overview_size, 1.12)
    macro_cam = make_camera(rig, "Mature calyx and nodding pedicel", positions[mature | context], sightline, (0, 1, 0), macro_size, 1.16)
    setup_scene(overview, (model, hair, rig), overview_cam, world, overview_size, 28)
    setup_scene(macro, (model, hair, rig), macro_cam, world, macro_size, 48)
    for scene in (overview, macro):
        scene["Study scope"] = "Static attached draft; authored pigment and geometric bristles in uncalibrated units"
        scene["Baseline SHA-256"] = BASELINE
    overview_name, macro_name = overview.name, macro.name
    bpy.context.view_layer.objects.active = subject
    subject.select_set(True)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                area.spaces.active.region_3d.view_perspective = "CAMERA"
    if bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=True) != {"FINISHED"}:
        raise RuntimeError("Could not save the editable bristle study")
    if bpy.ops.wm.open_mainfile(filepath=str(blend), load_ui=False, use_scripts=False) != {"FINISHED"}:
        raise RuntimeError("Could not reopen the editable bristle study")
    bpy.context.view_layer.update()
    report = geometry_readback(positions, triangles, samples)
    overview, macro = bpy.data.scenes[overview_name], bpy.data.scenes[macro_name]
    hair = bpy.data.collections[BRISTLES]
    overview_pair = render_pair(overview, hair, output, "overview")
    macro_pair = render_pair(macro, hair, output, "macro")
    appearance = macro_contrast(macro, macro_pair, output, data["faceOwners"])
    evidence = {
        "schema": "lc-private-borage-reference-bristles-review-v1", "blender": bpy.app.version_string,
        "blender_build": BUILD, "baseline_revision": samples["baseRevision"], "baseline_file": source.name,
        "baseline_sha256": BASELINE, "bristle_input_file": input_path.name, "bristle_input_sha256": input_digest,
        "builder": samples["builder"], "driver_sha256": samples["driverSha256"], "recipe_sha256": samples["recipeSha256"],
        "editable_study": {"file": blend.name, "sha256": digest(blend.read_bytes()), "readback_after_reopen": report},
        "pairs": {"full_attached_cyme": overview_pair, "mature_calyx_and_pedicel": macro_pair},
        "macro_silhouette_contrast": appearance,
        "limits": [
            "Only the existing meshed static attached draft is shown. Both scenes share the complete carrier; macro framing crops the camera only.",
            "Each pair toggles only the bristle collection's render visibility. Pigment and lighting are authored, not measured or sampled from a photograph.",
            "Root and taper readback and automated silhouette contrast are not botanical calibration, independent visual review, V1 parity, or a complete master.",
        ],
    }
    evidence["evidence_sha256"] = seal(evidence)
    with report_path.open("x", encoding="utf-8") as stream:
        stream.write(json.dumps(evidence, indent=2, allow_nan=False) + "\n")
    if not appearance["accepted"]:
        raise RuntimeError(f"Insufficient macro silhouette contrast; see {report_path}")


if __name__ == "__main__":
    main()
