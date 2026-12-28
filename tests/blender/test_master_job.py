"""Exercise the actual Core input path; substitute only the Blender process."""

from contextlib import redirect_stdout
from hashlib import sha256
from io import StringIO
import json
import os
from pathlib import Path
from platform import machine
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
        # Windows architecture detection can itself use subprocess.
        self.architecture = run_master.machine()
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

    def invoke(self, launch=None, *, options=(), **changes):
        args = [*self._argv(**changes), *options]
        stdout = StringIO()
        with (
            redirect_stdout(stdout),
            patch.object(run_master, "machine", return_value=self.architecture),
            patch.object(run_master.subprocess, "run", side_effect=launch or self.unexpected_launch),
        ):
            code = run_master.main(args)
        return code, json.loads(stdout.getvalue())

    def invoke_observed(self, launch=None, *, children=None, **changes):
        launch = launch or self.unexpected_launch
        self.worker_observations = []

        class Worker:
            def __init__(worker, command, **kwargs):
                worker.command = command
                worker.kwargs = kwargs
                worker.returncode = None
                worker.killed = False
                worker.closed = False
                worker.wait_timeouts = []
                if children is not None:
                    children.append(worker)

            def __enter__(worker):
                return worker

            def __exit__(worker, *_):
                worker.closed = True

            def wait(worker, timeout=None):
                worker.wait_timeouts.append(timeout)
                if worker.returncode is None:
                    worker.returncode = 1 if worker.killed else launch(worker.command, **worker.kwargs).returncode
                return worker.returncode

            def kill(worker):
                worker.killed = True

        def observe(worker, *, wall_duration_ns):
            self.assertIsInstance(worker, Worker)
            self.assertIsNotNone(worker.returncode)
            self.assertFalse(worker.closed)
            self.assertIs(type(wall_duration_ns), int)
            self.assertGreater(wall_duration_ns, 0)
            observation = {
                "status": "not-measured",
                "basis": "native-counter-unavailable" if sys.platform == "win32" else "unsupported-platform",
                "wallDurationNs": wall_duration_ns,
            }
            self.worker_observations.append(observation.copy())
            return observation

        telemetry = run_master._load_local_script("master_worker_telemetry", source_only=True)
        ticks = iter((10, 12, 20, 23, 30, 35))
        with (
            patch.object(run_master.subprocess, "Popen", Worker),
            patch.object(run_master, "perf_counter_ns", side_effect=ticks),
            patch.object(telemetry, "observe_native_worker", observe),
        ):
            return self.invoke(options=("--observe-resources",), **changes)

    def assert_worker_resources(self, receipt, *completed):
        self.assertEqual(len(self.worker_observations), len(completed))
        self.assertEqual(receipt["workerResources"], [
            {"phase": phase, "exitCode": exit_code, **sample}
            for (phase, exit_code), sample in zip(completed, self.worker_observations, strict=True)
        ])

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
        flags = {"descriptor-sha256": "0" * 64}
        default = self.assert_failure(self.invoke(**flags), "inputs", "pin-mismatch", "descriptor")
        children = []
        observed = self.assert_failure(
            self.invoke_observed(children=children, **flags), "inputs", "pin-mismatch", "descriptor",
        )
        self.assertNotIn("workerResources", default)
        self.assert_worker_resources(observed)
        self.assertEqual(children, [])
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
            self.assertFalse(kwargs["shell"])
            self.assertEqual(command[0], str(self.blender.resolve()))
            self.assertEqual(Path(command[0]).read_bytes(), self.blender_bytes)
            self.assertEqual(cwd.parent, self.output.parent)
            self.assertNotEqual(cwd, self.root)
            if command[1:] == ["--version"]:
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
        phases = []
        _, _, receipt = self.assert_complete_identity(self.invoke_observed(
            self.fake_blender(self.stub_build, self.stub_verify, phases=phases),
        ))
        self.assertEqual(phases, ["version", "build", "verify"])
        self.assert_worker_resources(receipt, ("version", 0), ("build", 0), ("reopen", 0))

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

        for observe in (False, True):
            with self.subTest(observe=observe):
                self.output = self.output.with_name(f"restored-{observe}.blend")
                hit_phases = []
                invoke = self.invoke_observed if observe else self.invoke
                hit_key, hit_record, hit = self.assert_complete_identity(
                    invoke(self.fake_blender(verify=verify_restored, phases=hit_phases), **flags),
                )
                self.assertEqual(hit_phases, ["version", "verify"])
                if observe:
                    self.assert_worker_resources(hit, ("version", 0), ("reopen", 0))
                else:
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
        entry.write_bytes(contents[:-1] + bytes([contents[-1] ^ 1]))

        self.output = self.output.with_name("corrupt-cache.blend")
        phases = []
        self.assert_failure(
            self.invoke(self.fake_blender(phases=phases), **flags), "cache-restore", "cache", "cache-root",
        )
        self.assertEqual(phases, ["version"])
        self.assertFalse(self.output.exists())

    def test_cache_root_under_approved_input_root_is_refused_before_launch(self):
        cache_root = self.root / "private-cache"
        self.assert_failure(self.invoke(**{"cache-root": cache_root}), "cache-restore", "cache", "cache-root")
        self.assertFalse(cache_root.exists())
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
            ("Blender 4.5.18 LTS", "000000000000\n\tbuild hash: 4b433dc91dcc"),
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

    def test_observed_timeout_clears_child_without_recording_cancelled_phase(self):
        def timeout(cwd):
            self.stub_build(cwd)
            raise subprocess.TimeoutExpired("blender", 60)

        children = []
        phases = []
        receipt = self.assert_failure(
            self.invoke_observed(self.fake_blender(build=timeout, phases=phases), children=children),
            "build", "timeout",
        )
        self.assertEqual(phases, ["version", "build"])
        self.assert_worker_resources(receipt, ("version", 0))
        _, timed_out = children
        self.assertEqual(timed_out.wait_timeouts[0], 60)
        self.assertTrue(timed_out.killed)
        self.assertIsNotNone(timed_out.returncode)
        self.assertTrue(timed_out.closed)
        self.assertFalse(self.output.exists())

    def test_worker_exit_cannot_be_reported_as_success(self):
        def exit_after_writing(cwd):
            self.stub_build(cwd)
            return 23

        launch = self.fake_blender(build=exit_after_writing)
        self.assert_failure(self.invoke(launch), "build", "worker-exit")
        receipt = self.assert_failure(self.invoke_observed(launch), "build", "worker-exit")
        self.assert_worker_resources(receipt, ("version", 0), ("build", 23))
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

    def test_observed_zero_exit_still_requires_success_report(self):
        receipt = self.assert_failure(
            self.invoke_observed(self.fake_blender(build=lambda _cwd: 0)), "build", "worker-report",
        )
        self.assert_worker_resources(receipt, ("version", 0), ("build", 0))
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
