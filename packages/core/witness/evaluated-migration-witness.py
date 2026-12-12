#!/usr/bin/env python3
"""Optional independent Python witness for the synthetic evaluated panel.

Run evaluated-migration-live.mjs for a live comparison with the Node
implementation. This file alone runs a Python-only self-check, not cross-language
evidence. The --emit-source and --check-live modes are for the live driver.
"""
import argparse
import copy
import hashlib
import json
import math
import re
import struct
import sys
from dataclasses import dataclass

LIVE_DIAGNOSTICS = (
    "missing schema",
    "empty payload",
    "reverse over stale target",
    "stale payload",
    "same malformed payload with fresh digest",
)
V1 = "lc-core002-evaluated-triangles/1"
V2 = "lc-core002-evaluated-triangles/2"
INDEX_FORMAT = {V1: ("uint16", "<H"), V2: ("uint32", "<I")}
TOPOLOGY = dict(primitive="triangles", winding="CCW", degeneracy="reject", lifecycle="static")
ATTRS = (("position", 3), ("normal", 3), ("uv", 2))
LAYOUT_FIELDS = ("type", "components", "count", "byteOffset", "byteStride")
JS_TRIM_SPACE = (
    "\x09\x0a\x0b\x0c\x0d\x20\xa0\u1680\u2000\u2001\u2002\u2003\u2004"
    "\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
)
SOURCE_SHA = "2c1c95024c586225484d2ac072061b6694570ec677adb78c94a8ef35993fcaba"
TARGET_SHA = "335fa621ee5a9992ab8f90c71b3b7b87da04d819ffd17d36e4ed0143ddd84e6a"
ATTRIBUTE_SHA = "855c602877a0561bc034a88d2094744b2e6397b852240390ed11bc17bdd6c682"


class Reject(ValueError):
    def __init__(self, code, path):
        self.code, self.path = code, path
        super().__init__(f"{code}: {path}")


def need(ok, code, path):
    if not ok:
        raise Reject(code, path)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def utf16_length(text):
    return len(text.encode("utf-16-le", "surrogatepass")) // 2


@dataclass(frozen=True)
class Token:
    value: str


def object_members(pairs):
    result = {}
    for key, value in pairs:
        need(key not in result, "json", "descriptor")
        if isinstance(value, Token):
            need(re.fullmatch(r"0|[1-9][0-9]*", value.value) is not None,
                 "json", "descriptor")
        result[key] = value
    return result


def forbid_constant(_):
    raise Reject("json", "descriptor")


def json_value(raw):
    need(isinstance(raw, str) and 0 < utf16_length(raw) <= 16384,
         "argument", "descriptor")
    try:
        return json.loads(raw, object_pairs_hook=object_members, parse_int=Token,
                          parse_float=Token, parse_constant=forbid_constant)
    except (json.JSONDecodeError, RecursionError) as exc:
        raise Reject("json", "descriptor") from exc


def fields(value, path, *keys):
    need(type(value) is dict and set(value) == set(keys), "shape", path)
    return value


def integer(token, low, high, code, path):
    need(isinstance(token, Token) and len(token.value) <= len(str(high)), code, path)
    value = int(token.value)
    need(low <= value <= high, code, path)
    return value


def identity(value, path):
    need(type(value) is str and 0 < utf16_length(value) <= 128
         and value.strip(JS_TRIM_SPACE) == value
         and re.search(r"[\x00-\x1f\x7f\ud800-\udfff]", value) is None, "shape", path)
    return value


def vector(value, path):
    need(type(value) is list and len(value) == 3, "shape", path)
    need(all(isinstance(n, Token) for n in value), "value", path)
    decoded = [float(n.value) for n in value]
    need(all(map(math.isfinite, decoded)), "value", path)
    return decoded


def layout(kind, count, components, start, stride):
    return dict(type=kind, components=components, count=count, byteOffset=start, byteStride=stride)


