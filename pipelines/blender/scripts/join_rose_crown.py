"""Create a new, editable Blender study with a stem–crown Boolean union.

Use the original fixed-basal-rim study .blend, not a previous sidecar output.
The input file is never modified. Hidden source meshes in the new file retain
both uncut operands; the original collar also remains the upper organ parent.
"""

import argparse
from collections import Counter, defaultdict
from dataclasses import dataclass
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import tempfile

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


STEM_ID = "vcavqwu"
COLLAR_ID = "hwlptqr"
UV_NAMES = ("LC Chart", "LC Botanical")
NORMAL = "LC Authored Normal"
PIGMENT = "LC Pigment"
DONOR = "_lc_crown_joint_face"
SOURCES = "LC Rose · Crown joint sources"
ZERO = (0.0, 0.0, 0.0)


def require(condition, message):
    if not condition:
        raise ValueError(message)


@dataclass
class Indexed:
    points: list
    faces: list
    components: list
    face_components: list

    @classmethod
    def read(cls, mesh):
        points = [tuple(v.co) for v in mesh.vertices]
        faces = [tuple(p.vertices) for p in mesh.polygons]
        neighbors = [[] for _ in points]
        for edge in mesh.edges:
            a, b = edge.vertices
            neighbors[a].append(b)
            neighbors[b].append(a)
        components, labels = [], [-1] * len(points)
        for root in range(len(points)):
            if labels[root] != -1:
                continue
            vertices = [root]
            labels[root] = len(components)
            for v in vertices:
                for w in neighbors[v]:
                    if labels[w] == -1:
                        labels[w] = labels[root]
                        vertices.append(w)
            components.append(sorted(vertices))
        face_components = [[] for _ in components]
        for i, face in enumerate(faces):
            require(face and all(labels[v] == labels[face[0]] for v in face),
                    "face crosses indexed components")
            face_components[labels[face[0]]].append(i)
        return cls(points, faces, components, face_components)


def edge_pairs(face):
    return zip(face, (*face[1:], face[0]), strict=True)


def cyclic_link(link):
    start = current = next(iter(link))
    for length in range(1, len(link) + 1):
        current = link.get(current)
        if current is None:
            return False
        if current == start:
            return length == len(link)
    return False


def measure(mesh, indexed, *, check_overlap=False):
    """Check the stored indexed polygons, including closed vertex fans."""
    points, faces = indexed.points, indexed.faces
    require(points and faces and all(math.isfinite(x) for p in points for x in p),
            "empty mesh or nonfinite geometry")
    directed = Counter()
    links = defaultdict(dict)
    bad_links, bad_faces = set(), set()
    for i, face in enumerate(faces):
        if len(face) < 3 or len(set(face)) != len(face):
            bad_faces.add(i)
            continue
        directed.update(edge_pairs(face))
        for j, v in enumerate(face):
            before, after = face[j - 1], face[(j + 1) % len(face)]
            if before in links[v]:
                bad_links.add(v)
            links[v][before] = after
    edges = {tuple(sorted(e.vertices)) for e in mesh.edges}
    face_edges = {tuple(sorted(e)) for e in directed}
    unpaired = len(edges ^ face_edges) + sum(
        directed[a, b] != 1 or directed[b, a] != 1 for a, b in edges & face_edges)
    bad_links.update(v for v in range(len(points)) if v not in links or not cyclic_link(links[v]))
    mesh.calc_loop_triangles()
    tris, terms = [], []
    origin = points[0]
    shifted = [tuple(p[k] - origin[k] for k in range(3)) for p in points]
    tri_counts = Counter()
    for tri in mesh.loop_triangles:
        a, b, c = (shifted[v] for v in tri.vertices)
        u, v = (tuple(p[k] - a[k] for k in range(3)) for p in (b, c))
        cross = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2],
                 u[0] * v[1] - u[1] * v[0])
        if not any(cross):
            bad_faces.add(tri.polygon_index)
        terms.append(sum(x * y for x, y in zip(a, cross, strict=True)))
        tri_counts[tri.polygon_index] += 1
        if check_overlap:
            tris.append(tuple(tri.vertices))
    bad_faces.update(i for i, face in enumerate(faces) if tri_counts[i] != len(face) - 2)
    overlaps = None
    if check_overlap and not bad_faces:
        tree = BVHTree.FromPolygons(points, tris, all_triangles=True)
        overlaps = len({(min(a, b), max(a, b)) for a, b in tree.overlap(tree)
                        if a != b and not any(v in tris[b] for v in tris[a])})
    return {
        "vertices": len(points), "faces": len(faces), "edges": len(mesh.edges),
        "components": len(indexed.components), "unpairedEdges": unpaired,
        "nonManifoldVertexLinks": len(bad_links), "degenerateFaces": len(bad_faces),
        "coincidentVertices": len(points) - len(set(points)),
        "nonincidentTriangleOverlaps": overlaps, "signedVolumeM3": math.fsum(terms) / 6,
    }


