"""Private intact-mesh witness adapted from the exact #605 final proof."""
import importlib.util
import json
import math
import sys
from collections import Counter
from pathlib import Path

import bpy


def main():
    if bpy.app.version != (4, 5, 18) or bpy.app.build_hash.decode("ascii") != "4b433dc91dcc":
        raise RuntimeError("Use pinned Blender 4.5.18 LTS, build 4b433dc91dcc")
    template, source = map(Path, sys.argv[sys.argv.index("--") + 1:])
    # Load only helpers; never rerun or modify the already reviewed private proof.
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location("borage_final_witness", template)
    proof = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(proof)
    output = source.parent / "views"
    if output.exists():
        raise FileExistsError(f"Refusing to overwrite {output}")
    data = json.loads(source.read_text(encoding="utf-8"))
    if data["schema"] != "lc-private-borage-first-cyme-bract-v1":
        raise ValueError("Wrong first-bract witness schema")
    p = proof.triplets(data["position"])
    reference = proof.triplets(data["referencePosition"])
    triangles = proof.triplets(data["index"])
    model = proof.realize(data, p, triangles)
    model.name = "Intact authored Borage with the first cyme bract"
    bract = data["bract"]
    carrier = {data["inheritedAxis"], data["firstPedicel"], data["firstCollar"]}
    proof.PALETTE.update({
        "Proximal cyme wall": (0.29, 0.46, 0.31),
        "First pedicel and collar": (0.37, 0.40, 0.32),
        "First attached bract": (0.56, 0.70, 0.30),
    })
    names = []
    bract_vertices = set()
    carrier_vertices = set()
    for owner, corners in zip(data["faceOwners"], triangles, strict=True):
        if owner == bract["owner"]:
            bract_vertices.update(corners)
            name = "First attached bract"
        elif owner == data["inheritedAxis"]:
            carrier_vertices.update(corners)
            name = "Proximal cyme wall"
        elif owner in carrier:
            carrier_vertices.update(corners)
            name = "First pedicel and collar"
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

    def points(ids):
        return [p[i] for i in sorted(ids)]

    def anchor(i):
        return {
            "index": i, "id": data["vertexIds"][i], "owner": data["vertexOwners"][i],
            "referencePosition": reference[i], "position": p[i],
        }

    seat = proof.mean(reference, bract["rim"])
    travel = proof.unit(proof.sub(reference[bract["tip"]], seat))
    mid = bract["rings"][5]
    width = proof.unit(proof.reject(proof.sub(reference[mid[7]], reference[mid[1]]), travel))
    normal = proof.unit(proof.cross(travel, width))
    diagonal = proof.unit(proof.add(normal, width))
    outward = proof.unit(proof.sub(seat, bract["source"]["points"][0]))
    insert = proof.unit(proof.add(normal, proof.mul(outward, 0.8)))
    context = bract_vertices.union(i for i in carrier_vertices if math.dist(p[i], seat) <= 0.16)
    insertion = set(bract["rim"] + bract["rings"][0] + bract["rings"][1])
    insertion.update(i for i in carrier_vertices if math.dist(p[i], seat) <= 0.029)
    views = (
        ("01-front", "bract with nearby axis and pedicel", points(context), normal, 1.16, False),
        ("02-side", "edgewise blade and stem separation", points(context), width, 1.16, False),
        ("03-45", "bract shoulder and cyme wall", points(context), diagonal, 1.16, False),
        ("04-macro-bract", "full attached bract silhouette", points(bract_vertices), normal, 1.20, True),
        ("05-insertion", "indexed wall insertion and nearby collar", points(insertion), insert, 1.18, True),
        ("06-full-attached-overview", "complete attached assembly", p, diagonal, 1.12, False),
    )
    output.mkdir()
    scene, camera, lights = proof.setup_scene(model, names)
    rendered = []
    for name, target, vertices, sightline, margin, macro in views:
        pose = proof.frame_view(p, vertices, sightline, travel, margin)
        png = name + ".png"
        applied = proof.render_view(scene, camera, lights, pose, output / png, macro)
        rendered.append({"view": name, "target": target, "file": png, "camera": pose, "applied_camera": applied})
    with (output / "review.json").open("x", encoding="utf-8") as file:
        json.dump({
            "source": source.name, "builder": data["source"], "parent": data["parent"],
            "parent_private_receipt_sha256": data["priorReceipt"],
            "blender": bpy.app.version_string, "blender_build": "4b433dc91dcc",
            "vertices": len(model.vertices), "triangles": len(model.polygons),
            "resolution_px": [proof.PIXELS, proof.PIXELS], "cpu_samples": proof.SAMPLES,
            "position_stream": "Original Float32, verified against source; reference Float64 retained privately.",
            "palette_face_counts": Counter(names), "static_world_bounds_float32": proof.world_bounds(p),
            "axis_station": bract["source"]["axisT"], "indexed_seam": bract["seam"],
            "retired_face_ids": bract["retiredFaceIds"], "rim_anchors": [anchor(i) for i in bract["rim"]],
            "tip": anchor(bract["tip"]), "unmeshed_bract_controls": bract["unmeshedBracts"],
            "limits": [
                "Static original geometry in authored units, not physical scale or V1 parity.",
                "Bud and half-bloom variants are unavailable for this bract; no motion claim.",
                "All views render the full indexed shell; macros crop only the camera frame.",
                "Diagnostic material colors and lighting, not specimen pigment parity or a release.",
            ],
            "views": rendered,
        }, file, indent=2)
        file.write("\n")


if __name__ == "__main__":
    main()
