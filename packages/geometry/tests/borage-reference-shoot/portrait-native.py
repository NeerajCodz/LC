"""Private static portrait and macro controls on the final indexed neutral geometry."""
import itertools
import json
import math
import sys
from hashlib import sha256
from pathlib import Path
from types import ModuleType

import bpy
import numpy as np
from mathutils import Matrix, Vector


SUBJECT = "Borage | neutral indexed portrait"
REGIONS = ("stem", "pedicel", "calyx", "bud")
RENDER_SEED = 95051
PHOTO = {
    "image_size_px": [452, 679],
    "approximate_crop_y_px": [110, 679],
    "approximate_crown_x_px": [10, 412],
    "crown_width_H": 0.70,
    "tiers_H": {"terminal": 0.93, "upper-left": 0.63, "middle-right": 0.45, "lower-left": 0.24},
    "trunk_core_H": [0.015, 0.023],
    "pedicel_core_H": [0.005, 0.010],
    "open_star_span_H": [0.07, 0.10],
    "young_axial_length_H": [0.045, 0.070],
    "young_transverse_span_H": [0.018, 0.033],
}
PHOTO_H = PHOTO["approximate_crop_y_px"][1] - PHOTO["approximate_crop_y_px"][0]
PORTRAIT_SIZE = (904, 1358)
MACRO_SIZE = (1200, 960)
PALETTE = {
    "trunk": (0.142, 0.108, 0.052), "cyme": (0.148, 0.089, 0.050),
    "collar": (0.175, 0.072, 0.046), "pedicel": (0.175, 0.072, 0.046),
    "crop": (0.170, 0.136, 0.069), "axis-tip": (0.148, 0.089, 0.050),
    "corolla": (0.124, 0.191, 0.57), "calyx": (0.135, 0.22, 0.064),
    "androecium": (0.038, 0.017, 0.047), "gynoecium": (0.19, 0.23, 0.103),
    "faucal-scale": (0.61, 0.57, 0.42), "receptacle-outer": (0.126, 0.206, 0.060),
    "calyx-sinus": (0.104, 0.155, 0.042), "calyx-seat": (0.089, 0.129, 0.036),
    "sepal-outer": (0.135, 0.22, 0.064), "sepal-rib": (0.102, 0.037, 0.029),
    "sepal-margin": (0.148, 0.202, 0.073), "sepal-inner": (0.163, 0.242, 0.081),
    "corolla-pale": (0.30, 0.37, 0.16), "corolla-blue": (0.161, 0.223, 0.47),
    "corolla-lip": (0.213, 0.285, 0.52), "corolla-return": (0.139, 0.180, 0.33),
    "chamber-floor": (0.079, 0.091, 0.126),
}


def shared_recipe(data):
    path = Path(__file__).resolve().parent.parent / "borage-reference-bristles" / "reference-bristles-native.py"
    content = path.read_bytes()
    if sha256(content).hexdigest() != data["sources"]["sharedRecipe"]:
        raise ValueError("The pinned bristle recipe changed since input assembly")
    native = ModuleType("lc_private_bristle_recipe")
    exec(compile(content, str(path), "exec"), native.__dict__)
    # The pinned functions use these names to partition curves and locate their carrier.
    native.SUBJECT, native.REGIONS = SUBJECT, REGIONS
    return native