def closed(result):
    return (result["components"] == 1 and result["signedVolumeM3"] > 0 and not any(
        result[key] for key in ("unpairedEdges", "nonManifoldVertexLinks", "degenerateFaces",
                                "coincidentVertices", "nonincidentTriangleOverlaps")))


def channel(mesh, name, domain, kind):
    attr = mesh.attributes.get(name)
    require(attr and attr.domain == domain and attr.data_type == kind,
            f"{mesh.name}: expected {domain} {kind} attribute {name}")
    return attr.data


def source_fields(mesh, *, pigment):
    uv = [mesh.uv_layers.get(name) for name in UV_NAMES]
    require(all(uv) and len(mesh.materials) and all(mesh.materials),
            f"{mesh.name}: missing study UV layers or materials")
    return ([layer.uv for layer in uv], channel(mesh, NORMAL, "POINT", "FLOAT_VECTOR"),
            channel(mesh, PIGMENT, "POINT", "FLOAT_COLOR") if pigment else None)


def make_mesh(name, pieces, *, split_normals=False):
    """Indexed concatenation, never a weld. Rebuild only the known study channels."""
    points, faces, mats, mat_ids, smooth = [], [], [], [], []
    uv = [[] for _ in UV_NAMES]
    normal, color, corners = [], [], []
    for mesh, indexed, vertex_ids, face_ids in pieces:
        layer_uv, layer_normal, layer_color = source_fields(mesh, pigment=True)
        remap = dict(zip(vertex_ids, range(len(points), len(points) + len(vertex_ids)), strict=True))
        slot_ids = []
        for material in mesh.materials:
            if material not in mats:
                mats.append(material)
            slot_ids.append(mats.index(material))
        points.extend(indexed.points[v] for v in vertex_ids)
        normal.extend(tuple(layer_normal[v].vector) for v in vertex_ids)
        color.extend(tuple(layer_color[v].color) for v in vertex_ids)
        layer_corners = mesh.corner_normals if split_normals else None
        for f in face_ids:
            poly = mesh.polygons[f]
            faces.append(tuple(remap[v] for v in indexed.faces[f]))
            mat_ids.append(slot_ids[poly.material_index])
            smooth.append(poly.use_smooth)
            for dst, src in zip(uv, layer_uv, strict=True):
                dst.extend(x for k in poly.loop_indices for x in src[k].vector)
            if split_normals:
                corners.extend(tuple(layer_corners[k].vector) for k in poly.loop_indices)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    for material in mats:
        mesh.materials.append(material)
    mesh.polygons.foreach_set("material_index", mat_ids)
    mesh.polygons.foreach_set("use_smooth", smooth)
    for map_name, values in zip(UV_NAMES, uv, strict=True):
        mesh.uv_layers.new(name=map_name, do_init=False).uv.foreach_set("vector", values)
    mesh.uv_layers.active_index = 0
    mesh.uv_layers[UV_NAMES[0]].active_render = True
    attr = mesh.attributes.new(name=NORMAL, type="FLOAT_VECTOR", domain="POINT")
    attr.data.foreach_set("vector", [x for row in normal for x in row])
    attr = mesh.color_attributes.new(name=PIGMENT, type="FLOAT_COLOR", domain="POINT")
    attr.data.foreach_set("color", [x for row in color for x in row])
    mesh.color_attributes.active_color = attr
    if split_normals:
        mesh.normals_split_custom_set(corners)
    mesh.update()
    return mesh


def set_donors(mesh, values):
    attr = mesh.attributes.new(name=DONOR, type="INT", domain="FACE")
    require(attr.name == DONOR, "input already has the crown donor attribute")
    attr.data.foreach_set("value", values)


