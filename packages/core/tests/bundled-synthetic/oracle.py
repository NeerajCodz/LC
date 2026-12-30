"""Independent semantic fixture witness, not a generic canonical JSON reader."""
import hashlib
import json
import math
from pathlib import Path
import struct
import sys
import unittest

INPUTS = tuple(Path(p) for p in sys.argv[1:])


def sha(data):
    return hashlib.sha256(data).hexdigest()


def round_f32(value):
    return struct.unpack("<f", struct.pack("<f", value))[0]


class BundledSyntheticOracle(unittest.TestCase):
    def assert_json(self, actual, expected):
        # Python's default equality treats bool as int and int as float.
        # Counts/offsets must be integer tokens; authored geometry zeros may
        # serialize as either an integer or a float in this semantic witness.
        if type(expected) is float:
            self.assertIn(type(actual), (int, float))
        else:
            self.assertIs(type(actual), type(expected))
        if type(expected) is dict:
            self.assertEqual(set(actual), set(expected))
            for key in expected:
                self.assert_json(actual[key], expected[key])
        elif type(expected) is list:
            self.assertEqual(len(actual), len(expected))
            for item, wanted in zip(actual, expected, strict=True):
                self.assert_json(item, wanted)
        else:
            self.assertEqual(actual, expected)

    def test_fresh_wedge(self):
        descriptor, data, authored = (p.read_bytes() for p in INPUTS)
        text = descriptor.decode("utf-8")
        self.assertLessEqual(len(text.encode("utf-16-le")) // 2, 16_384)
        d = json.loads(text)
        a = json.loads(authored)
        self.assertEqual(set(d), {
            "schema", "representation", "definition", "instance", "anchor",
            "mesh", "provenance", "buffer",
        })
        self.assertEqual(d["schema"], "lc-core002-bundled-synthetic-scene/1")
        self.assertEqual(d["representation"], "evaluated-master")
        self.assert_json(d["definition"], a["definition"])
        self.assertIsNone(d["definition"]["source"])
        graph = d["definition"]["graph"]
        self.assertEqual(graph["origin"], "rooted")
        self.assertEqual(graph["coordinateFrame"], "RH_Y_UP_Z_FRONT")
        self.assertEqual(graph["units"], {"length": "m", "angle": "rad", "time": "s"})
        self.assertEqual(graph["calibration"]["status"], "synthetic")
        node_ids = [n["id"] for n in graph["nodes"]]
        self.assertEqual(node_ids, ["axis/seed", "panel/δ"])
        root, organ = graph["nodes"]
        self.assertEqual(root["frame"]["translation"], [0, 0, 0])
        self.assertIsNone(root["parent"])
        self.assertEqual(organ["attachment"]["carrier"], root["id"])
        self.assertEqual(organ["parent"], root["id"])
        self.assertEqual(organ["frame"]["rotationXYZW"], [0, 0, 1, 0])
        instance = a["instance"]
        key = json.dumps([instance["instanceId"], instance["organId"]],
                         ensure_ascii=False, separators=(",", ":"))
        self.assert_json(d["instance"], {**instance, "placementKey": key})
        self.assert_json(d["anchor"], {
            "organId": "panel/δ", "parentOrganId": "axis/seed",
            "localPosition": [0, 0, 0], "parentPosition": [0.25, 0.5, -0.125],
        })
        self.assertEqual(d["anchor"]["parentPosition"], organ["frame"]["translation"])
        self.assertEqual(len(data), 72)
        self.assert_json(d["buffer"], {"byteOrder":"little", "byteLength":72, "sha256":sha(data)})
        p = d["provenance"]
        self.assertEqual(p["kind"], "bundled-synthetic")
        self.assertEqual(set(p), {"kind", "recipe", "dependencies", "members"})
        fields = ["spanM", "reachM", "riseM"]
        self.assert_json(p["recipe"], {"algorithm": "nominal-wedge", "version": 1, "fields": fields})
        self.assert_json(p["dependencies"], ["core-preview-1", "lc-evaluation-1"])
        self.assert_json(p["members"], [
            {"role":role, "type":type_, "components":components, "count":count,
             "byteOffset":offset, "byteStride":stride, "byteLength": stride*count,
             "sha256":sha(data[offset:offset+stride*count])}
            for role, type_, components, count, offset, stride in [
                ("recipe-parameters", "float32", 3, 1, 0, 12),
                ("evaluated-position", "float32", 3, 4, 12, 12),
                ("evaluated-index", "uint16", 1, 6, 60, 2),
            ]
        ])
        authored_recipe = a["recipe"]
        self.assertEqual(set(authored_recipe), set(fields))
        for field in fields:
            value = authored_recipe[field]
            self.assertIn(type(value), (int, float), field)
            # A tiny negative value is still invalid even if binary32 would
            # underflow to signed zero. Literal -0.0 itself is nonnegative.
            self.assertTrue(math.isfinite(value) and value >= 0, field)
        extents = [round_f32(authored_recipe[f]) for f in fields]
        self.assertTrue(all(math.isfinite(n) for n in extents))
        span, reach, rise = (0.0 if n == 0.0 else n for n in extents)
        self.assertGreater(span, 0)
        self.assertGreater(reach, 0)
        self.assertGreaterEqual(rise, 0)
        expected_points = [(0.,0.,0.), (span,0.,0.), (0.,reach,rise), (span,reach,rise)]
        expected_indices = [(0,1,2), (1,3,2)]
        expected = (
            struct.pack("<3f", span, reach, rise)
            + b"".join(struct.pack("<3f", *p) for p in expected_points)
            + b"".join(struct.pack("<3H", *face) for face in expected_indices)
        )
        self.assertEqual(data, expected, "exact packed recipe and evaluated bits")
        points = list(struct.iter_unpack("<3f", data[12:60]))
        indices = list(struct.iter_unpack("<3H", data[60:]))
        for triangle in indices:
            self.assertTrue(all(0 <= i < len(points) for i in triangle))
            u, v, w = [points[i] for i in triangle]
            self.assertGreater((v[0]-u[0])*(w[1]-u[1])-(v[1]-u[1])*(w[0]-u[0]), 0)
        self.assert_json(d["mesh"], {
            "coordinateFrame":graph["coordinateFrame"], "units":"m", "origin":"organ-local",
            "measured":False, "vertexCount":len(points), "triangleCount":len(indices),
            "topology":{"mode":"static-triangles", "winding":"CCW-in-positive-Z-projection",
                        "degenerate":"reject"},
            "bounds":{"min":[min(row[i] for row in points) for i in range(3)],
                      "max":[max(row[i] for row in points) for i in range(3)]},
        })
        print(json.dumps({
            "descriptorSha256":sha(descriptor), "payloadSha256":sha(data),
            "definitionId":d["definition"]["definitionId"],
            "organIds":node_ids, "placementKey":key,
            "coordinateFrame":graph["coordinateFrame"], "units":graph["units"],
            "vertexCount":len(points), "triangleCount":len(indices),
            "anchorInParent":d["anchor"]["parentPosition"],
        }))


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0]])
