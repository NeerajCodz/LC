"""Opt-in native integration: set BLENDER_PATH to the pinned Blender executable."""

from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
import zlib


TEST_SCRIPT = Path(__file__).resolve()
REPO = TEST_SCRIPT.parents[2]
FIXTURES = "tests/evidence/tickets/CORE-002/fixtures"
RUNNER = REPO / "pipelines" / "blender" / "scripts" / "run_master.py"
BLENDER_VERSION = "4.5.18"
BLENDER_BUILD = "4b433dc91dcc"
CORE_INPUTS = {
    "descriptor": ("fan-v2.json", "6939afb238e0e7fd26626e0bad899b469e2b9ec8b736932b2b51f150890145a1"),
    "payload": ("fan-v2.bin", "95bc7291b7e63438ab1f2908603256f75f64346a2854e9a39d2448037e8b3b22"),
}
MANIFEST = "textures.json"
MAPS = {
    "baseColor": ("study/pigment", "maps/pigment.png", "Base Color", "sRGB"),
    "roughness": ("study/surface", "maps/surface.png", "Roughness", "Non-Color"),
}
OCIO_OVERRIDE = "oCiO" if os.name == "nt" else "OCIO"
OCIO_INACTIVE = "oCiO_iNaCtIvE_cOlOrSpAcEs" if os.name == "nt" else "OCIO_INACTIVE_COLORSPACES"
OCIO_PROBE_CONFIG = """\
ocio_profile_version: 2
roles:
  default: LC Probe Linear
  scene_linear: LC Probe Linear
  data: LC Probe Data
displays:
  LC Probe Display:
    - !<View> {name: LC Probe View, colorspace: LC Probe Linear}
looks:
  - !<Look>
    name: LC Probe Look
    process_space: LC Probe Linear
    transform: !<MatrixTransform> {offset: [0.01, 0.0, 0.0, 0.0]}
colorspaces:
  - !<ColorSpace> {name: LC Probe Linear, bitdepth: 32f, isdata: false}
  - !<ColorSpace> {name: LC Probe Data, bitdepth: 32f, isdata: true}
"""


def png(top, bottom):
    """Make an original 2x2 RGB PNG; stored scanlines keep edits the same size."""
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 2, 2, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"\0" + bytes(top) + b"\0" + bytes(bottom), level=0))
            + chunk(b"IEND", b""))


def digest(data):
    return sha256(data).hexdigest()


def is_ocio_setting(name):
    return name.upper() == "OCIO" or name.upper().startswith("OCIO_")


def inspect_ocio_override():
    """Prove an ordinary headless Blender process really loads the local override."""
    import bpy

    check = unittest.TestCase()
    check.assertFalse(bpy.app.online_access)
    check.assertTrue(bpy.app.online_access_override)
    image = bpy.data.images.new("LC OCIO Probe", width=1, height=1)
    image.colorspace_settings.name = "LC Probe Linear"
    check.assertEqual(image.colorspace_settings.name, "LC Probe Linear")
    for _, _, _, space in MAPS.values():
        with check.assertRaises(TypeError):
            image.colorspace_settings.name = space