def bounds(points):
    return [(min(axis), max(axis)) for axis in zip(*points)]


def outside(points, extent):
    return any(all(p[k] < lo for p in points) or all(p[k] > hi for p in points)
               for k, (lo, hi) in enumerate(extent))


def dot(a, b):
    return sum(x * y for x, y in zip(a, b, strict=True))


def weights(p, a, b, c):
    u, v, w = (tuple(q[k] - a[k] for k in range(3)) for q in (b, c, p))
    uu, uv, vv, uw, vw = dot(u, u), dot(u, v), dot(v, v), dot(u, w), dot(v, w)
    det = uu * vv - uv * uv
    require(det > 0, "degenerate native donor triangle")
    s, t = (vv * uw - uv * vw) / det, (uu * vw - uv * uw) / det
    # The actual cut points are binary32. Clamp roundoff at the facet edges.
    row = [min(1.0, max(0.0, k)) for k in (1 - s - t, s, t)]
    total = sum(row)
    return [k / total for k in row]


def retain_surface_data(mesh, indexed, native, source_indices, native_points, source_faces, receipt):
    """Use Exact's face provenance and UV interpolation; fill new stem pigment."""
    uv, normal, color = source_fields(mesh, pigment=True)
    source_data = [source_fields(src, pigment=(j == 0)) for j, src in enumerate(native)]
    native_corners = [src.corner_normals for src in native]
    triangles = [index.faces for index in source_indices]
    expected = [set(), set()]
    exterior = [set(), set()]
    for j in (0, 1):
        extent = bounds(native_points[1 - j].values())
        for f in source_faces[j]:
            if outside([native_points[j][v] for v in triangles[j][f]], extent):
                expected[j].add(f)

    source_vertex = [None] * len(indexed.points)
    stem_face = [None] * len(indexed.points)
    material_bits = [0] * len(indexed.points)
    cut_normals = [ZERO] * len(mesh.loops)
    donors = channel(mesh, DONOR, "FACE", "INT")
    used_faces = [0, 0]
    for i, face in enumerate(indexed.faces):
        tag = donors[i].value
        j, f = int(tag < 0), abs(tag) - 1
        require(tag and f in source_faces[j], "Boolean lost input-face provenance")
        poly, donor_poly = mesh.polygons[i], native[j].polygons[f]
        require(mesh.materials[poly.material_index] == native[j].materials[donor_poly.material_index],
                "Boolean changed a donor material assignment")
        used_faces[j] += 1
        donor_vertices = triangles[j][f]
        row = {native_points[j][v]: v for v in donor_vertices}
        match = [row.get(indexed.points[v]) for v in face]
        if f in expected[j] and len(match) == 3 and None not in match:
            loc = donor_vertices.index(match[0])
            if all(match[k] == donor_vertices[(loc + k) % 3] for k in range(3)):
                donor_uv = source_data[j][0]
                require(poly.use_smooth == donor_poly.use_smooth and all(
                    tuple(dst[k].vector) == tuple(src[donor_poly.loop_start + (loc + offset) % 3].vector)
                    for dst, src in zip(uv, donor_uv, strict=True)
                    for offset, k in enumerate(poly.loop_indices)),
                    "Boolean changed protected native corner data")
                exterior[j].add(f)
        for offset, v in enumerate(face):
            material_bits[v] |= 1 << j
            if j == 0:
                stem_face[v] = f
            if match[offset] is not None:
                source_vertex[v] = (j, match[offset])
                k_src = donor_poly.loop_start + donor_vertices.index(match[offset])
                cut_normals[poly.loop_start + offset] = tuple(native_corners[j][k_src].vector)
    receipt["donorFaces"] = dict(zip(("stem", "collar"), used_faces, strict=True))
    receipt["protectedFaces"] = {key: {"expected": len(wanted), "unchanged": len(found)}
                                 for key, wanted, found in zip(("stem", "collar"), expected,
                                                               exterior, strict=True)}
    require(all(used_faces) and expected == exterior, "Boolean did not preserve both native exteriors")
    require(all(math.isfinite(x) for layer in uv for item in layer for x in item.vector),
            "Boolean produced nonfinite UV data")

    geometric_normals = mesh.vertex_normals
    original_color = source_data[0][2]
    native_stem = {p: v for v, p in native_points[0].items()}
    for v, p in enumerate(indexed.points):
        source = source_vertex[v]
        if source is not None and material_bits[v] != 3:
            j, src_v = source
            normal[v].vector = source_data[j][1][src_v].vector
        else:
            normal[v].vector = geometric_normals[v].vector
        if stem_face[v] is not None:
            if p in native_stem:
                color[v].color = original_color[native_stem[p]].color
            else:
                vertices = triangles[0][stem_face[v]]
                barycentric = weights(p, *(native_points[0][i] for i in vertices))
                rgbas = [tuple(original_color[i].color) for i in vertices]
                color[v].color = [dot(barycentric, k) for k in zip(*rgbas)]
    for loop in mesh.loops:
        if material_bits[loop.vertex_index] == 3:
            cut_normals[loop.index] = ZERO
    mesh.normals_split_custom_set(cut_normals)
    mesh.update()


