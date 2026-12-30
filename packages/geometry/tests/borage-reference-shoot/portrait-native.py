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
REGIONS = ("stem", "pedicel", "calyx", "bud", "leaf", "bract")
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
FRINGE_GROUPS = ("mature-calyx", "bud-calyx", "trunk", "cyme-branches", "pedicels", "foliage")
MATURE_FRINGE, BUD_FRINGE, TRUNK_FRINGE, CYME_FRINGE, PEDICEL_FRINGE, FOLIAGE_FRINGE = range(len(FRINGE_GROUPS))
FRINGE_BACKGROUND_TOLERANCE = 1.5 / 255
FRINGE_PIXEL_HALF_DIAGONAL = math.sqrt(0.5)

# Authored scene-linear RGB, not samples from the photograph.
STEM_GREEN, STEM_LIME = (0.155, 0.31, 0.078), (0.30, 0.51, 0.14)
CYME_GREEN, PEDICEL_GREEN = (0.167, 0.29, 0.082), (0.184, 0.30, 0.092)
CALYX_GREEN, CALYX_INTERIOR = (0.156, 0.29, 0.077), (0.104, 0.187, 0.048)
LEAF_UPPER, LEAF_LOWER = (0.078, 0.210, 0.056), (0.200, 0.335, 0.145)
BRACT_UPPER, BRACT_LOWER = (0.119, 0.251, 0.068), (0.211, 0.332, 0.125)
FOLIAGE_MARGIN, FOLIAGE_RIB = (0.110, 0.237, 0.060), (0.275, 0.392, 0.129)
STALK_ROSE, STALK_AMBER = (0.51, 0.215, 0.164), (0.65, 0.385, 0.174)
SEPAL_MAROON, SEPAL_MARGIN = (0.40, 0.077, 0.128), (0.54, 0.56, 0.39)
BLUE_VIOLET, PERIWINKLE = (0.123, 0.105, 0.46), (0.311, 0.423, 0.98)
PETAL_TIP, THROAT = (0.452, 0.527, 1.0), (0.79, 0.78, 0.82)
IVORY, BRISTLE_IVORY = (0.89, 0.85, 0.74), (0.92, 0.895, 0.805, 1.0)
MATURE_DONOR = "borage-original/cluster/1/"
YOUNG_DONOR = "borage-reference-head/young/"
CARRIER = "borage-reference-shoot/"


def ramp(start, end, value):
    t = min(1.0, max(0.0, (value - start) / (end - start)))
    return t * t * (3 - 2 * t)


def wave(angle):
    return 0.5 + 0.5 * math.cos(angle)


def sepal_color(mix, side, lobe, t, q):
    inner = side == "inner"
    green = mix(CALYX_INTERIOR if inner else CALYX_GREEN, STEM_LIME, 0.36 * t)
    across = abs(q)
    # Leave a green keel and a pale free edge on either side of the stained
    # channels. Carry a smaller trace along the center as the chart narrows.
    channel = ramp(0.17, 0.51, across) * (1 - ramp(0.73, 0.98, across))
    channel = max(channel, 0.66 * (1 - ramp(0.08, 0.34, across)) * ramp(0.56, 0.77, t))
    wash = 0.78 + 0.22 * wave(1.87 * lobe + 4.4 * t + 1.1 * q)
    fade = ramp(0.10, 0.33, t) * (1 - 0.82 * ramp(0.79, 1, t))
    stained = mix(green, SEPAL_MAROON, (0.74 if inner else 0.92) * channel * wash * fade)
    edge = ramp(0.78, 1, across) * ramp(0.12, 0.43, t) * (1 - 0.85 * ramp(0.82, 1, t))
    return mix(stained, SEPAL_MARGIN, (0.57 if inner else 0.69) * edge)


def mature_color(mix, owner, chart):
    if owner.startswith("corolla/petal/"):
        side, row, slot = chart
        row, slot = int(row), int(slot)  # Original petal rows 0–18, five samples across.
        middle = 1 - ((slot - 2) / 2) ** 2
        blade = mix(PERIWINKLE, PETAL_TIP, 0.75 * ramp(9, 18, row) + 0.16 * middle)
        if side == "outer":
            blade = mix(blade, BLUE_VIOLET, 0.14)
        color = mix(BLUE_VIOLET, blade, ramp(0, 7, row))
        if side == "inner":
            color = mix(color, THROAT, (0.62 + 0.22 * middle) * (1 - ramp(0, 4, row)))
        return color
    if owner in {"corolla/tube", "corolla/receptacle"}:
        side, row, slot = chart
        if side == "inner":
            # The five limb roots are at slot 6 mod 12 on the actual tube rim.
            root = 0.5 - 0.5 * math.cos(math.tau * int(slot) / 12)
            return mix(BLUE_VIOLET, THROAT, (0.68 + 0.20 * root) * ramp(3, 7, int(row)))
        return mix(CALYX_INTERIOR, BLUE_VIOLET, ramp(0, 4, int(row)))
    if owner.startswith("corolla/faucal-scale/"):
        side, row, _ = chart
        return mix((0.53, 0.516, 0.49), IVORY, (0.84 if side == "top" else 0.64) * ramp(0, 6, int(row)))
    if owner.startswith("sepal/"):
        side, row, slot = chart
        row = int(row)
        # The mature chart narrows from six intervals to four, then two.
        intervals = 6 if row < 6 else 4 if row < 9 else 2
        return sepal_color(mix, side, int(owner.split("/")[-1]), (row + 1) / 13, 2 * int(slot) / intervals - 1)
    if owner == "calyx":
        return CALYX_GREEN if chart[0] in {"neck", "shoulder", "outlet-outer"} else CALYX_INTERIOR
    if owner.startswith("androecium/"):
        return (0.038, 0.017, 0.047)
    if owner.startswith("gynoecium/"):
        return (0.19, 0.23, 0.103)
    raise ValueError(f"No mature portrait pigment for {owner}")


