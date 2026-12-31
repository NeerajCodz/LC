"""Native tests: run this script with Blender 4.5 in background mode."""

import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

try:
    import bpy
except ModuleNotFoundError:
    bpy = None

REPO = Path(__file__).resolve().parents[2]
FIXTURE = REPO / "tests" / "evidence" / "tickets" / "CORE-002" / "fixtures"

if bpy is not None:
    sys.path.insert(0, str(REPO / "packages" / "core" / "python"))
    sys.path.insert(0, str(REPO / "pipelines" / "blender" / "scripts"))
    from lc_authored_scene import decode_scene
    from master_scene import MasterSceneError, build_scene, verify_scene


def fixture(version=2):
    base = FIXTURE / f"fan-v{version}"
    return decode_scene(base.with_suffix(".json").read_text(encoding="utf-8"), base.with_suffix(".bin").read_bytes())


def object_for(instance, **identity):
    return next(obj for obj in bpy.context.scene.objects if obj.get("lc_instance") == instance
                and all(obj.get(f"lc_{key}") == value for key, value in identity.items()))


def reopen(directory):
    master = str(Path(directory) / "master.blend")
    bpy.ops.wm.save_as_mainfile(filepath=master)
    bpy.ops.wm.open_mainfile(filepath=master, load_ui=False, use_scripts=False)


