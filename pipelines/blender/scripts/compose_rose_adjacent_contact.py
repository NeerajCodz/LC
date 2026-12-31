"""Compose or independently verify the private open Rose adjacent-petal correction.

Run Blender --background --factory-startup --disable-autoexec --python-exit-code 1
--python this_script.py -- --source PRIOR.blend --seated-manifest scene.json
(--output NEW.blend | --verify EXISTING.blend).

Use the exact prior composed study and its existing seated manifest. No donor
blend, measured field archive, or seated geometry binary is needed. The recipe
prints a JSON receipt; only reopened, verified bytes can leave private staging.
"""

import argparse
from dataclasses import replace
import json
from math import cos, radians, sin
from pathlib import Path
import sys
import tempfile

import bpy
import numpy as np

if __package__:
    from . import compose_rose_open_joint as joint
else:
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import compose_rose_open_joint as joint


seated, saved, contact, audit, require = joint.seated, joint.saved, joint.contact, joint.audit, joint.require
FORMAT = "lc-rose-adjacent-contact-composition/1"
SOURCE_SHA = "2e3eaebbda66fbe617807905efabff84500f2e214dda00cc93a8548420dcf703"
LOCAL_WORDS_SHA = "76feef3d410e3185b8b25c1d6ccab2cc0bb384857833c6c13c2da0ecc8cae87b"
PAIR = ("prdyjka", "vjmggob")
PETAL = PAIR[0]
BASELINE = {"transverseCrossing": (16, (4320, 670)), "nearContact": (169, (4320, 668)),
            "ambiguousOrCoplanar": (0, None)}
WIDTH, ROWS = saved.WIDTH, saved.ROWS
STATIONS = WIDTH * ROWS
ROW_MIN, ROW_MAX, RIM_REACH = 5, 15, 5
DIRECTION_DEG = 60
AMPLITUDE_M, LIMIT_M = 0.0002499, 0.00025
LIMITS = (
    "Only the pinned, static authored open study in native metres; no scale conversion.",
    "Full selected-pair and designated-neighbor checks; other active surfaces and self are screened on touched faces. The archived stem and hidden collar are retained but are not active contact surfaces.",
    "This floating-point classification is not exact arithmetic, global clearance, or a motion check.",
    "Normal evidence is for decoded corners and face orientation, not packed normals, tangents, or shading equivalence.",
    "No render, interchange, or publication approval. A candidate digest identifies one file, not a promise of byte-identical Blender saves.",
)


def unit(vectors):
    return vectors / np.linalg.norm(vectors, axis=-1, keepdims=True)


def compile_field(sample):
    """Rebuild the measured row/column rim field, not its search or private archive."""
    saved.check_regular_shell(sample.local, sample.faces)
    require(np.array_equal(sample.matrix[:3, :3], np.eye(3)),
            "the measured chart field requires the original unscaled, unrotated petal")
    front, back = np.split(sample.world(), 2)
    mid = ((front + back) * 0.5).reshape(ROWS, WIDTH, 3)
    ahead = np.gradient(mid, axis=1).reshape(STATIONS, 3)
    forward = unit(np.gradient(mid, axis=0).reshape(STATIONS, 3))
    across = unit(ahead - audit.dot(ahead, forward)[:, None] * forward)
    angle = radians(DIRECTION_DEG)
    direction = unit(cos(angle) * across + sin(angle) * unit(front - back))

    rows, cols = np.divmod(np.arange(STATIONS), WIDTH)
    rim = np.clip(np.minimum(rows - ROW_MIN, ROW_MAX - rows) / 3, 0, 1)
    reach = np.clip(1 - cols / RIM_REACH, 0, 1)
    weights = rim * rim * (3 - 2 * rim) * reach * reach * (3 - 2 * reach)
    shift = AMPLITUDE_M * weights[:, None] * direction

    # Quantize on a common Float32 grid. Keep an axis stationary at a station
    # if rounding would still give the two skins different displacement words.
    sides = sample.local.reshape(2, STATIONS, 3)
    desired = (sides.astype(np.float64) + shift).astype(np.float32)
    grid = np.max(np.maximum(np.spacing(np.abs(sides)), np.spacing(np.abs(desired))), axis=0)
    snapped = np.rint(shift / grid) * grid
    moved = (sides.astype(np.float64) + snapped).astype(np.float32)
    delta = moved.astype(np.float64) - sides
    moved = np.where((delta[0] == delta[1])[None], moved, sides)
    local = moved.reshape(sample.local.shape)
    require(seated.array_sha256(local.astype("<f4", copy=False)) == LOCAL_WORDS_SHA,
            "compiled Float32 coordinates differ from the previously measured field")
    return local