def check_layout(raw, expected, path):
    fields(raw, path, *LAYOUT_FIELDS)
    for key, value in expected.items():
        if type(value) is int:
            integer(raw[key], value, value, "layout", f"{path}.{key}")
        else:
            need(raw[key] == value, "layout", f"{path}.{key}")
    return expected


def versioned(raw, path):
    return dict(id=identity(raw["id"], f"{path}.id"),
                version=integer(raw["version"], 1, (1 << 53) - 1, "shape", f"{path}.version"))


def parse_descriptor(raw):
    d = json_value(raw)
    need(type(d) is dict, "shape", "descriptor")
    schema = d.get("schema")
    need(type(schema) is str and schema in INDEX_FORMAT, "unsupported-version", "schema")
    fields(d, "descriptor", "schema", "representation", "identity", "coordinates", "algorithm",
           "vertexCount", "attributes", "indices", "topology", "bounds", "buffer")
    need(d["representation"] == "evaluated-snapshot", "unsupported", "representation")
    ids = fields(d["identity"], "identity", "definitionId", "organId", "instanceId")
    d["identity"] = {key: identity(value, f"identity.{key}") for key, value in ids.items()}
    coord = fields(d["coordinates"], "coordinates", "frame", "origin", "units", "unitBasis")
    need(coord["frame"] == "RH_Y_UP_Z_FRONT", "unsupported", "coordinates.frame")
    need(coord["origin"] == "organ-local", "unsupported", "coordinates.origin")
    need(coord["units"] in ("m", "source-unit"), "unsupported", "coordinates.units")
    basis = "authored-synthetic" if coord["units"] == "m" else "uncalibrated"
    need(coord["unitBasis"] == basis, "unsupported", "coordinates.unitBasis")

    alg = fields(d["algorithm"], "algorithm", "id", "version", "dependencies")
    deps = alg["dependencies"]
    need(type(deps) is list and len(deps) <= 32, "shape", "algorithm.dependencies")
    d["algorithm"] = versioned(alg, "algorithm")
    verified_deps, names = [], set()
    for ordinal, dep in enumerate(deps):
        path = f"algorithm.dependencies[{ordinal}]"
        dep = versioned(fields(dep, path, "id", "version"), path)
        need(dep["id"] not in names, "shape", f"{path}.id")
        names.add(dep["id"])
        verified_deps.append(dep)
    d["algorithm"]["dependencies"] = verified_deps

    d["vertexCount"] = n = integer(d["vertexCount"], 3, 65536, "layout", "vertexCount")
    attrs = fields(d["attributes"], "attributes", *(name for name, _ in ATTRS))
    offset = 0
    for name, components in ATTRS:
        stride = struct.calcsize(f"<{components}f")
        attr = layout("float32", n, components, offset, stride)
        attrs[name] = check_layout(attrs[name], attr, f"attributes.{name}")
        offset += n * stride
    kind, index_struct = INDEX_FORMAT[schema]
    stride = struct.calcsize(index_struct)
    indices = fields(d["indices"], "indices", *LAYOUT_FIELDS)
    count = integer(indices["count"], 3, 3 * 65536, "layout", "indices.count")
    need(count % 3 == 0, "layout", "indices.count")
    d["indices"] = check_layout(indices, layout(kind, count, 1, offset, stride), "indices")

    topology = fields(d["topology"], "topology", *TOPOLOGY)
    for key, expected in TOPOLOGY.items():
        need(topology[key] == expected, "unsupported", f"topology.{key}")
    bounds = fields(d["bounds"], "bounds", "min", "max")
    d["bounds"] = {key: vector(bounds[key], f"bounds.{key}") for key in ("min", "max")}
    buffer = fields(d["buffer"], "buffer", "byteOrder", "byteLength", "sha256")
    need(buffer["byteOrder"] == "little", "layout", "buffer.byteOrder")
    length = offset + stride * count
    buffer["byteLength"] = integer(buffer["byteLength"], length, length,
                                  "layout", "buffer.byteLength")
    sha = buffer["sha256"]
    need(type(sha) is str and re.fullmatch(r"[0-9a-f]{64}", sha) is not None,
         "shape", "buffer.sha256")
    return d


