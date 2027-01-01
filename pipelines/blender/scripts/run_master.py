"""Run the local Blender master candidate from pinned authored-scene inputs."""

import argparse
from contextlib import contextmanager
from dataclasses import asdict, dataclass
from functools import cache
from hashlib import sha256
from importlib.util import module_from_spec, spec_from_file_location
import json
from math import isfinite
import os
from pathlib import Path
from platform import machine
import re
import stat
import subprocess
import sys
from tempfile import TemporaryDirectory, TemporaryFile
from time import monotonic, perf_counter_ns
from types import ModuleType
from typing import TYPE_CHECKING, Literal

if TYPE_CHECKING:
    from master_build_identity import AdapterPin
    from master_cache import CachedMaster
    from master_texture_inputs import TextureBinding

SCRIPTS = Path(__file__).resolve().parent
REPO_ROOT = SCRIPTS.parents[2]
BUILD_SCRIPT = SCRIPTS / "build_master.py"
CORE_READER = Path("packages/core/python/lc_authored_scene.py")
BLENDER_VERSION = "4.5.18"
BLENDER_BUILD = "4b433dc91dcc"
DESCRIPTOR_LIMIT = 1024 * 1024
PAYLOAD_LIMIT = 16 * 1024 * 1024
REPORT_LIMIT = 2 * 1024 * 1024
ARTIFACT_LIMIT = 64 * 1024 * 1024
LOCAL_SCRIPT_LIMIT = 1024 * 1024
WORKER_DIAGNOSTICS_LIMIT = 8192
_TEXTURE_HELPER = "master_texture_inputs"
_STAGED_TEXTURE_MANIFEST = "texture-bindings.json"
DIGEST = re.compile(r"[0-9a-f]{64}")
DEVICE = re.compile(r"(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³])", re.IGNORECASE)


class JobError(ValueError):
    def __init__(self, code, message, path=None):
        super().__init__(message)
        self.detail = {"code": code, "message": message}
        if path is not None:
            self.detail["path"] = path


class JobParser(argparse.ArgumentParser):
    def error(self, message):
        raise JobError("arguments", message)


def _directory(value, field):
    path = Path(value)
    if not path.is_absolute():
        raise JobError("path", "Expected an absolute directory", field)
    try:
        path = path.resolve(strict=True)
    except (OSError, RuntimeError):
        raise JobError("path", "Directory could not be resolved", field) from None
    if not path.is_dir():
        raise JobError("path", "Expected an existing directory", field)
    return path


def _relative_parts(value, suffix, field):
    parts = value.replace("\\", "/").split("/")
    if any(
        not part or part.endswith((" ", "."))
        or any(ord(char) < 32 or char in '<>:"|?*' for char in part)
        or DEVICE.fullmatch(part.partition(".")[0].rstrip(" "))
        for part in parts
    ) or Path(parts[-1]).suffix != suffix:
        raise JobError("path", f"Expected an exact relative {suffix} file path", field)
    return parts


def _input(root, name, suffix, field):
    parts = _relative_parts(name, suffix, field)
    try:
        path = root.joinpath(*parts).resolve(strict=True)
    except (FileNotFoundError, NotADirectoryError):
        raise JobError("input-missing", "Input file does not exist", field) from None
    except (OSError, RuntimeError):
        raise JobError("path", "Input path could not be resolved", field) from None
    if not path.is_relative_to(root) or path.suffix != suffix:
        raise JobError("path", f"Expected a resolved {suffix} file inside the approved input root", field)
    return path


def _output(value, input_root):
    path = Path(value)
    if not path.is_absolute():
        raise JobError("path", "Expected an absolute .blend output path", "output")
    _relative_parts(path.name, ".blend", "output")
    parent = _directory(path.parent, "output")
    if parent.is_relative_to(input_root):
        raise JobError("path", "Output must be outside the approved input root", "output")
    target = parent / path.name
    try:
        target.lstat()
    except FileNotFoundError:
        return target
    raise JobError("output-exists", "Refusing to replace an existing output", "output")