def expected_scene(objects, before, local):
    """Apply only changed vertex words; snapshot the expected decoded normals."""
    original = before.meshes[PETAL]
    sample = original.sample
    changed = np.any(sample.local.view(np.uint32) != local.view(np.uint32), axis=1)
    mesh = objects[PETAL].data
    for index in np.flatnonzero(changed):
        mesh.vertices[int(index)].co = local[index]
    mesh.update()
    bpy.context.view_layer.update()
    require(joint.same_words(joint.read_attr(mesh.vertices, "co", np.float32, 3), local),
            "vertex write did not reproduce the measured Float32 words")
    corners = joint.read_attr(mesh.corner_normals, "vector", np.float32, 3)
    patched = replace(original, sample=replace(sample, local=local, custom_normals=corners))
    return replace(before, meshes={**before.meshes, PETAL: patched})


def neighbor_pairs(objects):
    groups = {group: [] for group, _ in audit.WHORLS}
    for key, obj in objects.items():
        if obj.get("lc_role") == "petal":
            groups[obj["lc_symmetry"]["group"]].append(key)
    related = {pair for pair in audit.designated_pairs(list(groups.values())) if PETAL in pair}
    require(PAIR in related and len(related) == 14, "unexpected designated neighbor set")
    return sorted(related | {joint.PAIR})


def prove_contacts(before, after, touched, pairs, receipt):
    p, q = before[PETAL], after[PETAL]
    old_surface, new_surface = p.surface(), q.surface()
    screen = contact.affected_contacts(p, q, {k: v for k, v in after.items() if k != joint.COLLAR},
                                       touched, target=PAIR)
    receipt["affectedScreen"] = screen
    require(screen["otherOrganPairsScreened"] == 64 and not screen["nonTargetFaceContactConflicts"],
            "unexpected non-target active-surface or self contact on the touched faces")
    # The entire retained peer mesh has already compared equal on readback.
    matrix = receipt["protectedNeighborFullPairMatrix"] = []
    for left, right in pairs:
        pair = (left, right)
        a = old_surface if left == PETAL else before[left].surface()
        b = old_surface if right == PETAL else before[right].surface()
        old = contact.contacts(a, b)[0]
        if pair == joint.PAIR:
            new = contact.contacts(after[left].surface(), after[right].surface())[0]
        else:
            new = contact.contacts(new_surface if left == PETAL else a, new_surface if right == PETAL else b)[0]
        matrix.append({"pair": pair, "before": old, "after": new})
        if pair == PAIR:
            receipt.update(targetBefore=old, targetAfter=new)
            require(old == BASELINE and not contact.has_contact(new),
                    "the selected pair did not reproduce the pinned baseline-to-clear transition")
        else:
            require(old == new, f"{pair}: retained full-pair contact evidence changed")
            if pair == joint.PAIR:
                require(not contact.has_contact(new), "the existing correction is not clear")


def prove_candidate(path, header, organs, before, expected, pairs, receipt):
    digest = seated.file_sha256(path)
    seated.open_blend(bpy, path)
    receipt.update(candidateSha256=digest, reopenedWithAutoexecDisabled=True)
    _, after = joint.capture_scene(header, organs, joined=True)
    joint.compare_scene(expected, after)
    p, q = before.meshes[PETAL].sample, after.meshes[PETAL].sample
    metrics, moved = contact.geometry_evidence(p.local, q.local, p.faces, 2 * WIDTH, LIMIT_M)
    receipt["geometry"] = metrics
    require(metrics["movedVertices"] == 90 and metrics["movedFaces"] == 218
            and metrics["maxMovementM"] <= LIMIT_M and metrics["maxPairedSkinVectorErrorM"] == 0
            and joint.same_words(p.local[~moved], q.local[~moved]),
            "readback differs from the measured footprint, strict movement cap or paired displacement")
    touched = moved[p.faces].any(axis=1)
    contact.orient_custom_normals(p, q)
    fan = seated.fan_vertices(p.faces, touched, len(p.local))
    changed = np.any(p.custom_normals.view(np.uint32) != q.custom_normals.view(np.uint32), axis=1)
    changed_count = int(changed.sum())
    require(changed_count == 780 and not np.any(changed & ~fan[p.faces.ravel()]),
            "decoded corner normal changes differ from the measured count or leave the touched fan")
    receipt.update(changedDecodedCornerNormals=changed_count, nonpatchDecodedCornerNormalsUnchanged=True)
    prove_contacts(before.samples(), after.samples(), touched, pairs, receipt)
    require(seated.file_sha256(path) == digest, "candidate bytes changed during disk verification")
    receipt.update(unchangedOtherOrganOwnersAndMeshFields=66, unchangedArchiveAndHiddenCollar=True,
                   allOwnerTransformsAndMaterialMetadataUnchanged=True, priorCorrectionRetained=True,
                   targetF32WordsExact=True)
    return digest