@unittest.skipIf(bpy is None, "requires Blender's native data APIs")
class EditableMasterTest(unittest.TestCase):
    def setUp(self):
        bpy.ops.wm.read_factory_settings(use_empty=True)

    def test_reopened_master_bounds_hierarchy_and_resources(self):
        built = build_scene(fixture())
        with TemporaryDirectory() as directory:
            reopen(directory)
            report = verify_scene(fixture())
            self.assertEqual(report, built)
            self.assertEqual(report["counts"], {
                "instances": 2, "organObjects": 4, "organRoles": {"axis": 2, "petal": 2},
                "meshObjects": 4, "meshDatablocks": 3, "shapeKeyDatablocks": 2,
                "materials": 2, "objects": 10, "cameraObjects": 0, "lightObjects": 0, "diagnosticObjects": 0,
            })
            self.assertEqual(report["bounds"], {"min": [-0.3125, 0, 0], "max": [0.3125, 0, 0.375]})
            self.assertEqual([item["worldBounds"] for item in report["instances"]], [
                {"min": [-0.3125, 0, 0], "max": [-0.1875, 0, 0.375]},
                {"min": [0.1875, 0, 0], "max": [0.3125, 0, 0.375]},
            ])
            self.assertEqual([item["id"] for item in report["meshes"]], ["stalk", "blade"])
            scene = bpy.context.scene
            assets, diagnostics = scene.collection.children["LC Assets"], scene.collection.children["LC Diagnostics"]
            self.assertEqual(len(assets.children), 2)
            self.assertEqual((len(diagnostics.objects), len(diagnostics.children)), (0, 0))
            self.assertIsNone(scene.camera)

            left, right = [object_for(instance, kind="mesh", mesh="blade") for instance in ("left", "right")]
            stalks = [object_for(instance, kind="mesh", mesh="stalk") for instance in ("left", "right")]
            self.assertEqual(stalks[0].data, stalks[1].data)
            self.assertNotEqual(left.data, right.data)
            self.assertNotEqual(left.data.shape_keys, right.data.shape_keys)
            for obj, instance in [(left, "left"), (right, "right")]:
                self.assertEqual(obj.parent, object_for(instance, kind="organ", organ="fan"))
                self.assertEqual(obj.parent.parent, object_for(instance, kind="organ", organ="stem"))
                self.assertEqual(obj.parent.parent.parent, object_for(instance, kind="instance"))
                self.assertEqual(tuple(obj.parent.location), (0, 0, 0.25))
            self.assertEqual(tuple(left.parent.rotation_quaternion), (1, 0, 0, 0))
            self.assertEqual(tuple(right.parent.rotation_quaternion), (0, 0, 0, 1))
            self.assertEqual(tuple(left.matrix_world @ left.data.vertices[1].co), (-0.3125, 0, 0.3125))
            self.assertEqual(tuple(right.matrix_world @ right.data.vertices[1].co), (0.3125, 0, 0.3125))

            data = left.data
            self.assertEqual([tuple(face.vertices) for face in data.polygons], [(0, 2, 1), (0, 3, 2), (0, 4, 3)])
            self.assertEqual(tuple(data.attributes["lc_normal"].data[0].vector), (0, -1, 0))
            for lane, expected in zip(data.corner_normals[0].vector, (0, -1, 0), strict=True):
                self.assertAlmostEqual(lane, expected, places=4)
            self.assertEqual(tuple(data.attributes["lc_tangent"].data[0].vector), (-1, 0, 0))
            self.assertEqual(data.attributes["lc_tangent_sign"].data[0].value, -1)
            self.assertEqual([tuple(loop.vector) for loop in data.uv_layers["UVMap"].uv[:3]],
                             [(0.5, 0), (0.75, 1), (1, 0.5)])
            self.assertEqual(tuple(data.color_attributes["lc_color"].data[1].color), (1, 0.625, 0.5, 1))
            self.assertEqual([slot.material["lc_material"] for slot in left.material_slots], ["coral"])
            self.assertEqual({node.type for node in data.materials[0].node_tree.nodes}, {"BSDF_PRINCIPLED", "OUTPUT_MATERIAL"})
            self.assertEqual(report["materials"][1]["textures"], [
                {"role": "baseColor", "ref": "study/pigment", "encoding": "srgb", "status": "unbound"},
                {"role": "roughness", "ref": "study/surface", "encoding": "linear", "status": "unbound"},
            ])
            self.assertEqual(report["meshes"][0]["datablocks"][0]["shapeKey"]["status"], "not-applicable")
            self.assertIsNone(data.shape_keys.animation_data)
            flare = data.shape_keys.key_blocks["flare"]
            self.assertEqual(tuple(flare.data[1].co), (-0.078125, 0, 0.0625))
            self.assertEqual(flare.value, 0)
            flare.value = 0.75
            self.assertEqual(right.data.shape_keys.key_blocks["flare"].value, 0)
            with self.assertRaisesRegex(MasterSceneError, "unexpected flare settings"):
                verify_scene(fixture())

    def test_instance_rotation_and_pose_replace_local_frame(self):
        # Change only the instance records of the accepted test input. A pose
        # replaces its organ-local frame before the independently rotated root.
        raw = json.loads((FIXTURE / "fan-v2.json").read_text(encoding="utf-8"))
        raw["instances"][0]["frame"]["rotationXYZW"] = [0, 0, 0.5 ** 0.5, 0.5 ** 0.5]
        raw["instances"][0]["poses"][0]["frame"]["translation"] = [0, 0.125, 0]
        decoded = decode_scene(json.dumps(raw), (FIXTURE / "fan-v2.bin").read_bytes())
        build_scene(decoded)
        left = object_for("left", kind="organ", organ="fan")
        right = object_for("right", kind="organ", organ="fan")
        self.assertEqual(tuple(left.location), (0, 0, 0.125))
        self.assertEqual(tuple(right.location), (0, 0, 0.25))
        for lane, expected in zip(left.matrix_world.translation, (-0.375, 0, 0), strict=True):
            self.assertAlmostEqual(lane, expected, places=6)
        self.assertEqual(tuple(right.matrix_world.translation), (0.25, 0, 0.25))

    def test_reopened_tampered_master_is_refused(self):
        build_scene(fixture())
        left = object_for("left", kind="organ", organ="fan")
        left.parent = object_for("right", kind="organ", organ="stem")
        with TemporaryDirectory() as directory:
            reopen(directory)
            with self.assertRaisesRegex(MasterSceneError, "organ 'fan'.*parent"):
                verify_scene(fixture())

    def test_tampered_tangent_sign_is_refused(self):
        decoded = fixture()
        build_scene(decoded)
        blade = object_for("left", kind="mesh", mesh="blade").data
        blade.attributes["lc_tangent_sign"].data[0].value = 1
        with self.assertRaisesRegex(MasterSceneError, "lc_tangent_sign.*ordered values mismatch"):
            verify_scene(decoded)

    def test_tampered_shader_roughness_is_refused(self):
        decoded = fixture()
        build_scene(decoded)
        blade = object_for("left", kind="mesh", mesh="blade").data
        shader = next(node for node in blade.materials[0].node_tree.nodes if node.type == "BSDF_PRINCIPLED")
        shader.inputs["Roughness"].default_value = 0.8
        with self.assertRaisesRegex(MasterSceneError, "material 'coral'.*shader values mismatch"):
            verify_scene(decoded)

    def test_tampered_flare_endpoint_is_refused(self):
        decoded = fixture()
        build_scene(decoded)
        blade = object_for("left", kind="mesh", mesh="blade").data
        blade.shape_keys.key_blocks["flare"].data[1].co.x -= 0.01
        with self.assertRaisesRegex(MasterSceneError, "mesh 'blade'/flare.*ordered values mismatch"):
            verify_scene(decoded)

    def test_refuses_unsupported_source_version_or_key_without_editing_scene(self):
        with self.assertRaisesRegex(MasterSceneError, "unsupported CORE-002 version 1; expected 2"):
            build_scene(fixture(1))
        raw = json.loads((FIXTURE / "fan-v2.json").read_text(encoding="utf-8"))
        raw["snapshot"]["meshes"][1]["motion"]["target"] = "sway"
        unsupported = decode_scene(json.dumps(raw), (FIXTURE / "fan-v2.bin").read_bytes())
        with self.assertRaisesRegex(MasterSceneError, "unsupported editable shape-key target 'sway'"):
            build_scene(unsupported)
        self.assertFalse(bpy.context.scene.objects)


if __name__ == "__main__":
    run = unittest.main(argv=[__file__], exit=False)
    if not run.result.wasSuccessful():
        raise RuntimeError("editable master tests failed")