def young_color(mix, owner, chart):
    if owner == "corolla":
        band, row, slot = chart
        row = int(row)
        bud_blue = (0.24, 0.29, 0.66)
        bud_throat = (0.59, 0.58, 0.72)
        if band == "envelope":
            # Fade across shared rows rather than painting a hard role boundary.
            pale = mix(CALYX_GREEN, (0.27, 0.35, 0.18), 0.64)
            base = mix(pale, BLUE_VIOLET, ramp(1, 5, row))
            fold = 0.5 - 0.5 * math.cos(math.tau * int(slot) / 4)
            return mix(base, bud_blue, (0.87 + 0.13 * fold) * ramp(4, 7, row))
        if band == "lip":
            return mix(bud_blue, bud_throat, 0.16 + 0.17 * row)
        if band == "return":
            return mix(BLUE_VIOLET, bud_throat, 0.46 * (1 - ramp(0, 5, row)))
    if owner.startswith("calyx/sepal/"):
        if chart[0] == "tip":
            return mix(CALYX_GREEN, STEM_LIME, 0.32)
        side, row, slot = chart  # Eight blade rows with six uneven intervals.
        across = (-1, -0.62, -0.15, 0, 0.15, 0.62, 1)[int(slot)]
        return sepal_color(mix, side, int(owner.split("/")[-1]), (int(row) + 1) / 9, across)
    if owner == "calyx":
        return CALYX_GREEN if chart[:2] == ["shoulder", "outer"] else CALYX_INTERIOR
    if owner == "receptacle":
        return (0.079, 0.091, 0.126) if chart[0] == "chamber-floor" else CALYX_GREEN
    raise ValueError(f"No young portrait pigment for {owner}/v/{'/'.join(chart)}")


def stalk_color(mix, green, t, angle, amount):
    # Broad rose-brown flanks with narrower, wavering amber runs. Angles wrap
    # with the shaft chart; the muted intervals retain the green substrate.
    channel = angle - 0.27 * math.sin(math.tau * t) - 0.11 * math.sin(2 * math.tau * t + 2 * angle)
    flank = max(wave(channel), 0.91 * wave(channel - 2.75))
    streak = max(wave(channel - 0.37) ** 9, 0.84 * wave(channel - 2.48) ** 9)
    flow = 0.56 + 0.44 * wave(1.4 * math.tau * t + 0.8 * math.sin(channel))
    stain = 0.14 + 0.84 * ramp(0.39, 0.88, flank)
    pigment = mix(STALK_ROSE, STALK_AMBER, 0.92 * streak * flow)
    return mix(green, pigment, amount * stain * (0.77 + 0.23 * flow))


def cyme_color(mix, position):
    # A position field also covers the inserted seat pins, whose slot numbers
    # run around the cut mouth instead of around the parent branch.
    x, y, z = map(float, position)
    flow = 20 * x + 13 * y + 55 * z
    amber = wave(flow + 0.55 * math.sin(13 * y - 5 * x)) ** 7
    return mix(CYME_GREEN, mix(STALK_ROSE, STALK_AMBER, 0.74 * amber), 0.28 + 0.55 * wave(flow))


def carrier_color(mix, owner, chart, position, trunk_last, pedicels):
    kind, _, site = owner.partition("/")
    if kind == "trunk":
        if chart[0] == "cap":
            return STEM_GREEN
        row, slot = map(int, chart)
        t, angle = row / trunk_last, math.tau * slot / 24 + 1.35
        green = mix(STEM_GREEN, STEM_LIME, 0.14 + 0.23 * wave(angle - 0.4))
        color = stalk_color(mix, green, t, angle, 0.68 + 0.27 * ramp(0.05, 0.58, t))
        if t > 0.94:  # The terminal cyme takes over at the shared top ring.
            color = mix(color, cyme_color(mix, position), ramp(0.94, 1, t))
        return color
    if kind == "cyme":
        return cyme_color(mix, position)
    if kind == "pedicel":
        row, slot = map(int, chart)
        last, phase = pedicels[site]
        t, angle = row / last, math.tau * slot / 24 - phase
        socket = ramp(0.69, 1, t)
        green = mix(PEDICEL_GREEN, CALYX_GREEN, socket)
        return stalk_color(mix, green, t, angle, 0.96 * (1 - socket))
    raise ValueError(f"No carrier portrait pigment for {owner}")