def decode(d, payload):
    need(type(payload) is bytes and len(payload) > 0, "argument", "bytes")
    need(len(payload) == d["buffer"]["byteLength"], "layout", "buffer.byteLength")
    need(digest(payload) == d["buffer"]["sha256"], "checksum", "buffer.sha256")

    geometry = {}
    view = memoryview(payload)
    for name, components in ATTRS:
        layout = d["attributes"][name]
        start = layout["byteOffset"]
        end = start + layout["count"] * layout["byteStride"]
        geometry[name] = tuple(struct.iter_unpack(f"<{components}f", view[start:end]))
        for i, row in enumerate(geometry[name]):
            need(all(map(math.isfinite, row)), "value", f"{name}[{i}]")
            if name == "normal":
                need(abs(math.hypot(*row) - 1.0) <= 1e-6, "normal", f"normal[{i}]")
    points = geometry["position"]
    axes = tuple(zip(*points))
    need([min(axis) for axis in axes] == d["bounds"]["min"]
         and [max(axis) for axis in axes] == d["bounds"]["max"], "bounds", "bounds")
    face_fmt = "<3H" if d["schema"] == V1 else "<3I"
    faces = tuple(struct.iter_unpack(face_fmt, view[d["indices"]["byteOffset"]:]))
    for t, triangle in enumerate(faces):
        path = f"triangles[{t}]"
        need(all(i < len(points) for i in triangle), "index", path)
        a, b, c = [points[i] for i in triangle]
        u = [q - p for p, q in zip(a, b)]
        v = [q - p for p, q in zip(a, c)]
        cross = [u[j] * v[k] - u[k] * v[j] for j, k in ((1, 2), (2, 0), (0, 1))]
        need(any(cross), "degenerate", path)
        for i in triangle:
            x, y, z = geometry["normal"][i]
            need(cross[0] * x + cross[1] * y + cross[2] * z > 0, "winding", path)
    return faces


def parse(raw, payload):
    d = parse_descriptor(raw)
    return d, decode(d, payload)


