"""Run the local Blender master candidate from two pinned authored-scene files."""

import argparse
from contextlib import contextmanager
from hashlib import sha256
import json
from math import isfinite
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
from tempfile import TemporaryDirectory, TemporaryFile

SCRIPTS = Path(__file__).resolve().parent
BUILD_SCRIPT = SCRIPTS / "build_master.py"
CORE_PYTHON = SCRIPTS.parents[2] / "packages" / "core" / "python"
BLENDER_VERSION = "4.5.18"
BLENDER_BUILD = "4b433dc91dcc"
DESCRIPTOR_LIMIT = 1024 * 1024
PAYLOAD_LIMIT = 16 * 1024 * 1024
REPORT_LIMIT = 2 * 1024 * 1024
ARTIFACT_LIMIT = 64 * 1024 * 1024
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


@contextmanager
def _open_regular(path, field, limit):
    before = path.lstat()
    if not stat.S_ISREG(before.st_mode):
        raise JobError("not-regular", "Expected a regular file", field)
    flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_NOFOLLOW", 0)
    with os.fdopen(os.open(path, flags), "rb") as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or not os.path.samestat(before, info):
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


def pinned_inputs(descriptor, payload, descriptor_pin, payload_pin):
    data = []
    for path, field, limit, pin in (
        (descriptor, "descriptor", DESCRIPTOR_LIMIT, descriptor_pin),
        (payload, "payload", PAYLOAD_LIMIT, payload_pin),
    ):
        if not DIGEST.fullmatch(pin):
            raise JobError("pin", "Expected a lowercase SHA-256 digest", field)
        content = _bytes(path, field, limit)
        if sha256(content).hexdigest() != pin:
            raise JobError("pin-mismatch", "File bytes do not match the approved SHA-256", field)
        data.append(content)
    return tuple(data)


def decode_candidate(descriptor, payload):
    from lc_authored_scene import SceneError, decode_scene

    try:
        decoded = decode_scene(descriptor.decode("utf-8"), payload)
    except UnicodeDecodeError:
        raise JobError("encoding", "Descriptor must be UTF-8", "descriptor") from None
    except SceneError as error:
        raise JobError(error.code, str(error), error.path) from None
    if decoded.summary["schemaVersion"] != 2:
        raise JobError("candidate-version", "This worker accepts only authored scene schema v2", "$.schemaVersion")
    return decoded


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


def _launch(command, work, env, timeout, stdout=subprocess.DEVNULL):
    try:
        return subprocess.run(
            command, cwd=work, env=env, stdin=subprocess.DEVNULL, stdout=stdout,
            stderr=subprocess.STDOUT, timeout=timeout, shell=False, check=False,
        ).returncode
    except subprocess.TimeoutExpired:
        raise JobError("timeout", "Blender exceeded the phase time limit") from None
    except OSError as error:
        raise JobError("launch", error.strerror or "Could not launch Blender") from None


def _check_version(blender, work, env):
    with TemporaryFile(dir=work) as log:
        exit_code = _launch([str(blender), "--version"], work, env, 15, log)
        log.seek(0)
        version = log.read(4096).decode("ascii", errors="replace")
    lines = version.splitlines()
    if (exit_code or not lines or lines[0] != f"Blender {BLENDER_VERSION} LTS"
            or not any(line.strip() == f"build hash: {BLENDER_BUILD}" for line in lines[1:])):
        raise JobError("toolchain", f"Expected Blender {BLENDER_VERSION} LTS, build {BLENDER_BUILD}", "blender")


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


def _worker(blender, work, env, mode, pins, core):
    command = [
        str(blender), "--background", "--factory-startup", "--disable-autoexec",
        "--python-exit-code", "23", "--python", str(BUILD_SCRIPT), "--", mode, *pins,
    ]
    exit_code = _launch(command, work, env, 60)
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


def _run(args, receipt):
    receipt["stage"] = "inputs"
    root = _directory(args.input_root, "input-root")
    descriptor = _input(root, args.descriptor, ".json", "descriptor")
    payload = _input(root, args.payload, ".bin", "payload")
    pins = (args.descriptor_sha256, args.payload_sha256)
    descriptor_bytes, payload_bytes = pinned_inputs(descriptor, payload, *pins)
    receipt["inputs"] = {
        "descriptor": {"file": args.descriptor, "bytes": len(descriptor_bytes), "sha256": pins[0]},
        "payload": {"file": args.payload, "bytes": len(payload_bytes), "sha256": pins[1]},
    }
    receipt["stage"] = "decode"
    core = decode_candidate(descriptor_bytes, payload_bytes).summary
    receipt["core"] = core
    receipt["stage"] = "output"
    output = _output(args.output, root)
    receipt["stage"] = "toolchain"
    blender = _blender_executable(args.blender)
    with TemporaryDirectory(prefix=".lc-master-", dir=output.parent) as stage:
        work = Path(stage)
        env = {key: value for key, value in os.environ.items() if not key.upper().startswith(("BLENDER_", "PYTHON"))}
        env.update(BLENDER_USER_RESOURCES=str(work / "user"), TEMP=stage, TMP=stage, TMPDIR=stage)
        _check_version(blender, work, env)
        receipt["blender"] = {"version": BLENDER_VERSION, "buildHash": BLENDER_BUILD}
        receipt["stage"] = "build"
        _write_private(work / "descriptor.json", descriptor_bytes)
        _write_private(work / "payload.bin", payload_bytes)
        built = _worker(blender, work, env, "build", pins, core)
        staged = work / "master.blend"
        artifact = artifact_report(staged)
        receipt["stage"] = "reopen"
        reopened = _worker(blender, work, env, "verify", (*pins, artifact["sha256"]), core)
        if reopened != built or artifact_report(staged) != artifact:
            raise JobError("reopen-mismatch", "Reopened scene or staged output did not match the build")
        receipt["stage"] = "promote"
        try:
            os.link(staged, output)
        except FileExistsError:
            raise JobError("output-exists", "Refusing to replace an existing output", "output") from None
        except OSError as error:
            raise JobError("output-promote", error.strerror or "No-replace promotion failed", "output") from None
        receipt.update(status="succeeded", stage="complete", artifact={"file": output.name, **artifact}, scene=reopened)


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
    receipt = {
        "schema": "lc.blender.master-job.v1",
        "status": "failed",
        "stage": "arguments",
        "scope": {"approval": "local-candidate-only", "cache": "unavailable", "opticalRenderer": "unavailable"},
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


sys.path.insert(0, str(CORE_PYTHON))

if __name__ == "__main__":
    sys.dont_write_bytecode = True
    raise SystemExit(main())
