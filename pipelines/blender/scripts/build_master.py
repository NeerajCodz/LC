"""Internal headless entry point; only run against a fresh master-job stage."""

import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

from run_master import (
    BLENDER_BUILD,
    BLENDER_VERSION,
    REPORT_LIMIT,
    JobError,
    _write_private,
    artifact_report,
    decode_candidate,
    pinned_inputs,
    read_staged_manifest,
    read_staged_texture,
)

_PHASE_PINS = {"build": 2, "verify": 3}


def _finished(result, operation):
    if result != {"FINISHED"}:
        raise JobError("blender-operation", f"Blender did not finish {operation}")


def _scene(work, mode, pins):
    import bpy
    from master_scene import build_scene, verify_scene

    version = ".".join(map(str, bpy.app.version))
    if not bpy.app.background or version != BLENDER_VERSION or bpy.app.build_hash != BLENDER_BUILD.encode("ascii"):
        raise JobError("toolchain", "Unexpected Blender runtime in the headless worker")

    fixed_pins = _PHASE_PINS[mode]
    packed = len(pins) > fixed_pins
    if packed and (bpy.app.online_access or not bpy.app.online_access_override):
        raise JobError("offline-mode", "Packed material workers require Blender --offline-mode")
    decoded = decode_candidate(*pinned_inputs(work / "descriptor.json", work / "payload.bin", *pins[:2]))
    bindings = read_staged_manifest(work, pins[fixed_pins], decoded) if packed else None
    staged = work / "master.blend"
    if mode == "build":
        try:
            staged.lstat()
        except FileNotFoundError:
            pass
        else:
            raise JobError("output-exists", "Refusing to replace a staged output")
        _finished(bpy.ops.wm.read_factory_settings(use_empty=True), "empty factory startup")
        if bindings is None:
            scene = build_scene(decoded)
        else:
            scene = build_scene(decoded, texture_bindings=bindings,
                                read_texture=lambda binding: read_staged_texture(work, binding))
        _finished(bpy.ops.wm.save_as_mainfile(
            filepath=str(staged), check_existing=False, compress=False, relative_remap=False,
        ), "saving the staged master")
    else:
        if artifact_report(staged)["sha256"] != pins[2]:
            raise JobError("pin-mismatch", "Staged master differs from the worker's saved output", "output")
        _finished(bpy.ops.wm.open_mainfile(filepath=str(staged), load_ui=False, use_scripts=False), "reopening the master")
        scene = verify_scene(decoded, texture_bindings=bindings)
    if not isinstance(scene, dict) or not scene:
        raise JobError("scene-report", "Scene helper returned no observed scene")
    return scene


def _report(path, report):
    data = json.dumps(report, allow_nan=False, sort_keys=True).encode("utf-8")
    if len(data) > REPORT_LIMIT:
        raise JobError("byte-limit", "Scene report exceeds the worker byte limit", "worker-report")
    _write_private(path, data)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if not args or args[0] not in _PHASE_PINS:
        raise JobError("arguments", "Expected the master-job build or verify phase")
    mode, *pins = args
    fixed_pins = _PHASE_PINS[mode]
    if len(pins) not in (fixed_pins, fixed_pins + 1):
        raise JobError("arguments", "Expected fixed input pins and an optional texture manifest pin")
    work = Path.cwd()
    path = work / f"{mode}.json"
    try:
        scene = _scene(work, mode, pins)
        _report(path, {"status": "succeeded", "scene": scene})
    except Exception as error:
        if isinstance(error, JobError):
            detail = error.detail
        else:
            message = str(error).replace(str(work), "<staging>")[:2048]
            detail = {"code": "scene-worker", "message": f"{type(error).__name__}: {message}"}
        _report(path, {"status": "failed", "error": detail})
        raise


if __name__ == "__main__":
    main()