def inspect_native(encoded_maps, *artifacts):
    """Independently inspect moved .blend files with no source tree or PNG files."""
    import bpy

    check = unittest.TestCase()
    check.assertTrue(bpy.app.background)
    check.assertEqual(".".join(map(str, bpy.app.version)), BLENDER_VERSION)
    check.assertEqual(bpy.app.build_hash.decode("ascii"), BLENDER_BUILD)
    check.assertFalse(bpy.app.online_access)
    check.assertTrue(bpy.app.online_access_override)
    check.assertFalse(any(is_ocio_setting(name) for name in os.environ))
    expected = {role: bytes.fromhex(value) for role, value in json.loads(encoded_maps).items()}

    def incoming(socket):
        link, = socket.links
        return link.from_node, link.from_socket.name

    for artifact in artifacts:
        with check.subTest(artifact=artifact):
            check.assertEqual(bpy.ops.wm.open_mainfile(filepath=artifact, load_ui=False, use_scripts=False), {"FINISHED"})
            materials = {mat["lc_material"]: mat for mat in bpy.data.materials if "lc_material" in mat}
            check.assertEqual(set(materials), {"coral", "green"})
            check.assertCountEqual((node.type for node in materials["green"].node_tree.nodes),
                                   ["BSDF_PRINCIPLED", "OUTPUT_MATERIAL"])
            for mesh_id, material_id in (("blade", "coral"), ("stalk", "green")):
                objects = {obj["lc_instance"]: obj for obj in bpy.context.scene.objects if obj.get("lc_mesh") == mesh_id}
                check.assertEqual(set(objects), {"left", "right"})
                for obj in objects.values():
                    check.assertEqual(list(obj.data.materials), [materials[material_id]])
                    check.assertEqual(list(obj.data.uv_layers.keys()), ["UVMap"])

            nodes = materials["coral"].node_tree.nodes
            check.assertCountEqual((node.type for node in nodes),
                                   ["BSDF_PRINCIPLED", "OUTPUT_MATERIAL", "UVMAP", "TEX_IMAGE", "TEX_IMAGE"])
            shader = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
            uv = next(node for node in nodes if node.type == "UVMAP")
            output = next(node for node in nodes if node.type == "OUTPUT_MATERIAL")
            check.assertEqual(uv.uv_map, "UVMap")
            check.assertEqual(incoming(output.inputs["Surface"]), (shader, "BSDF"))
            check.assertFalse(shader.inputs["Alpha"].is_linked)

            images = []
            for role, (ref, _, socket, space) in MAPS.items():
                image_node, channel = incoming(shader.inputs[socket])
                check.assertEqual((image_node.type, channel), ("TEX_IMAGE", "Color"))
                check.assertEqual(incoming(image_node.inputs["Vector"]), (uv, "UV"))
                check.assertEqual((image_node["lc_texture_ref"], image_node["lc_texture_role"]), (ref, role))
                image = image_node.image
                images.append(image)
                check.assertEqual((image["lc_texture_ref"], image["lc_texture_role"]), (ref, role))
                check.assertEqual((image.source, image.colorspace_settings.name), ("FILE", space))
                packed, = image.packed_files
                check.assertEqual((image.filepath, packed.filepath), ("", ""))
                check.assertEqual(bytes(packed.packed_file.data), expected[role])
                check.assertEqual(tuple(image.size), (2, 2))
                check.assertGreater(len(image.pixels), 0)
            check.assertCountEqual(bpy.data.images, images)