def color_foliage(mix, foliage, rgba):
    base = rgba[foliage["rim"], :3].mean(axis=0, dtype=np.float64)
    upper, lower = (LEAF_UPPER, LEAF_LOWER) if foliage["role"] == "cauline-leaf" else (BRACT_UPPER, BRACT_LOWER)
    sections = foliage["sections"]
    for row, section in enumerate(sections):
        t = (row + 1) / len(sections)
        for pin, vertex in enumerate(section):
            # The indexed ring's margins (pins 1 and 7) belong to both sides.
            # Blend inward to the distinct upper and lower lamina, not across a hard edge.
            cross = math.sin((pin + 5) * math.pi / 6)
            amount = 0 if pin in (1, 7) else abs(cross)
            surface = upper if cross > 0 else lower
            tissue = mix(FOLIAGE_MARGIN, surface, ramp(0, 0.53, amount))
            rib = (0.23 if cross > 0 else 0.33) * amount ** 12 * (1 - 0.51 * t)
            tissue = mix(tissue, FOLIAGE_RIB, rib)
            rgba[vertex, :3] = mix(base, tissue, ramp(0, 0.32, t))
    rgba[foliage["tip"], :3] = FOLIAGE_MARGIN


def corner_colors(mix, data, positions, triangles):
    carrier = data["carrier"]
    trunk_last = len(carrier["trunkSections"]) - 1
    # Stable site names vary the phase, never face traversal, pose, or visibility.
    pedicels = {p["id"]: (len(p["sections"]) - 1, math.tau * int(sha256(p["id"].encode()).hexdigest()[:4], 16) / 65536)
                for p in carrier["pedicels"]}
    bridges = {a["collarOwner"]: (a["mouth"], a["throat"])
               for a in carrier["attachments"] if "collarOwner" in a}
    # Pedicel throats are the first serialized sections; their parent-side
    # pins are serialized as indexed cyme vertex IDs, not root records.
    pedicel_mouths = {p["id"]: {} for p in carrier["pedicels"]}
    bridges.update((p["collarOwner"], (pedicel_mouths[p["id"]], p["sections"][0])) for p in carrier["pedicels"])
    foliage_owners = {graft["owner"] for graft in carrier["foliage"]}
    ids = data["mesh"]["vertexIds"]
    rgba = np.ones((len(ids), 4), dtype=np.float32)
    collar_vertices = []
    # One pigment per indexed vertex keeps role boundaries and welded rims continuous.
    for v, vertex in enumerate(ids):
        owner, _, key = vertex.rpartition("/v/")
        if owner in foliage_owners:
            continue
        chart = key.split("/")
        if chart[0] == "pedicel-seat":
            _, site, slot = chart
            pedicel_mouths[site][int(slot)] = v
        if owner in bridges:
            row, slot = map(int, chart)
            mouth, throat = bridges[owner]
            collar_vertices.append((v, row, slot, mouth, throat))
            continue
        donor = owner.partition("/head/")[2]
        if donor.startswith(MATURE_DONOR):
            rgb = mature_color(mix, donor.removeprefix(MATURE_DONOR), chart)
        elif donor.startswith(YOUNG_DONOR):
            rgb = young_color(mix, donor.removeprefix(YOUNG_DONOR), chart)
        else:
            rgb = carrier_color(mix, owner.removeprefix(CARRIER), chart, positions[v], trunk_last, pedicels)
        rgba[v, :3] = rgb
    for v, row, slot, mouth, throat in collar_vertices:
        rgba[v, :3] = mix(rgba[mouth[slot], :3], rgba[throat[slot], :3], ramp(0, 5, row))
    for graft in carrier["foliage"]:
        color_foliage(mix, graft, rgba)
    return rgba[triangles.ravel()]


