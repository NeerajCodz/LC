"""Exercise the actual Core input path; substitute only the Blender process."""

from contextlib import nullcontext, redirect_stdout
from hashlib import sha256
from importlib.util import module_from_spec, spec_from_file_location
from io import StringIO
import json
import os
from pathlib import Path
from platform import machine
import subprocess
import sys
from tempfile import TemporaryDirectory
from textwrap import dedent
from types import SimpleNamespace
import unittest
from unittest.mock import patch

TEST_DIR = Path(__file__).resolve().parent
if __package__:
    from .test_master_worker_telemetry import independent_windows_peak_available
else:
    sys.path.insert(0, str(TEST_DIR))
    from test_master_worker_telemetry import independent_windows_peak_available

REPO = TEST_DIR.parents[1]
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
        self.cache_root = work / "private-cache"
        self.blender = work / ("blender.exe" if os.name == "nt" else "blender")
        self.blender_bytes = b"process boundary is patched"
        self.blender.write_bytes(self.blender_bytes)
        self.blender.chmod(0o700)

    def _argv(self, **changes):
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
        return [argument for key, value in params.items() for argument in (f"--{key}", str(value))]

    def invoke(self, launch=None, *, popen=None, runner=run_master, observe=False, **changes):
        args = self._argv(**changes)
        if observe:
            args.append("--observe-resources")
        stdout = StringIO()
        launch = launch or self.unexpected_launch

        def stub_worker(command, work, env, timeout, *_args, **_kwargs):
            return launch(command, cwd=work, env=env, timeout=timeout).returncode, b"", False

        # Substitute only the runner's process launches. The observer must
        # still see the real subprocess.Popen type and the owning child.
        processes = SimpleNamespace(
            run=launch, Popen=popen or self.unexpected_launch, DEVNULL=subprocess.DEVNULL,
            PIPE=subprocess.PIPE, STDOUT=subprocess.STDOUT, TimeoutExpired=subprocess.TimeoutExpired,
        )
        worker = nullcontext() if popen is not None else patch.object(runner, "_launch_worker", side_effect=stub_worker)
        with redirect_stdout(stdout), patch.object(runner, "subprocess", processes), worker:
            code = runner.main(args)
        return code, json.loads(stdout.getvalue())

    def assert_worker_resources(self, receipt, *completed):
        resources = receipt["workerResources"]
        self.assertEqual([(sample["phase"], sample["exitCode"]) for sample in resources], list(completed))
        if not resources:
            return

        expect_measured = independent_windows_peak_available()
        can_measure = sys.platform == "win32" and sys.implementation.name == "cpython"
        for sample in resources:
            duration = sample["wallDurationNs"]
            self.assertIs(type(duration), int)
            self.assertGreater(duration, 0)
            if expect_measured or (can_measure and sample["status"] == "measured"):
                self.assertEqual(sample["status"], "measured")
                self.assertEqual(sample["basis"], "windows-process-peak-working-set")
                peak = sample["peakWorkingSetBytes"]
                self.assertIs(type(peak), int)
                self.assertGreater(peak, 0)
            else:
                self.assertEqual(sample["status"], "not-measured")
                self.assertEqual(
                    sample["basis"], "native-counter-unavailable" if sys.platform == "win32" else "unsupported-platform",
                )
                self.assertNotIn("peakWorkingSetBytes", sample)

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
        self.assertNotIn("buildIdentity", receipt)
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

    def test_opt_in_resources_are_empty_when_pinned_inputs_are_refused(self):
        flags = {"descriptor-sha256": "0" * 64, "cache-root": self.cache_root}
        before = set(self.root.parent.iterdir())
        receipt = self.assert_failure(
            self.invoke(popen=self.unexpected_launch, observe=True, **flags), "inputs", "pin-mismatch", "descriptor",
        )
        self.assert_worker_resources(receipt)
        self.assertEqual(set(self.root.parent.iterdir()), before)
        self.assertFalse(self.cache_root.exists())
        self.assertFalse(self.output.exists())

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

    def fake_blender(
        self, build=None, verify=None, version="Blender 4.5.18 LTS\n\tbuild hash: 4b433dc91dcc\n", *, phases=None,
    ):
        def launch(command, **kwargs):
            cwd = kwargs["cwd"]
            self.assertEqual(command[0], str(self.blender.resolve()))
            self.assertEqual(Path(command[0]).read_bytes(), self.blender_bytes)
            self.assertEqual(cwd.parent, self.output.parent)
            self.assertNotEqual(cwd, self.root)
            if command[1:] == ["--version"]:
                self.assertFalse(kwargs["shell"])
                if phases is not None:
                    phases.append("version")
                kwargs["stdout"].write(version.encode("ascii"))
                return subprocess.CompletedProcess(command, 0)
            script = cwd / "adapter" / "pipelines" / "blender" / "scripts" / "build_master.py"
            self.assertEqual(command[1:8], [
                "--background", "--factory-startup", "--disable-autoexec", "--python-exit-code", "23",
                "--python", str(script),
            ])
            self.assertEqual(script.read_bytes(), run_master.BUILD_SCRIPT.read_bytes())
            self.assertEqual(command[8], "--")
            self.assertEqual((cwd / "descriptor.json").read_bytes(), self.descriptor.read_bytes())
            self.assertEqual((cwd / "payload.bin").read_bytes(), self.payload.read_bytes())
            phase = command[9]
            if phases is not None:
                phases.append(phase)
            callback = {"build": build, "verify": verify}[phase]
            self.assertIsNotNone(callback, f"Unexpected worker phase {phase}")
            return subprocess.CompletedProcess(command, callback(cwd))

        return launch

    def python_worker(self, outcome, *, children=None):
        source = dedent(r"""
            import json
            from pathlib import Path
            import sys
            from threading import Event

            phase, script, outcome, report = sys.argv[1:]
            if outcome == "timeout":
                Event().wait()

            sys.stdout.buffer.write(b"fixture stdout\n")
            sys.stderr.buffer.write(b"fixture stderr: \xff\n")
            if outcome == "startup-failure":
                raise SystemExit(41)
            if outcome == "verify-failure" and phase == "verify":
                sys.stdout.buffer.write(b"x" * (64 * 1024))
                sys.stderr.buffer.write(b"fixture stderr after cap\n" * (4 * 1024))
                Path("verify.json").write_text(json.dumps({
                    "status": "failed",
                    "error": {"code": "scene-worker", "message": "missing editable mesh", "path": "$.meshes"},
                }), encoding="utf-8")
                raise SystemExit(23)

            sys.path.insert(0, str(Path(script).parent))
            from run_master import decode_candidate

            decoded = decode_candidate(Path("descriptor.json").read_bytes(), Path("payload.bin").read_bytes())
            report = json.loads(report)
            for field in ("definitionId", "schemaVersion"):
                report["scene"][field] = decoded.summary[field]
            Path(f"{phase}.json").write_text(json.dumps(report), encoding="utf-8")
            if phase == "build":
                Path("master.blend").write_bytes(b"BLENDER subprocess fixture")
        """)

        def launch(command, **kwargs):
            args = [sys.executable, "-IBu", "-c"]
            if command[1:] == ["--version"]:
                args.append("print('Blender 4.5.18 LTS\\n\\tbuild hash: 4b433dc91dcc')")
            else:
                args.extend([source, command[9], command[7], outcome, json.dumps(self.scene_report())])
            process = subprocess.Popen(args, **kwargs)
            if children is not None:
                children.append(process)
            return process

        return launch

    def build_record(self):
        return {
            "schema": "lc.blender.master-build-record.v1",
            "inputs": {
                "descriptorSha256": sha256(self.descriptor.read_bytes()).hexdigest(),
                "payloadSha256": sha256(self.payload.read_bytes()).hexdigest(),
            },
            "sources": [{"id": "study/fan", "disposition": "consumed", "sha256": "1" * 64}],
            "corrections": [{"id": "study/shape", "disposition": "declared", "sha256": "2" * 64}],
            "artifacts": {
                "build": {"disposition": "absent"},
                "reference": {"disposition": "unavailable"},
                "bake": {"disposition": "absent"},
            },
        }

    def write_build_record(self, record):
        folder = self.root / "private-notes"
        folder.mkdir(exist_ok=True)
        data = json.dumps(record).encode("utf-8")
        (folder / "build.json").write_bytes(data)
        return data, {"build-record": "private-notes\\build.json",
                      "build-record-sha256": sha256(data).hexdigest()}

    def assert_complete_identity(self, result):
        code, receipt = result
        self.assertEqual(code, 0, receipt)
        self.assertEqual(receipt["status"], "succeeded")
        self.assertEqual(receipt["stage"], "complete")
        self.assertNotIn("workerDiagnostics", receipt)
        key_and_record = receipt["buildIdentity"]
        record = key_and_record["record"]
        canonical = json.dumps(record, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")
        self.assertEqual(key_and_record["key"], sha256(canonical).hexdigest())
        return key_and_record["key"], record, receipt

    def stub_verify(self, cwd):
        self.stub_report(cwd, "verify")
        return 0

    def test_success_binds_observed_toolchain_and_executed_sources(self):
        phases = []

        def build(cwd):
            phases.append("build")
            staged_core = cwd / "adapter" / "packages" / "core" / "python" / "lc_authored_scene.py"
            self.assertEqual(staged_core.read_bytes(), (REPO / staged_core.relative_to(cwd / "adapter")).read_bytes())
            return self.stub_build(cwd)

        def verify(cwd):
            phases.append("verify")
            return self.stub_verify(cwd)

        key, record, receipt = self.assert_complete_identity(self.invoke(self.fake_blender(build, verify)))
        self.assertEqual(phases, ["build", "verify"])
        self.assertEqual(record["authored"]["schema_version"], 2)
        for kind, path in (("descriptor", self.descriptor), ("payload", self.payload), ("executable", self.blender)):
            with self.subTest(kind=kind):
                field = record[kind] if kind == "executable" else record["authored"][kind]
                data = path.read_bytes()
                self.assertEqual(field, {"byte_length": len(data), "sha256": sha256(data).hexdigest()})
        self.assertEqual(record["runtime"]["version"], receipt["blender"]["version"])
        self.assertEqual(record["runtime"]["build_hash"], receipt["blender"]["buildHash"])
        self.assertEqual(record["runtime"]["platform"], sys.platform)
        self.assertEqual(record["runtime"]["architecture"], machine())
        self.assertEqual(record["profile"]["id"], "core-v2-editable-master")
        self.assertEqual(record["profile"]["revision"], 1)
        self.assertFalse(record["profile"]["settings"]["reopen_use_scripts"])
        self.assertEqual(
            {entry["name"]: entry["file"]["sha256"] for entry in record["adapter"]},
            {name: sha256((REPO / name).read_bytes()).hexdigest() for name in (
                "pipelines/blender/scripts/build_master.py", "pipelines/blender/scripts/master_scene.py",
                "pipelines/blender/scripts/run_master.py", "packages/core/python/lc_authored_scene.py",
            )},
        )
        self.assertIsNone(record["build_record"])
        encoded_root = json.dumps(str(self.root.parent), ensure_ascii=False)[1:-1]
        self.assertNotIn(encoded_root, json.dumps(receipt, ensure_ascii=False))
        self.assertNotIn("approval", receipt["scope"])
        self.assertEqual(receipt["scope"]["cache"], "unavailable")
        self.assertNotIn("cache", receipt)
        self.assertNotIn("workerResources", receipt)

        self.output = self.output.with_name("same-input-new-output.blend")
        other, _, _ = self.assert_complete_identity(self.invoke(self.fake_blender(build, verify)))
        self.assertEqual(other, key)

    def test_opt_in_resources_record_completed_version_build_and_reopen(self):
        _, _, receipt = self.assert_complete_identity(
            self.invoke(popen=self.python_worker("success"), observe=True),
        )
        self.assert_worker_resources(receipt, ("version", 0), ("build", 0), ("reopen", 0))

    def test_receipt_and_worker_use_pinned_reader_not_cached_checkout(self):
        checkout = self.root.parent / "checkout"
        scripts = "pipelines/blender/scripts"
        core_name = "packages/core/python/lc_authored_scene.py"
        for name in (*run_master._load_build_identity()._ADAPTER_FILES, f"{scripts}/master_build_identity.py"):
            target = checkout / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes((REPO / name).read_bytes())

        core_path = checkout / core_name
        reader_spec = spec_from_file_location("lc_authored_scene", core_path)
        runner_spec = spec_from_file_location("_master_job_test_checkout", checkout / scripts / "run_master.py")
        cached_reader = module_from_spec(reader_spec)
        runner = module_from_spec(runner_spec)
        with (
            patch.dict(sys.modules, {reader_spec.name: cached_reader, runner_spec.name: runner}),
            patch.object(sys, "path", sys.path.copy()),
        ):
            reader_spec.loader.exec_module(cached_reader)
            # Keep the genuine first reader in the import cache while changing the bytes the job will pin.
            pinned_source = core_path.read_bytes() + dedent("""
                _original_decode_scene = decode_scene
                def decode_scene(text, payload):
                    decoded = _original_decode_scene(text, payload)
                    decoded.summary["definitionId"] = "study/pinned-reader"
                    decoded.descriptor["definitionId"] = "study/pinned-reader"
                    return decoded
            """).encode("ascii")
            core_path.write_bytes(pinned_source)
            runner_spec.loader.exec_module(runner)
            cached_result = cached_reader.decode_scene(
                self.descriptor.read_text(encoding="utf-8"), self.payload.read_bytes(),
            )
            self.assertEqual(cached_result.summary["definitionId"], "study/fan")
            _, identity, receipt = self.assert_complete_identity(
                self.invoke(self.fake_blender(), popen=self.python_worker("success"), runner=runner),
            )

        self.assertEqual(receipt["core"]["definitionId"], "study/pinned-reader")
        self.assertEqual(receipt["scene"]["definitionId"], "study/pinned-reader")
        reader_pin = next(entry["file"] for entry in identity["adapter"] if entry["name"] == core_name)
        self.assertEqual(reader_pin["sha256"], sha256(pinned_source).hexdigest())
        encoded_receipt = json.dumps(receipt)
        self.assertNotIn("fixture stdout", encoded_receipt)
        self.assertNotIn("fixture stderr", encoded_receipt)

    def test_pinned_build_record_adds_provenance_without_exporting_its_path(self):
        baseline, _, _ = self.assert_complete_identity(
            self.invoke(self.fake_blender(self.stub_build, self.stub_verify)),
        )
        self.output = self.output.with_name("with-record.blend")
        data, flags = self.write_build_record(self.build_record())
        key, record, receipt = self.assert_complete_identity(
            self.invoke(self.fake_blender(self.stub_build, self.stub_verify), **flags),
        )
        self.assertNotEqual(key, baseline)
        provenance = record["build_record"]
        self.assertEqual(provenance["file"], {"byte_length": len(data), "sha256": sha256(data).hexdigest()})
        self.assertEqual(provenance["sources"], self.build_record()["sources"])
        self.assertEqual(provenance["corrections"], self.build_record()["corrections"])
        self.assertEqual(provenance["artifacts"], self.build_record()["artifacts"])
        self.assertNotIn("private-notes", json.dumps(receipt))

    def test_opt_in_cache_hit_reopens_exact_bytes_without_building(self):
        flags = {"cache-root": self.cache_root}
        miss_phases = []
        key, record, miss = self.assert_complete_identity(
            self.invoke(self.fake_blender(self.stub_build, self.stub_verify, phases=miss_phases), **flags),
        )
        self.assertEqual(miss_phases, ["version", "build", "verify"])
        master = self.output.read_bytes()
        artifact = {"bytes": len(master), "sha256": sha256(master).hexdigest()}
        self.assertEqual(miss["scope"]["cache"], "private-exact")
        self.assertEqual(miss["cache"], {"result": "miss", "key": key, "artifact": artifact})
        self.assertEqual(miss["artifact"], {"file": self.output.name, **artifact})

        def verify_restored(cwd):
            self.assertEqual((cwd / "master.blend").read_bytes(), master)
            return self.stub_verify(cwd)

        launch_worker = self.python_worker("success")

        def reopen_only(command, **kwargs):
            if command[1:] != ["--version"]:
                self.assertEqual(command[9], "verify")
                self.assertEqual((kwargs["cwd"] / "master.blend").read_bytes(), master)
            return launch_worker(command, **kwargs)

        for observe in (False, True):
            with self.subTest(observe=observe):
                self.output = self.output.with_name(f"restored-{observe}.blend")
                hit_phases = []
                result = (
                    self.invoke(popen=reopen_only, observe=True, **flags) if observe
                    else self.invoke(self.fake_blender(verify=verify_restored, phases=hit_phases), **flags)
                )
                hit_key, hit_record, hit = self.assert_complete_identity(result)
                if observe:
                    self.assert_worker_resources(hit, ("version", 0), ("reopen", 0))
                else:
                    self.assertEqual(hit_phases, ["version", "verify"])
                    self.assertNotIn("workerResources", hit)
                self.assertEqual((hit_key, hit_record), (key, record))
                self.assertEqual(hit["scope"]["cache"], "private-exact")
                self.assertEqual(hit["cache"], {"result": "hit", "key": key, "artifact": artifact})
                self.assertEqual(hit["artifact"], {"file": self.output.name, **artifact})
                self.assertEqual(self.output.read_bytes(), master)

    def test_cache_misses_for_changed_pinned_build_record_bytes(self):
        data, flags = self.write_build_record(self.build_record())
        flags["cache-root"] = self.cache_root
        key, _, _ = self.assert_complete_identity(
            self.invoke(self.fake_blender(self.stub_build, self.stub_verify), **flags),
        )

        changed = self.build_record()
        changed["corrections"][0]["sha256"] = sha256(b"updated correction").hexdigest()
        for label, record_bytes in (
            ("format", data + b"\n"),
            ("correction", json.dumps(changed).encode("utf-8")),
        ):
            with self.subTest(change=label):
                (self.root / "private-notes" / "build.json").write_bytes(record_bytes)
                flags["build-record-sha256"] = sha256(record_bytes).hexdigest()
                self.output = self.output.with_name(f"{label}.blend")
                phases = []
                changed_key, _, receipt = self.assert_complete_identity(
                    self.invoke(self.fake_blender(self.stub_build, self.stub_verify, phases=phases), **flags),
                )
                self.assertNotEqual(changed_key, key)
                self.assertEqual(receipt["cache"]["result"], "miss")
                self.assertEqual(receipt["cache"]["key"], changed_key)
                self.assertEqual(phases, ["version", "build", "verify"])

    def test_corrupt_cache_entry_fails_closed_without_building(self):
        flags = {"cache-root": self.cache_root}
        key, _, _ = self.assert_complete_identity(
            self.invoke(self.fake_blender(self.stub_build, self.stub_verify), **flags),
        )
        entry, = self.cache_root.glob(f"*/{key}.entry")
        contents = entry.read_bytes()
        corrupt = contents[:-1] + bytes([contents[-1] ^ 1])
        entry.write_bytes(corrupt)

        self.output = self.output.with_name("corrupt-cache.blend")
        phases = []
        receipt = self.assert_failure(
            self.invoke(self.fake_blender(phases=phases), **flags), "cache-restore", "cache", "cache-root",
        )
        self.assertEqual(phases, ["version"])
        self.assertNotIn("cache", receipt)
        self.assertFalse(self.output.exists())
        self.assertEqual(entry.read_bytes(), corrupt)

    def test_cache_hit_native_reopen_failure_is_not_regenerated(self):
        flags = {"cache-root": self.cache_root}
        key, _, _ = self.assert_complete_identity(
            self.invoke(self.fake_blender(self.stub_build, self.stub_verify), **flags),
        )
        entry, = self.cache_root.glob(f"*/{key}.entry")
        contents = entry.read_bytes()

        self.output = self.output.with_name("rejected-cache.blend")
        phases = []
        launch_worker = self.python_worker("verify-failure")

        def reopen_only(command, **kwargs):
            phases.append(command[9])
            self.assertEqual(command[9], "verify")
            return launch_worker(command, **kwargs)

        receipt = self.assert_failure(
            self.invoke(self.fake_blender(phases=phases), popen=reopen_only, **flags),
            "cache-restore", "cache", "cache-root",
        )
        self.assertEqual(phases, ["version", "verify"])
        self.assertIn("(scene-worker)", receipt["error"]["message"])
        self.assertEqual(receipt["workerDiagnostics"]["phase"], "verify")
        self.assertNotIn("cache", receipt)
        self.assertFalse(self.output.exists())
        self.assertEqual(entry.read_bytes(), contents)

    def test_cache_miss_native_reopen_failure_does_not_publish(self):
        def exit_after_writing(cwd):
            self.stub_verify(cwd)
            return 23

        receipt = self.assert_failure(
            self.invoke(self.fake_blender(self.stub_build, exit_after_writing), **{"cache-root": self.cache_root}),
            "reopen", "worker-exit",
        )
        self.assertNotIn("cache", receipt)
        self.assertFalse(self.output.exists())
        self.assertEqual(list(self.cache_root.glob("*/*.entry")), [])

    def test_cache_root_must_be_absolute_and_disjoint_before_launch(self):
        before = set(self.root.parent.iterdir())
        for cache_root in ("private-cache", self.root / "private-cache", self.root.parent, self.output):
            with self.subTest(cache_root=cache_root):
                self.assert_failure(self.invoke(**{"cache-root": cache_root}), "cache-restore", "cache", "cache-root")
                self.assertEqual(set(self.root.parent.iterdir()), before)
                self.assertFalse(self.output.exists())

    def test_unsafe_cache_roots_are_refused_without_launch_or_changes(self):
        cache_file = self.root.parent / "not-a-directory"
        cache_file.write_bytes(b"existing file")
        foreign_root = self.root.parent / "foreign-directory"
        foreign_root.mkdir()
        owned_file = foreign_root / "keep"
        owned_file.write_bytes(b"existing directory contents")
        before = set(self.root.parent.iterdir())

        for cache_root in (cache_file, foreign_root, cache_file / "nested", self.cache_root / "nested"):
            for observe in (False, True):
                with self.subTest(cache_root=cache_root, observe=observe):
                    receipt = self.assert_failure(
                        self.invoke(popen=self.unexpected_launch, observe=observe, **{"cache-root": cache_root}),
                        "cache-restore", "cache", "cache-root",
                    )
                    if observe:
                        self.assert_worker_resources(receipt)
                    else:
                        self.assertNotIn("workerResources", receipt)
                    self.assertEqual(set(self.root.parent.iterdir()), before)
                    self.assertEqual(cache_file.read_bytes(), b"existing file")
                    self.assertEqual(set(foreign_root.iterdir()), {owned_file})
                    self.assertEqual(owned_file.read_bytes(), b"existing directory contents")
                    self.assertFalse(self.output.exists())

    def test_cache_root_and_its_ancestors_cannot_be_directory_links(self):
        target = self.root.parent / "cache-target"
        target.mkdir()
        alias = self.root.parent / "cache-alias"
        if os.name == "nt":
            from _winapi import CreateJunction

            CreateJunction(str(target), str(alias))
        else:
            try:
                alias.symlink_to(target, target_is_directory=True)
            except (NotImplementedError, OSError) as error:
                self.skipTest(f"Directory symlinks unavailable: {error}")
        before = alias.lstat()

        for cache_root in (alias, alias / "nested"):
            with self.subTest(cache_root=cache_root):
                self.assert_failure(self.invoke(**{"cache-root": cache_root}), "cache-restore", "cache", "cache-root")
                self.assertTrue(os.path.samestat(alias.lstat(), before))
                self.assertEqual(list(target.iterdir()), [])
                self.assertFalse(self.output.exists())

    def test_cache_hit_does_not_replace_an_existing_output(self):
        flags = {"cache-root": self.cache_root}
        self.assert_complete_identity(self.invoke(self.fake_blender(self.stub_build, self.stub_verify), **flags))
        self.output = self.output.with_name("owned.blend")
        sentinel = b"previous master"
        self.output.write_bytes(sentinel)
        self.assert_failure(self.invoke(**flags), "output", "output-exists", "output")
        self.assertEqual(self.output.read_bytes(), sentinel)

        self.output.unlink()

        def concurrent_output(cwd):
            self.output.write_bytes(sentinel)
            return self.stub_verify(cwd)

        self.assert_failure(
            self.invoke(self.fake_blender(verify=concurrent_output), **flags),
            "promote", "output-exists", "output",
        )
        self.assertEqual(self.output.read_bytes(), sentinel)

    def test_build_record_refusals_do_not_start_blender_or_stage_files(self):
        _, flags = self.write_build_record(self.build_record())
        bad_record = self.build_record()
        bad_record["inputs"]["payloadSha256"] = "3" * 64
        _, wrong_inputs = self.write_build_record(bad_record)
        for params, stage, code in (
            ({"build-record": flags["build-record"]}, "arguments", "arguments"),
            ({"build-record-sha256": flags["build-record-sha256"]}, "arguments", "arguments"),
            ({**wrong_inputs, "build-record": "../build.json"}, "build-record", "path"),
            (flags, "build-record", "pin-mismatch"),
            (wrong_inputs, "identity", "build-identity"),
        ):
            with self.subTest(stage=stage, code=code):
                before = set(self.root.parent.iterdir())
                self.assert_failure(self.invoke(**params), stage, code)
                self.assertEqual(set(self.root.parent.iterdir()), before)
                self.assertFalse(self.output.exists())

    def test_isolated_cli_rejects_build_record_for_different_inputs(self):
        record = self.build_record()
        record["inputs"]["payloadSha256"] = "3" * 64
        _, flags = self.write_build_record(record)
        runner = REPO / "pipelines" / "blender" / "scripts" / "run_master.py"
        result = subprocess.run(
            [sys.executable, "-IB", str(runner), *self._argv(**flags)],
            cwd=self.root.parent, capture_output=True, text=True, timeout=30,
        )
        self.assertTrue(result.stdout, result.stderr)
        receipt = self.assert_failure((result.returncode, json.loads(result.stdout)), "identity", "build-identity")
        self.assertIn("build-record.inputs:", receipt["error"]["message"])
        self.assertFalse(self.output.exists())

    def test_executable_change_during_probe_blocks_scene_work(self):
        launch = self.fake_blender()

        def replaced(command, **kwargs):
            result = launch(command, **kwargs)
            self.blender.write_bytes(self.blender_bytes + b"changed")
            return result

        self.assert_failure(self.invoke(replaced), "toolchain", "identity-changed", "blender")
        self.assertFalse(self.output.exists())

    def test_changed_private_adapter_blocks_reopen_or_promotion(self):
        for mode, stage in (("build", "build"), ("verify", "reopen")):
            with self.subTest(mode=mode):
                def changed(cwd):
                    path = cwd / "adapter" / "pipelines" / "blender" / "scripts" / "master_scene.py"
                    with path.open("ab") as stream:
                        stream.write(b"\n# Changed in stage\n")
                    return self.stub_build(cwd) if mode == "build" else self.stub_verify(cwd)

                launch = (self.fake_blender(build=changed) if mode == "build"
                          else self.fake_blender(self.stub_build, changed))
                self.assert_failure(self.invoke(launch), stage, "identity-changed", "adapter")
                self.assertFalse(self.output.exists())

    def test_pinned_lts_worker_exit_before_report_preserves_native_output(self):
        receipt = self.assert_failure(
            self.invoke(self.fake_blender(), popen=self.python_worker("startup-failure")), "build", "worker-exit",
        )
        self.assertEqual(receipt["blender"], {"version": "4.5.18", "buildHash": "4b433dc91dcc"})
        self.assertEqual(receipt["error"]["message"], "Blender worker exited with status 41")
        self.assertEqual(receipt["workerDiagnostics"], {
            "phase": "build", "text": "fixture stdout\nfixture stderr: \ufffd\n", "truncated": False,
        })
        self.assertFalse(self.output.exists())

    def test_wrong_release_or_build_does_not_launch_scene_worker(self):
        for banner, build_hash in (
            ("Blender 4.5.17 LTS", "4b433dc91dcc"),
            ("Blender 4.5.18 LTS", "000000000000"),
            ("Blender 4.5.18 LTS extra", "4b433dc91dcc"),
            ("Blender 4.5.18 LTS", "000000000000\n\tbuild hash: 4b433dc91dcc"),
        ):
            for flags in ({}, {"cache-root": self.cache_root}):
                with self.subTest(banner=banner, build_hash=build_hash, cache=bool(flags)):
                    self.assert_failure(
                        self.invoke(self.fake_blender(version=f"{banner}\n\tbuild hash: {build_hash}\n"), **flags),
                        "toolchain", "toolchain", "blender",
                    )
                    self.assertFalse(self.output.exists())
                    self.assertFalse(self.cache_root.exists())

    def test_worker_timeout_leaves_no_output(self):
        launch_worker = run_master._launch_worker

        def expire_immediately(command, work, env, _timeout, *args, **kwargs):
            return launch_worker(command, work, env, 0, *args, **kwargs)

        for observe in (False, True):
            with self.subTest(observe=observe):
                children = []
                with patch.object(run_master, "_launch_worker", side_effect=expire_immediately):
                    result = self.invoke(
                        None if observe else self.fake_blender(),
                        popen=self.python_worker("timeout", children=children), observe=observe,
                    )
                receipt = self.assert_failure(result, "build", "timeout")
                if observe:
                    self.assert_worker_resources(receipt, ("version", 0))
                else:
                    self.assertNotIn("workerResources", receipt)
                timed_out = children[-1]
                self.assertIsNotNone(timed_out.returncode)
                self.assertTrue(timed_out.stdout.closed)
                self.assertFalse(self.output.exists())

    def test_worker_launch_failure_has_no_native_output(self):
        popen = subprocess.Popen

        def missing_worker(command, **kwargs):
            return popen([str(self.root.parent / "missing-worker"), *command[1:]], **kwargs)

        receipt = self.assert_failure(
            self.invoke(self.fake_blender(), popen=missing_worker), "build", "launch",
        )
        self.assertNotIn("workerDiagnostics", receipt)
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
    def scene_report(**overrides):
        scene = {
            "schemaVersion": 2, "definitionId": "study/fan",
            "counts": {"instances": 2}, "bounds": {"min": [-1, 0, 0], "max": [1, 1, 1]},
            "instances": [], "meshes": [], "materials": [], "dispositions": {},
        }
        scene.update(overrides)
        return {"status": "succeeded", "scene": scene}

    def stub_report(self, cwd, phase, **overrides):
        (cwd / f"{phase}.json").write_text(json.dumps(self.scene_report(**overrides)), encoding="utf-8")

    def test_reopen_failure_preserves_structured_report_and_bounded_native_output(self):
        for observe in (False, True):
            with self.subTest(observe=observe):
                receipt = self.assert_failure(
                    self.invoke(
                        None if observe else self.fake_blender(), popen=self.python_worker("verify-failure"),
                        observe=observe,
                    ),
                    "reopen", "scene-worker", "$.meshes",
                )
                self.assertEqual(receipt["error"]["message"], "missing editable mesh")
                head = b"fixture stdout\nfixture stderr: \xff\n"
                self.assertEqual(receipt["workerDiagnostics"], {
                    "phase": "verify", "text": (head + b"x" * 8192)[:8192].decode("utf-8", errors="replace"),
                    "truncated": True,
                })
                if observe:
                    self.assert_worker_resources(receipt, ("version", 0), ("build", 0), ("reopen", 23))
                else:
                    self.assertNotIn("workerResources", receipt)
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