def locate(scene):
    require(scene.get("lc_source_format") == "lc-rose-blender-study/1"
            and scene.get("lc_source_frame") == "RH_Y_UP_Z_FRONT"
            and scene.get("lc_units") == "m" and scene.unit_settings.scale_length == 1
            and scene.get("lc_seed") == 1234 and scene.get("lc_bloom") in (0, 0.5, 1),
            "expected an authored metre-scale Rose study")
    require("lc_crown_joint" not in scene and not scene.collection.children.get(SOURCES),
            "input is already a crown joint sidecar")
    owners = [obj for obj in scene.objects if obj.get("lc_organ_id")]
    by_id = {obj["lc_organ_id"]: obj for obj in owners}
    require(len(owners) == len(by_id) == 67, "expected 67 original organ owners")
    stem, collar = (by_id.get(key) for key in (STEM_ID, COLLAR_ID))
    require(stem and collar and stem.get("lc_role") == "stem" and stem.parent is None
            and collar.get("lc_role") == "collar" and collar.parent == stem,
            "expected the original stem and its directly parented collar")
    require("fitted collar insertion band (revision 2)" in collar.get("lc_lineage", "")
            and all("fixed basal rims from bloom 0.5 (revision 2)" in obj.get("lc_lineage", "")
                    for obj in owners if obj.get("lc_role") in {"petal", "sepal"}),
            "expected the corrected seated (fixed-basal-rims revision 2) study")
    require(all(obj.type == "MESH" and not obj.modifiers and not obj.data.shape_keys
                and len(obj.material_slots) == 1 and obj.material_slots[0].link == "DATA"
                and obj.material_slots[0].material and obj.data.has_custom_normals
                for obj in (stem, collar)), "expected the builder's original editable operand meshes")
    # Demand Exact's transfer of the second material; a build falling back to
    # Fast only remaps against the stem's existing slot and cannot pass this.
    require(stem.material_slots[0].material != collar.material_slots[0].material,
            "expected distinct native stem and collar materials")
    return stem, collar


