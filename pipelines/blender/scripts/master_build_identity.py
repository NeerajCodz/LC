"""Inputs to the local Blender candidate's build key, not a cache or a worker."""

from dataclasses import asdict, dataclass, field, fields
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import stat
from typing import Any, Literal


IDENTITY_SCHEMA: Literal["lc.blender.master-build-identity.v1"] = "lc.blender.master-build-identity.v1"
PACKED_IDENTITY_SCHEMA: Literal["lc.blender.packed-master-build-identity.v1"] = "lc.blender.packed-master-build-identity.v1"
BUILD_RECORD_SCHEMA: Literal["lc.blender.master-build-record.v1"] = "lc.blender.master-build-record.v1"
DESCRIPTOR_LIMIT = 1024 * 1024
PAYLOAD_LIMIT = 16 * 1024 * 1024
BUILD_RECORD_LIMIT = 64 * 1024
EXECUTABLE_LIMIT = 512 * 1024 * 1024
ADAPTER_LIMIT = 1024 * 1024
_CHUNK = 128 * 1024
_RECORD_LIMIT = 256
_WINDOWS = os.name == "nt"
_DIGEST = re.compile(r"[0-9a-f]{64}")
_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*(?:/[A-Za-z0-9][A-Za-z0-9_.-]*)*")
_VERSION = re.compile(r"[0-9]{1,4}(?:\.[0-9]{1,4}){2}")
_BUILD_HASH = re.compile(r"[0-9a-f]{12}")
_REPO_ROOT = Path(__file__).resolve().parents[3]
_ADAPTER_FILES = (
    "packages/core/python/lc_authored_scene.py",
    "pipelines/blender/scripts/build_master.py",
    "pipelines/blender/scripts/master_scene.py",
    "pipelines/blender/scripts/run_master.py",
)
PACKED_TEXTURE_ADAPTER = "pipelines/blender/scripts/master_texture_inputs.py"


class IdentityError(ValueError):
    """An input cannot be represented by this candidate identity schema."""


@dataclass(frozen=True, slots=True)
class FilePin:
    byte_length: int
    sha256: str


@dataclass(frozen=True, slots=True)
class AuthoredScenePin:
    descriptor: FilePin
    payload: FilePin
    format: Literal["lc-authored-scene"] = field(default="lc-authored-scene", init=False)
    schema_version: Literal[2] = field(default=2, init=False)


@dataclass(frozen=True, slots=True)
class BlenderRuntime:
    """Version and build reported by a trusted candidate executable; host OS and architecture."""

    version: str
    build_hash: str
    platform: str
    architecture: str

    def __post_init__(self) -> None:
        if type(self.version) is not str or not _VERSION.fullmatch(self.version):
            raise IdentityError("runtime.version: expected a numeric Blender version")
        if type(self.build_hash) is not str or not _BUILD_HASH.fullmatch(self.build_hash):
            raise IdentityError("runtime.build_hash: expected the exact 12-digit Blender build hash")
        _require_id(self.platform, "runtime.platform")
        _require_id(self.architecture, "runtime.architecture")


@dataclass(frozen=True, slots=True)
class MasterSettings:
    """Effective flags from #655; records settings without applying or authorizing them."""

    background: bool = True
    factory_startup: bool = True
    autoexec: bool = False
    python_exit_code: int = 23
    factory_empty: bool = True
    save_check_existing: bool = False
    save_compressed: bool = False
    save_relative_remap: bool = False
    reopen_load_ui: bool = False
    reopen_use_scripts: bool = False

    def __post_init__(self) -> None:
        for setting in fields(self):
            value = getattr(self, setting.name)
            if setting.name == "python_exit_code":
                if type(value) is not int or not 1 <= value <= 255:
                    raise IdentityError("settings.python_exit_code: expected an integer from 1 to 255")
            elif type(value) is not bool:
                raise IdentityError(f"settings.{setting.name}: expected a boolean")