def _cache_root(value, input_root, output):
    path = Path(value)
    if not path.is_absolute():
        raise JobError("cache", "Cache root must be an explicit absolute directory", "cache-root")
    try:
        resolved = path.resolve(strict=False)
    except (OSError, RuntimeError, ValueError):
        raise JobError("cache", "Cache root could not be resolved", "cache-root") from None
    if any(resolved.is_relative_to(other) or other.is_relative_to(resolved) for other in (input_root, output)):
        raise JobError("cache", "Cache root must not overlap the approved input root or output", "cache-root")
    # Still pass the original path to the cache for its no-link checks.
    return path


def _is_regular(info: os.stat_result) -> bool:
    return stat.S_ISREG(info.st_mode) and not (
        getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    )


@contextmanager
def _open_regular(path, field, limit):
    before = path.lstat()
    if not _is_regular(before):
        raise JobError("not-regular", "Expected a regular file", field)
    flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_NOFOLLOW", 0)
    with os.fdopen(os.open(path, flags), "rb") as stream:
        info = os.fstat(stream.fileno())
        if not _is_regular(info) or not os.path.samestat(before, info):
            raise JobError("changed-file", "File changed while opening it", field)
        if not 0 < info.st_size <= limit:
            raise JobError("byte-limit", f"Expected between 1 and {limit} bytes", field)
        yield stream, info.st_size


def _bytes(path, field, limit):
    with _open_regular(path, field, limit) as (stream, size):
        data = stream.read(size + 1)
    if len(data) != size:
        raise JobError("changed-file", "File size changed while reading it", field)
    return data


def _read_pinned(path: Path, field: str, limit: int, pin: str) -> bytes:
    if not DIGEST.fullmatch(pin):
        raise JobError("pin", "Expected a lowercase SHA-256 digest", field)
    content = _bytes(path, field, limit)
    if sha256(content).hexdigest() != pin:
        raise JobError("pin-mismatch", "File bytes do not match the approved SHA-256", field)
    return content


def pinned_inputs(descriptor, payload, descriptor_pin, payload_pin):
    return (
        _read_pinned(descriptor, "descriptor", DESCRIPTOR_LIMIT, descriptor_pin),
        _read_pinned(payload, "payload", PAYLOAD_LIMIT, payload_pin),
    )


def _decode_scene(reader, descriptor, payload):
    try:
        decoded = reader.decode_scene(descriptor.decode("utf-8"), payload)
    except UnicodeDecodeError:
        raise JobError("encoding", "Descriptor must be UTF-8", "descriptor") from None
    except reader.SceneError as error:
        raise JobError(error.code, str(error), error.path) from None
    if decoded.summary["schemaVersion"] != 2:
        raise JobError("candidate-version", "This worker accepts only authored scene schema v2", "$.schemaVersion")
    return decoded


def decode_candidate(descriptor, payload):
    # The native worker imports the reader from its own staged source tree.
    sys.path.insert(0, str((REPO_ROOT / CORE_READER).parent))
    try:
        import lc_authored_scene as reader
    finally:
        sys.path.pop(0)
    return _decode_scene(reader, descriptor, payload)


def _decode_with_reader(data, descriptor, payload):
    # Execute the retained checkout source, not an import or a bytecode cache.
    # Dataclasses need the module registered while its definitions are active.
    reader = ModuleType("_lc_pinned_authored_scene")
    name = reader.__name__ = f"{reader.__name__}_{id(reader):x}"
    reader.__file__ = str(REPO_ROOT / CORE_READER)
    sys.modules[name] = reader
    try:
        exec(compile(data, reader.__file__, "exec", dont_inherit=True), vars(reader))
        return _decode_scene(reader, descriptor, payload)
    finally:
        del sys.modules[name]


def artifact_report(path):
    with _open_regular(path, "output", ARTIFACT_LIMIT) as (stream, size):
        magic = stream.read(7)
        if magic != b"BLENDER":
            raise JobError("artifact", "Expected an uncompressed Blender file", "output")
        digest = sha256(magic)
        remaining = size - len(magic)
        while remaining:
            block = stream.read(min(remaining, 1024 * 1024))
            if not block:
                raise JobError("changed-file", "Output size changed while reading it", "output")
            digest.update(block)
            remaining -= len(block)
        if stream.read(1):
            raise JobError("changed-file", "Output size changed while reading it", "output")
    return {"bytes": size, "sha256": digest.hexdigest()}


def _cached_artifact_report(artifact: "CachedMaster") -> dict:
    return {"bytes": artifact.byte_length, "sha256": artifact.sha256}


