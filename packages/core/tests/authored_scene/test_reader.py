"""Independent stdlib acceptance checks for the authored scene profile."""

from copy import deepcopy
from hashlib import sha256
import json
from math import sqrt
from pathlib import Path
import struct
import subprocess
import sys
import unittest

CORE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(CORE / "python"))
import lc_authored_scene as reader

FIXTURES = CORE.parents[1] / "tests/evidence/tickets/CORE-002/fixtures"
MESH = "$.snapshot.meshes[0]"
VIEWS = MESH + ".views"
BUFFER = "$.snapshot.buffer"
V1_SHA = "b678c7b517c485eaa10cc5f298b6319de98acc20188a11df2fdf5dbc7425b8d9"
V2_SHA = "95bc7291b7e63438ab1f2908603256f75f64346a2854e9a39d2448037e8b3b22"


class ReaderTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.v1_text = (FIXTURES / "fan-v1.json").read_bytes().decode("utf-8")
        cls.v2_text = (FIXTURES / "fan-v2.json").read_bytes().decode("utf-8")
        cls.v1_payload = (FIXTURES / "fan-v1.bin").read_bytes()
        cls.v2_payload = (FIXTURES / "fan-v2.bin").read_bytes()

    def setUp(self):
        self.descriptor = json.loads(self.v1_text)
        self.payload = self.v1_payload

    def assert_scene_error(self, code, path, *, text=None, payload=None):
        with self.assertRaises(reader.SceneError) as error:
            reader.read_scene(
                json.dumps(self.descriptor) if text is None else text,
                self.payload if payload is None else payload,
            )
        self.assertEqual((error.exception.code, error.exception.path), (code, path))

    def edit_payload(self, scalar_format, offset, value):
        payload = bytearray(self.payload)
        struct.pack_into("<" + scalar_format, payload, offset, value)
        self.payload = bytes(payload)
        self.descriptor["snapshot"]["buffer"]["sha256"] = sha256(self.payload).hexdigest()

    def test_read_summaries_are_complete_and_versioned(self):
        for version, text, payload, digest in (
            (1, self.v1_text, self.v1_payload, V1_SHA),
            (2, self.v2_text, self.v2_payload, V2_SHA),
        ):
            with self.subTest(version=version):
                self.assertEqual(reader.read_scene(text, payload)["summary"], {
                    "schemaVersion": version,
                    "definitionId": "study/fan",
                    "organIds": ["fan", "stem"],
                    "instanceIds": ["left", "right"],
                    "meshIds": ["blade", "stalk"],
                    "materialIds": ["coral", "green"],
                    "vertexCount": 9,
                    "indexCount": 15,
                    "lengthUnit": "m",
                    "coordinateFrame": "RH_Y_UP_Z_FRONT",
                    "bufferSha256": digest,
                })

    def test_reflection_changes_local_winding_and_tangent_parity(self):
        scene = reader.decode_scene(self.v2_text, self.v2_payload)
        self.assertEqual(scene.descriptor, json.loads(self.v2_text))
        stalk, blade = scene.geometry
        self.assertEqual(stalk.triangles, ((0, 2, 1), (0, 3, 2)))
        self.assertEqual(blade.triangles, ((0, 2, 1), (0, 3, 2), (0, 4, 3)))
        self.assertEqual(blade.positions[1], (-0.0625, 0.0625, 0))
        self.assertEqual(blade.normals[1], (0, 0, 1))
        self.assertEqual(blade.tangents[1], (-1, 0, 0, -1))
        self.assertEqual(blade.deltas[1], (-0.015625, 0, 0))
        self.assertIsNone(stalk.deltas)

    def test_affine_translates_points_but_not_deltas_and_uses_inverse_transpose(self):
        snapshot = self.descriptor["snapshot"]
        snapshot["sourceToLocal"] = [
            -1, 0, 1, 0, 0, 2, 0, 0, 0, 0, 1, 0, 0.25, 0.5, 0.125, 1,
        ]
        snapshot["meshes"][0]["bounds"] = {
            "min": [0.2421875, 0.5, 0.1171875],
            "max": [0.2578125, 0.75, 0.1328125],
        }
        snapshot["meshes"][1]["bounds"] = {
            "min": [0.1875, 0.5, 0.0625],
            "max": [0.3125, 0.625, 0.1875],
        }
        blade = reader.decode_scene(json.dumps(self.descriptor), self.payload).geometry[1]
        self.assertEqual(blade.positions[1], (0.1875, 0.5625, 0.1875))
        self.assertEqual(blade.deltas[1], (-0.015625, 0, 0.015625))
        unit = 1 / sqrt(2)
        for axis, expected in enumerate((unit, 0, unit)):
            self.assertAlmostEqual(blade.normals[1][axis], expected)
        for axis, expected in enumerate((-unit, 0, unit, -1)):
            self.assertAlmostEqual(blade.tangents[1][axis], expected)

    def test_v1_migration_matches_independently_authored_v2(self):
        result = reader.migrate_scene(self.v1_text, self.v1_payload, 2)
        self.assertEqual(result["descriptor"], json.loads(self.v2_text))
        self.assertEqual(result["bytes"], self.v2_payload)
        self.assertEqual(result["unsupported"], [])
        self.assertEqual(
            reader.decode_scene(self.v1_text, self.v1_payload).geometry,
            reader.decode_scene(json.dumps(result["descriptor"]), result["bytes"]).geometry,
        )

    def test_v1_migration_resolves_material_order_before_summary_sort(self):
        self.descriptor["materials"].reverse()
        self.descriptor["materials"][0]["id"] = "\U00010000"
        self.descriptor["materials"][1]["id"] = "\ue000"
        text = json.dumps(self.descriptor)
        report = reader.read_scene(text, self.payload)["summary"]
        self.assertEqual(report["materialIds"], ["\U00010000", "\ue000"])
        migrated = reader.migrate_scene(text, self.payload, 2)["descriptor"]
        self.assertEqual(
            [mesh["materialId"] for mesh in migrated["snapshot"]["meshes"]],
            ["\U00010000", "\ue000"],
        )
        self.assertEqual(migrated["materials"], self.descriptor["materials"])
        self.assertEqual(migrated["graph"], self.descriptor["graph"])

    def test_ambiguous_old_time_reports_no_migrated_artifact(self):
        self.descriptor["legacyFields"] = {"phaseCoefficient": 0.125}
        result = reader.migrate_scene(json.dumps(self.descriptor), self.payload, 2)
        self.assertEqual(result, {
            "descriptor": None,
            "bytes": None,
            "unsupported": [{"path": "$.legacyFields.phaseCoefficient", "code": "ambiguous-time"}],
        })
        self.assertEqual(reader.read_scene(json.dumps(self.descriptor), self.payload)["summary"]["schemaVersion"], 1)

    def test_maximum_safe_millisecond_input_is_readable_but_not_lossily_migrated(self):
        self.descriptor["instances"][0]["timeMs"] = 9007199254740991
        self.descriptor["instances"][1]["timeMs"] = 9007199254740991
        self.descriptor["legacyFields"] = {"phaseCoefficient": 0.125}
        source = json.dumps(self.descriptor)
        self.assertEqual(reader.read_scene(source, self.payload)["summary"]["schemaVersion"], 1)
        self.assertEqual(reader.migrate_scene(source, self.payload, 2), {
            "descriptor": None,
            "bytes": None,
            "unsupported": [
                {"path": "$.legacyFields.phaseCoefficient", "code": "ambiguous-time"},
                {"path": "$.instances[0].timeMs", "code": "lossy-time"},
                {"path": "$.instances[1].timeMs", "code": "lossy-time"},
            ],
        })

    def test_migration_retains_recoverable_ordinary_nondyadic_time(self):
        self.descriptor["instances"][0]["timeMs"] = 1001
        result = reader.migrate_scene(json.dumps(self.descriptor), self.payload, 2)
        self.assertEqual(result["unsupported"], [])
        self.assertEqual(result["descriptor"]["instances"][0]["timeSeconds"], 1.001)
        self.assertEqual(result["bytes"], self.v2_payload)

    def test_only_v1_to_v2_is_supported(self):
        for text, payload, target in (
            (self.v1_text, self.v1_payload, 1),
            (self.v2_text, self.v2_payload, 2),
            (self.v2_text, self.v2_payload, 1),
            (self.v1_text, self.v1_payload, True),
        ):
            with self.subTest(target=target, byte_length=len(payload)):
                with self.assertRaises(reader.SceneError) as error:
                    reader.migrate_scene(text, payload, target)
                self.assertEqual((error.exception.code, error.exception.path), ("unsupported-edge", "$.schemaVersion"))

    def test_invalid_schema_version_and_uint_lexemes(self):
        self.descriptor["schemaVersion"] = 4
        self.assert_scene_error("version", "$.schemaVersion")
        for token, code, path in (
            ("1.0", "json", "$"), ("1e0", "json", "$"), ("-0", "json", "$"),
            ("true", "number", "$.schemaVersion"), ("9007199254740992", "number", "$.schemaVersion"),
        ):
            with self.subTest(token=token):
                self.assert_scene_error(code, path, text=self.v1_text.replace(
                    '"schemaVersion": 1,', f'"schemaVersion": {token},', 1,
                ))

    def test_duplicate_json_keys_at_nested_depth_are_never_overwritten(self):
        text = self.v1_text.replace('"length": "m",', '"length": "m", "\\u006cength": "cm",', 1)
        self.assert_scene_error("json", "$", text=text)

    def test_nonstandard_json_numbers_are_rejected(self):
        text = self.v1_text.replace('"roughness": 0.75,', '"roughness": NaN,', 1)
        self.assert_scene_error("json", "$", text=text)

    def test_nonfinite_overflow_token_and_boolean_continuous_values_rejected(self):
        for token, code in (("1e999", "nonfinite"), ("true", "number")):
            with self.subTest(token=token):
                text = self.v1_text.replace('"roughness": 0.75,', f'"roughness": {token},', 1)
                self.assert_scene_error(code, "$.materials[0].roughness", text=text)

    def test_length_and_digest_are_checked_before_binary_geometry(self):
        self.assert_scene_error("length", BUFFER + ".byteLength", payload=self.payload[:-1])
        self.assert_scene_error("checksum", BUFFER + ".sha256", payload=bytes(len(self.payload)))

    def test_wrong_declared_final_byte_count_is_layout_not_payload_length(self):
        self.descriptor["snapshot"]["buffer"]["byteLength"] += 4
        self.assert_scene_error("layout", BUFFER + ".byteLength")

    def test_view_budget_is_checked_before_reading_mismatched_payload(self):
        snapshot = self.descriptor["snapshot"]
        template = snapshot["meshes"][0]
        meshes = []
        offset = 0
        for index in range(4):
            mesh = deepcopy(template)
            mesh["id"] = f"mesh-{index}"
            for name, view in mesh["views"].items():
                count = 3 if name == "indices" else 65536
                view["count"] = count
                view["offset"] = offset
                offset += count * view["stride"]
            meshes.append(mesh)
        snapshot["meshes"] = meshes
        snapshot["buffer"]["byteLength"] = 16 * 1024 * 1024
        self.assert_scene_error("layout", "$.snapshot.meshes[3].views.color")

    def test_invalid_views_cannot_read_an_adjacent_view(self):
        views = self.descriptor["snapshot"]["meshes"][0]["views"]
        views["position"]["stride"] = 16
        self.assert_scene_error("layout", VIEWS + ".position.stride")
        views["position"]["stride"] = 12
        views["normal"]["count"] = 3
        self.assert_scene_error("layout", VIEWS + ".normal.count")
        views["normal"]["count"] = 4
        views["normal"]["offset"] = 44
        self.assert_scene_error("layout", VIEWS + ".normal.offset")

    def test_binary_view_record_limits_have_count_diagnostics(self):
        views = self.descriptor["snapshot"]["meshes"][0]["views"]
        views["position"]["count"] = 65537
        self.assert_scene_error("layout", VIEWS + ".position.count")
        views["position"]["count"] = 4
        views["indices"]["count"] = 196611
        self.assert_scene_error("layout", VIEWS + ".indices.count")

    def test_nonfinite_geometry_after_rehash_is_rejected(self):
        self.edit_payload("I", 0, 0x7FC00000)
        self.assert_scene_error("nonfinite", VIEWS + ".position")

    def test_out_of_bounds_index_after_rehash_is_rejected(self):
        self.edit_payload("H", 256, 4)
        self.assert_scene_error("index-range", VIEWS + ".indices")

    def test_duplicate_index_after_rehash_is_a_degenerate_triangle(self):
        self.edit_payload("H", 258, 0)
        self.assert_scene_error("degenerate", VIEWS + ".indices")

    def test_exact_source_collinearity_cannot_pass_rounded_cross_product(self):
        # The first three vertices have y=3x exactly as stored in f32, but
        # forming edges and their cross in double yields a nonzero positive z.
        eps = 2 ** -52
        payload = bytearray(self.payload)
        struct.pack_into("<9f", payload, 0, -eps, -3 * eps, 0, 1, 3, 0, 2, 6, 0)
        self.payload = bytes(payload)
        self.descriptor["snapshot"]["buffer"]["sha256"] = sha256(self.payload).hexdigest()
        self.descriptor["snapshot"]["meshes"][0]["bounds"] = {
            "min": [-2, -6 * eps, 0],
            "max": [1 / 128, 12, 0],
        }
        self.assert_scene_error("degenerate", VIEWS + ".indices")

    def test_each_indexed_normal_must_agree_with_face_orientation(self):
        self.edit_payload("f", 56, -1)
        self.assert_scene_error("winding", VIEWS + ".indices")

    def test_shape_key_endpoint_cannot_collapse_a_face_after_rehash(self):
        # Blade vertex 1 (1/16,1/32,0) coincides with vertex 0 at full flare.
        self.edit_payload("f", 600, -1 / 16)
        self.edit_payload("f", 604, -1 / 32)
        self.assert_scene_error("degenerate", "$.snapshot.meshes[1].views.deltaPosition")

    def test_exact_shape_key_collinearity_cannot_pass_rounded_affine(self):
        self.edit_payload("f", 600, 0)
        self.edit_payload("f", 612, 3 / 32)
        snapshot = self.descriptor["snapshot"]
        snapshot["sourceToLocal"] = [-0.13, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 0.1, 0, 0, 1]
        for mesh, extent, height in zip(snapshot["meshes"], (1 / 128, 1 / 16), (0.25, 0.125), strict=True):
            mesh["bounds"] = {"min": [0.1 - 0.13 * extent, 0, 0], "max": [0.1 + 0.13 * extent, height, 0]}
        self.assert_scene_error("degenerate", "$.snapshot.meshes[1].views.deltaPosition")

    def test_changing_topology_and_invalid_texture_encoding_rejected(self):
        mesh = self.descriptor["snapshot"]["meshes"][1]
        mesh["motion"]["topology"] = "changing"
        self.assert_scene_error("topology", "$.snapshot.meshes[1].motion.topology")
        mesh["motion"]["topology"] = "stable"
        self.descriptor["materials"][1]["textures"][1]["encoding"] = "srgb"
        self.assert_scene_error("encoding", "$.materials[1].textures[1].encoding")

    def test_profile_cannot_relabel_unknown_scale_and_axes(self):
        graph = self.descriptor["graph"]
        graph["coordinateFrame"] = "LH_Z_UP"
        self.assert_scene_error("coordinates", "$.graph.coordinateFrame")
        graph["coordinateFrame"] = "RH_Y_UP_Z_FRONT"
        graph["origin"] = "legacy-head"
        graph["calibration"] = {
            "status": "unknown",
            "sourceReference": "unscaled construct",
            "metersPerSourceUnit": None,
            "dimensionalReference": None,
            "uncertaintyMeters": None,
            "legacyToSI": None,
        }
        self.assert_scene_error("units", "$.graph.units.length")
        graph["units"]["length"] = "source-unit"
        self.assert_scene_error("units", "$.graph.units.length")

    def test_singular_affine_rejected(self):
        self.descriptor["snapshot"]["sourceToLocal"][0] = 0
        self.assert_scene_error("transform", "$.snapshot.sourceToLocal")

    def test_exact_singular_affine_rejected_even_if_rounded_det_nonzero(self):
        # Column three is exactly column one plus column two.
        a = (928184377, 408382020, 446856681)
        b = (46565153, 997029655, 160614399)
        c = (974749530, 1405411675, 607471080)
        snapshot = self.descriptor["snapshot"]
        snapshot["sourceToLocal"] = [*a, 0, *b, 0, *c, 0, 0, 0, 0, 1]
        for mesh, vertices in zip(snapshot["meshes"], (
            ((-1 / 128, 0), (1 / 128, 0), (1 / 128, 1 / 8), (-1 / 128, 1 / 8)),
            ((0, 0), (1 / 16, 1 / 32), (1 / 32, 1 / 16), (-1 / 32, 1 / 16), (-1 / 16, 1 / 32)),
        ), strict=True):
            axes = [[x * a[axis] + y * b[axis] for x, y in vertices] for axis in range(3)]
            mesh["bounds"] = {"min": [min(values) for values in axes], "max": [max(values) for values in axes]}
        self.assert_scene_error("transform", "$.snapshot.sourceToLocal")

    def test_rest_anchor_must_match_composed_parent_frame(self):
        self.descriptor["anchors"]["head"]["point"][1] = 0.5
        self.assert_scene_error("anchor", "$.anchors.head.point")

    def test_hierarchy_attachment_cycle_cannot_escape_containment_checks(self):
        self.descriptor["graph"]["nodes"][0]["attachment"] = {
            "kind": "inserts-on", "carrier": "fan", "axialFraction": 0, "azimuthRad": 0,
        }
        self.assert_scene_error("cycle", "$.graph.nodes")

    def test_rest_anchor_uses_rotated_three_level_graph_not_input_order(self):
        nodes = self.descriptor["graph"]["nodes"]
        stem, fan = nodes
        stem["frame"]["rotationXYZW"] = [0, 0, 1, 0]
        fan["frame"]["rotationXYZW"] = [0, 1, 0, 0]
        tip = {
            "id": "tip", "role": "point", "lineage": "study/fan-tip",
            "parent": "fan",
            "attachment": {"kind": "inserts-on", "carrier": "fan", "axialFraction": 1, "azimuthRad": 0},
            "frame": {"translation": [0.125, 0, 0], "rotationXYZW": [0, 0, 0, 1]},
        }
        nodes[:] = [tip, fan, stem]
        self.descriptor["anchors"]["head"] = {"organId": "tip", "point": [0.125, -0.25, 0]}
        source = json.dumps(self.descriptor)
        self.assertEqual(reader.read_scene(source, self.payload)["summary"]["organIds"], ["fan", "stem", "tip"])
        self.assertEqual(reader.migrate_scene(source, self.payload, 2)["descriptor"]["graph"]["nodes"], nodes)

    def test_transport_does_not_ignore_missing_or_unknown_nested_fields(self):
        anchor = self.descriptor["anchors"]["head"]
        anchor.pop("point")
        self.assert_scene_error("shape", "$.anchors.head.point")
        anchor["point"] = [0, 0.25, 0]
        anchor["computed"] = [0, 0.25, 0]
        self.assert_scene_error("unknown-field", "$.anchors.head.computed")

    def test_unresolved_placement_and_duplicate_pose_rejected(self):
        poses = self.descriptor["instances"][0]["poses"]
        poses.append(deepcopy(poses[0]))
        self.assert_scene_error("duplicate-id", "$.instances[0].poses[1].organId")
        poses.pop()
        poses[0]["organId"] = "nonexistent"
        self.assert_scene_error("reference", "$.instances[0].poses[0].organId")

    def test_nonroot_attachment_and_head_reference_are_not_optional(self):
        self.descriptor["graph"]["nodes"][1]["attachment"] = None
        self.assert_scene_error("attachment", "$.graph.nodes[1].attachment")
        self.descriptor["graph"]["nodes"][1]["attachment"] = json.loads(self.v1_text)["graph"]["nodes"][1]["attachment"]
        self.descriptor["anchors"]["head"] = {"organId": "stem", "point": [0, 0, 0]}
        self.assert_scene_error("reference", "$.anchors.head.organId")

    def test_recipe_seed_and_dependency_namespace_are_separate_constraints(self):
        recipe = self.descriptor["recipe"]
        recipe["seed"] = 2 ** 32
        self.assert_scene_error("range", "$.recipe.seed")
        recipe["seed"] -= 1
        recipe["namespace"] = "construct/fan-fields"
        recipe["dependencies"].append({"id": "lib", "version": "1"})
        text = json.dumps(self.descriptor)
        self.assertEqual(reader.migrate_scene(text, self.payload, 2)["descriptor"]["recipe"], recipe)
        recipe["dependencies"].pop(0)
        self.assert_scene_error("reference", "$.recipe.dependencies")

    def test_texture_references_are_inert_and_ids_have_utf16_bounds(self):
        texture = self.descriptor["materials"][1]["textures"][0]
        texture["ref"] = "study:green"
        self.assert_scene_error("reference", "$.materials[1].textures[0].ref")
        texture["ref"] = "study/green"
        self.descriptor["instances"][0]["id"] = "\U0001f33a" * 64
        self.assertEqual(reader.read_scene(json.dumps(self.descriptor), self.payload)["summary"]["instanceIds"], [
            "right", "\U0001f33a" * 64,
        ])
        self.descriptor["instances"][0]["id"] += "x"
        self.assert_scene_error("identity", "$.instances[0].id")
        self.descriptor["instances"][0]["id"] = "\ud800"
        self.assert_scene_error("identity", "$.instances[0].id")

    def test_anchor_tolerance_is_small_absolute_and_per_axis(self):
        self.descriptor["anchors"]["head"]["point"][1] += 1e-12
        reader.read_scene(json.dumps(self.descriptor), self.payload)
        self.descriptor["anchors"]["head"]["point"][1] += 1e-8
        self.assert_scene_error("anchor", "$.anchors.head.point")
        self.descriptor["graph"]["nodes"][1]["frame"]["translation"][1] = 1024
        self.descriptor["anchors"]["head"]["point"][1] = 1024 + 1e-8
        self.assert_scene_error("anchor", "$.anchors.head.point")

    def test_scene_record_count_uses_same_bound_as_node(self):
        template = self.descriptor["instances"][0]
        instances = [dict(template, id=f"n{index}", poses=[]) for index in range(256)]
        self.descriptor["instances"] = instances
        source = json.dumps(self.descriptor, separators=(",", ":"))
        self.assertEqual(len(reader.read_scene(source, self.payload)["summary"]["instanceIds"]), 256)
        self.assertEqual(len(reader.migrate_scene(source, self.payload, 2)["descriptor"]["instances"]), 256)
        instances.append(dict(template, id="n256", poses=[]))
        source = json.dumps(self.descriptor, separators=(",", ":"))
        self.assertLess(len(source), 65536)
        self.assert_scene_error("shape", "$.instances", text=source)

    def test_rounded_local_endpoint_matches_returned_positions_plus_delta(self):
        self.edit_payload("f", 600, 0)
        self.edit_payload("f", 612, 3 / 32)
        self.edit_payload("f", 620, 2 ** -100)
        snapshot = self.descriptor["snapshot"]
        for factor in (0.1, 0.2):
            snapshot["sourceToLocal"] = [-factor, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 0.1, 0, 1, 1]
            for mesh, extent, height in zip(snapshot["meshes"], (1 / 128, 1 / 16), (0.25, 0.125), strict=True):
                mesh["bounds"] = {
                    "min": [0.1 - factor * extent, 0, 1],
                    "max": [0.1 + factor * extent, height, 1],
                }
            if factor == 0.1:
                self.assert_scene_error("degenerate", "$.snapshot.meshes[1].views.deltaPosition")
            else:
                reader.read_scene(json.dumps(self.descriptor), self.payload)

    def test_affine_cannot_amplify_raw_tangent_error_past_tolerance(self):
        # A 1e-6 raw departure from orthogonality is accepted. Stretching Z
        # 100x amplifies that error beyond the same 1e-5 local tolerance.
        self.edit_payload("f", 104, 1e-6)
        reader.read_scene(json.dumps(self.descriptor), self.payload)
        self.descriptor["snapshot"]["sourceToLocal"][10] = 100
        self.assert_scene_error("transform", VIEWS + ".tangent")

    def test_descriptor_input_budget_counts_utf16_units(self):
        self.descriptor["graph"]["calibration"]["reference"] = "Constructed fans \U0001f33a"
        text = json.dumps(self.descriptor, ensure_ascii=False, separators=(",", ":"))
        units = len(text.encode("utf-16-le")) // 2
        at_limit = text + " " * (65536 - units)
        self.assertEqual(reader.read_scene(at_limit, self.payload)["summary"]["schemaVersion"], 1)
        self.assert_scene_error("argument", "$", text=at_limit + " ")

    def test_migration_fails_closed_when_compact_v2_exceeds_budget(self):
        instance = self.descriptor["instances"][0]
        self.descriptor["instances"] = [dict(instance, id=f"instance-{index:03d}") for index in range(230)]
        self.descriptor["graph"]["calibration"]["reference"] = "\U0001f33a"
        text = json.dumps(self.descriptor, ensure_ascii=False, separators=(",", ":"))
        units = len(text.encode("utf-16-le")) // 2
        self.descriptor["graph"]["calibration"]["reference"] += "x" * (64583 - units)
        source = json.dumps(self.descriptor, ensure_ascii=False, separators=(",", ":"))
        self.assertEqual(len(source.encode("utf-16-le")) // 2, 64583)
        self.assertEqual(len(reader.read_scene(source, self.payload)["summary"]["instanceIds"]), 230)
        self.assertEqual(reader.migrate_scene(source, self.payload, 2), {
            "descriptor": None, "bytes": None, "unsupported": [{"path": "$", "code": "output-budget"}],
        })
        self.descriptor["graph"]["calibration"]["reference"] = self.descriptor["graph"]["calibration"]["reference"][:-700]
        source = json.dumps(self.descriptor, ensure_ascii=False, separators=(",", ":"))
        self.assertEqual(reader.migrate_scene(source, self.payload, 2)["bytes"], self.v2_payload)

    def test_compact_budget_spelling_has_portable_number_and_string_cutovers(self):
        data = [1e-6, 1e-7, 1e20, 1e21, -0.0, "\U0001f33a", "\ud800"]
        self.assertEqual(reader._compact_json(data), '[0.000001,1e-7,100000000000000000000,1e+21,0,"\U0001f33a","\\ud800"]')

    def test_cli_diagnostic_is_machine_readable_and_does_not_emit_summary(self):
        result = subprocess.run(
            [
                sys.executable, "-B", str(Path(reader.__file__)), "read",
                str(FIXTURES / "fan-v1.json"), str(FIXTURES / "fan-v2.bin"),
            ],
            capture_output=True,
            check=False,
        )
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, b"")
        self.assertEqual(json.loads(result.stderr), {"code": "length", "path": BUFFER + ".byteLength"})


if __name__ == "__main__":
    unittest.main()