@dataclass(frozen=True, slots=True)
class MasterProfile:
    id: str
    revision: int
    settings: MasterSettings

    def __post_init__(self) -> None:
        _require_id(self.id, "profile.id")
        if type(self.revision) is not int or not 1 <= self.revision <= 2**31 - 1:
            raise IdentityError("profile.revision: expected a positive 32-bit signed integer")
        if type(self.settings) is not MasterSettings:
            raise IdentityError("profile.settings: expected effective MasterSettings")


@dataclass(frozen=True, slots=True)
class AdapterPin:
    name: str
    file: FilePin


@dataclass(frozen=True, slots=True)
class Dependency:
    id: str
    disposition: Literal["consumed", "declared"]
    sha256: str


@dataclass(frozen=True, slots=True)
class UnresolvedDependency:
    disposition: Literal["absent", "unavailable"]


@dataclass(frozen=True, slots=True)
class BuildArtifacts:
    build: Dependency | UnresolvedDependency
    reference: Dependency | UnresolvedDependency
    bake: Dependency | UnresolvedDependency


@dataclass(frozen=True, slots=True)
class BuildRecord:
    file: FilePin
    sources: tuple[Dependency, ...]
    corrections: tuple[Dependency, ...]
    artifacts: BuildArtifacts
    schema: Literal["lc.blender.master-build-record.v1"] = field(default=BUILD_RECORD_SCHEMA, init=False)