def make_subject(native, data, positions, triangles, normals, collection):
    mesh = bpy.data.meshes.new(SUBJECT)
    mesh.from_pydata(positions.tolist(), (), triangles.tolist(), shade_flat=False)
    if mesh.validate(clean_customdata=False):
        raise ValueError("Blender would repair the indexed portrait rather than preserve it")
    mesh.normals_split_custom_set_from_vertices(normals.tolist())
    native.put_attribute(mesh, "lc_source_normal", "FLOAT_VECTOR", "POINT", "vector", normals.ravel())
    native.put_attribute(mesh, "lc_face_ordinal", "INT", "FACE", "value", np.arange(len(triangles), dtype=np.int32))
    for name in ("faceIds", "faceOwners", "faceRoles"):
        mesh[f"lc_{name}"] = json.dumps(data[name], separators=(",", ":"))
    colors = np.repeat(np.asarray([(*PALETTE[role], 1) for role in data["faceRoles"]], dtype=np.float32), 3, axis=0)
    # Preserve the proven donor's longitudinal sepal accents using the original IDs.
    for f, role in enumerate(data["faceRoles"]):
        if role != "calyx":
            continue
        owner = data["faceOwners"][f].partition("borage-original/")[2]
        for k, v in enumerate(triangles[f]):
            vertex = data["vertexIds"][v].partition("borage-original/")[2]
            colors[3 * f + k, :3] = native.pigment("borage-original/" + owner, "borage-original/" + vertex)
    mesh.color_attributes.new(name="Study pigment", type="FLOAT_COLOR", domain="CORNER").data.foreach_set("color", colors.ravel())
    mesh.materials.append(native.material("Authored tissue pigment", PALETTE["calyx"], 0.61, "Study pigment"))
    subject = bpy.data.objects.new(SUBJECT, mesh)
    collection.objects.link(subject)
    return subject, native.digest(colors.tobytes())


def geometry_readback(native, data, positions, triangles, normals, pigment_sha):
    samples, tags = data["bristles"], data["mesh"]
    report = native.geometry_readback(positions, triangles, samples)
    # The pinned single-cyme report uses U16; the final portrait's index width is authoritative.
    del report["carrier_index_u16le_sha256"]
    width = tags["indexWidth"]
    report[f"carrier_index_u{width * 8}le_sha256"] = native.digest(triangles.astype(f"<u{width}").tobytes())
    mesh = bpy.data.objects[SUBJECT].data
    source_normals = native.read_values(mesh.attributes["lc_source_normal"].data, "vector", np.float32, 3)
    face_ordinals = native.read_values(mesh.attributes["lc_face_ordinal"].data, "value", np.int32)
    pigment = native.read_values(mesh.color_attributes["Study pigment"].data, "color", np.float32, 4)
    if (not mesh.has_custom_normals or source_normals.tobytes() != normals.tobytes()
            or not np.array_equal(face_ordinals, np.arange(len(triangles)))
            or native.digest(pigment.tobytes()) != pigment_sha):
        raise ValueError("Reopened mesh lost source normals, face ordinals, or authored pigment")
    for name in ("faceIds", "faceOwners", "faceRoles"):
        readback = mesh[f"lc_{name}"]
        if json.loads(readback) != tags[name]:
            raise ValueError(f"Reopened mesh lost its ordered {name}")
        report[f"{name}_sha256"] = native.digest(readback.encode("utf-8"))
    report["authored_normal_f32le_sha256"] = native.digest(source_normals.astype("<f4", copy=False).tobytes())
    report["reference_position_f64le_sha256"] = tags["referencePositionSha256"]
    report["face_pigment_sha256"] = pigment_sha
    report["bristle_source_face_u32le_sha256"] = native.digest(np.asarray(samples["faceIndices"], dtype="<u4").tobytes())
    return report


def portrait_camera(rig, label, angle):
    # Fixed crop: Y=0 is the stem exit and 1 authored unit is visible H.
    # Unlike fitted macro framing this does not normalize away size or tier differences.
    c, s = math.cos(angle), math.sin(angle)
    rotation = Matrix(((c, 0, -s), (0, 1, 0), (s, 0, c))).transposed()
    settings = bpy.data.cameras.new(label)
    settings.type = "ORTHO"
    settings.ortho_scale = PHOTO["image_size_px"][1] / PHOTO_H
    settings.clip_start, settings.clip_end = 0.001, 5
    camera = bpy.data.objects.new(label, settings)
    camera.matrix_world = Matrix.Translation(Vector((0.75 * s, settings.ortho_scale / 2, 0.75 * c))) @ rotation.to_4x4()
    rig.objects.link(camera)
    return camera