def join(scene, receipt):
    stem, collar = locate(scene)
    receipt["bloom"] = scene["lc_bloom"]
    receipt["sourceGeometrySha256"] = scene.get("lc_geometry_sha256")
    view_layer = bpy.context.view_layer
    view_layer.update()
    before = [(obj, obj.parent, obj.data, obj.matrix_world.copy()) for obj in scene.objects]
    source_stem, source_collar = stem.data, collar.data
    s, c = Indexed.read(source_stem), Indexed.read(source_collar)
    receipt["inputComponentVertices"] = {"stem": list(map(len, s.components)),
                                         "collar": list(map(len, c.components))}
    # vegetation.mjs: one 200 × 24 capped sweep, then six 12 × 12 capped
    # sweeps. The size selects the axis only after actual indexed traversal.
    require(sorted(map(len, s.components)) == [158] * 6 + [4826]
            and list(map(len, c.components)) == [686], "unexpected stem or collar indexed components")
    main = max(range(len(s.components)), key=lambda i: len(s.components[i]))
    prickles = [(source_stem, s, vertices, faces) for i, (vertices, faces) in enumerate(
        zip(s.components, s.face_components, strict=True)) if i != main]
    main_vertices, main_faces = s.components[main], s.face_components[main]
    require(len(main_faces) == 9648 and len(c.faces) == 1368
            and all(len(piece[3]) == 312 for piece in prickles)
            and all(len(f) == 3 for index in (s, c) for f in index.faces),
            "unexpected native triangulation")

    base = make_mesh("LC temporary isolated stem", [(source_stem, s, main_vertices, main_faces)])
    cutter_mesh = source_collar.copy()
    source_reports = {"stem": measure(base, Indexed.read(base)), "collar": measure(source_collar, c)}
    receipt["operands"] = source_reports
    require(all(map(closed, source_reports.values())), "uncut operands are not closed and outward oriented")
    set_donors(base, [f + 1 for f in main_faces])
    set_donors(cutter_mesh, [-1 - f for f in range(len(c.faces))])
    a = bpy.data.objects.new("LC temporary stem operand", base)
    b = bpy.data.objects.new("LC temporary collar operand", cutter_mesh)
    for operand, original in ((a, stem), (b, collar)):
        scene.collection.objects.link(operand)
        # Both inputs already contain the authored Blender axis/tilt.
        operand.matrix_world = original.matrix_world
    view_layer.update()
    require(a.matrix_world == stem.matrix_world and b.matrix_world == collar.matrix_world,
            "could not preserve the original operand transforms")
    mod = a.modifiers.new("Crown joint / Exact union", "BOOLEAN")
    mod.operation, mod.solver, mod.material_mode, mod.object = "UNION", "EXACT", "TRANSFER", b
    depsgraph = bpy.context.evaluated_depsgraph_get()
    union = bpy.data.meshes.new_from_object(a.evaluated_get(depsgraph), preserve_all_data_layers=True,
                                           depsgraph=depsgraph)
    joint = Indexed.read(union)
    result = measure(union, joint, check_overlap=True)
    receipt["joint"] = result
    require(closed(result), "Blender did not produce one closed manifold joint exterior")
    # Same operand-to-stem transform used by the modifier, with no extra tilt.
    relative = stem.matrix_world.inverted() @ collar.matrix_world
    volumes = [source_reports["stem"]["signedVolumeM3"],
               source_reports["collar"]["signedVolumeM3"] * relative.to_3x3().determinant()]
    volume = result["signedVolumeM3"]
    require(max(volumes) < volume < sum(volumes), "union volume does not show a shared interior")
    receipt["estimatedOverlapVolumeM3"] = sum(volumes) - volume

    points = [{v: s.points[v] for v in main_vertices},
              {v: tuple(relative @ Vector(p)) for v, p in enumerate(c.points)}]
    retain_surface_data(union, joint, (source_stem, source_collar), (s, c), points,
                        (set(main_faces), range(len(c.faces))), receipt)
    parts = [(union, joint, joint.components[0], joint.face_components[0]), *prickles]
    final = make_mesh("LC Rose · Joined stem and crown", parts, split_normals=True)
    saved = Indexed.read(final)
    require(list(map(len, saved.components)) == [len(joint.points)] + [158] * 6,
            "reassembly did not retain one joint and six separate prickle shells")
    dst_uv, dst_normal, dst_color = source_fields(final, pigment=True)
    for (mesh, index, vertices, faces), new_verts, new_faces in zip(
            parts, saved.components, saved.face_components, strict=True):
        src_uv, src_normal, src_color = source_fields(mesh, pigment=True)
        remap = dict(zip(vertices, new_verts, strict=True))
        require(all(saved.points[w] == index.points[v]
                    and tuple(dst_normal[w].vector) == tuple(src_normal[v].vector)
                    and tuple(dst_color[w].color) == tuple(src_color[v].color)
                    for v, w in remap.items()), "reassembly changed points or point attributes")
        for old, new in zip(faces, new_faces, strict=True):
            a_face, b_face = mesh.polygons[old], final.polygons[new]
            require(tuple(remap[v] for v in index.faces[old]) == saved.faces[new]
                    and mesh.materials[a_face.material_index] == final.materials[b_face.material_index]
                    and a_face.use_smooth == b_face.use_smooth
                    and all(tuple(src[k].vector) == tuple(dst[l].vector)
                            for src, dst in zip(src_uv, dst_uv, strict=True)
                            for k, l in zip(a_face.loop_indices, b_face.loop_indices, strict=True)),
                    "reassembly changed winding, UVs or face materials")
    receipt["preservedPrickleShells"] = len(prickles)
    receipt["activeStemIndexedComponents"] = len(saved.components)
    for operand in (a, b):
        bpy.data.objects.remove(operand, do_unlink=True)
    for mesh in (base, cutter_mesh, union):
        bpy.data.meshes.remove(mesh)

    sources = bpy.data.collections.new(SOURCES)
    scene.collection.children.link(sources)
    archive = stem.copy()
    archive.name = "Rose · Original stem source"
    archive["lc_source_organ_id"] = archive["lc_organ_id"]
    archive["lc_source_role"] = archive["lc_role"]
    del archive["lc_organ_id"]
    del archive["lc_role"]
    sources.objects.link(archive)
    # Keep this very object as the parent of petals and sepals; only hide its
    # original overlapping surface. The archived stem uses the original data.
    old_collections = tuple(collar.users_collection)
    sources.objects.link(collar)
    for collection in old_collections:
        collection.objects.unlink(collar)
    sources.hide_viewport = sources.hide_render = True
    stem.data = final
    stem["lc_crown_joint_collar_id"] = COLLAR_ID
    scene["lc_crown_joint"] = "Blender Exact UNION; seated collar and isolated stem axis only"
    scene["lc_crown_joint_input_sha256"] = receipt["inputSha256"]
    view_layer.update()
    require(archive.data == source_stem and all(
        obj.parent == parent and obj.matrix_world == matrix and obj.data == (final if obj == stem else data)
        for obj, parent, data, matrix in before), "original owner data, transform or parent changed")
    receipt["sourceCollection"] = sources.name
    receipt["originalObjectTransformsAndParentsPreserved"] = len(before)


