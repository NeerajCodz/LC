"""Stage an experimental private Rose GLB with stored-chart tangents (not MikkTSpace)."""

import argparse
from contextlib import ExitStack
from hashlib import sha256
import json
import os
from pathlib import Path
from stat import S_ISREG
from struct import Struct, unpack_from

from rose_stored_corner_frames import build_corner_frames, remap_corner_frames


BASELINE_GLB = "rose-open-static.glb"
BASELINE_BYTES = 12_208_428
BASELINE_ADDRESS = {
    "glbSha256": "139a9a6e3339faa967b6fe8fad337478c9b35917599ce7ba03533841b6de3cc2",
    "sourceReceiptSha256": "55b32c0e8cfb4d4884c545126b8eba274b3f3edabe26f4ffc140e3a97bc35845",
}
FORMAT = "lc-rose-joined-chart-tangent-glb-source/1"
PROFILE = "lc-rose-joined-static-opaque-chart-tangent-experimental/1"
CANDIDATE_GLB = "rose-open-static-chart-tangent.glb"
RECEIPT = "source.json"
VEC2, VEC3, VEC4, TRIANGLE = (Struct(fmt) for fmt in ("<2f", "<3f", "<4f", "<3H"))
SOURCE_ATTRIBUTES = {
    "POSITION": VEC3,
    "NORMAL": VEC3,
    "TEXCOORD_0": VEC2,
    "TEXCOORD_1": VEC2,
    "COLOR_0": VEC3,
}


def private_directory(directory, option):
    if not directory.is_absolute():
        raise ValueError(f"{option} must be absolute")
    try:
        directory = directory.resolve(strict=True)
    except (OSError, RuntimeError) as exc:
        raise ValueError(f"{option} must resolve to an existing private directory: {exc}") from exc
    if not directory.is_dir() or any(os.path.lexists(parent / ".git") for parent in (directory, *directory.parents)):
        raise ValueError(f"{option} must be an existing private directory outside Git checkouts")
    return directory


def private_outputs(directory):
    outputs = directory / CANDIDATE_GLB, directory / RECEIPT
    for path in outputs:
        if os.path.lexists(path):
            raise ValueError(f"refusing to overwrite {path}")
    return outputs


def read_pinned(path, max_bytes, expected):
    if not S_ISREG(path.lstat().st_mode):
        raise ValueError(f"{path}: expected a regular baseline file, not a link")
    with path.open("rb") as file:
        data = file.read(max_bytes + 1)
    if len(data) > max_bytes or sha256(data).hexdigest() != expected:
        raise ValueError(f"{path}: does not match the frozen baseline address")
    return data


def read_baseline(directory):
    glb = read_pinned(directory / BASELINE_GLB, BASELINE_BYTES, BASELINE_ADDRESS["glbSha256"])
    source = json.loads(read_pinned(directory / RECEIPT, 1 << 20, BASELINE_ADDRESS["sourceReceiptSha256"]))
    if source["glb"] != {"byteLength": len(glb), "sha256": BASELINE_ADDRESS["glbSha256"]}:
        raise ValueError("the frozen source receipt does not address the baseline GLB")
    # The addressed GLB has exactly a JSON chunk followed by a tight embedded BIN.
    bin_header = 20 + unpack_from("<I", glb, 12)[0]
    return json.loads(glb[20:bin_header]), memoryview(glb)[bin_header + 8:]