@dataclass(frozen=True, slots=True)
class MasterBuildIdentity:
    authored: AuthoredScenePin
    executable: FilePin
    runtime: BlenderRuntime
    adapter: tuple[AdapterPin, ...]
    profile: MasterProfile
    build_record: BuildRecord | None
    schema: Literal["lc.blender.master-build-identity.v1", "lc.blender.packed-master-build-identity.v1"] = field(
        default=IDENTITY_SCHEMA, init=False,
    )

    def canonical_bytes(self) -> bytes:
        """Canonical UTF-8 JSON within this versioned Python contract."""
        return json.dumps(asdict(self), sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")

    @property
    def key(self) -> str:
        return sha256(self.canonical_bytes()).hexdigest()


@dataclass(frozen=True, slots=True)
class PackedTexturePins:
    manifest: FilePin
    bindings: FilePin


@dataclass(frozen=True, slots=True)
class PackedMasterBuildIdentity(MasterBuildIdentity):
    texture_pins: PackedTexturePins
    schema: Literal["lc.blender.packed-master-build-identity.v1"] = field(default=PACKED_IDENTITY_SCHEMA, init=False)


def _require_id(value: object, at: str) -> str:
    if not isinstance(value, str) or not 0 < len(value) <= 128 or not _ID.fullmatch(value):
        raise IdentityError(f"{at}: expected an opaque identifier, not a path or URL")
    return value


def _require_digest(value: object, at: str) -> str:
    if not isinstance(value, str) or not _DIGEST.fullmatch(value):
        raise IdentityError(f"{at}: expected a lowercase SHA-256 digest")
    return value


def _pin_bytes(data: bytes, limit: int, at: str) -> FilePin:
    if type(data) is not bytes or not 0 < len(data) <= limit:
        raise IdentityError(f"{at}: expected 1 to {limit} bytes")
    return FilePin(len(data), sha256(data).hexdigest())


def _regular_file(info: os.stat_result) -> bool:
    return stat.S_ISREG(info.st_mode) and not (
        getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    )


def _stamp(info: os.stat_result) -> tuple[int, ...]:
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def _matches_opened_file(before: os.stat_result, opened: os.stat_result) -> bool:
    if not _regular_file(opened):
        return False
    if not _WINDOWS:
        return _stamp(before) == _stamp(opened)
    # CPython's Windows path stat can expose creation time in st_ctime while
    # fstat exposes change time. Use birth time for the cross-API comparison;
    # older Windows Python reports creation time in st_ctime from both APIs.
    if (before.st_size != opened.st_size or before.st_mtime_ns != opened.st_mtime_ns
            or getattr(before, "st_birthtime_ns", before.st_ctime_ns)
            != getattr(opened, "st_birthtime_ns", opened.st_ctime_ns)):
        return False
    return not (
        (before.st_dev and opened.st_dev and before.st_dev != opened.st_dev)
        or (before.st_ino and opened.st_ino and before.st_ino != opened.st_ino)
    )


def _pin_file(path: Path, limit: int, at: str) -> FilePin:
    try:
        before = path.lstat()
        if not _regular_file(before):
            raise IdentityError(f"{at}: expected a regular file, not a link or reparse point")
        if not 0 < before.st_size <= limit:
            raise IdentityError(f"{at}: expected 1 to {limit} bytes")
        flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_BINARY", 0)
        digest = sha256()
        with os.fdopen(os.open(path, flags), "rb") as stream:
            opened = os.fstat(stream.fileno())
            if not _matches_opened_file(before, opened):
                raise IdentityError(f"{at}: file changed while opening")
            remaining = opened.st_size
            while remaining:
                block = stream.read(min(remaining, _CHUNK))
                if not block:
                    raise IdentityError(f"{at}: file changed while reading")
                digest.update(block)
                remaining -= len(block)
            # Compare each API to its own initial snapshot. This is a change
            # detector for trusted paths, not protection against a local racer.
            if stream.read(1) or _stamp(os.fstat(stream.fileno())) != _stamp(opened):
                raise IdentityError(f"{at}: file changed while reading")
            after = path.lstat()
            if not _regular_file(after) or _stamp(after) != _stamp(before):
                raise IdentityError(f"{at}: file changed while reading")
    except OSError as error:
        raise IdentityError(f"{at}: could not read the expected regular file") from error
    return FilePin(before.st_size, digest.hexdigest())


def _unique_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("duplicate keys")
    return result


def _reject_constant(value: str) -> None:
    raise ValueError(f"invalid JSON constant: {value}")


def _json_object(data: bytes, at: str) -> dict[str, Any]:
    try:
        result = json.loads(data.decode("utf-8"), object_pairs_hook=_unique_keys, parse_constant=_reject_constant)
    except (ValueError, RecursionError) as error:
        raise IdentityError(f"{at}: expected strict UTF-8 JSON without duplicate keys") from error
    if not isinstance(result, dict):
        raise IdentityError(f"{at}: expected a JSON object")
    return result


def _record(value: object, at: str, *keys: str) -> dict[str, Any]:
    if not isinstance(value, dict) or value.keys() != set(keys):
        raise IdentityError(f"{at}: expected exactly {', '.join(keys)}")
    return value


def _dependency(value: object, at: str) -> Dependency:
    record = _record(value, at, "id", "disposition", "sha256")
    disposition = record["disposition"]
    if disposition != "consumed" and disposition != "declared":
        raise IdentityError(f"{at}.disposition: expected consumed or declared")
    return Dependency(
        _require_id(record["id"], f"{at}.id"), disposition,
        _require_digest(record["sha256"], f"{at}.sha256"),
    )


def _artifact(value: object, at: str) -> Dependency | UnresolvedDependency:
    disposition = value.get("disposition") if isinstance(value, dict) else None
    if disposition == "absent" or disposition == "unavailable":
        _record(value, at, "disposition")
        return UnresolvedDependency(disposition)
    return _dependency(value, at)


def _dependencies(value: object, at: str) -> tuple[Dependency, ...]:
    if not isinstance(value, list) or len(value) > _RECORD_LIMIT:
        raise IdentityError(f"{at}: expected at most {_RECORD_LIMIT} dependency records")
    records = []
    seen = set()
    for index, entry in enumerate(value):
        dependency = _dependency(entry, f"{at}[{index}]")
        if dependency.id in seen:
            raise IdentityError(f"{at}[{index}].id: duplicate dependency ID")
        seen.add(dependency.id)
        records.append(dependency)
    return tuple(records)


def _build_record(data: bytes, expected_sha256: str, authored: AuthoredScenePin) -> BuildRecord:
    pin = _pin_bytes(data, BUILD_RECORD_LIMIT, "build-record")
    if pin.sha256 != _require_digest(expected_sha256, "build-record pin"):
        raise IdentityError("build-record: bytes do not match the supplied pin")
    record = _record(_json_object(data, "build-record"), "build-record",
                     "schema", "inputs", "sources", "corrections", "artifacts")
    if record["schema"] != BUILD_RECORD_SCHEMA:
        raise IdentityError("build-record.schema: unsupported schema")
    inputs = _record(record["inputs"], "build-record.inputs", "descriptorSha256", "payloadSha256")
    if inputs != {"descriptorSha256": authored.descriptor.sha256, "payloadSha256": authored.payload.sha256}:
        raise IdentityError("build-record.inputs: expected the exact current descriptor and payload pins")
    sources = _dependencies(record["sources"], "build-record.sources")
    corrections = _dependencies(record["corrections"], "build-record.corrections")
    roles = _record(record["artifacts"], "build-record.artifacts", "build", "reference", "bake")
    artifacts = BuildArtifacts(*(_artifact(roles[role], f"build-record.artifacts.{role}")
                                 for role in ("build", "reference", "bake")))
    return BuildRecord(pin, sources, corrections, artifacts)


def build_identity(
    *, descriptor: bytes, payload: bytes, blender_executable: Path, runtime: BlenderRuntime, profile: MasterProfile,
    build_record: bytes | None = None, build_record_sha256: str | None = None,
    texture_pins: PackedTexturePins | None = None,
) -> MasterBuildIdentity:
    """Fingerprint exact local candidate inputs; no execution, approval, or cache I/O.

    Call with the runner's Core-validated inputs, observed runtime, trusted executable,
    and effective profile. This checks the Core v2 envelope and payload binding but
    does not validate native geometry or verify the runtime observation. Adapter and
    executable pins describe the bytes read here; the caller owns their execution lifetime.
    Build-record IDs and digests are provenance assertions, never paths or permissions.
    Packed texture pins describe the operator manifest and verified private bindings;
    the caller must validate the dependencies before supplying those pins.
    """
    if type(runtime) is not BlenderRuntime or type(profile) is not MasterProfile:
        raise IdentityError("expected BlenderRuntime and MasterProfile")
    if texture_pins is not None and type(texture_pins) is not PackedTexturePins:
        raise IdentityError("expected PackedTexturePins")
    descriptor_pin = _pin_bytes(descriptor, DESCRIPTOR_LIMIT, "descriptor")
    payload_pin = _pin_bytes(payload, PAYLOAD_LIMIT, "payload")
    envelope = _json_object(descriptor, "descriptor")
    if (envelope.get("format") != "lc-authored-scene" or type(envelope.get("schemaVersion")) is not int
            or envelope["schemaVersion"] != 2):
        raise IdentityError("descriptor: expected lc-authored-scene v2")
    snapshot = envelope.get("snapshot")
    buffer = snapshot.get("buffer") if isinstance(snapshot, dict) else None
    if (not isinstance(buffer, dict) or type(buffer.get("byteLength")) is not int
            or buffer["byteLength"] != payload_pin.byte_length or buffer.get("sha256") != payload_pin.sha256):
        raise IdentityError("descriptor.snapshot.buffer: payload does not match the descriptor pin")
    authored = AuthoredScenePin(descriptor_pin, payload_pin)
    record = None
    if build_record is not None or build_record_sha256 is not None:
        if build_record is None or build_record_sha256 is None:
            raise IdentityError("build-record: bytes and external SHA-256 pin must be supplied together")
        record = _build_record(build_record, build_record_sha256, authored)
    if not blender_executable.is_absolute():
        raise IdentityError("blender executable: expected a trusted absolute path")
    executable = _pin_file(blender_executable, EXECUTABLE_LIMIT, "blender executable")
    names = _ADAPTER_FILES if texture_pins is None else (*_ADAPTER_FILES, PACKED_TEXTURE_ADAPTER)
    adapter = tuple(AdapterPin(name, _pin_file(_REPO_ROOT / name, ADAPTER_LIMIT, name)) for name in names)
    if texture_pins is not None:
        return PackedMasterBuildIdentity(authored, executable, runtime, adapter, profile, record, texture_pins)
    return MasterBuildIdentity(authored, executable, runtime, adapter, profile, record)