def save_new_blend(output):
    # No partial result and no replacement, even if a destination races us.
    with tempfile.TemporaryDirectory(prefix=".lc-crown-joint-", dir=output.parent) as staging:
        staged = Path(staging) / "joint.blend"
        require(bpy.ops.wm.save_as_mainfile(filepath=str(staged), check_existing=False,
                                           relative_remap=False, copy=True) == {"FINISHED"},
                "Blender could not save the verified sidecar")
        if os.name == "nt":
            staged.rename(output)
        else:
            os.link(staged, output)


def main():
    parser = argparse.ArgumentParser(description=__doc__, usage=(
        "blender -b --disable-autoexec --python-exit-code 1 --python %(prog)s -- "
        "--input SEATED.blend --output NEW.blend"))
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    input_path, output = args.input.absolute(), args.output.absolute()
    receipt = {
        "status": "failed", "scope": "local static Blender crown-to-stem authoring only",
        "blender": bpy.app.version_string, "solver": "EXACT", "operation": "UNION",
        "stemId": STEM_ID, "collarId": COLLAR_ID, "savedOutput": False,
        "limits": [
            "Indexed topology, tessellation, signed volume and nonincident Blender BVH overlap are "
            "checks of the stored mesh, not an independent exact-rational intersection certificate.",
            "BVH overlap can miss coplanar intersections and skips triangles sharing a vertex.",
            "The merged mesh carries the builder's two UV maps, pigment, authored-normal layer and "
            "materials. Cut UVs are interpolated; split normals are re-encoded and seam normals rebuilt. "
            "No chart, tangent or appearance acceptance is implied.",
            "Prickles remain separate and can overlap the stem. Lower contacts, upper colliders, "
            "motion and a complete transplant are not evaluated.",
        ],
    }
    stage = "paths"
    try:
        require(input_path.suffix.lower() == output.suffix.lower() == ".blend",
                "both paths must have a .blend extension")
        require(input_path.is_file() and output.parent.is_dir(), "input or output parent does not exist")
        require(not os.path.lexists(output), f"refusing to overwrite {output}")
        stage = "read input"
        with input_path.open("rb") as data:
            receipt["inputSha256"] = hashlib.file_digest(data, "sha256").hexdigest()
        require(bpy.ops.wm.open_mainfile(filepath=str(input_path), load_ui=False,
                                        use_scripts=False) == {"FINISHED"}, "could not open the input study")
        stage = "join and verify"
        join(bpy.context.scene, receipt)
        stage = "save"
        save_new_blend(output)
    except (OSError, ValueError, RuntimeError, OverflowError, TypeError) as error:
        receipt.update(failedStage=stage, error=str(error))
        print(json.dumps(receipt, allow_nan=False), flush=True)
        return 1
    receipt.update(status="passed", savedOutput=True, output=str(output))
    print(json.dumps(receipt, allow_nan=False), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