def repack(document, source):
    original_accessors, original_views = document["accessors"], document["bufferViews"]
    owners = {node["mesh"]: node["extras"]["lc_organ_id"] for node in document["nodes"] if "mesh" in node}
    accessors, views, binary = [], [], bytearray()

    def read(accessor_id):
        accessor = original_accessors[accessor_id]
        view = original_views[accessor["bufferView"]]
        offset = view["byteOffset"]
        return accessor, source[offset:offset + view["byteLength"]]

    def append(accessor, count, target, rows):
        binary.extend(b"\0" * (-len(binary) % 4))
        offset = len(binary)
        for row in rows:
            binary.extend(row)
        accessors.append({**accessor, "bufferView": len(views), "count": count})
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(binary) - offset, "target": target})
        return len(accessors) - 1

    for mesh_index, mesh in enumerate(document["meshes"]):
        owner = owners[mesh_index]
        for slot, primitive in enumerate(mesh["primitives"]):
            attributes = {name: read(primitive["attributes"][name]) for name in SOURCE_ATTRIBUTES}
            original_index, index_rows = read(primitive["indices"])
            remapped, draw_rows = remap_corner_frames(
                TRIANGLE.iter_unpack(index_rows),
                build_corner_frames(
                    tuple(VEC3.iter_unpack(attributes["POSITION"][1])),
                    tuple(VEC3.iter_unpack(attributes["NORMAL"][1])),
                    tuple(VEC2.iter_unpack(attributes["TEXCOORD_0"][1])),
                    TRIANGLE.iter_unpack(index_rows), owner=owner, slot=slot,
                ),
            )
            count = len(draw_rows)
            rebuilt = {}
            for name, layout in SOURCE_ATTRIBUTES.items():
                accessor, rows = attributes[name]
                width = layout.size
                # All original rows are referenced, so the POSITION bounds
                # are unchanged. Copy the five legacy channels as bytes.
                rebuilt[name] = append(accessor, count, 34962,
                                       (rows[draw * width:(draw + 1) * width] for draw, _ in draw_rows))
            rebuilt["TANGENT"] = append({"componentType": 5126, "type": "VEC4"}, count, 34962,
                                        (VEC4.pack(*frame) for _, frame in draw_rows))
            primitive["attributes"] = rebuilt
            # The largest frozen primitive has only 33,798 corners, so even
            # an all-split primitive fits UNSIGNED_SHORT without its reserved index.
            primitive["indices"] = append(original_index, len(remapped) * 3, 34963,
                                          (TRIANGLE.pack(*triangle) for triangle in remapped))

    document.update(accessors=accessors, bufferViews=views, buffers=[{"byteLength": len(binary)}])
    return binary


def encode_json(document):
    return json.dumps(document, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")


def write_glb(file, document, binary):
    metadata = encode_json(document)
    metadata += b" " * (-len(metadata) % 4)
    binary.extend(b"\0" * (-len(binary) % 4))
    length = 28 + len(metadata) + len(binary)
    header = Struct("<4sIII4s").pack(b"glTF", 2, length, len(metadata), b"JSON")
    bin_header = Struct("<I4s").pack(len(binary), b"BIN\0")
    digest = sha256()
    for part in (header, metadata, bin_header, binary):
        file.write(part)
        digest.update(part)
    return {"file": CANDIDATE_GLB, "bytes": length, "sha256": digest.hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline-dir", type=Path, required=True, metavar="ABSOLUTE_PRIVATE_DIR",
                        help=f"existing directory outside Git with the pinned {BASELINE_GLB} and {RECEIPT}")
    parser.add_argument("--output-dir", type=Path, required=True, metavar="ABSOLUTE_PRIVATE_DIR",
                        help=f"existing directory outside Git, with neither {CANDIDATE_GLB} nor {RECEIPT}")
    args = parser.parse_args()
    try:
        baseline = private_directory(args.baseline_dir, "--baseline-dir")
        output = private_directory(args.output_dir, "--output-dir")
        if baseline.samefile(output):
            raise ValueError("--baseline-dir and --output-dir must be distinct directories")
        glb, receipt = private_outputs(output)
        document, source = read_baseline(baseline)
        binary = repack(document, source)
        del source
        with ExitStack() as rollback:
            with glb.open("xb") as file:
                rollback.callback(glb.unlink)
                address = write_glb(file, document, binary)
            witness = {"format": FORMAT, "profile": PROFILE, "baseline": BASELINE_ADDRESS, "glb": address}
            receipt_data = encode_json(witness) + b"\n"
            with receipt.open("xb") as file:
                rollback.callback(receipt.unlink)
                file.write(receipt_data)
            rollback.pop_all()
    except (OSError, ValueError) as exc:
        parser.exit(1, f"{parser.prog}: {exc}\n")
    print(json.dumps({"status": "staged", "profile": PROFILE, "glb": address,
                      "sourceReceiptSha256": sha256(receipt_data).hexdigest()}), flush=True)


if __name__ == "__main__":
    main()