def source_points(positions, triangles, faces):
    vertices, first = np.unique(triangles[faces].ravel(), return_index=True)
    return positions[vertices].astype(np.float64), faces[first // 3]


def bounds(points):
    low, high = points.min(axis=0), points.max(axis=0)
    return {"min": low.tolist(), "max": high.tolist(), "span": (high - low).tolist()}


def silhouette_diameter(xy, faces, face_ids):
    # Only convex-hull vertices can realize a projected tip-to-tip diameter.
    ordered = sorted(range(len(xy)), key=lambda i: (xy[i, 0], xy[i, 1], i))

    def hull(order):
        chain = []
        for i in order:
            while len(chain) > 1:
                a, b = xy[chain[-2]], xy[chain[-1]]
                dx, dy = b - a
                x, y = xy[i] - a
                if dx * y - dy * x > 0:
                    break
                chain.pop()
            chain.append(i)
        return chain

    perimeter = hull(ordered)[:-1] + hull(reversed(ordered))[:-1]
    a, b = max(itertools.combinations(perimeter, 2), key=lambda pair: math.dist(xy[pair[0]], xy[pair[1]]))
    return {"diameter_H": math.dist(xy[a], xy[b]), "source_face_ids": [face_ids[faces[a]], face_ids[faces[b]]]}


def head_faces(head):
    return np.arange(head["faceStart"], head["faceStart"] + head["faceCount"], dtype=np.int32)


def ring_widths(positions, ring):
    points = positions[ring].astype(np.float64)
    return np.linalg.norm(points[:len(ring) // 2] - points[len(ring) // 2:], axis=1)


def span_range(values):
    return [float(values.min()), float(values.max())]


def pedicel_core_widths(positions, sections):
    # The exposed run tapers to its narrowest station before the head socket flares.
    widths = [ring_widths(positions, ring) for ring in sections]
    narrowest = min(range(len(widths)), key=lambda i: widths[i].mean())
    return span_range(np.concatenate(widths[:narrowest + 1]))


def shape_metrics(data, positions, triangles):
    carrier, tags = data["carrier"], data["mesh"]
    face_ids = tags["faceIds"]
    trunk = [ring for ring in carrier["trunkSections"] if min(ring) >= 0]
    crop = positions[trunk[0]].mean(axis=0, dtype=np.float64)
    cores = [ring_widths(positions, ring) for ring in trunk if 0.244 <= positions[ring, 1].mean() - crop[1] <= 0.577]
    pedicels = {pedicel["id"]: pedicel for pedicel in carrier["pedicels"]}
    diagonal = math.sqrt(0.5)
    views = {"front": np.asarray(((1, 0, 0), (0, 1, 0))),
             "three-quarter": np.asarray(((diagonal, 0, -diagonal), (0, 1, 0)))}
    report = {
        "authored_crop_H": 1,
        "photo_guide_approximate": PHOTO,
        "crop_center_H": crop.tolist(),
        "complete_mesh_projection_H": {key: bounds(positions @ basis.T) for key, basis in views.items()},
        "axis_tier_y_above_crop_H": {cyme["id"]: float(positions[cyme["landmark"], 1].mean() - crop[1])
                                         for cyme in carrier["cymes"]},
        "trunk_crop_core_H": span_range(ring_widths(positions, trunk[0])),
        "trunk_core_photo_height_band_H": span_range(np.concatenate(cores)),
        "heads": {},
    }
    for head in data["heads"]:
        stage, mount, id_ = head["stage"], head["mount"], head["id"]
        faces = head_faces(head)
        faces = (np.asarray([f for f in faces if tags["faceRoles"][f] == "corolla"], dtype=np.int32)
                 if stage == "mature" else faces)
        points, witnesses = source_points(positions, triangles, faces)
        report["heads"][id_] = {
            "stage": stage, "cyme": head["cymeId"], "mount_H": mount["center"], "axis": mount["axis"],
            "pedicel_core_H": pedicel_core_widths(positions, pedicels[id_]["sections"]),
            "head_mount_diameter_H": span_range(ring_widths(positions, mount["rim"])),
            "head_projection": {key: silhouette_diameter(points @ basis.T, witnesses, face_ids) for key, basis in views.items()},
        }
        if stage == "bud":
            along = points @ np.asarray(mount["axis"])
            lo, hi = along.argmin(), along.argmax()
            report["heads"][id_]["young_body"] = {
                "axial_length_H": float(along[hi] - along[lo]),
                "axial_source_face_ids": [face_ids[witnesses[lo]], face_ids[witnesses[hi]]],
                "transverse": silhouette_diameter(points @ np.asarray((mount["u"], mount["v"])).T, witnesses, face_ids),
            }
    return report


def macro(native, data, positions, triangles, rig, stage):
    # Outer heads give the macro its clearest context without removing any geometry.
    head = max((h for h in data["heads"] if h["stage"] == stage), key=lambda h: abs(h["mount"]["center"][0]))
    face_ids, owners = data["mesh"]["faceIds"], data["mesh"]["faceOwners"]
    pedicel = next(p for p in data["carrier"]["pedicels"] if p["id"] == head["id"])
    pedicel_faces = [i for i, owner in enumerate(owners) if owner == pedicel["owner"]]
    faces = head_faces(head)
    points = positions[np.unique(triangles[faces])]
    stalk = positions[np.unique(triangles[pedicel_faces])]
    mount = head["mount"]
    context = stalk[np.linalg.norm(stalk - mount["center"], axis=1) <= 0.035]
    axis = Vector(mount["axis"]).normalized()
    view = Vector((math.copysign(0.72, mount["center"][0]), 0.20, 1))
    side = (view - axis.dot(view) * axis).normalized()
    view = side + (0.45 if stage == "mature" else 0.30) * axis
    cam = native.make_camera(rig, f"{stage.title()} | head and pedicel", np.concatenate((points, context)),
                             view, (0, 1, 0), MACRO_SIZE, 1.19)
    tid = set(pedicel_faces)
    counts = {"head": [], "pedicel": []}
    for f in sorted(set(data["bristles"]["faceIndices"])):
        if head["faceStart"] <= f < head["faceStart"] + head["faceCount"]:
            counts["head"].append(face_ids[f])
        elif f in tid:
            counts["pedicel"].append(face_ids[f])
    if not all(counts.values()):
        raise ValueError(f"{stage.title()} macro has no neutral bristle source faces on its head or pedicel")
    return cam, {"head_id": head["id"], "bristle_source_faces": {
        key: {"distinct_faces": len(ids), "first_face_ids": ids[:12]} for key, ids in counts.items()
    }}


def main():
    input_path, expected_sha = sys.argv[sys.argv.index("--") + 1:]
    input_path = Path(input_path).resolve()
    content = input_path.read_bytes()
    if sha256(content).hexdigest() != expected_sha:
        raise ValueError("Refusing altered portrait input")
    data = json.loads(content)
    native = shared_recipe(data)
    if bpy.app.version != (4, 5, 18) or bpy.app.build_hash.decode("ascii") != native.BUILD:
        raise RuntimeError("Use pinned Blender 4.5.18 LTS, build " + native.BUILD)
    if (data["schema"] != "lc-private-borage-reference-portrait-v1" or data["condition"] != "neutral"
            or data["precision"] != "float32" or data["sources"]["recipe"] != native.digest(Path(__file__).read_bytes())):
        raise ValueError("Wrong portrait schema, condition, or renderer recipe")
    output = input_path.parent
    report_path, blend = output / "review.json", output / "portrait-neutral.blend"
    labels = ("front", "three-quarter", "mature-macro", "young-macro")
    renders = [output / f"{key}-{control}.png" for key in labels for control in ("without-bristles", "with-bristles")]
    if any(p.exists() for p in (report_path, blend, *renders)):
        raise FileExistsError("Refusing to overwrite an existing portrait study")

    tags, samples = data["mesh"], data["bristles"]
    positions = np.asarray(tags["position"], dtype=np.float32).reshape((-1, 3))
    normals = np.asarray(tags["normals"], dtype=np.float32).reshape((-1, 3))
    triangles = np.asarray(tags["index"], dtype=np.int32).reshape((-1, 3))
    if (len(positions) != len(normals) or len(positions) != len(tags["vertexIds"])
            or any(len(tags[k]) != len(triangles) for k in ("faceIds", "faceOwners", "faceRoles"))
            or len(set(tags["faceIds"])) != len(triangles)):
        raise ValueError("Native portrait streams lost vertex or face alignment")

    front = bpy.context.scene
    front.name = "Borage | front +Z, fixed H"
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(front.collection.children):
        bpy.data.collections.remove(col)
    model, hair, rig = [bpy.data.collections.new(name) for name in ("Neutral indexed mesh", native.BRISTLES, "Cameras and daylight")]
    subject, pigment_sha = make_subject(native, tags, positions, triangles, normals, model)
    native.make_hairs(samples, subject, hair)
    world = native.world_and_lights(rig)
    mature, mature_focus = macro(native, data, positions, triangles, rig, "mature")
    young, young_focus = macro(native, data, positions, triangles, rig, "bud")
    scenes = (front, bpy.data.scenes.new("Borage | +45° proof"), bpy.data.scenes.new("Borage | mature macro"),
              bpy.data.scenes.new("Borage | young macro"))
    cameras = (portrait_camera(rig, "Fixed +Z", 0), portrait_camera(rig, "Fixed +45°", math.pi / 4), mature, young)
    before = {}
    for i, (key, scene, camera) in enumerate(zip(labels, scenes, cameras, strict=True)):
        size, count = (PORTRAIT_SIZE, 28) if i < 2 else (MACRO_SIZE, 48)
        native.setup_scene(scene, (model, hair, rig), camera, world, size, count)
        scene["Condition"] = data["condition"]
        scene["Bristle sampler seed"] = data["bristleSeed"]
        scene["Neutral input SHA-256"] = expected_sha
        bpy.context.window.scene = scene
        bpy.context.view_layer.update()
        before[key] = native.camera_and_settings(scene)
        if scene.cycles.seed != RENDER_SEED:
            raise ValueError("The pinned renderer seed changed")

    bpy.context.window.scene = front
    bpy.context.view_layer.objects.active = subject
    subject.select_set(True)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                area.spaces.active.region_3d.view_perspective = "CAMERA"
    scene_names = [scene.name for scene in scenes]
    if bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=True) != {"FINISHED"}:
        raise RuntimeError("Could not save the editable neutral portrait")
    if bpy.ops.wm.open_mainfile(filepath=str(blend), load_ui=False, use_scripts=False) != {"FINISHED"}:
        raise RuntimeError("Could not reopen the editable neutral portrait")
    bpy.context.view_layer.update()
    readback = geometry_readback(native, data, positions, triangles, normals, pigment_sha)
    hair = bpy.data.collections[native.BRISTLES]
    pairs = {}
    for key, scene_name in zip(labels, scene_names, strict=True):
        scene = bpy.data.scenes[scene_name]
        bpy.context.window.scene = scene
        bpy.context.view_layer.update()
        if (scene["Condition"] != data["condition"] or scene["Neutral input SHA-256"] != expected_sha
                or scene["Bristle sampler seed"] != data["bristleSeed"]
                or hair.hide_render or native.camera_and_settings(scene) != before[key]):
            raise ValueError(f"Reopened {key} lost its fixed condition, seed or render settings")
        pairs[key] = native.render_pair(scene, hair, output, key)
    evidence = {
        "schema": "lc-private-borage-reference-portrait-review-v1",
        "condition": data["condition"], "precision": data["precision"],
        "renderer_seed": RENDER_SEED, "bristle_sampler_seed": data["bristleSeed"],
        "blender": bpy.app.version_string, "blender_build": native.BUILD,
        "input": {"file": input_path.name, "sha256": expected_sha, "sources": data["sources"], "donors": data["donors"]},
        "editable_study": {"file": blend.name, "sha256": native.digest(blend.read_bytes()), "readback_after_reopen": readback},
        "shape_metrics": shape_metrics(data, positions, triangles),
        "macro_focus": {"mature-macro": mature_focus, "young-macro": young_focus},
        "pairs": pairs,
        "limits": [
            "The photo guide is approximate projected proportion only; H is an authored crop unit, not physical scale.",
            "The fixed front and +45° proof share the final geometry; macro cameras crop the view, not the mesh.",
            "Each control changes only hair visibility. No source photograph, calibration, automatic resemblance score, or public artifact is included.",
        ],
    }
    evidence["evidence_sha256"] = native.seal(evidence)
    with report_path.open("x", encoding="utf-8") as stream:
        stream.write(json.dumps(evidence, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