def pigment_witness(data, triangles, pigment):
    ids = data["mesh"]["vertexIds"]
    corners = triangles.ravel()

    def read_pin(v, weld_at=None):
        loops = np.flatnonzero(corners == v)
        rgb = pigment[loops[0], :3]
        if (not np.all(pigment[loops, :3] == rgb)
                or (weld_at is not None and not (loops[0] // 3 < weld_at <= loops[-1] // 3))):
            raise ValueError(f"Reopened pigment is discontinuous at {ids[v]}")
        return rgb.tolist()

    report = {}
    pedicel = data["carrier"]["pedicels"][0]
    for tissue, sections in (("trunk", data["carrier"]["trunkSections"]), ("pedicel", pedicel["sections"])):
        ring = [v for v in sections[len(sections) // 2] if v >= 0]
        colors = [read_pin(v) for v in ring]
        green, warm = min(colors, key=lambda c: c[0] - c[1]), max(colors, key=lambda c: c[0] - c[1])
        if green[0] >= green[1] or warm[0] <= warm[1]:
            raise ValueError(f"Reopened {tissue} lost its green or warm flank")
        report[tissue] = {"green": green, "warm": warm}

    for stage, donor, sepal in (("mature", MATURE_DONOR, "sepal"), ("bud", YOUNG_DONOR, "calyx/sepal")):
        head = next(h for h in data["heads"] if h["stage"] == stage)
        prefix = f"{head['owner']}/{donor}"
        keel, stain, edge = [read_pin(ids.index(f"{prefix}{sepal}/0/v/outer/4/{slot}")) for slot in (3, 5, 6)]
        if not (keel[1] > keel[0] and stain[0] > stain[1] and edge[1] > stain[1] and edge[2] > stain[2]):
            raise ValueError(f"Reopened {stage} sepal lost its green keel, maroon channel, or pale margin")
        report[stage] = {"keel": keel, "channel": stain, "margin": edge,
                         "welded_inlet": read_pin(head["mount"]["rim"][0], head["faceStart"])}
    return report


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
        mesh[f"lc_{name}"] = json.dumps(data["mesh"][name], separators=(",", ":"))
    for name in ("foliage", "attachments"):
        mesh[f"lc_{name}"] = json.dumps(data["carrier"][name], separators=(",", ":"))
    colors = corner_colors(native.mix, data, positions, triangles)
    mesh.color_attributes.new(name="Study pigment", type="FLOAT_COLOR", domain="CORNER").data.foreach_set("color", colors.ravel())
    mesh.materials.append(native.material("Authored tissue pigment", CALYX_GREEN, 0.61, "Study pigment"))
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
    for name in ("foliage", "attachments"):
        readback = mesh[f"lc_{name}"]
        if json.loads(readback) != data["carrier"][name]:
            raise ValueError(f"Reopened mesh lost its indexed {name}")
        report[f"{name}_sha256"] = native.digest(readback.encode("utf-8"))
    report["authored_normal_f32le_sha256"] = native.digest(source_normals.astype("<f4", copy=False).tobytes())
    report["reference_position_f64le_sha256"] = tags["referencePositionSha256"]
    report["face_pigment_sha256"] = pigment_sha
    report["pigment_witness_scene_linear_rgb"] = pigment_witness(data, triangles, pigment)
    report["bristle_source_face_u32le_sha256"] = native.digest(np.asarray(samples["faceIndices"], dtype="<u4").tobytes())
    return report


def portrait_fringe_curves(native, data):
    # Group by the actual indexed source triangle, not by the curve object's
    # sampler region (one stem object contains both trunk and branch curves).
    tags, carrier = data["mesh"], data["carrier"]
    owners = {CARRIER + "trunk": TRUNK_FRINGE}
    for attachment in carrier["attachments"]:
        owners[attachment["childOwner"]] = CYME_FRINGE
        if attachment.get("collarOwner"):
            owners[attachment["collarOwner"]] = CYME_FRINGE
    for pedicel in carrier["pedicels"]:
        owners[pedicel["owner"]] = owners[pedicel["collarOwner"]] = PEDICEL_FRINGE
    for graft in carrier["foliage"]:
        owners[graft["owner"]] = FOLIAGE_FRINGE
    groups = np.fromiter((owners.get(o, -1) for o in tags["faceOwners"]), dtype=np.int8)
    for head in data["heads"]:
        groups[head_faces(head)] = MATURE_FRINGE if head["stage"] == "mature" else BUD_FRINGE

    points, radii, sources = [], [], []
    for region in REGIONS:
        curves = bpy.data.objects[f"Bristles | {region}"].data
        points.append(native.read_values(curves.position_data, "vector", np.float32, 3).reshape((-1, 3, 3)))
        radii.append(native.read_values(curves.attributes["radius"].data, "value", np.float32).reshape((-1, 3)))
        sources.append(native.read_values(curves.attributes["lc_source_face"].data, "value", np.int32))
    source_faces = np.concatenate(sources)
    cohorts = groups[source_faces]
    assigned = {
        "calyx": (MATURE_FRINGE,), "bud": (BUD_FRINGE,),
        "stem": (TRUNK_FRINGE, CYME_FRINGE), "pedicel": (PEDICEL_FRINGE,),
        "leaf": (FOLIAGE_FRINGE,), "bract": (FOLIAGE_FRINGE,),
    }
    for region, faces in zip(REGIONS, sources, strict=True):
        if not np.all(np.isin(groups[faces], assigned[region])):
            raise ValueError(f"Reopened {region} bristles have mismatched indexed source tissue")
    return np.concatenate(points), np.concatenate(radii), source_faces, cohorts


def projected_fringe(scene, pair, points, radii):
    width, height = pair["settings"]["resolution_px"]
    inverse = np.asarray(scene.camera.matrix_world.inverted(), dtype=np.float64)
    frame = np.asarray(scene.camera.data.view_frame(scene=scene))[:, :2]
    low = frame.min(axis=0)
    scale = np.asarray((width, height)) / (frame.max(axis=0) - low)
    xy = (points @ inverse[:2, :3].T + inverse[:2, 3] - low) * scale
    # Subdivide the two Catmull-Rom spans in the existing orthographic view.
    # The match is a projected trace of reopened curves, not a pixel ID pass.
    t = np.linspace(0, 1, (1 << pair["settings"]["cycles_curves_subdivisions"]) + 1)
    t2, t3 = t * t, t * t * t
    basis = 0.5 * np.stack((-t + 2 * t2 - t3, 2 - 5 * t2 + 3 * t3,
                            t + 4 * t2 - 3 * t3, -t2 + t3), axis=1)
    root_span = basis[:-1] @ xy[:, (0, 0, 1, 2)]
    tip_span = basis @ xy[:, (0, 1, 2, 2)]
    widths = np.concatenate((
        radii[:, :1] * (1 - t[:-1]) + radii[:, 1:2] * t[:-1],
        radii[:, 1:2] * (1 - t) + radii[:, 2:3] * t,
    ), axis=1) * scale.max()
    return np.concatenate((root_span, tip_span), axis=1), widths


def portrait_fringe_contrast(native, data, scene, pair, output, label, curves):
    width, height = pair["settings"]["resolution_px"]
    hidden, visible = (
        native.luminance(output / pair["renders"][tag]["file"], [width, height])
        for tag in ("without-bristles", "with-bristles")
    )
    delta = visible - hidden
    background = float(np.median(hidden[:12, :12]))
    clear = np.abs(hidden - background) <= FRINGE_BACKGROUND_TOLERANCE
    signal = np.zeros_like(clear)
    # As in the macro proof, exclude the mesh silhouette and its AA band.
    signal[1:-1, 1:-1] = (delta[1:-1, 1:-1] >= native.CONTRAST) & np.logical_and.reduce([
        clear[y:height - 2 + y, x:width - 2 + x] for y in range(3) for x in range(3)
    ])

    points, radii, source_faces, groups = curves
    xy, widths = projected_fringe(scene, pair, points, radii)
    padding = widths[:, :1] + FRINGE_PIXEL_HALF_DIAGONAL
    lows = np.maximum(np.floor(xy.min(axis=1) - padding).astype(np.int32), 0)
    highs = np.minimum(np.ceil(xy.max(axis=1) + padding).astype(np.int32), (width, height))
    claims = np.zeros_like(signal, dtype=np.uint8)
    distance = np.full(signal.shape, np.inf)
    nearest = np.full(signal.shape, -1, dtype=np.int32)
    for i, ((x0, y0), (x1, y1)) in enumerate(zip(lows, highs, strict=True)):
        if x0 >= x1 or y0 >= y1:
            continue
        y, x = np.nonzero(signal[y0:y1, x0:x1])
        if not len(x):
            continue
        y, x = y + y0, x + x0
        pixel = np.stack((x + 0.5, y + 0.5), axis=1)
        a, steps = xy[i, :-1], np.diff(xy[i], axis=0)
        rel = pixel[:, None] - a
        squared = np.einsum("ij,ij->i", steps, steps)
        along = np.divide(np.einsum("pij,ij->pi", rel, steps), squared,
                          out=np.zeros(rel.shape[:2]), where=squared > 0).clip(0, 1)
        r = widths[i, :-1] + along * np.diff(widths[i])
        d = np.linalg.norm(rel - along[:, :, None] * steps, axis=2)
        matched = np.where(d <= r + FRINGE_PIXEL_HALF_DIAGONAL, d, np.inf).min(axis=1)
        hits = np.isfinite(matched)
        claims[y[hits], x[hits]] |= 1 << int(groups[i])
        closer = matched < distance[y, x]
        distance[y[closer], x[closer]] = matched[closer]
        nearest[y[closer], x[closer]] = i

    tags = data["mesh"]
    report = {}
    # Foliage participates in attribution but its existing acceptance gate
    # is separate. Never give competing regional traces credit for one pixel.
    for group, name in enumerate(FRINGE_GROUPS[:FOLIAGE_FRINGE]):
        rooted = groups == group
        regional_sources = np.unique(source_faces[rooted])
        y, x = np.nonzero(claims == (1 << group))
        matched = nearest[y, x]
        # Keep the strongest distinct strand hits; a single long trace
        # cannot satisfy the minimum distinct-strand threshold on its own.
        distinct = {}
        for j in np.argsort(-delta[y, x], kind="stable"):
            distinct.setdefault(int(matched[j]), j)
        if len(distinct) < native.MIN_VISIBLE_STRANDS:
            raise ValueError(f"{label} {name} has only {len(distinct)} rooted high-contrast silhouette witnesses")
        reach = np.linalg.norm(np.stack((x + 0.5, y + 0.5), axis=1) - xy[matched, 0], axis=1)
        witnesses = []
        for i, j in itertools.islice(distinct.items(), 8):
            f, yy, xx = source_faces[i], y[j], x[j]
            witnesses.append({
                "source_face_id": tags["faceIds"][f], "source_owner": tags["faceOwners"][f],
                "xy_from_lower_left": [int(xx), int(yy)],
                "hidden_luma": float(hidden[yy, xx]), "visible_luma": float(visible[yy, xx]),
                "luma_gain": float(delta[yy, xx]),
                "distance_from_projected_root_px": float(reach[j]),
                "distance_from_projected_trace_px": float(distance[yy, xx]),
            })
        report[name] = {
            "rooted_curves": int(rooted.sum()), "distinct_root_faces": len(regional_sources),
            "matched_high_contrast_pixels": len(matched), "distinct_matched_strands": len(distinct),
            "distinct_matched_root_faces": len(np.unique(source_faces[matched])),
            "base_diameter_px_median_and_95th": np.percentile(2 * widths[rooted, 0], (50, 95)).tolist(),
            "matched_root_distance_px_median_and_95th": np.percentile(reach, (50, 95)).tolist(),
            "witnesses": witnesses,
        }
    return {
        "pair_settings_sha256": pair["settings_sha256"], "baseline_background_luma": background,
        "high_contrast_background_pixels": int(signal.sum()),
        "excluded_cross_region_pixels": int(np.count_nonzero(claims & (claims - 1))),
        "by_region": report,
    }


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


def foliage_root(positions, graft):
    rim = graft["rim"]
    return positions[[rim[2], rim[5]]].mean(axis=0, dtype=np.float64)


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


def merge_sections(sections):
    # Keep the actual triangle ordinal that realizes each union endpoint.
    merged = []
    for lo, hi, face in sorted(sections):
        if not merged or lo > merged[-1][1]:
            merged.append([lo, hi, face, face])
        elif hi > merged[-1][1]:
            merged[-1][1], merged[-1][3] = hi, face
    return merged


def companion_gap_metrics(data, positions, triangles, views):
    carrier, tags = data["carrier"], data["mesh"]
    site = "upper-right"
    weld = next(a for a in carrier["attachments"] if a["id"] == site)
    cyme = next(c for c in carrier["cymes"] if c["id"] == site)
    pedicels = [p for p in carrier["pedicels"] if p["cymeId"] == site]
    heads = [h for h in data["heads"] if h["cymeId"] == site]
    support = {weld["childOwner"], weld["collarOwner"], *(p["owner"] for p in pedicels),
               *(p["collarOwner"] for p in pedicels)}
    kind = np.isin(tags["faceOwners"], list(support)).astype(np.uint8)
    for head in heads:
        kind[head_faces(head)] = 2 if head["stage"] == "mature" else 3
    band = (0.72, 0.88)
    xs = [i / 1000 for i in range(30, 231, 4)]
    ids = tags["faceIds"]

    def pin_center(ring):
        return positions[ring].mean(axis=0, dtype=np.float64)

    def pin_witness(ring):
        return {"center_H": pin_center(ring).tolist(), "indexed_vertex_ids": [tags["vertexIds"][v] for v in ring]}

    mounts = {h["id"]: pin_center(h["mount"]["rim"]) for h in heads}

    projected = {}
    for view, basis in views.items():
        # Intersect the projected *triangles*, not their boxes, with fixed
        # vertical lines in the existing camera plane. No pixels or hair in
        # the comparison; "retained" removes only the companion's own faces.
        xy = (positions @ basis.T)[triangles]
        left, right = xy[:, :, 0].min(axis=1), xy[:, :, 0].max(axis=1)
        best = {}
        count = 0
        for x in xs:
            f = np.flatnonzero((left <= x) & (x <= right))
            a = xy[f]
            b = np.roll(a, -1, axis=1)
            ax, ay = a[:, :, 0], a[:, :, 1]
            bx, by = b[:, :, 0], b[:, :, 1]
            # Evaluate shared edges in the same order regardless of face winding.
            forward = ax <= bx
            u, v = np.minimum(ax, bx), np.maximum(ax, bx)
            ya, yb = np.where(forward, ay, by), np.where(forward, by, ay)
            crosses = (u <= x) & (x <= v)
            vertical = u == v
            t = np.divide(x - u, v - u, out=np.zeros_like(u), where=crosses & ~vertical)
            y = np.where(x == v, yb, ya + t * (yb - ya))
            low = np.where(crosses, np.where(vertical, np.minimum(ay, by), y), np.inf).min(axis=1)
            high = np.where(crosses, np.where(vertical, np.maximum(ay, by), y), -np.inf).max(axis=1)
            sections = [[], [], [], []]
            for lo, hi, face in zip(low, high, f, strict=True):
                if lo < hi:
                    sections[kind[face]].append((float(lo), float(hi), int(face)))
            retained = merge_sections(sections[0])
            additions = {
                "complete": merge_sections(itertools.chain.from_iterable(sections[1:])),
                "support": merge_sections(sections[1]),
                "mature": merge_sections(sections[2]),
                "bud": merge_sections(sections[3]),
            }
            filled = False
            for lower, upper in zip(retained, retained[1:]):
                lo, hi = max(lower[1], band[0]), min(upper[0], band[1])
                if hi <= lo:
                    continue
                for key, extra in additions.items():
                    hits = [(max(lo, a), min(hi, b), a, b, c, d) for a, b, c, d in extra if a < hi and lo < b]
                    if not hits:
                        continue
                    occupied = sum(b - a for a, b, *_ in hits)
                    filled |= key == "complete"
                    if key in best and occupied <= best[key]["newly_occupied_H"]:
                        continue
                    gaps = [min_y - max_y for max_y, min_y in zip(
                        [lo, *(b for _, b, *_ in hits)], [*(a for a, *_ in hits), hi], strict=True)]
                    best[key] = {
                        "x_H": x,
                        "retained_gap_H": [lower[1], upper[0]],
                        "retained_gap_endpoint_faces": [ids[lower[3]], ids[upper[2]]],
                        "measured_band_segment_H": [lo, hi],
                        "newly_occupied_H": occupied,
                        "largest_remaining_empty_span_H": max(gaps),
                        "occupied_intervals": [
                            {"y_H": [a, b], "projected_union_y_H": [u, v], "union_end_faces": [ids[c], ids[d]]}
                            for a, b, u, v, c, d in hits
                        ],
                    }
            count += filled
        if count < 2 or best["complete"]["newly_occupied_H"] < 0.018:
            raise ValueError(f"{view} does not show a substantial new triangle footprint inside a retained crown gap")
        projected[view] = {
            "columns_with_bracketed_fill": count,
            "strongest_bracketed_fill": best,
            "mount_x_H": {id_: float(center @ basis[0]) for id_, center in mounts.items()},
        }

    return {
        "comparison": "Final indexed surface vs the same surface with only companion faces omitted from measurement.",
        "y_band_H": band, "sampled_columns_x_H": xs,
        "trunk_parent": weld["parentOwner"], "collar": weld["collarOwner"], "axis_owner": weld["childOwner"],
        "trunk_mouth": pin_witness(weld["mouth"]), "cyme_throat": pin_witness(weld["throat"]),
        "crest_H": positions[cyme["landmark"]].mean(axis=0, dtype=np.float64).tolist(),
        "views": projected,
    }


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
        "upper_right_crown_gap": companion_gap_metrics(data, positions, triangles, views),
        "axis_tier_y_above_crop_H": {cyme["id"]: float(positions[cyme["landmark"], 1].mean() - crop[1])
                                         for cyme in carrier["cymes"]},
        "trunk_crop_core_H": span_range(ring_widths(positions, trunk[0])),
        "trunk_core_photo_height_band_H": span_range(np.concatenate(cores)),
        "foliage": {},
        "heads": {},
    }
    sample_counts = np.bincount(data["bristles"]["faceIndices"], minlength=len(triangles))
    for graft in carrier["foliage"]:
        points, _ = source_points(positions, triangles, np.asarray(graft["faces"], dtype=np.int32))
        root = foliage_root(positions, graft)
        tip = positions[graft["tip"]].astype(np.float64)
        rings = positions[graft["sections"]].astype(np.float64)
        report["foliage"][graft["id"]] = {
            "role": graft["role"], "parent_owner": graft["parentOwner"],
            "retired_wall_face_ids": graft["retiredFaceIds"],
            "shared_rim_vertex_ids": [tags["vertexIds"][v] for v in graft["rim"]],
            "root_H": root.tolist(), "tip_H": tip.tolist(), "root_to_tip_H": math.dist(root, tip),
            "maximum_margin_span_H": float(np.linalg.norm(rings[:, 1] - rings[:, 7], axis=1).max()),
            "projection_H": {key: bounds(points @ basis.T) for key, basis in views.items()},
            "bristle_count": int(sample_counts[graft["faces"]].sum()),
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


def foliage_insertion(native, data, positions, triangles, rig):
    carrier, tags = data["carrier"], data["mesh"]
    graft = next(g for g in carrier["foliage"] if g["id"] == "lower-cauline")
    rim, sections = graft["rim"], graft["sections"]
    root = foliage_root(positions, graft)
    # Fit the actual welded junction and the start of its blade, not a detached proxy.
    centers = positions[sections].mean(axis=1, dtype=np.float64)
    proximal = np.flatnonzero(np.linalg.norm(centers - root, axis=1) <= 0.050)
    blade_vertices = np.asarray(sections[:proximal[-1] + 1]).ravel()
    first, last = graft["rows"]
    trunk_vertices = [v for ring in carrier["trunkSections"][first - 4:last + 6] for v in ring if v >= 0]
    stalk = positions[trunk_vertices]
    departure = Vector(centers[proximal[-1]] - root).normalized()
    up = Vector((0, 1, 0))
    side = up.cross(departure).normalized()
    if side.z < 0:
        side.negate()
    view = 0.53 * departure + 0.85 * side
    camera = native.make_camera(rig, "Lower cauline | indexed insertion",
                                np.concatenate((stalk, positions[rim], positions[blade_vertices])),
                                view, up, MACRO_SIZE, 1.19)
    rim_edges = {frozenset((a, b)) for a, b in zip(rim, rim[1:] + rim[:1], strict=True)}
    retained = []
    graft_faces = set(graft["faces"])
    for face, owner in enumerate(tags["faceOwners"]):
        if owner != graft["parentOwner"]:
            continue
        a, b, c = triangles[face]
        if any(frozenset(pair) in rim_edges for pair in ((a, b), (b, c), (c, a))):
            retained.append(tags["faceIds"][face])
    window = set(blade_vertices)
    focused_sources = [tags["faceIds"][f] for f in sorted(set(data["bristles"]["faceIndices"]) & graft_faces)
                       if all(v in window for v in triangles[f])]
    if len(retained) != len(rim_edges) or not focused_sources:
        raise ValueError("Foliage insertion focus lost its retained wall mates or rooted blade samples")
    return camera, {
        "foliage_id": graft["id"],
        "shared_rim_vertex_ids": [tags["vertexIds"][v] for v in rim],
        "retired_wall_face_ids": graft["retiredFaceIds"],
        "retained_wall_face_ids": retained,
        "blade_bristle_source_faces_in_focus": {
            "distinct_faces": len(focused_sources), "first_face_ids": focused_sources[:12],
        },
    }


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
    labels = ["front", "three-quarter", "mature-macro", "young-macro"]
    if data["foliageInsertion"]:
        labels.append("foliage-insertion")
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
    subject, pigment_sha = make_subject(native, data, positions, triangles, normals, model)
    native.make_hairs(samples, subject, hair)
    # The pinned builder assigns a single material across all anchored curves.
    bristle_pigment = hair.objects[0].data.materials[0]
    bristle_pigment.diffuse_color = BRISTLE_IVORY
    bristle_pigment.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = BRISTLE_IVORY
    world = native.world_and_lights(rig)
    mature, mature_focus = macro(native, data, positions, triangles, rig, "mature")
    young, young_focus = macro(native, data, positions, triangles, rig, "bud")
    scenes = [front, bpy.data.scenes.new("Borage | +45° proof"), bpy.data.scenes.new("Borage | mature macro"),
              bpy.data.scenes.new("Borage | young macro")]
    cameras = [portrait_camera(rig, "Fixed +Z", 0), portrait_camera(rig, "Fixed +45°", math.pi / 4), mature, young]
    focus = {"mature-macro": mature_focus, "young-macro": young_focus}
    if data["foliageInsertion"]:
        camera, focus["foliage-insertion"] = foliage_insertion(native, data, positions, triangles, rig)
        scenes.append(bpy.data.scenes.new("Borage | lower cauline insertion"))
        cameras.append(camera)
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
    metrics = shape_metrics(data, positions, triangles)
    curves = portrait_fringe_curves(native, data)
    hair = bpy.data.collections[native.BRISTLES]
    pairs, fringe_views = {}, {}
    for key, scene_name in zip(labels, scene_names, strict=True):
        scene = bpy.data.scenes[scene_name]
        bpy.context.window.scene = scene
        bpy.context.view_layer.update()
        if (scene["Condition"] != data["condition"] or scene["Neutral input SHA-256"] != expected_sha
                or scene["Bristle sampler seed"] != data["bristleSeed"]
                or hair.hide_render or native.camera_and_settings(scene) != before[key]):
            raise ValueError(f"Reopened {key} lost its fixed condition, seed or render settings")
        pair = pairs[key] = native.render_pair(scene, hair, output, key)
        if key in ("front", "three-quarter"):
            fringe_views[key] = portrait_fringe_contrast(native, data, scene, pair, output, key, curves)
    evidence = {
        "schema": "lc-private-borage-reference-portrait-review-v1",
        "condition": data["condition"], "precision": data["precision"],
        "renderer_seed": RENDER_SEED, "bristle_sampler_seed": data["bristleSeed"],
        "blender": bpy.app.version_string, "blender_build": native.BUILD,
        "input": {"file": input_path.name, "sha256": expected_sha, "sources": data["sources"], "donors": data["donors"]},
        "editable_study": {"file": blend.name, "sha256": native.digest(blend.read_bytes()), "readback_after_reopen": readback},
        "shape_metrics": metrics,
        "macro_focus": focus,
        "pairs": pairs,
        "portrait_fringe": {
            "gain_threshold_display_luma": native.CONTRAST,
            "minimum_distinct_witnesses_per_region_and_view": native.MIN_VISIBLE_STRANDS,
            "background_tolerance_display_luma": FRINGE_BACKGROUND_TOLERANCE,
            "clear_background_neighborhood_px": 3,
            "projected_pixel_half_diagonal_px": FRINGE_PIXEL_HALF_DIAGONAL,
            "views": fringe_views,
        },
        "limits": [
            "The photo guide is approximate projected proportion only; H is an authored crop unit, not physical scale.",
            "The fixed front and +45° proof share the final geometry; macro cameras crop the view, not the mesh.",
            "Crown-gap witnesses compare indexed triangle projections on the fixed study cameras, not a photographic match or acceptance.",
            "Portrait fringe witnesses measure brightening over the renderer's fixed background near projected reopened pale curves, not the original photo's silhouette or hair visibility.",
            "Pigment is authored from tissue charts and positions, not sampled or photometrically matched. The washes do not model wetness or tissue transmission.",
            "Each control changes only hair visibility. No source photograph, calibration, automatic resemblance score, or public artifact is included.",
        ],
    }
    evidence["evidence_sha256"] = native.seal(evidence)
    with report_path.open("x", encoding="utf-8") as stream:
        stream.write(json.dumps(evidence, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
