"""Read one synthetic canonical local mesh using Blender data APIs only."""

from array import array
from hashlib import sha256
import json
from math import isfinite
from pathlib import Path
from struct import pack, unpack
import sys

import bpy


def require(condition, message):
    if not condition:
        raise ValueError(message)


def reject_constant(token):
    raise ValueError(f"nonfinite JSON number: {token}")


def read_canonical(path, expected_digest):
    raw = Path(path).read_bytes()
    observed = sha256(raw).hexdigest()
    require(observed == expected_digest, "fixture digest mismatch")
    sample = json.loads(raw, parse_constant=reject_constant)

    require(sample["schema"] == "lc-core-canonical-local-mesh-v1", "wrong fixture schema")
    require(
        sample["frame"]
        == {"handedness": "right", "up": "+Y", "forward": "+Z", "lengthUnit": "m"},
        "wrong canonical local frame",
    )
    require(sample["calibration"] == "synthetic-not-measured", "wrong synthetic calibration")
    require(sample["assetStatus"] == "synthetic-no-asset", "fixture is not an asset")
    require(
        sample["pose"]
        == {
            "id": "authored-synthetic-rest",
            "timeSeconds": 0,
            "translation": [0, 0, 0],
            "rotationXYZW": [0, 0, 0, 1],
        },
        "wrong authored pose",
    )

    coords = sample["positions"]
    faces = sample["triangles"]
    require(type(coords) is list and len(coords) >= 3, "expected positions")
    for point in coords:
        require(type(point) is list and len(point) == 3, "expected a position triple")
        for value in point:
            require(
                type(value) in (int, float) and isfinite(value)
                and abs(value) <= 3.4028234663852886e38
                and unpack("<f", pack("<f", value))[0] == value,
                "expected an exact finite Float32 coordinate",
            )
    require(type(faces) is list and len(faces) > 0, "expected triangles")
    for face in faces:
        require(type(face) is list and len(face) == 3, "expected a triangle")
        for index in face:
            require(
                type(index) is int and 0 <= index < len(coords) and index <= 0xFFFFFFFF,
                "triangle index out of range",
            )
        require(len(set(face)) == 3, "triangle indices repeat")
    return observed, coords, faces


def readback(coords, faces):
    mesh = bpy.data.meshes.new("LC Synthetic Canonical Local Probe")
    try:
        # Use native local mesh storage directly. No object transform, scene or rendering.
        mesh.from_pydata(coords, [], faces)
        vertices = array("f", [0.0]) * (3 * len(mesh.vertices))
        starts = array("i", [0]) * len(mesh.polygons)
        totals = array("i", [0]) * len(mesh.polygons)
        indices = array("i", [0]) * len(mesh.loops)
        mesh.vertices.foreach_get("co", vertices)
        mesh.polygons.foreach_get("loop_start", starts)
        mesh.polygons.foreach_get("loop_total", totals)
        mesh.loops.foreach_get("vertex_index", indices)
        require(all(n == 3 for n in totals), "mesh did not retain triangles")
        return {
            "positions": [list(vertices[i : i + 3]) for i in range(0, len(vertices), 3)],
            "triangles": [list(indices[i : i + n]) for i, n in zip(starts, totals)],
        }
    finally:
        bpy.data.meshes.remove(mesh)


if __name__ == "__main__":
    path, expected = sys.argv[sys.argv.index("--") + 1 :]
    source_sha, positions, triangles = read_canonical(path, expected)
    result = {
        "version": bpy.app.version_string,
        "background": bpy.app.background,
        "sourceSha256": source_sha,
        "readback": readback(positions, triangles),
    }
    print("LC_LOCAL_MESH " + json.dumps(result, allow_nan=False), flush=True)