@unittest.skipUnless(os.environ.get("BLENDER_PATH"), "set BLENDER_PATH for pinned native Blender integration")
class PackedMasterTest(unittest.TestCase):
    def setUp(self):
        self.blender = Path(os.environ["BLENDER_PATH"]).resolve(strict=True)
        self.work = Path(self.enterContext(TemporaryDirectory())).resolve()
        self.outputs = self.work / "published"
        self.outputs.mkdir()
        self.output = self.outputs / "fan.blend"
        self.maps = {
            "baseColor": png((229, 41, 137, 27, 201, 53), (11, 87, 216, 243, 163, 37)),
            "roughness": png((29, 29, 29, 73, 73, 73), (169, 169, 169, 231, 231, 231)),
        }

    def stage_source(self):
        root = self.work / "approved originals"
        (root / "maps").mkdir(parents=True)
        for name, pin in CORE_INPUTS.values():
            # Read the frozen Git blobs without checkout line-ending conversion.
            data = subprocess.check_output(["git", "show", f"HEAD:{FIXTURES}/{name}"], cwd=REPO, timeout=10)
            self.assertEqual(digest(data), pin, name)
            (root / name).write_bytes(data)
        for role, (_, name, _, _) in MAPS.items():
            (root / name).write_bytes(self.maps[role])
        return root

    def bindings(self):
        return [dict(ref=ref, role=role, file=name, bytes=len(self.maps[role]), sha256=digest(self.maps[role]))
                for role, (ref, name, _, _) in MAPS.items()]

    def write_manifest(self, root, bindings):
        data = json.dumps({"schema": "lc.blender.texture-manifest.v1", "textures": bindings}).encode("utf-8")
        (root / MANIFEST).write_bytes(data)
        return digest(data)

    def run_job(self, root, pin, *, manifest=MANIFEST, ocio=None):
        params = {
            "blender": self.blender, "input-root": root, "output": self.output,
            "texture-manifest": manifest, "texture-manifest-sha256": pin,
        }
        for field, (name, digest_hex) in CORE_INPUTS.items():
            params[field] = name
            params[f"{field}-sha256"] = digest_hex
        args = [part for field, value in params.items() for part in (f"--{field}", str(value))]
        env = None
        if ocio is not None:
            env = {name: value for name, value in os.environ.items() if not is_ocio_setting(name)}
            env.update({OCIO_OVERRIDE: str(ocio), OCIO_INACTIVE: "sRGB,Non-Color"})
        result = subprocess.run(
            [sys.executable, "-IB", str(RUNNER), "--observe-resources", *args], cwd=self.work, env=env,
            capture_output=True, encoding="utf-8", errors="replace", timeout=150,
        )
        try:
            receipt = json.loads(result.stdout)
        except ValueError:
            self.fail(f"Runner did not emit a JSON receipt ({result.returncode}): {result.stdout}\n{result.stderr}")
        return result.returncode, receipt

    def assert_built(self, result, root, pin):
        code, receipt = result
        self.assertEqual(code, 0, receipt)
        self.assertEqual((receipt["status"], receipt["stage"]), ("succeeded", "complete"), receipt)
        self.assertEqual(receipt["blender"], {"version": BLENDER_VERSION, "buildHash": BLENDER_BUILD})
        self.assertEqual([(worker["phase"], worker["exitCode"]) for worker in receipt["workerResources"]],
                         [("version", 0), ("build", 0), ("reopen", 0)])
        self.assertEqual(receipt["inputs"]["textureManifest"],
                         {"file": MANIFEST, "bytes": (root / MANIFEST).stat().st_size, "sha256": pin})
        expected = [{key: value for key, value in binding.items() if key != "file"} | {"width": 2, "height": 2}
                    for binding in self.bindings()]
        self.assertCountEqual(receipt["inputs"]["textures"], expected)
        self.assertEqual(receipt["scene"]["dispositions"]["textureResolution"]["status"], "packed")
        coral, = (material for material in receipt["scene"]["materials"] if material["id"] == "coral")
        self.assertEqual(coral["textureBinding"], "packed-native")
        encodings = {"baseColor": "srgb", "roughness": "linear"}
        self.assertCountEqual(coral["textures"], [
            entry | {"status": "packed", "encoding": encodings[entry["role"]], "colorSpace": MAPS[entry["role"]][3],
                     "uvMap": "UVMap", "socket": MAPS[entry["role"]][2]}
            for entry in expected
        ])
        data = self.output.read_bytes()
        self.assertEqual(receipt["artifact"], {"file": self.output.name, "bytes": len(data), "sha256": digest(data)})
        self.assertEqual(list(self.outputs.iterdir()), [self.output])
        return receipt

    def assert_refused(self, result, error_code, *, existing=False):
        code, receipt = result
        self.assertNotEqual(code, 0, receipt)
        self.assertEqual(receipt["status"], "failed", receipt)
        self.assertEqual(receipt["error"]["code"], error_code, receipt)
        self.assertEqual(receipt["workerResources"], [], receipt)
        self.assertNotIn("artifact", receipt)
        self.assertNotIn("buildIdentity", receipt)
        self.assertEqual(list(self.outputs.iterdir()), [self.output] if existing else [])

    def run_native(self, work, *args, ocio=None):
        env = {
            name: value for name, value in os.environ.items()
            if not is_ocio_setting(name) and not name.upper().startswith(("BLENDER_", "PYTHON"))
        }
        env.update(BLENDER_USER_RESOURCES=str(work / "user"), TEMP=str(work), TMP=str(work), TMPDIR=str(work))
        if ocio is not None:
            env[OCIO_OVERRIDE] = str(ocio)
        result = subprocess.run(
            [str(self.blender), "--background", "--factory-startup", "--disable-autoexec", "--offline-mode",
             "--python-exit-code", "41", "--python", str(TEST_SCRIPT), "--", *args],
            cwd=work, env=env, capture_output=True, encoding="utf-8", errors="replace", timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_rebuilds_from_moved_sources_and_reopens_offline_with_exact_native_maps(self):
        root = self.stage_source()
        pin = self.write_manifest(root, self.bindings())
        ocio = self.work / "local probe.ocio"
        ocio.write_text(OCIO_PROBE_CONFIG, encoding="ascii")
        self.run_native(self.work, "--inspect-ocio-override", ocio=ocio)
        first = self.assert_built(self.run_job(root, pin, ocio=ocio), root, pin)
        self.assert_refused(self.run_job(root, pin), "output-exists", existing=True)
        self.assertEqual(digest(self.output.read_bytes()), first["artifact"]["sha256"])

        offline = self.work / "offline inspection"
        offline.mkdir()
        relocated = self.output.rename(offline / "relocated.blend")
        relocated_root = root.rename(self.work / "relocated approved originals")
        self.assertFalse(root.exists())
        rebuilt = self.assert_built(self.run_job(relocated_root, pin, ocio=ocio), relocated_root, pin)
        self.assertEqual(rebuilt["buildIdentity"]["key"], first["buildIdentity"]["key"])
        self.assertEqual(rebuilt["scene"], first["scene"])
        rebuilt_path = self.output.rename(offline / "rebuilt.blend")
        shutil.rmtree(relocated_root)
        self.assertFalse(relocated_root.exists())
        self.assertCountEqual(offline.iterdir(), [relocated, rebuilt_path])

        self.run_native(
            offline, "--inspect-packed", json.dumps({role: data.hex() for role, data in self.maps.items()}),
            str(relocated), str(rebuilt_path),
        )

    def test_refuses_changed_wrong_extra_missing_and_traversal_inputs_before_native_work(self):
        root = self.stage_source()
        base, rough = self.bindings()
        pin = self.write_manifest(root, [base, rough])
        with self.subTest(input="wrong manifest pin"):
            self.assert_refused(self.run_job(root, "0" * 64), "pin-mismatch")
        with self.subTest(input="changed map bytes"):
            path = root / base["file"]
            path.write_bytes(png((228, 41, 137, 27, 201, 53), (11, 87, 216, 243, 163, 37)))
            self.assert_refused(self.run_job(root, pin), "pin-mismatch")
        with self.subTest(input="absent map file"):
            path.unlink()
            self.assert_refused(self.run_job(root, pin), "input-missing")
        path.write_bytes(self.maps["baseColor"])
        with self.subTest(input="manifest traversal"):
            (self.work / MANIFEST).write_bytes((root / MANIFEST).read_bytes())
            self.assert_refused(self.run_job(root, pin, manifest=f"../{MANIFEST}"), "path")

        (self.work / "outside.png").write_bytes(self.maps["baseColor"])
        (root / "maps" / "extra.png").write_bytes(self.maps["baseColor"])
        for name, rows, error in (
            ("wrong role", [base | {"role": "roughness"}, rough | {"role": "baseColor"}], "texture-role"),
            ("extra binding", [base, rough, base | {"ref": "study/unused", "file": "maps/extra.png"}], "texture-extra"),
            ("missing binding", [base], "texture-missing"),
            ("map traversal", [base | {"file": "../outside.png"}, rough], "path"),
        ):
            with self.subTest(input=name):
                self.assert_refused(self.run_job(root, self.write_manifest(root, rows)), error)


if __name__ == "__main__":
    if "--inspect-packed" in sys.argv:
        inspect_native(*sys.argv[sys.argv.index("--inspect-packed") + 1:])
    elif "--inspect-ocio-override" in sys.argv:
        inspect_ocio_override()
    else:
        unittest.main()
