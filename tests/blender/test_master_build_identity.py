"""Build-key contracts; no Blender process or cache involved."""

from dataclasses import FrozenInstanceError, replace
from hashlib import sha256
import json
from pathlib import Path
import stat
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from typing import Any
import unittest
from unittest.mock import patch


REPO = Path(__file__).resolve().parents[2]
FIXTURE = REPO / "tests" / "evidence" / "tickets" / "CORE-002" / "fixtures"
sys.path.insert(0, str(REPO / "pipelines" / "blender" / "scripts"))
import master_build_identity as identity


ADAPTERS = (
    "packages/core/python/lc_authored_scene.py",
    "pipelines/blender/scripts/build_master.py",
    "pipelines/blender/scripts/master_scene.py",
    "pipelines/blender/scripts/run_master.py",
)


def digest(data: bytes) -> str:
    return sha256(data).hexdigest()


class MasterBuildIdentityTest(unittest.TestCase):
    def setUp(self) -> None:
        root = Path(self.enterContext(TemporaryDirectory())).resolve()
        self.executable = root / "blender"
        self.executable.write_bytes(b"synthetic executable bytes")
        self.repository = root / "repo"
        for name in ADAPTERS:
            path = self.repository / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes((REPO / name).read_bytes())
        self.enterContext(patch.object(identity, "_REPO_ROOT", self.repository))
        self.descriptor = (FIXTURE / "fan-v2.json").read_bytes()
        self.payload = (FIXTURE / "fan-v2.bin").read_bytes()
        self.runtime = identity.BlenderRuntime("4.5.18", "4b433dc91dcc", "win32", "x86_64")
        self.profile = identity.MasterProfile("core-v2-editable-master", 1, identity.MasterSettings())

    def build(self, **changes: Any) -> identity.MasterBuildIdentity:
        return identity.build_identity(**{
            "descriptor": self.descriptor,
            "payload": self.payload,
            "blender_executable": self.executable,
            "runtime": self.runtime,
            "profile": self.profile,
            **changes,
        })

    def record(self) -> dict[str, Any]:
        return {
            "schema": "lc.blender.master-build-record.v1",
            "inputs": {"descriptorSha256": digest(self.descriptor), "payloadSha256": digest(self.payload)},
            "sources": [{"id": "study/fan", "disposition": "consumed", "sha256": digest(b"source")}],
            "corrections": [{"id": "shape-correction", "disposition": "declared", "sha256": digest(b"correction")}],
            "artifacts": {
                "build": {"id": "master-input", "disposition": "consumed", "sha256": digest(b"master")},
                "reference": {"disposition": "unavailable"},
                "bake": {"disposition": "absent"},
            },
        }

    def with_record(self, record: dict[str, Any] | bytes, **changes: Any) -> identity.MasterBuildIdentity:
        data = record if isinstance(record, bytes) else json.dumps(record).encode("utf-8")
        return self.build(build_record=data, build_record_sha256=digest(data), **changes)

    def test_exact_pins_and_canonical_path_free_key(self) -> None:
        first = self.build()
        other_path = self.executable.with_name("other-blender")
        data = self.executable.read_bytes()
        other_path.write_bytes(data)
        second = self.build(blender_executable=other_path)
        self.assertEqual(first, second)
        self.assertEqual(first.key, digest(first.canonical_bytes()))
        self.assertEqual(first.authored.descriptor, identity.FilePin(len(self.descriptor), digest(self.descriptor)))
        self.assertEqual(first.authored.payload, identity.FilePin(len(self.payload), digest(self.payload)))
        self.assertEqual(first.executable, identity.FilePin(len(data), digest(data)))
        self.assertEqual(first.authored.schema_version, 2)
        self.assertEqual({pin.name: pin.file.sha256 for pin in first.adapter},
                         {name: digest((REPO / name).read_bytes()) for name in ADAPTERS})
        self.assertNotIn(str(self.executable.parent).encode(), first.canonical_bytes())
        with self.assertRaises(FrozenInstanceError):
            setattr(first.profile.settings, "save_compressed", True)

    def test_v2_wire_and_adapter_changes_invalidate(self) -> None:
        base = self.build().key
        self.assertNotEqual(self.build(descriptor=self.descriptor + b"\n").key, base)
        payload = bytes([self.payload[0] ^ 1]) + self.payload[1:]
        descriptor = self.descriptor.replace(digest(self.payload).encode(), digest(payload).encode())
        self.assertNotEqual(self.build(descriptor=descriptor, payload=payload).key, base)
        for name in ADAPTERS:
            with self.subTest(adapter=name):
                adapter = self.repository / name
                original = adapter.read_bytes()
                adapter.write_bytes(original + b"\n")
                self.assertNotEqual(self.build().key, base)
                adapter.write_bytes(original)
        self.assertEqual(self.build().key, base)

    def test_runtime_and_effective_profile_changes_invalidate(self) -> None:
        base = self.build().key
        for field, replacement in (("version", "4.5.19"), ("build_hash", "1b433dc91dcc"),
                                   ("platform", "linux"), ("architecture", "aarch64")):
            with self.subTest(field=field):
                self.assertNotEqual(self.build(runtime=replace(self.runtime, **{field: replacement})).key, base)
        self.assertNotEqual(self.build(profile=replace(self.profile, id="other-profile")).key, base)
        self.assertNotEqual(self.build(profile=replace(self.profile, revision=2)).key, base)
        compressed = replace(self.profile.settings, save_compressed=True)
        self.assertNotEqual(self.build(profile=replace(self.profile, settings=compressed)).key, base)
        data = self.executable.read_bytes()
        self.executable.write_bytes(bytes([data[0] ^ 1]) + data[1:])
        self.assertNotEqual(self.build().key, base)

    def test_refuses_v1_unknown_schema_and_unbound_payload(self) -> None:
        for descriptor, payload, message in (
            ((FIXTURE / "fan-v1.json").read_bytes(), (FIXTURE / "fan-v1.bin").read_bytes(), "expected lc-authored-scene v2"),
            (self.descriptor.replace(b'"schemaVersion": 2', b'"schemaVersion": 99', 1), self.payload, "expected lc-authored-scene v2"),
            (self.descriptor, bytes([self.payload[0] ^ 1]) + self.payload[1:], "payload does not match"),
            (self.descriptor, self.payload[:-1], "payload does not match"),
        ):
            with self.subTest(message=message), self.assertRaisesRegex(identity.IdentityError, message):
                self.build(descriptor=descriptor, payload=payload)

    def test_record_keeps_distinct_dependency_and_artifact_dispositions(self) -> None:
        original = self.record()
        first = self.with_record(original)
        record = first.build_record
        self.assertIsNotNone(record)
        assert record is not None
        self.assertEqual(record.sources[0].disposition, "consumed")
        self.assertEqual(record.corrections[0].disposition, "declared")
        self.assertEqual(record.artifacts.build.disposition, "consumed")
        self.assertEqual(record.artifacts.reference.disposition, "unavailable")
        self.assertEqual(record.artifacts.bake.disposition, "absent")
        self.assertNotEqual(first.key, self.build().key)
        self.assertNotEqual(first.key, self.with_record(json.dumps(original, indent=2).encode()).key)
        for section in ("sources", "corrections", "reference", "bake", "build"):
            with self.subTest(section=section):
                changed = self.record()
                if section == "sources":
                    changed[section][0]["sha256"] = digest(b"other source")
                elif section == "corrections":
                    changed[section][0]["disposition"] = "consumed"
                else:
                    changed["artifacts"][section] = {"id": "new-input", "disposition": "declared", "sha256": digest(b"new")}
                self.assertNotEqual(first.key, self.with_record(changed).key)

    def test_external_record_pin_and_current_input_binding_are_required(self) -> None:
        data = json.dumps(self.record()).encode()
        for changes, message in (
            ({"build_record": data}, "must be supplied together"),
            ({"build_record_sha256": digest(data)}, "must be supplied together"),
            ({"build_record": data, "build_record_sha256": "0" * 64}, "do not match the supplied pin"),
            ({"build_record": data, "build_record_sha256": digest(data), "descriptor": self.descriptor + b"\n"},
             "exact current descriptor and payload pins"),
        ):
            with self.subTest(message=message), self.assertRaisesRegex(identity.IdentityError, message):
                self.build(**changes)

    def test_closed_record_rejects_paths_unknown_fields_and_duplicate_keys(self) -> None:
        actual = self.record()
        actual["sources"][0]["path"] = "../secret"
        with self.assertRaisesRegex(identity.IdentityError, "sources.*expected exactly"):
            self.with_record(actual)
        actual = self.record()
        actual["sources"][0]["id"] = "source/../secret"
        with self.assertRaisesRegex(identity.IdentityError, "opaque identifier"):
            self.with_record(actual)
        actual = self.record()
        actual["artifacts"]["reference"]["sha256"] = digest(b"hidden")
        with self.assertRaisesRegex(identity.IdentityError, "reference.*expected exactly disposition"):
            self.with_record(actual)
        actual = self.record()
        actual["corrections"] *= 2
        with self.assertRaisesRegex(identity.IdentityError, "duplicate dependency ID"):
            self.with_record(actual)
        actual = self.record()
        actual["approval"] = "approved"
        with self.assertRaisesRegex(identity.IdentityError, "build-record: expected exactly"):
            self.with_record(actual)
        duplicate = b'{"approval": 1, "approval": 2,' + json.dumps(self.record()).encode()[1:]
        with self.assertRaisesRegex(identity.IdentityError, "without duplicate keys"):
            self.with_record(duplicate)

    def test_bounds_and_regular_file_checks(self) -> None:
        with patch.object(identity, "EXECUTABLE_LIMIT", 4):
            with self.assertRaisesRegex(identity.IdentityError, "blender executable: expected 1 to 4 bytes"):
                self.build()
        with patch.object(identity, "ADAPTER_LIMIT", 4):
            with self.assertRaisesRegex(identity.IdentityError, "lc_authored_scene.py: expected 1 to 4 bytes"):
                self.build()
        with patch.object(identity, "BUILD_RECORD_LIMIT", 4):
            with self.assertRaisesRegex(identity.IdentityError, "build-record: expected 1 to 4 bytes"):
                self.with_record(self.record())
        with self.assertRaisesRegex(identity.IdentityError, "expected a regular file"):
            self.build(blender_executable=self.executable.parent)
        with self.assertRaisesRegex(identity.IdentityError, "expected a trusted absolute path"):
            self.build(blender_executable=Path(self.executable.name))

    def test_windows_pin_accepts_path_and_descriptor_timestamp_semantics(self) -> None:
        data = self.executable.read_bytes()
        for device, inode in ((7, 19), (0, 0)):
            with self.subTest(device=device, inode=inode):
                path_stat, fd_stat = self.windows_stats(data)
                vars(fd_stat).update(st_dev=device, st_ino=inode)
                with (patch.object(identity, "_WINDOWS", True),
                      patch.object(Path, "lstat", return_value=path_stat),
                      patch.object(identity.os, "fstat", return_value=fd_stat)):
                    pin = identity._pin_file(self.executable, len(data), "executable")
                self.assertEqual(pin, identity.FilePin(len(data), digest(data)))

    def test_windows_pin_refuses_real_identity_or_metadata_mismatch(self) -> None:
        data = self.executable.read_bytes()
        for change in ({"st_dev": 8}, {"st_ino": 20}, {"st_size": len(data) - 1},
                       {"st_mtime_ns": 201}, {"st_birthtime_ns": 101}):
            with self.subTest(change=change):
                path_stat, fd_stat = self.windows_stats(data)
                vars(fd_stat).update(change)
                with (patch.object(identity, "_WINDOWS", True),
                      patch.object(Path, "lstat", return_value=path_stat),
                      patch.object(identity.os, "fstat", return_value=fd_stat),
                      self.assertRaisesRegex(identity.IdentityError, "file changed while opening")):
                    identity._pin_file(self.executable, len(data), "executable")

    def test_windows_pin_rejects_post_read_handle_and_path_changes(self) -> None:
        data = self.executable.read_bytes()
        path_stat, fd_stat = self.windows_stats(data)
        for end_path, end_fd in (
            (path_stat, SimpleNamespace(**{**vars(fd_stat), "st_ctime_ns": 302})),
            (SimpleNamespace(**{**vars(path_stat), "st_ino": 20}), fd_stat),
            (SimpleNamespace(**{**vars(path_stat), "st_file_attributes": stat.FILE_ATTRIBUTE_REPARSE_POINT}), fd_stat),
        ):
            with self.subTest(end_path=end_path, end_fd=end_fd):
                with (patch.object(identity, "_WINDOWS", True),
                      patch.object(Path, "lstat", side_effect=[path_stat, end_path]),
                      patch.object(identity.os, "fstat", side_effect=[fd_stat, end_fd]),
                      self.assertRaisesRegex(identity.IdentityError, "file changed while reading")):
                    identity._pin_file(self.executable, len(data), "executable")

    @staticmethod
    def windows_stats(data: bytes) -> tuple[SimpleNamespace, SimpleNamespace]:
        common = dict(st_mode=stat.S_IFREG, st_size=len(data), st_mtime_ns=200,
                      st_birthtime_ns=100, st_dev=7, st_ino=19)
        return SimpleNamespace(**common, st_ctime_ns=100), SimpleNamespace(**common, st_ctime_ns=301)


if __name__ == "__main__":
    unittest.main()
