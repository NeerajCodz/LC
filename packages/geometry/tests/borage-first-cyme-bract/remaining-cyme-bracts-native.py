"""Private static witness: camera framing only, on the pinned #605 renderer."""
import hashlib
import json
import math
import sys
from collections import Counter
from pathlib import Path
from types import ModuleType

import bpy


BUILD = "4b433dc91dcc"
RECIPE_DIGEST = "eca016ba3747b5563401b8a994d256497843176660e11e8b4c7aeac2515afc12"


def digest(content):
    return hashlib.sha256(content).hexdigest()


def seal(value):
    return digest(json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8"))


def read_pinned(path, expected):
    content = path.read_bytes()
    if digest(content) != expected:
        raise ValueError(f"Refusing altered native witness input: {path.name}")
    return content


def matrix(obj):
    return [list(row) for row in obj.matrix_world]


def scene_settings(scene, camera, model):
    render, cycles, view = scene.render, scene.cycles, scene.view_settings
    bg = scene.world.node_tree.nodes["Background"].inputs
    subject, = (obj for obj in scene.objects if obj.type == "MESH" and obj.data == model)
    return {
        "renderer": render.engine,
        "device": cycles.device,
        "samples": cycles.samples,
        "adaptive_sampling": cycles.use_adaptive_sampling,
        "denoising": cycles.use_denoising,
        "seed": cycles.seed,
        "animated_seed": cycles.use_animated_seed,
        "resolution_px": [render.resolution_x, render.resolution_y],
        "resolution_percentage": render.resolution_percentage,
        "pixel_aspect": [render.pixel_aspect_x, render.pixel_aspect_y],
        "format": render.image_settings.file_format,
        "color_mode": render.image_settings.color_mode,
        "color_depth": render.image_settings.color_depth,
        "film_transparent": render.film_transparent,
        "render_border": render.use_border,
        "frame": scene.frame_current,
        "display": scene.display_settings.display_device,
        "view_transform": view.view_transform,
        "look": view.look,
        "exposure": view.exposure,
        "gamma": view.gamma,
        "world": {"color": list(bg["Color"].default_value), "strength": bg["Strength"].default_value},
        "camera_type": camera.data.type,
        "subject_matrix_world": matrix(subject),
        "materials": {
            material.name: {
                "base_color": list(inputs["Base Color"].default_value),
                "roughness": inputs["Roughness"].default_value,
            }
            for material in model.materials
            for inputs in [material.node_tree.nodes["Principled BSDF"].inputs]
        },
    }


def main():
    if bpy.app.version != (4, 5, 18) or bpy.app.build_hash.decode("ascii") != BUILD:
        raise RuntimeError("Use pinned Blender 4.5.18 LTS, build " + BUILD)
    template, source, source_digest = sys.argv[sys.argv.index("--") + 1:]
    template, source = Path(template), Path(source)
    output = source.parent / "views"
    if output.exists():
        raise FileExistsError(f"Refusing to overwrite {output}")
    data = json.loads(read_pinned(source, source_digest))
    if data["schema"] != "lc-private-borage-original-cyme-bracts-v1":
        raise ValueError("Wrong cyme-bracts witness schema")
    # Load the verified helper bytes, without rerunning the prior witness or
    # reopening the staged recipe between hashing and execution.
    proof = ModuleType("borage_final_witness")
    proof.__file__ = str(template)
    exec(compile(read_pinned(template, RECIPE_DIGEST), str(template), "exec"), proof.__dict__)
    p = proof.triplets(data["position"])
    reference = proof.triplets(data["referencePosition"])
    triangles = proof.triplets(data["index"])
    if (len(p), len(triangles)) != (46948, 93892):
        raise ValueError("Wrong attached mesh counts")
    model = proof.realize(data, p, triangles)
    model.name = "Intact authored Borage with three cyme bracts"
    first, second, third = data["bracts"]
    labels = {
        first["owner"]: "First attached bract",
        second["owner"]: "Second attached bract",
        third["owner"]: "Third attached bract",
    }
    proof.PALETTE.update({
        "Cyme wall": (0.29, 0.46, 0.31),
        "Nearby pedicels and collars": (0.37, 0.40, 0.32),
        "First attached bract": (0.56, 0.70, 0.30),
        "Second attached bract": (0.72, 0.64, 0.24),
        "Third attached bract": (0.40, 0.71, 0.47),
    })
    axis = first["axisOwner"]
    carriers = {b[key] for b in data["bracts"] for key in ("pedicel", "collar")}
    locations = {owner: set() for owner in labels.keys() | carriers | {axis}}
    names = []
    for owner, corners in zip(data["faceOwners"], triangles, strict=True):
        if owner in locations:
            locations[owner].update(corners)
        if owner in labels:
            name = labels[owner]
        elif owner == axis:
            name = "Cyme wall"
        elif owner in carriers:
            name = "Nearby pedicels and collars"
        elif owner.startswith("borage-original/cluster/4/"):
            name = "Fourth faucal scales" if "/faucal-scale/" in owner else "Fourth mature"
        elif owner.startswith("borage-original/cluster/5/"):
            name = "Fifth included corolla" if "/young-corolla/" in owner else "Fifth calyx and receptacle"
        elif owner.startswith("borage-original/cluster/6/immature-staminal-pad/"):
            name = "Sixth immature staminal pads"
        elif owner.startswith("borage-original/cluster/6/"):
            name = "Sixth hood and receptacle"
        else:
            name = "Retained assembly"
        names.append(name)
    if not all(locations.values()):
        raise ValueError("Missing authored bract or carrier faces")

    def points(ids):
        return [p[i] for i in sorted(ids)]

    def anchor(i):
        return {
            "index": i, "id": data["vertexIds"][i], "owner": data["vertexOwners"][i],
            "reference_position": reference[i], "position": p[i],
        }

    # Keep the .14 calibration (shoulder ring, margins, and macro fill), but
    # resolve a separate camera frame from each real bract and its own carrier.
    views = []
    for bract in (second, third):
        owner = bract["owner"]
        seat = proof.mean(reference, bract["rim"])
        travel = proof.unit(proof.sub(reference[bract["tip"]], seat))
        mid = bract["rings"][5]
        width = proof.unit(proof.reject(proof.sub(reference[mid[7]], reference[mid[1]]), travel))
        normal = proof.unit(proof.cross(travel, width))
        diagonal = proof.unit(proof.add(normal, width))
        outward = proof.unit(proof.sub(seat, bract["source"]["points"][0]))
        insert = proof.unit(proof.add(normal, proof.mul(outward, 0.8)))
        carrier = locations[axis] | locations[bract["pedicel"]] | locations[bract["collar"]]
        context = locations[owner].union(i for i in carrier if math.dist(p[i], seat) <= 0.16)
        insertion = set(bract["rim"] + bract["rings"][0] + bract["rings"][1])
        insertion.update(i for i in carrier if math.dist(p[i], seat) <= 0.029)
        # Always put the nearest point of the actual collar in the crop, even
        # if it falls just outside the round axis-neighborhood selection.
        insertion.add(min(locations[bract["collar"]], key=lambda i: (math.dist(p[i], seat), i)))
        stalk = bract["source"]["sourceStalkOrdinal"]
        for view, target, vertices, sightline, margin, macro in (
            ("front", "bract with its nearby axis and pedicel", context, normal, 1.16, False),
            ("side", "edgewise blade and stem separation", context, width, 1.16, False),
            ("45", "bract shoulder and cyme wall", context, diagonal, 1.16, False),
            ("macro-bract", "full attached bract silhouette", locations[owner], normal, 1.20, True),
            ("insertion", "indexed wall insertion and nearby collar", insertion, insert, 1.18, True),
        ):
            pose = proof.frame_view(p, points(vertices), sightline, travel, margin)
            views.append((f"{len(views) + 1:02d}-stalk-{stalk}-{view}", owner, target, pose, macro))
    overview = data["overviewOrientation"]
    views.append((
        "11-full-attached-overview", None, "complete attached assembly",
        proof.frame_view(p, p, overview["normal"], overview["up"], 1.12), False,
    ))
    if len({seal(pose) for _, _, _, pose, _ in views}) != 11:
        raise ValueError("Expected eleven distinct witness frames")

    output.mkdir()
    scene, camera, lights = proof.setup_scene(model, names)
    bpy.context.view_layer.update()
    rendered = []
    for name, owner, target, pose, macro in views:
        png = output / (name + ".png")
        applied = proof.render_view(scene, camera, lights, pose, png, macro)
        rendered.append({
            "view": name, "owner": owner, "target": target, "file": png.name, "png_sha256": digest(png.read_bytes()),
            "camera": pose, "applied_camera": applied, "macro": macro,
            "applied_lights": [
                {"name": light.name, "type": light.data.type, "energy": light.data.energy,
                 "angle": light.data.angle, "color": list(light.data.color), "matrix_world": matrix(light)}
                for light in lights
            ],
        })
    settings = scene_settings(scene, camera, model)
    calibration = {
        "renderer_recipe_sha256": RECIPE_DIGEST, "blender_build": BUILD,
        "scene_settings": settings,
        "views": [{k: v for k, v in view.items() if k != "png_sha256"} for view in rendered],
    }
    review = {
        "schema": "lc-private-borage-original-cyme-bracts-review-v1",
        "source": source.name, "source_sha256": source_digest, "builder": data["source"], "parent": data["parent"],
        "parent_input_sha256": data["inputDigests"], "blender": bpy.app.version_string, "blender_build": BUILD,
        "vertices": len(model.vertices), "triangles": len(model.polygons),
        "position_stream": "Original Float32 verified against source; Float64 retained in archive.",
        "palette_face_counts": dict(Counter(names)), "static_world_bounds_float32": proof.world_bounds(p),
        "bracts": [
            {"source": b["source"], "owner": b["owner"], "axis_owner": b["axisOwner"],
             "pedicel": b["pedicel"], "collar": b["collar"], "indexed_seam": b["seam"],
             "retired_face_ids": b["retiredFaceIds"], "rim_anchors": [anchor(i) for i in b["rim"]],
             "tip": anchor(b["tip"])}
            for b in data["bracts"]
        ],
        "limits": [
            "Static original geometry in authored units, not physical scale or V1 parity.",
            "Bud and half-bloom variants are unavailable for these static bracts; no motion claim.",
            "All views render the full indexed shell; macros crop only the camera frame.",
            "Diagnostic material colors and lighting, not specimen pigment parity or a release.",
        ],
        "scene_settings": settings, "calibration_sha256": seal(calibration), "views": rendered,
    }
    review["evidence_sha256"] = seal(review)
    with (output / "review.json").open("x", encoding="utf-8") as file:
        file.write(json.dumps(review, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
