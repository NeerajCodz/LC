"""Exercise the actual Core input path; substitute only the Blender process."""

from contextlib import redirect_stdout
from hashlib import sha256
from io import StringIO
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[2]
FIXTURES = REPO / "tests" / "evidence" / "tickets" / "CORE-002" / "fixtures"
sys.path.insert(0, str(REPO / "pipelines" / "blender" / "scripts"))
import run_master


class MasterJobTest(unittest.TestCase):
    def setUp(self):
        work = Path(self.enterContext(TemporaryDirectory())).resolve()
        self.root = work / "approved"
        self.root.mkdir()
        self.descriptor = self.root / "fan-v2.json"
        self.payload = self.root / "fan-v2.bin"
        self.descriptor.write_bytes((FIXTURES / self.descriptor.name).read_bytes())
        self.payload.write_bytes((FIXTURES / self.payload.name).read_bytes())
        self.output = work / "candidate.blend"
        self.blender = work / ("blender.exe" if os.name == "nt" else "blender")
        self.blender.write_bytes(b"process boundary is patched")
        self.blender.chmod(0o700)

    def invoke(self, launch=None, **changes):
        params = {
            "blender": self.blender,
            "input-root": self.root,
            "descriptor": self.descriptor.name,
            "payload": self.payload.name,
            "output": self.output,
        }
        params.update(changes)
        for field, path in (("descriptor-sha256", self.descriptor), ("payload-sha256", self.payload)):
            if field not in params:
                params[field] = sha256(path.read_bytes()).hexdigest() if path.is_file() else "0" * 64
        args = [argument for key, value in params.items() for argument in (f"--{key}", str(value))]
        stdout = StringIO()
        with redirect_stdout(stdout), patch.object(run_master.subprocess, "run", side_effect=launch or self.unexpected_launch):
            code = run_master.main(args)
        return code, json.loads(stdout.getvalue())

    def unexpected_launch(self, *_args, **_kwargs):
        self.fail("Blender must not be started for an invalid or conflicting request")

    def assert_failure(self, result, stage, code, path=None):
        exit_code, receipt = result
        self.assertNotEqual(exit_code, 0)
        self.assertEqual(receipt["status"], "failed")
        self.assertEqual(receipt["stage"], stage)
        self.assertEqual(receipt["error"]["code"], code)
        if path is not None:
            self.assertEqual(receipt["error"]["path"], path)
        self.assertNotIn("artifact", receipt)
        return receipt

    def test_strict_json_rejects_duplicate_keys(self):
        original = self.descriptor.read_bytes()
        self.descriptor.write_bytes(original.replace(b'"schemaVersion": 2,', b'"schemaVersion": 2, "schemaVersion": 2,', 1))
        self.assert_failure(self.invoke(), "decode", "json", "$")

    def test_unknown_schema_uses_core_diagnostic(self):
        document = json.loads(self.descriptor.read_bytes())
        document["schemaVersion"] = 275
        self.descriptor.write_text(json.dumps(document), encoding="utf-8")
        self.assert_failure(self.invoke(), "decode", "version", "$.schemaVersion")

    def test_mismatched_count_uses_core_view_path(self):
        document = json.loads(self.descriptor.read_bytes())
        document["snapshot"]["meshes"][0]["views"]["indices"]["count"] += 1
        self.descriptor.write_text(json.dumps(document), encoding="utf-8")
        self.assert_failure(self.invoke(), "decode", "layout", "$.snapshot.meshes[0].views.indices.count")

    def test_corrupt_and_short_payload_use_core_buffer_diagnostics(self):
        original = self.payload.read_bytes()
        cases = (
            (bytes([original[0] ^ 1]) + original[1:], "checksum", "$.snapshot.buffer.sha256"),
            (original[:-1], "length", "$.snapshot.buffer.byteLength"),
        )
        for replacement, code, path in cases:
            with self.subTest(code=code):
                self.payload.write_bytes(replacement)
                self.assert_failure(self.invoke(), "decode", code, path)

    def test_missing_payload_and_directory_are_distinct(self):
        self.payload.unlink()
        self.assert_failure(self.invoke(), "inputs", "input-missing", "payload")
        self.payload.mkdir()
        self.assert_failure(self.invoke(), "inputs", "not-regular", "payload")

    def test_input_bytes_are_bounded_before_parsing(self):
        with self.descriptor.open("wb") as stream:
            stream.truncate(run_master.DESCRIPTOR_LIMIT + 1)
        self.assert_failure(self.invoke(**{"descriptor-sha256": "0" * 64}), "inputs", "byte-limit", "descriptor")

    def test_pin_covers_exact_bytes_not_just_equivalent_json(self):
        original = self.descriptor.read_bytes()
        self.descriptor.write_bytes(original + b"\n")
        self.assert_failure(
            self.invoke(**{"descriptor-sha256": sha256(original).hexdigest()}), "inputs", "pin-mismatch", "descriptor",
        )
        self.assert_failure(self.invoke(**{"payload-sha256": "0" * 64}), "inputs", "pin-mismatch", "payload")

    def test_rejects_nonrelative_or_nonexact_input_paths(self):
        for filename in (
            str(self.descriptor), "../fan-v2.json", "..\\fan-v2.json", "./fan-v2.json",
            "C:fan-v2.json", "fan-v2.json:stream", "fan-v2.blend", "fan-v2.json/", "NUL.json",
        ):
            with self.subTest(filename=filename):
                self.assert_failure(self.invoke(descriptor=filename), "inputs", "path", "descriptor")
        self.assert_failure(self.invoke(**{"input-root": "approved"}), "inputs", "path", "input-root")

    def test_resolved_input_cannot_leave_root_through_directory_link(self):
        external = self.root.parent / "outside"
        external.mkdir()
        (external / self.descriptor.name).write_bytes(self.descriptor.read_bytes())
        try:
            (self.root / "alias").symlink_to(external, target_is_directory=True)
        except (NotImplementedError, OSError) as error:
            self.skipTest(f"Directory symlinks unavailable: {error}")
        self.assert_failure(self.invoke(descriptor=f"alias/{self.descriptor.name}"), "inputs", "path", "descriptor")

    @unittest.skipUnless(os.name == "nt", "Windows junctions only")
    def test_resolved_input_cannot_leave_root_through_junction(self):
        from _winapi import CreateJunction

        external = self.root.parent / "outside"
        external.mkdir()
        (external / self.payload.name).write_bytes(self.payload.read_bytes())
        CreateJunction(str(external), str(self.root / "alias"))
        self.assert_failure(self.invoke(payload=f"alias/{self.payload.name}"), "inputs", "path", "payload")

    def test_existing_output_is_not_replaced(self):
        self.output.write_bytes(b"previous master")
        receipt = self.assert_failure(self.invoke(), "output", "output-exists", "output")
        self.assertEqual(self.output.read_bytes(), b"previous master")
        self.assertEqual(receipt["core"]["definitionId"], "study/fan")
        self.assertEqual(receipt["core"]["vertexCount"], 9)
        self.assertEqual(receipt["core"]["indexCount"], 15)

    def fake_blender(self, build=None, verify=None, version="Blender 4.5.18 LTS\n\tbuild hash: 4b433dc91dcc\n"):
        def launch(command, **kwargs):
            cwd = kwargs["cwd"]
            self.assertFalse(kwargs["shell"])
            self.assertEqual(command[0], str(self.blender.resolve()))
            self.assertEqual(cwd.parent, self.output.parent)
            self.assertNotEqual(cwd, self.root)
            if command[1:] == ["--version"]:
                kwargs["stdout"].write(version.encode("ascii"))
                return subprocess.CompletedProcess(command, 0)
            self.assertEqual(command[1:8], [
                "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "23",
                "--python", str(run_master.BUILD_SCRIPT),
            ])
            self.assertEqual(command[8], "--")
            self.assertEqual((cwd / "descriptor.json").read_bytes(), self.descriptor.read_bytes())
            self.assertEqual((cwd / "payload.bin").read_bytes(), self.payload.read_bytes())
            callback = {"build": build, "verify": verify}[command[9]]
            self.assertIsNotNone(callback, f"Unexpected worker phase {command[9]}")
            return subprocess.CompletedProcess(command, callback(cwd))

        return launch

    def test_pinned_lts_banner_and_build_reach_scene_worker(self):
        receipt = self.assert_failure(
            self.invoke(self.fake_blender(build=lambda _cwd: 23)), "build", "worker-exit",
        )
        self.assertEqual(receipt["blender"], {"version": "4.5.18", "buildHash": "4b433dc91dcc"})
        self.assertFalse(self.output.exists())

    def test_wrong_release_or_build_does_not_launch_scene_worker(self):
        for banner, build_hash in (
            ("Blender 4.5.17 LTS", "4b433dc91dcc"),
            ("Blender 4.5.18 LTS", "000000000000"),
            ("Blender 4.5.18 LTS extra", "4b433dc91dcc"),
        ):
            with self.subTest(banner=banner, build_hash=build_hash):
                self.assert_failure(
                    self.invoke(self.fake_blender(version=f"{banner}\n\tbuild hash: {build_hash}\n")),
                    "toolchain", "toolchain", "blender",
                )
                self.assertFalse(self.output.exists())

    def test_worker_timeout_leaves_no_output(self):
        def timeout(_cwd):
            raise subprocess.TimeoutExpired("blender", 60)

        self.assert_failure(self.invoke(self.fake_blender(build=timeout)), "build", "timeout")
        self.assertFalse(self.output.exists())

    def test_worker_exit_cannot_be_reported_as_success(self):
        def exit_after_writing(cwd):
            self.stub_build(cwd)
            return 23

        self.assert_failure(self.invoke(self.fake_blender(build=exit_after_writing)), "build", "worker-exit")
        self.assertFalse(self.output.exists())

    def test_worker_zero_exit_without_success_report_leaves_no_output(self):
        for contents in (None, b"", b"{}", b'{"status":"succeeded","scene":{}}', b'{"status":"failed"}'):
            with self.subTest(contents=contents):
                def incomplete(cwd):
                    if contents is not None:
                        (cwd / "build.json").write_bytes(contents)
                    return 0

                self.assert_failure(self.invoke(self.fake_blender(build=incomplete)), "build", "worker-report")
                self.assertFalse(self.output.exists())

    def stub_build(self, cwd):
        (cwd / "master.blend").write_bytes(b"BLENDER stub bytes; only the process is substituted")
        self.stub_report(cwd, "build")
        return 0

    @staticmethod
    def stub_report(cwd, phase, **overrides):
        scene = {
            "schemaVersion": 2, "definitionId": "study/fan",
            "counts": {"instances": 2}, "bounds": {"min": [-1, 0, 0], "max": [1, 1, 1]},
            "instances": [], "meshes": [], "materials": [], "dispositions": {},
        }
        scene.update(overrides)
        (cwd / f"{phase}.json").write_text(json.dumps({"status": "succeeded", "scene": scene}), encoding="utf-8")

    def test_reopen_failure_leaves_no_output_and_keeps_diagnostic(self):
        def failed_reopen(cwd):
            (cwd / "verify.json").write_text(json.dumps({
                "status": "failed", "error": {"code": "scene-worker", "message": "missing editable mesh"},
            }), encoding="utf-8")
            return 23

        receipt = self.assert_failure(self.invoke(self.fake_blender(self.stub_build, failed_reopen)), "reopen", "scene-worker")
        self.assertEqual(receipt["error"]["message"], "missing editable mesh")
        self.assertFalse(self.output.exists())

    def test_reopened_scene_must_match_build_observation(self):
        def changed(cwd):
            self.stub_report(cwd, "verify", bounds={"min": [-2, 0, 0], "max": [1, 1, 1]})
            return 0

        self.assert_failure(self.invoke(self.fake_blender(self.stub_build, changed)), "reopen", "reopen-mismatch")
        self.assertFalse(self.output.exists())

    def test_changed_staged_artifact_is_not_promoted(self):
        def changed(cwd):
            self.stub_report(cwd, "verify")
            with (cwd / "master.blend").open("ab") as stream:
                stream.write(b"not the bytes verified")
            return 0

        self.assert_failure(self.invoke(self.fake_blender(self.stub_build, changed)), "reopen", "reopen-mismatch")
        self.assertFalse(self.output.exists())

    def test_output_created_during_verification_is_not_replaced(self):
        def early_output(cwd):
            self.stub_report(cwd, "verify")
            self.output.write_bytes(b"another job won")
            return 0

        self.assert_failure(self.invoke(self.fake_blender(self.stub_build, early_output)), "promote", "output-exists", "output")
        self.assertEqual(self.output.read_bytes(), b"another job won")


if __name__ == "__main__":
    unittest.main()
