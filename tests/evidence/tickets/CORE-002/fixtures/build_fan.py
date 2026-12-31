"""Reproduce the original, synthetic fan flower's two golden scene profiles.

The two encodings are written from one small mathematical model, not from
either migration implementation. The payloads are separate raw binary files.
"""

import argparse
import hashlib
import json
from pathlib import Path
import struct

HERE = Path(__file__).resolve().parent
IDENTITY = [0, 0, 0, 1]
SOURCE_TO_LOCAL = [-1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
LAYOUT = (
    ("position", 3),
    ("normal", 3),
    ("tangent", 4),
    ("uv", 2),
    ("color", 4),
    ("deltaPosition", 3),
)


def frame(translation, rotation=None):
    return {"translation": translation, "rotationXYZW": IDENTITY if rotation is None else rotation}


def graph():
    return {
        "schemaVersion": "core-preview-1",
        "coordinateFrame": "RH_Y_UP_Z_FRONT",
        "origin": "rooted",
        "units": {"length": "m", "angle": "rad", "time": "s"},
        "calibration": {"status": "synthetic", "reference": "Constructed fan study, not observed"},
        "nodes": [
            {
                "id": "stem",
                "role": "axis",
                "lineage": "study/stem",
                "parent": None,
                "attachment": None,
                "frame": frame([0, 0, 0]),
            },
            {
                "id": "fan",
                "role": "petal",
                "lineage": "study/fan-petal",
                "parent": "stem",
                "attachment": {
                    "kind": "inserts-on",
                    "carrier": "stem",
                    "axialFraction": 1,
                    "azimuthRad": 0,
                },
                "frame": frame([0, 0.25, 0]),
            },
        ],
    }


def material(id_, rgb, roughness, textures):
    return {
        "id": id_,
        "baseColor": [*rgb, 1],
        "colorEncoding": "linear-srgb",
        "roughness": roughness,
        "textures": textures,
    }


def mesh_attributes(blade):
    if not blade:
        return {
            "position": [(-1 / 128, 0, 0), (1 / 128, 0, 0),
                         (1 / 128, 1 / 8, 0), (-1 / 128, 1 / 8, 0)],
            "normal": [(0, 0, 1)] * 4,
            "tangent": [(1, 0, 0, 1)] * 4,
            "uv": [(0, 0), (1, 0), (1, 1), (0, 1)],
            "color": [(1, 1, 1, 1)] * 4,
            "indices": (0, 1, 2, 0, 2, 3),
        }
    return {
        "position": [(0, 0, 0), (1 / 16, 1 / 32, 0), (1 / 32, 1 / 16, 0),
                     (-1 / 32, 1 / 16, 0), (-1 / 16, 1 / 32, 0)],
        "normal": [(0, 0, 1)] * 5,
        "tangent": [(1, 0, 0, 1)] * 5,
        "uv": [(0.5, 0), (1, 0.5), (0.75, 1), (0.25, 1), (0, 0.5)],
        "color": [(1, 0.5, 0.375, 1), (1, 0.625, 0.5, 1), (1, 0.875, 0.75, 1),
                  (1, 0.875, 0.75, 1), (1, 0.625, 0.5, 1)],
        "deltaPosition": [(0, 0, 0), (1 / 64, 0, 0), (0, 0, 0),
                          (0, 0, 0), (-1 / 64, 0, 0)],
        "indices": (0, 1, 2, 0, 2, 3, 0, 3, 4),
    }


def encode_view(target, rows, count, code, type_, components):
    size = struct.calcsize("<" + code)
    desc = {
        "type": type_, "components": components, "offset": len(target),
        "count": count, "stride": components * size,
    }
    target.extend(struct.pack(f"<{count * components}{code}", *rows))
    return desc


def mesh(target, blade, version):
    attrs = mesh_attributes(blade)
    views = {}
    for key, components in LAYOUT:
        if key in attrs:
            rows = attrs[key]
            views[key] = encode_view(target, (x for row in rows for x in row),
                                     len(rows), "f", "f32", components)
    index_code, view_type = ("H", "u16") if version == 1 else ("I", "u32")
    views["indices"] = encode_view(target, attrs["indices"], len(attrs["indices"]),
                                  index_code, view_type, 1)
    pos = [(-x, 2 * y, z) for x, y, z in attrs["position"]]
    # Both intervals describe the rest pose, in organ-local coordinates.
    bounds = {key: [select(axis) for axis in zip(*pos, strict=True)]
              for key, select in (("min", min), ("max", max))}
    return {
        "id": "blade" if blade else "stalk",
        "organId": "fan" if blade else "stem",
        **({"materialIndex": int(blade)} if version == 1
           else {"materialId": "coral" if blade else "green"}),
        "bounds": bounds,
        "motion": ({"kind": "shape-key", "target": "flare", "topology": "stable"}
                   if blade else {"kind": "static"}),
        "views": views,
    }


def instance(second, version):
    return {
        "id": "right" if second else "left",
        "frame": frame([0.25 if second else -0.25, 0, 0]),
        "stage": "open" if second else "opening",
        "bloom": 1 if second else 0.5,
        "growth": 1,
        **({"timeMs": 625 if second else 375} if version == 1
           else {"timeSeconds": 0.625 if second else 0.375}),
        "poses": [{"organId": "fan", "frame": frame([0, 0.25, 0], [0, 1, 0, 0] if second else None)}],
    }


def create(version):
    data = bytearray()
    meshes = [mesh(data, blade, version) for blade in (False, True)]
    descriptor = {
        "format": "lc-authored-scene",
        "schemaVersion": version,
        "definitionId": "study/fan",
        "source": None,
        "graph": graph(),
        "recipe": {
            "algorithm": "fan-polygon",
            "version": 1,
            "seed": 41,
            "namespace": "study/fan",
            "dependencies": [{"id": "graph", "version": "core-preview-1"}],
            "stemHeight": 0.25,
            "halfWidth": 0.0625,
            "petalHeight": 0.125,
        },
        "anchors": {
            "root": {"organId": "stem", "point": [0, 0, 0]},
            "head": {"organId": "fan", "point": [0, 0.25, 0]},
        },
        "materials": [
            material("green", (0.125, 0.5, 0.25), 0.75, []),
            material("coral", (0.75, 0.25, 0.3125), 0.375, [
                {"role": "baseColor", "ref": "study/pigment", "encoding": "srgb"},
                {"role": "roughness", "ref": "study/surface", "encoding": "linear"},
            ]),
        ],
        "instances": [instance(second, version) for second in (False, True)],
        "snapshot": {
            "kind": "evaluated-master",
            "space": "organ-local",
            "matrixOrder": "column-major",
            "sourceToLocal": SOURCE_TO_LOCAL,
            "frontFace": "CCW",
            "meshes": meshes,
            "buffer": {
                "byteLength": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
                "littleEndian": True,
            },
        },
    }
    return descriptor, bytes(data)


def build(write):
    for version in (1, 2):
        descriptor, data = create(version)
        # Descriptors themselves also have pinned UTF-8 encodings, separate from
        # the payload SHA in their buffer descriptors.
        encoded = (json.dumps(descriptor, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode()
        files = {f"fan-v{version}.json": encoded, f"fan-v{version}.bin": data}
        for name, content in files.items():
            dest = HERE / name
            if write:
                dest.write_bytes(content)
            elif not dest.is_file() or dest.read_bytes() != content:
                raise SystemExit(f"{name}: missing or differs from independent generator")
            print(f"{hashlib.sha256(content).hexdigest()}  {name}  ({len(content)} bytes)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="replace only the four golden fixture files")
    build(parser.parse_args().write)