def _blender_executable(value):
    path = Path(value)
    executable_name = "blender.exe" if os.name == "nt" else "blender"
    if not path.is_absolute() or path.name.lower() != executable_name:
        raise JobError("toolchain", f"Expected an absolute path to {executable_name}", "blender")
    try:
        path = path.resolve(strict=True)
    except (OSError, RuntimeError):
        raise JobError("toolchain", "Blender executable could not be resolved", "blender") from None
    if not path.is_file() or (os.name == "nt" and path.suffix.lower() != ".exe") or not os.access(path, os.X_OK):
        raise JobError("toolchain", "Blender must be a regular executable file", "blender")
    return path


def _executable_stamp(path: Path) -> tuple[int, ...]:
    # Correlate the installed executable's byte pin across subprocesses without
    # copying its installation. These are change checks, not an execution lock.
    try:
        info = path.lstat()
    except OSError:
        raise JobError("identity-changed", "The pinned Blender executable is no longer readable", "blender") from None
    if not _is_regular(info):
        raise JobError("identity-changed", "The pinned Blender executable is no longer a regular file", "blender")
    return info.st_dev, info.st_ino, info.st_mode, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def _check_executable(path: Path, expected: tuple[int, ...]) -> None:
    if _executable_stamp(path) != expected:
        raise JobError("identity-changed", "The pinned Blender executable changed during the job", "blender")


_WorkerPhase = Literal["version", "build", "reopen"]


class _WorkerResources:
    def __init__(self, records: list[dict]):
        try:
            telemetry = _load_local_source("master_worker_telemetry", "observe-resources")
        except (OSError, JobError, SyntaxError):
            raise JobError("worker-resources", "Could not load the trusted local worker observer", "observe-resources") from None
        self._observe = telemetry.observe_native_worker
        self._records = records

    def record(self, phase: _WorkerPhase, process: subprocess.Popen, exit_code: int, wall_duration_ns: int) -> None:
        # A phase can start and finish on the same clock tick.
        usage = self._observe(process, wall_duration_ns=max(1, wall_duration_ns))
        self._records.append({"phase": phase, "exitCode": exit_code, **usage})


def _launch(command, work, env, timeout, stdout=subprocess.DEVNULL, *, resources: _WorkerResources | None):
    try:
        if resources is None:
            return subprocess.run(
                command, cwd=work, env=env, stdin=subprocess.DEVNULL, stdout=stdout,
                stderr=subprocess.STDOUT, timeout=timeout, shell=False, check=False,
            ).returncode

        started = perf_counter_ns()
        with subprocess.Popen(
            command, cwd=work, env=env, stdin=subprocess.DEVNULL, stdout=stdout,
            stderr=subprocess.STDOUT, shell=False,
        ) as process:
            try:
                exit_code = process.wait(timeout=timeout)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
                raise
            except BaseException:
                process.kill()
                raise
            resources.record("version", process, exit_code, perf_counter_ns() - started)
            return exit_code
    except subprocess.TimeoutExpired:
        raise JobError("timeout", "Blender exceeded the phase time limit") from None
    except OSError as error:
        raise JobError("launch", error.strerror or "Could not launch Blender") from None


def _check_version(blender, work, env, expected_version: str, expected_build: str,
                   resources: _WorkerResources | None) -> tuple[str, str]:
    with TemporaryFile(dir=work) as log:
        exit_code = _launch([str(blender), "--version"], work, env, 15, log, resources=resources)
        log.seek(0)
        version = log.read(4096).decode("ascii", errors="replace")
    lines = version.splitlines()
    build_lines = [line.strip() for line in lines[1:] if line.strip().startswith("build hash:")]
    if (exit_code or not lines or lines[0] != f"Blender {expected_version} LTS"
            or build_lines != [f"build hash: {expected_build}"]):
        raise JobError("toolchain", f"Expected Blender {expected_version} LTS, build {expected_build}", "blender")
    return lines[0].removeprefix("Blender ").removesuffix(" LTS"), build_lines[0].removeprefix("build hash: ")


def _invalid_json_constant(value):
    raise ValueError(f"Invalid JSON constant: {value}")


def _finite_float(value):
    number = float(value)
    if not isfinite(number):
        _invalid_json_constant(value)
    return number