def dumps(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def widen(raw, payload, target_schema=V2):
    need(type(target_schema) is str and target_schema in INDEX_FORMAT,
         "unsupported-version", "targetSchema")
    descriptor = parse_descriptor(raw)
    need(descriptor["schema"] == V1 and target_schema == V2, "unsupported-edge", "schema")
    faces = decode(descriptor, payload)
    index = descriptor["indices"]
    prefix = payload[:index["byteOffset"]]
    # Unlike fixture construction and reading, write each lane with int.to_bytes.
    widened = prefix + b"".join(i.to_bytes(4, "little") for face in faces for i in face)
    target = copy.deepcopy(descriptor)
    target["schema"] = V2
    target["indices"].update(type="uint32", byteStride=4)
    target["buffer"].update(byteLength=len(widened), sha256=digest(widened))
    return dumps(target), widened, {
        "sourceSchema": V1, "targetSchema": V2,
        "sourcePayloadSha256": digest(payload), "targetPayloadSha256": digest(widened),
    }


def panel(schema):
    positions = ((-0.75, -1, 0.375), (1.5, -1, 0.375), (2, 0.25, 0.375),
                 (0.375, 1.5, 0.375), (-1.375, 0.75, 0.375))
    normals = ((-0.0, 0, 1), (0, 0, 1), (0, 0.6, 0.8), (0, 0, 1), (0, 0, 1))
    uvs = ((-0.0, 0.125), (0.875, 0.125), (1.5, 0.375), (0.625, 0.9375), (-0.25, 0.6875))
    flat = [x for block in (positions, normals, uvs) for row in block for x in row]
    expected_faces = (0, 1, 2, 0, 2, 3, 0, 3, 4)
    wide = schema == V2
    tail = struct.pack("<9I" if wide else "<9H", *expected_faces)
    payload = struct.pack("<40f", *flat) + tail
    descriptor = {
        "schema": schema, "representation": "evaluated-snapshot",
        "identity": {"definitionId": "synthetic-test-panel/π", "organId": "synthetic-test-swatch/η🧪",
                     "instanceId": "synthetic-test-placement/ɸ"},
        "coordinates": {"frame": "RH_Y_UP_Z_FRONT", "origin": "organ-local",
                        "units": "source-unit", "unitBasis": "uncalibrated"},
        "algorithm": {"id": "synthetic-test-hand-authored-panel", "version": 3,
                      "dependencies": [{"id": "synthetic-test-cartesian-grid", "version": 7},
                                       {"id": "synthetic-test-uv-sketch", "version": 2}]},
        "vertexCount": 5,
        "attributes": {"position": layout("float32", 5, 3, 0, 12),
                       "normal": layout("float32", 5, 3, 60, 12),
                       "uv": layout("float32", 5, 2, 120, 8)},
        "indices": layout("uint32" if wide else "uint16", 9, 1, 160, 4 if wide else 2),
        "topology": TOPOLOGY,
        "bounds": {"min": [-1.375, -1, 0.375], "max": [2, 1.5, 0.375]},
        "buffer": {"byteOrder": "little", "byteLength": 196 if wide else 178,
                   "sha256": TARGET_SHA if wide else SOURCE_SHA},
    }
    return dumps(descriptor), payload


def expect_rejection(op, code, path):
    try:
        op()
    except Reject as exc:
        need((exc.code, exc.path) == (code, path), "unexpected-rejection", str(exc))
        return str(exc)
    raise Reject("missed-rejection", f"{code}: {path}")


def compare(source, expected):
    source_d, source_faces = parse(*source)
    expected_d, expected_faces = parse(*expected)
    target_text, target_data, report = widen(*source)
    target_d, actual_faces = parse(target_text, target_data)
    need(source_d["schema"] == V1 and expected_d["schema"] == V2, "witness", "profile")
    need(actual_faces == expected_faces == source_faces == ((0, 1, 2), (0, 2, 3), (0, 3, 4)),
         "witness", "index order")
    need(target_d == expected_d and target_data == expected[1], "witness", "exact target")
    need(report == dict(sourceSchema=V1, targetSchema=V2,
                        sourcePayloadSha256=SOURCE_SHA, targetPayloadSha256=TARGET_SHA),
         "witness", "migration receipt")
    offset = 160
    attributes = target_data[:offset]
    need(attributes == source[1][:offset] and digest(attributes) == ATTRIBUTE_SHA,
         "witness", "attribute bytes")
    need(all(struct.unpack_from("<I", attributes, at)[0] == 0x80000000 for at in (60, 120)),
         "witness", "two signed-zero bit patterns")
    return {
        "sourceBytes": len(source[1]), "targetBytes": len(target_data), **report,
        "attributeBytes": offset, "attributeSha256": digest(attributes),
        "sourceTailHex": source[1][offset:].hex(), "targetTailHex": target_data[offset:].hex(),
        "faces": actual_faces, "signedZeroOffsets": [60, 120],
    }


def exercises(source, target):
    raw, payload = source
    raw_target, target_payload = target
    rejections = {}

    def bad(label, descriptor_txt, body, code, path):
        rejections[label] = expect_rejection(lambda: parse(descriptor_txt, body), code, path)

    for label, old, new in (
        ("duplicate decoded nested key", '"version":7', r'"ver\u0073ion":7,"version":7'),
        ("fraction rounded to its integer", '"version":3', '"version":3.0000000000000001'),
        ("exponent offset underflow", '"byteOffset":0', '"byteOffset":1e-400'),
        ("integral exponent", '"vertexCount":5', '"vertexCount":5e0'),
        ("negative zero offset", '"byteOffset":0', '"byteOffset":-0'),
        ("leading zero", '"vertexCount":5', '"vertexCount":05'),
    ):
        need(old in raw, "witness", label)
        bad(label, raw.replace(old, new, 1), payload, "json", "descriptor")
    bad("unsafe version", raw.replace('"version":7', '"version":9007199254740992'), payload,
        "shape", "algorithm.dependencies[0].version")
    bad("boolean metadata", raw.replace('"components":1', '"components":true'), payload,
        "layout", "indices.components")
    bad("/2 mismatched stride", raw_target.replace('"byteStride":4', '"byteStride":2'),
        target_payload, "layout", "indices.byteStride")
    bad("truncated payload", raw, payload[:-1], "layout", "buffer.byteLength")
    missing_schema = json.loads(raw)
    del missing_schema["schema"]
    bad("missing schema", dumps(missing_schema), payload, "unsupported-version", "schema")
    bad("empty payload", raw, b"", "argument", "bytes")

    # One altered byte is enough: the first uint16 lane goes from 0 to 5.
    corrupt = payload[:160] + b"\x05" + payload[161:]
    bad("stale payload", raw, corrupt, "checksum", "buffer.sha256")
    bad("same malformed payload with fresh digest", raw.replace(SOURCE_SHA, digest(corrupt)),
        corrupt, "index", "triangles[0]")

    good = raw.replace('"version":7', '"version":9007199254740991')
    good = good.replace("synthetic-test-hand-authored-panel", "literal-3.0-1e-400")
    good = good.replace("0.375", "3.75e-1", 1)
    normalized = parse(good, payload)[0]
    need(normalized["algorithm"]["dependencies"][0]["version"] == (1 << 53) - 1
         and normalized["algorithm"]["id"] == "literal-3.0-1e-400"
         and normalized["bounds"]["min"][2] == 0.375, "witness", "positive token control")
    rejections["reverse edge"] = expect_rejection(
        lambda: widen(raw_target, target_payload, V1), "unsupported-edge", "schema")
    stale_target = bytes([target_payload[0] ^ 1]) + target_payload[1:]
    rejections["reverse over stale target"] = expect_rejection(
        lambda: widen(raw_target, stale_target, V1), "unsupported-edge", "schema")
    return rejections, digest(corrupt)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--emit-source", action="store_true", help=argparse.SUPPRESS)
    mode.add_argument("--check-live", action="store_true", help=argparse.SUPPRESS)
    options = parser.parse_args()
    source = panel(V1)
    if options.emit_source:
        request = dumps({"descriptorJson": source[0], "bytesHex": source[1].hex()})
        sys.stdout.buffer.write(request.encode("utf-8") + b"\n")
        return

    if options.check_live:
        live = fields(json.loads(sys.stdin.buffer.read()), "live", "descriptorJson",
                      "bytesHex", "migration", "diagnostics")
        need(type(live["descriptorJson"]) is str and type(live["bytesHex"]) is str,
             "shape", "live target")
        target = live["descriptorJson"], bytes.fromhex(live["bytesHex"])
    else:
        target = panel(V2)  # Only the explicitly Python-only self-check uses this.
    results = {
        "status": "pass",
        "mode": "live-node-python" if options.check_live else "python-self-check",
        **compare(source, target),
    }
    results["negativeCases"], results["adversarialPayloadSha256"] = exercises(source, target)
    results["negativeCaseCount"] = len(results["negativeCases"])
    results["positiveMetadataControl"] = "pass"
    if options.check_live:
        receipt_fields = ("sourceSchema", "targetSchema", "sourcePayloadSha256", "targetPayloadSha256")
        need(live["migration"] == {name: results[name] for name in receipt_fields},
             "witness", "live Node migration receipt")
        expected = {name: results["negativeCases"][name] for name in LIVE_DIAGNOSTICS}
        need(live["diagnostics"] == expected, "witness", "live Node diagnostics")
        results["liveNodeDiagnostics"] = expected
    print(json.dumps(results, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