def run(args, receipt):
    require(bpy.app.background and bpy.app.version == (4, 5, 18) and bpy.app.build_hash == joint.BLENDER_HASH
            and not bpy.context.preferences.filepaths.use_scripts_auto_execute,
            "use headless Blender 4.5.18 LTS (4b433dc91dcc) with --disable-autoexec")
    source, manifest = args.source.resolve(), args.seated_manifest.resolve()
    output = seated.private_output(args.output, (manifest.parent,)) if args.output else None
    files = (("prior composed study", source, SOURCE_SHA), ("seated manifest", manifest, seated.SEATED_MANIFEST_SHA))
    seated.bind_files(files)
    receipt.update(sourceSha256=SOURCE_SHA, seatedManifestSha256=seated.SEATED_MANIFEST_SHA,
                   blenderBuild=joint.BLENDER_HASH.decode(), stage="authored source and measured field")
    header = json.loads(manifest.read_bytes())
    organs = {organ["id"]: organ for organ in header["organs"]}
    seated.open_blend(bpy, source)
    objects, before = joint.capture_scene(header, organs, joined=True)
    pairs = neighbor_pairs(objects)
    expected = expected_scene(objects, before, compile_field(before.meshes[PETAL].sample))
    receipt["targetLocalWordsSha256"] = LOCAL_WORDS_SHA

    def verify_with_source_restore(path):
        receipt["stage"] = "independent disk readback"
        try:
            return prove_candidate(path, header, organs, before, expected, pairs, receipt)
        finally:
            seated.bind_files(files)
            receipt["inputBytesUnchanged"] = True
            seated.open_blend(bpy, source)

    if output is None:
        verify_with_source_restore(args.verify.resolve())
        return
    with tempfile.TemporaryDirectory(prefix=".lc-rose-adjacent-contact-", dir=output.parent) as staging:
        staged = Path(staging) / "candidate.blend"
        receipt["stage"] = "private staging"
        result = bpy.ops.wm.save_as_mainfile(filepath=str(staged), check_existing=False, relative_remap=False, copy=True)
        require(result == {"FINISHED"}, "Blender could not stage the private candidate")
        digest = verify_with_source_restore(staged)
        receipt["stage"] = "exclusive publish"
        require(seated.file_sha256(staged) == digest, "staged bytes changed after readback")
        seated.publish_candidate(staged, output)
        receipt.update(savedChanges=True, outputSha256=digest)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--seated-manifest", required=True, type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--output", type=Path, help="new private sidecar; never overwrites")
    mode.add_argument("--verify", type=Path, help="check a candidate without saving")
    if argv is None:
        argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    args = parser.parse_args(argv)
    receipt = {"format": FORMAT, "status": "refused", "mode": "compose" if args.output else "verify",
               "stage": "toolchain and pinned inputs", "savedChanges": False, "inputBytesUnchanged": False,
               "targetPair": PAIR, "priorCorrectionPair": joint.PAIR, "movementLimitM": LIMIT_M,
               "reviewRadiusM": audit.NEAR_M, "numericalGuardM": audit.GUARD_M, "limits": LIMITS}
    try:
        run(args, receipt)
    except (ValueError, OSError, RuntimeError, KeyError) as error:
        receipt["error"] = str(error)
        print(json.dumps(receipt, allow_nan=False), flush=True)
        return 1
    receipt.update(status="passed", stage="complete")
    print(json.dumps(receipt, allow_nan=False), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