def _unique_keys(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate report keys")
    return result


def _worker_pipe_reader(pipe):
    descriptor = pipe.fileno()
    chunk_size = 64 * 1024
    if os.name == "nt":
        from _winapi import PeekNamedPipe
        from msvcrt import get_osfhandle

        handle = get_osfhandle(descriptor)

        def read():
            try:
                available, _ = PeekNamedPipe(handle)
            except BrokenPipeError:
                return b""
            return os.read(descriptor, min(available, chunk_size)) if available else None

    else:
        os.set_blocking(descriptor, False)

        def read():
            try:
                return os.read(descriptor, chunk_size)
            except BlockingIOError:
                return None

    return read


def _launch_worker(command, work, env, timeout, *, phase: _WorkerPhase, resources: _WorkerResources | None):
    started = perf_counter_ns() if resources is not None else 0
    try:
        process = subprocess.Popen(
            command, cwd=work, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, bufsize=0, shell=False,
        )
    except OSError as error:
        raise JobError("launch", error.strerror or "Could not launch Blender") from None

    prefix = bytearray()
    truncated = False
    timed_out = False
    deadline = monotonic() + timeout
    with process:
        try:
            read = _worker_pipe_reader(process.stdout)

            def drain():
                nonlocal truncated
                block = read()
                if block and not truncated:
                    remaining = WORKER_DIAGNOSTICS_LIMIT - len(prefix)
                    prefix.extend(block[:remaining])
                    truncated = len(block) > remaining
                return block

            try:
                while process.poll() is None:
                    remaining = deadline - monotonic()
                    if remaining <= 0:
                        process.wait(timeout=0)
                        break
                    block = drain()
                    if block == b"":
                        process.wait(timeout=remaining)
                        break
                    if block is None:
                        try:
                            process.wait(timeout=min(0.01, remaining))
                        except subprocess.TimeoutExpired:
                            pass
            except subprocess.TimeoutExpired:
                timed_out = True
                process.kill()
                process.wait()

            finished = perf_counter_ns() if resources is not None and not timed_out else 0
            # Do not wait for EOF: an inherited writer can outlive Blender.
            while not truncated and drain():
                pass
        except BaseException:
            process.kill()
            raise
        if resources is not None and not timed_out:
            resources.record(phase, process, process.returncode, finished - started)
    return None if timed_out else process.returncode, bytes(prefix), truncated


def _worker(
    blender, script, python_exit_code, work, env, mode, pins, core, receipt, resources: _WorkerResources | None,
    *, offline: bool,
):
    command = [
        str(blender), "--background", "--factory-startup", "--disable-autoexec",
        *(("--offline-mode",) if offline else ()),
        "--python-exit-code", str(python_exit_code), "--python", str(script), "--", mode, *pins,
    ]
    exit_code, prefix, truncated = _launch_worker(
        command, work, env, 60, phase="build" if mode == "build" else "reopen", resources=resources,
    )
    try:
        if exit_code is None:
            raise JobError("timeout", "Blender exceeded the phase time limit")
        return _worker_report(work, mode, core, exit_code)
    except JobError:
        receipt["workerDiagnostics"] = {
            "phase": mode, "text": prefix.decode("utf-8", errors="replace"), "truncated": truncated,
        }
        raise


def _worker_report(work, mode, core, exit_code):
    try:
        report = json.loads(
            _bytes(work / f"{mode}.json", "worker-report", REPORT_LIMIT).decode("utf-8"),
            parse_constant=_invalid_json_constant, parse_float=_finite_float, object_pairs_hook=_unique_keys,
        )
    except (OSError, ValueError, RecursionError):
        report = None
    if isinstance(report, dict) and report.get("status") == "failed":
        error = report.get("error")
        if (isinstance(error, dict) and isinstance(error.get("code"), str) and error["code"]
                and isinstance(error.get("message"), str) and error["message"]
                and ("path" not in error or isinstance(error["path"], str))):
            raise JobError(error["code"], error["message"], error.get("path"))
    if exit_code:
        raise JobError("worker-exit", f"Blender worker exited with status {exit_code}")
    scene = report.get("scene") if isinstance(report, dict) and report.get("status") == "succeeded" else None
    if (not isinstance(scene, dict) or scene.get("definitionId") != core["definitionId"]
            or type(scene.get("schemaVersion")) is not int or scene["schemaVersion"] != core["schemaVersion"]
            or not isinstance(scene.get("counts"), dict) or not isinstance(scene.get("bounds"), dict)
            or not {"meshes", "instances", "materials", "dispositions"}.issubset(scene)):
        raise JobError("worker-report", "Blender did not produce a valid success report for the decoded scene")
    return scene


def _write_private(path, data):
    with path.open("xb") as stream:
        stream.write(data)


def _check_adapter_bytes(data: bytes, entry: "AdapterPin") -> None:
    if len(data) != entry.file.byte_length or sha256(data).hexdigest() != entry.file.sha256:
        raise JobError("identity-changed", f"Pinned adapter source changed: {entry.name}", "adapter")


def _adapter_bytes(root: Path, entry: "AdapterPin") -> bytes:
    try:
        data = _bytes(root / entry.name, "adapter", entry.file.byte_length)
    except (OSError, JobError):
        raise JobError("identity-changed", f"Could not read pinned adapter source: {entry.name}", "adapter") from None
    _check_adapter_bytes(data, entry)
    return data


def _stage_adapter(root: Path, adapter: tuple["AdapterPin", ...], retained: dict[str, bytes]) -> Path:
    # Mirror the source layout used by build_master.py and run_master.py.
    # Only pinned source files enter the stage, never checkout bytecode caches.
    for entry in adapter:
        data = retained.get(entry.name)
        if data is None:
            data = _adapter_bytes(REPO_ROOT, entry)
        target = root / entry.name
        target.parent.mkdir(parents=True, exist_ok=True)
        _write_private(target, data)
    return root / BUILD_SCRIPT.relative_to(REPO_ROOT)


def _check_adapter(root: Path, adapter: tuple["AdapterPin", ...]) -> None:
    # Source hashes are checked on both sides of the native phases, not just
    # against checkout paths that the worker no longer reads.
    for entry in adapter:
        cache = (root / entry.name).parent / "__pycache__"
        try:
            cache.lstat()
        except FileNotFoundError:
            pass
        else:
            raise JobError("identity-changed", "Unexpected bytecode cache in the private adapter", "adapter")
        _adapter_bytes(root, entry)


@cache
def _load_build_identity():
    # Isolated Python omits the script directory. Load only the checkout's
    # exact helper file, and leave the staged Blender worker's import lazy.
    spec = spec_from_file_location("_lc_master_build_identity", SCRIPTS / "master_build_identity.py")
    module = module_from_spec(spec)
    sys.modules[spec.name] = module
    try:
        spec.loader.exec_module(module)
    except BaseException:
        del sys.modules[spec.name]
        raise
    return module


def _exec_local_source(name: str, path: Path, source: bytes):
    # -B prevents writes, not reads, of bytecode. Execute only the source bytes.
    spec = spec_from_file_location(f"_lc_{name}", path)
    module = module_from_spec(spec)
    sys.modules[spec.name] = module
    try:
        exec(compile(source, str(path), "exec", dont_inherit=True), vars(module))
    except BaseException:
        del sys.modules[spec.name]
        raise
    return module


@cache
def _load_local_source(name: str, field: str):
    path = SCRIPTS / f"{name}.py"
    return _exec_local_source(name, path, _bytes(path, field, LOCAL_SCRIPT_LIMIT))


@dataclass(frozen=True, slots=True)
class _TextureJob:
    manifest_size: int
    staged_manifest: bytes
    rows: list[dict]
    files: list[tuple[str, bytes]]
    helper_source: bytes


def _check_texture_length(data, expected, field):
    if len(data) != expected:
        raise JobError("pin-mismatch", "Texture byte length does not match the approved length", field)


def _read_texture_job(root, name, pin, decoded):
    helper_path = SCRIPTS / f"{_TEXTURE_HELPER}.py"
    source = _bytes(helper_path, "adapter", LOCAL_SCRIPT_LIMIT)
    helper = _exec_local_source(_TEXTURE_HELPER, helper_path, source)
    manifest = _input(root, name, ".json", "texture-manifest")
    data = _read_pinned(manifest, "texture-manifest", helper.MANIFEST_LIMIT, pin)
    rows = []
    files = []
    try:
        for index, (source_index, row) in enumerate(helper.source_rows(data, decoded.descriptor["materials"])):
            field = f"texture-manifest.textures[{source_index}].file"
            path = _input(root, row["file"], ".png", field)
            png = _read_pinned(path, field, helper.PNG_LIMIT, row["sha256"])
            _check_texture_length(png, row["bytes"], field)
            width, height = helper.png_dimensions(png, field)
            rows.append({"ref": row["ref"], "role": row["role"], "bytes": row["bytes"], "sha256": row["sha256"],
                         "width": width, "height": height})
            files.append((helper.staged_texture_name(index), png))
        helper.check_total_pixels(rows)
    except helper.TextureInputError as error:
        raise JobError(error.code, str(error), error.path) from None
    return _TextureJob(len(data), helper.encode_staged_rows(rows), rows, files, source)


def _stage_textures(work, job):
    _write_private(work / _STAGED_TEXTURE_MANIFEST, job.staged_manifest)
    paths = []
    for filename, png in job.files:
        path = work / filename
        _write_private(path, png)
        paths.append(path)
    return paths


def read_staged_manifest(work: Path, pin: str, decoded) -> dict[str, "TextureBinding"]:
    helper = _load_local_source(_TEXTURE_HELPER, "adapter")
    data = _read_pinned(work / _STAGED_TEXTURE_MANIFEST, "texture-manifest", helper.MANIFEST_LIMIT, pin)
    try:
        return helper.staged_bindings(data, decoded.descriptor["materials"])
    except helper.TextureInputError as error:
        raise JobError(error.code, str(error), error.path) from None


def read_staged_texture(work: Path, binding: "TextureBinding") -> bytes:
    data = _read_pinned(work / binding.filename, "staged-texture", binding.byte_length, binding.sha256)
    _check_texture_length(data, binding.byte_length, "staged-texture")
    return data


def _run(args, receipt):
    worker_records = [] if args.observe_resources else None
    if worker_records is not None:
        receipt["workerResources"] = worker_records
    identity_module = _load_build_identity()

    if (args.build_record is None) != (args.build_record_sha256 is None):
        raise JobError("arguments", "Expected --build-record and --build-record-sha256 together", "build-record")
    packed = args.texture_manifest is not None
    if packed != (args.texture_manifest_sha256 is not None):
        raise JobError("arguments", "Expected --texture-manifest and --texture-manifest-sha256 together", "texture-manifest")
    if packed and args.cache_root is not None:
        raise JobError("arguments", "Packed texture builds cannot use --cache-root", "cache-root")

    receipt["stage"] = "inputs"
    root = _directory(args.input_root, "input-root")
    descriptor = _input(root, args.descriptor, ".json", "descriptor")
    payload = _input(root, args.payload, ".bin", "payload")
    pins = (args.descriptor_sha256, args.payload_sha256)
    descriptor_bytes, payload_bytes = pinned_inputs(descriptor, payload, *pins)
    receipt["inputs"] = {
        "descriptor": {"file": args.descriptor.replace("\\", "/"), "bytes": len(descriptor_bytes), "sha256": pins[0]},
        "payload": {"file": args.payload.replace("\\", "/"), "bytes": len(payload_bytes), "sha256": pins[1]},
    }
    receipt["stage"] = "decode"
    reader_bytes = _bytes(REPO_ROOT / CORE_READER, "adapter", identity_module.ADAPTER_LIMIT)
    decoded = _decode_with_reader(reader_bytes, descriptor_bytes, payload_bytes)
    core = decoded.summary
    receipt["core"] = core
    retained = {CORE_READER.as_posix(): reader_bytes}
    textures = texture_pins = None
    texture_args = ()
    if packed:
        receipt["stage"] = "texture-manifest"
        textures = _read_texture_job(root, args.texture_manifest, args.texture_manifest_sha256, decoded)
        staged_pin = sha256(textures.staged_manifest).hexdigest()
        texture_args = (staged_pin,)
        texture_pins = identity_module.PackedTexturePins(
            identity_module.FilePin(textures.manifest_size, args.texture_manifest_sha256),
            identity_module.FilePin(len(textures.staged_manifest), staged_pin),
        )
        retained[identity_module.PACKED_TEXTURE_ADAPTER] = textures.helper_source
        receipt["inputs"]["textureManifest"] = {
            "file": args.texture_manifest.replace("\\", "/"), "bytes": textures.manifest_size,
            "sha256": args.texture_manifest_sha256,
        }
        receipt["inputs"]["textures"] = textures.rows
    del decoded
    record_bytes = None
    if args.build_record is not None:
        receipt["stage"] = "build-record"
        record = _input(root, args.build_record, ".json", "build-record")
        record_bytes = _read_pinned(record, "build-record", identity_module.BUILD_RECORD_LIMIT, args.build_record_sha256)
    receipt["stage"] = "output"
    output = _output(args.output, root)
    cache_root = None
    if args.cache_root is not None:
        receipt["stage"] = "cache-restore"
        cache_root = _cache_root(args.cache_root, root, output)
    receipt["stage"] = "toolchain"
    blender = _blender_executable(args.blender)
    executable_stamp = _executable_stamp(blender)
    profile = identity_module.MasterProfile("core-v2-editable-master", 1, identity_module.MasterSettings())
    receipt["stage"] = "identity"
    try:
        identity = identity_module.build_identity(
            descriptor=descriptor_bytes, payload=payload_bytes, blender_executable=blender,
            runtime=identity_module.BlenderRuntime(BLENDER_VERSION, BLENDER_BUILD, sys.platform, machine()),
            profile=profile, build_record=record_bytes, build_record_sha256=args.build_record_sha256,
            texture_pins=texture_pins,
        )
    except identity_module.IdentityError as error:
        raise JobError("build-identity", str(error)) from None
    # The worker must use the same source bytes that validated the job inputs.
    for entry in identity.adapter:
        data = retained.get(entry.name)
        if data is not None:
            _check_adapter_bytes(data, entry)

    if cache_root is not None:
        receipt["stage"] = "cache-restore"
        try:
            cache_module = _load_local_source("master_cache", "cache-root")
        except (OSError, JobError, SyntaxError):
            raise JobError("cache", "Could not load the trusted local cache helper", "cache-root") from None
        try:
            cache_module.preflight_root(cache_root)
        except cache_module.CacheError as error:
            raise JobError("cache", str(error), "cache-root") from None

    receipt["stage"] = "toolchain"
    resources = _WorkerResources(worker_records) if worker_records is not None else None
    with TemporaryDirectory(prefix=".lc-master-", dir=output.parent) as stage:
        work = Path(stage)
        env = {key: value for key, value in os.environ.items() if not key.upper().startswith(("BLENDER_", "PYTHON"))}
        env.update(BLENDER_USER_RESOURCES=str(work / "user"), TEMP=stage, TMP=stage, TMPDIR=stage)
        _check_executable(blender, executable_stamp)
        version, build = _check_version(blender, work, env, identity.runtime.version, identity.runtime.build_hash, resources)
        _check_executable(blender, executable_stamp)
        receipt["blender"] = {"version": version, "buildHash": build}
        if packed:
            # Keep the bundled config and selection; os.environ uppercases keys on Windows.
            for key in [key for key in env if key == "OCIO" or key.startswith("OCIO_")]:
                del env[key]

        receipt["stage"] = "build"
        adapter_root = work / "adapter"
        script = _stage_adapter(adapter_root, identity.adapter, retained)
        _write_private(work / "descriptor.json", descriptor_bytes)
        _write_private(work / "payload.bin", payload_bytes)
        texture_paths = _stage_textures(work, textures) if textures is not None else ()
        del textures
        staged = work / "master.blend"
        key = identity.key

        master_cache = restored = None
        if cache_root is not None:
            receipt["stage"] = "cache-restore"
            try:
                master_cache = cache_module.LocalMasterCache(cache_root, max_bytes=ARTIFACT_LIMIT)
                receipt["scope"]["cache"] = "private-exact"
                restored = master_cache.restore(key, staged)
            except cache_module.CacheError as error:
                raise JobError("cache", str(error), "cache-root") from None

        receipt["stage"] = "build"
        _check_adapter(adapter_root, identity.adapter)
        _check_executable(blender, executable_stamp)
        exit_code = identity.profile.settings.python_exit_code
        built = None
        if restored is None:
            built = _worker(
                blender, script, exit_code, work, env, "build", (*pins, *texture_args), core, receipt, resources,
                offline=packed,
            )
            artifact = artifact_report(staged)
            # Native reopen must rely on the packed bytes, not a source image.
            for path in texture_paths:
                path.unlink()
            _check_adapter(adapter_root, identity.adapter)
            _check_executable(blender, executable_stamp)
            receipt["stage"] = "reopen"
        else:
            artifact = _cached_artifact_report(restored)
            receipt["stage"] = "cache-restore"

        try:
            reopened = _worker(
                blender, script, exit_code, work, env, "verify", (*pins, artifact["sha256"], *texture_args),
                core, receipt, resources, offline=packed,
            )
            _check_adapter(adapter_root, identity.adapter)
            _check_executable(blender, executable_stamp)
            if (built is not None and reopened != built) or artifact_report(staged) != artifact:
                raise JobError("reopen-mismatch", "Reopened scene or staged output did not match the build")
        except (OSError, JobError) as error:
            if restored is None:
                raise
            code = error.detail["code"][:64] if isinstance(error, JobError) else "local-io"
            raise JobError("cache", f"Cached master failed native verification ({code})", "cache-root") from None

        cache_artifact = restored
        if master_cache is not None and restored is None:
            receipt["stage"] = "cache-publish"
            try:
                cache_artifact = master_cache.publish(key, staged, byte_length=artifact["bytes"], sha256=artifact["sha256"])
            except cache_module.CacheError as error:
                raise JobError("cache", str(error), "cache-root") from None

        identity_receipt = {"key": key, "record": asdict(identity)}
        receipt["stage"] = "promote"
        try:
            os.link(staged, output)
        except FileExistsError:
            raise JobError("output-exists", "Refusing to replace an existing output", "output") from None
        except OSError as error:
            raise JobError("output-promote", error.strerror or "No-replace promotion failed", "output") from None
        receipt.update(status="succeeded", stage="complete", artifact={"file": output.name, **artifact},
                       scene=reopened, buildIdentity=identity_receipt)
        if cache_artifact is not None:
            # On a concurrent miss the winning cache artifact may differ from
            # the fresh, independently verified output.
            receipt["cache"] = {"result": "miss" if restored is None else "hit", "key": key,
                                "artifact": _cached_artifact_report(cache_artifact)}


def main(argv=None):
    parser = JobParser(description=__doc__, allow_abbrev=False)
    for flag, help_text in (
        ("blender", f"absolute path to the trusted Blender {BLENDER_VERSION} executable"),
        ("input-root", "operator-approved absolute directory containing the authored inputs"),
        ("descriptor", "relative .json descriptor within the approved directory"),
        ("payload", "relative .bin payload within the approved directory"),
        ("descriptor-sha256", "SHA-256 of the exact descriptor bytes"),
        ("payload-sha256", "SHA-256 of the exact payload bytes"),
        ("output", "absolute path to a new local .blend outside the approved input directory"),
    ):
        parser.add_argument(f"--{flag}", required=True, help=help_text)
    parser.add_argument("--build-record", help="relative .json build record within the approved directory")
    parser.add_argument("--build-record-sha256", help="SHA-256 of the exact build-record bytes")
    parser.add_argument("--texture-manifest", help="relative .json packed texture manifest within the approved directory")
    parser.add_argument("--texture-manifest-sha256", help="SHA-256 of the exact packed texture manifest bytes")
    parser.add_argument("--cache-root", help="operator-approved absolute directory for the private exact master cache")
    parser.add_argument("--observe-resources", action="store_true",
                        help="record elapsed time and available peak memory for Blender workers")
    receipt = {
        "schema": "lc.blender.master-job.v1",
        "status": "failed",
        "stage": "arguments",
        "scope": {"kind": "local-candidate", "cache": "unavailable", "opticalRenderer": "unavailable"},
    }
    try:
        _run(parser.parse_args(argv), receipt)
    except JobError as error:
        receipt["error"] = error.detail
    except (OSError, RuntimeError) as error:
        if receipt["status"] == "succeeded":
            receipt["warning"] = {"code": "stage-cleanup", "message": "The verified output was promoted but private cleanup failed"}
        else:
            receipt["error"] = {"code": "local-io", "message": getattr(error, "strerror", None) or type(error).__name__}
    print(json.dumps(receipt, allow_nan=False, sort_keys=True))
    return 0 if receipt["status"] == "succeeded" else 1


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    raise SystemExit(main())
