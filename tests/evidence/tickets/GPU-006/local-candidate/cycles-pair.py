"""Optional matched-device experiment on the original tiny DEC-005 fixture.

Use the pinned Blender executable in a fresh process for each arm:
    blender --background --factory-startup --python-exit-code 1 \
      --python cycles-pair.py -- --backend CPU --output-dir <new-private-dir>
    blender --background --factory-startup --python-exit-code 1 \
      --python cycles-pair.py -- --backend OPTIX --list-devices --output-dir <new-private-dir>
    blender --background --factory-startup --python-exit-code 1 \
      --python cycles-pair.py -- --backend OPTIX --device-id <exact-id> --output-dir <new-private-dir>

CUDA is a separate explicit choice, never a fallback. Keep all artifacts and logs
outside Git, under an existing private parent (preconfigured ACL on Windows).
This is not GPU-G1, a representative reference, parity, or production approval.
"""

import argparse
from contextlib import contextmanager
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from time import perf_counter_ns

import bpy


SCRIPT = Path(__file__).resolve()
CHECKOUT = SCRIPT.parents[5]
REFERENCE = SCRIPT.parents[2] / "DEC-005" / "toolchain-probe.py"
REFERENCE_SHA256 = "1ead2f0006780d86ac284edbef168f2c2120233bea2395357ad22b6f70d403f0"
FIXTURE_SHA256 = "d34f9e0165e404900236c37675161b07e49b2c6e098654f1613134b4d050698c"
OCIO_SHA256 = "eaeb3b633cfc1ab190e0e7e1c9d6155ef43a08bb3b2e94fd5db7060bbfe59416"
BUILD_VERSION = [4, 5, 18]
BUILD_HASH = "4b433dc91dcc"
BUILD_CONFIG_SHA256 = "fb67017b35703909296bfa6149d98275a539bcbad098d00b5a4388309320dbba"
OIIO_VERSION = "3.0.19.1"
IMAGE_SETTINGS = {
    "neutral-linear.exr": {
        "file_format": "OPEN_EXR", "color_depth": "32", "exr_codec": "ZIP",
        "color_mode": "RGBA", "color_management": "FOLLOW_SCENE",
        "linear_colorspace": "Linear Rec.709",
    },
    "neutral-display.png": {
        "file_format": "PNG", "color_depth": "8", "compression": 15,
        "color_mode": "RGBA", "color_management": "FOLLOW_SCENE",
    },
}
IMAGE_FIELDS = ("file_format", "color_depth", "exr_codec", "compression", "color_mode", "color_management")


class GateError(RuntimeError):
    def __init__(self, reason, status="blocked"):
        super().__init__(reason)
        self.status = status


def require(condition, reason, status="blocked"):
    if not condition:
        raise GateError(reason, status)


def parse_args():
    parser = argparse.ArgumentParser(allow_abbrev=False, description=__doc__.splitlines()[0])
    parser.add_argument("--output-dir", type=Path, required=True,
                        help="New directory beneath an existing private parent outside Git")
    parser.add_argument("--backend", choices=("CPU", "OPTIX", "CUDA"), required=True)
    parser.add_argument("--device-id", help="Exact Blender device ID for one enumerated GPU")
    parser.add_argument("--list-devices", action="store_true", help="Enumerate only; never render")
    parser.add_argument("--samples", type=int, nargs="+", default=[8, 24, 64],
                        help="One to three distinct ascending counts between 1 and 64 (default: 8 24 64)")
    prefix = ["--background", "--factory-startup", "--python-exit-code", "1", "--python"]
    if "--" not in sys.argv:
        parser.error("use --background --factory-startup --python-exit-code 1 --python <script> --")
    separator = sys.argv.index("--")
    blender_args = sys.argv[1:separator]
    if (len(blender_args) != len(prefix) + 1 or blender_args[:-1] != prefix
            or Path(blender_args[-1]).resolve() != SCRIPT or not bpy.app.background or bpy.data.filepath):
        parser.error("use the documented fresh Blender invocation without an input file or additional options")
    args = parser.parse_args(sys.argv[separator + 1:])
    gpu_render = args.backend != "CPU" and not args.list_devices
    if gpu_render and not args.device_id:
        parser.error("GPU rendering requires --device-id from a fresh enumeration of that backend")
    if not gpu_render and args.device_id is not None:
        parser.error("--device-id applies only to GPU rendering")
    if (len(args.samples) > 3 or args.samples != sorted(set(args.samples))
            or args.samples[0] < 1 or args.samples[-1] > 64):
        parser.error("--samples requires one to three distinct ascending counts between 1 and 64")

    output = args.output_dir.absolute()
    parent = output.parent.resolve()
    if not parent.is_dir():
        parser.error("--output-dir must have an existing private parent")
    args.output_dir = parent / output.name
    if (args.output_dir.is_relative_to(CHECKOUT)
            or any((directory / ".git").exists() for directory in (parent, *parent.parents))):
        parser.error("--output-dir must be outside Git checkouts")
    if args.output_dir.exists() or args.output_dir.is_symlink():
        parser.error("--output-dir must not already exist")
    return args


@contextmanager
def load_reference(private_dir):
    source = REFERENCE.read_bytes()
    if hashlib.sha256(source).hexdigest() != REFERENCE_SHA256:
        # Windows checkouts may use CRLF; accept only the original pinned bytes.
        canonical = source.replace(b"\r\n", b"\n")
        require(hashlib.sha256(canonical).hexdigest() == REFERENCE_SHA256, "dec005_source_identity_mismatch")
        source = canonical

    # DEC-005 hashes __file__ as part of the fixture identity.
    with TemporaryDirectory(prefix=".dec005-", dir=private_dir) as directory:
        path = Path(directory) / REFERENCE.name
        with path.open("xb") as stream:
            stream.write(source)
        spec = importlib.util.spec_from_file_location("dec005_toolchain_probe", path)
        module = importlib.util.module_from_spec(spec)
        # Compile the verified bytes directly, without import lookup or cached bytecode.
        exec(compile(source, str(path), "exec"), module.__dict__)
        yield module


def device_info(device):
    return {"name": device.name, "type": device.type, "id": device.id}


def device_readback(preferences, scene, selection):
    active_gpu_count = preferences.get_num_gpu_devices()
    selection.update(
        preferences=[{**device_info(device), "use": device.use} for device in preferences.devices],
        compute_device_type=preferences.compute_device_type,
        active_gpu_count=active_gpu_count,
        scene_device=scene.cycles.device,
    )


def configure_device(preferences, scene, args, selection):
    backend = args.backend
    gpu = backend != "CPU"
    preferences.compute_device_type = "NONE"
    for device in preferences.devices:
        device.use = False
    if gpu:
        supported = {entry[0] for entry in preferences.get_device_types(bpy.context)}
        require(backend in supported, "compute_backend_not_exposed", "unsupported")
    # This queries only the requested backend; for a GPU type Blender may also list CPU.
    selection["enumerated"] = [device_info(device) for device in preferences.get_devices_for_type(backend)]
    # The bundled enumerator can add preference entries switched on by default.
    for device in preferences.devices:
        device.use = False
    device_readback(preferences, scene, selection)
    candidates = [device for device in selection["enumerated"] if device["type"] == backend]
    require(candidates, "no_matching_adapter_enumerated" if gpu else "cpu_not_enumerated",
            "unsupported" if gpu else "blocked")
    if args.list_devices:
        return

    desired_id = args.device_id if gpu else "CPU"
    chosen = [device for device in candidates if device["id"] == desired_id]
    require(chosen, "requested_adapter_not_enumerated" if gpu else "cpu_id_not_enumerated",
            "unsupported" if gpu else "blocked")
    require(len(chosen) == 1, "ambiguous_device_id")
    preferences.compute_device_type = backend if gpu else "NONE"
    for device in preferences.devices:
        device.use = device.type == backend and device.id == desired_id
    scene.cycles.device = "GPU" if gpu else "CPU"
    selection["selected"] = chosen[0]
    verify_device(preferences, scene, backend, selection)


def verify_device(preferences, scene, backend, selection):
    gpu = backend != "CPU"
    device_readback(preferences, scene, selection)
    require(
        scene.render.engine == "CYCLES"
        and selection["compute_device_type"] == (backend if gpu else "NONE")
        and selection["scene_device"] == ("GPU" if gpu else "CPU")
        and selection["active_gpu_count"] == int(gpu)
        and [entry for entry in selection["preferences"] if entry["use"]]
        == [{**selection["selected"], "use": True}],
        "exclusive_device_selection_not_read_back",
    )


def set_image_settings(dec, fmt, settings):
    effective = dec.set_settings(fmt, {key: value for key, value in settings.items() if key != "linear_colorspace"})
    if "linear_colorspace" in settings:
        fmt.linear_colorspace_settings.name = settings["linear_colorspace"]
        effective["linear_colorspace"] = fmt.linear_colorspace_settings.name
    return effective


def inspect_image(oiio, path, scene):
    exr = path.suffix == ".exr"
    format_name, sample_type = ("openexr", oiio.FLOAT) if exr else ("png", oiio.UINT8)
    image = oiio.ImageInput.open(str(path))
    require(image is not None, "saved_image_not_readable", "failed")
    try:
        spec = image.spec()
        channels = list(spec.channelnames)
        require(
            image.format_name() == format_name and not spec.deep and spec.depth == 1
            and (spec.width, spec.height) == (scene.render.resolution_x, scene.render.resolution_y)
            and len(channels) == 4 and set(channels) == {"R", "G", "B", "A"}
            and all(spec.channelformat(i).basetype == sample_type for i in range(4)),
            "saved_image_contract_not_read_back", "failed",
        )
        header = {"width": spec.width, "height": spec.height, "channels": channels,
                  "channel_type": str(spec.format)}
        stamps = {}
        if exr:
            prefix = f"cycles.{scene.view_layers[0].name}."
            keys = {prefix + name: name for name in ("samples", "render_time", "synchronization_time", "total_time")}
            for attribute in spec.extra_attribs:
                if attribute.name in keys:
                    stamps[keys[attribute.name]] = attribute.value
        return header, stamps
    finally:
        image.close()


def render_sample(dec, oiio, scene, preferences, args, receipt, expected, original_image_settings):
    settings = {key: getattr(scene.cycles, key) for key in expected}
    require(settings == expected, "cycles_settings_not_read_back")
    verify_device(preferences, scene, args.backend, receipt["device_selection"])
    run = {"samples": settings["samples"], "cycles_settings": settings, "outputs": []}
    receipt["runs"].append(run)
    receipt["stage"] = "render"
    start = perf_counter_ns()
    try:
        result_status = bpy.ops.render.render(write_still=False, scene=scene.name)
    finally:
        run["render_wall_ns"] = perf_counter_ns() - start
        run["render_wall_seconds"] = run["render_wall_ns"] / 1_000_000_000
    run["render_operator_status"] = sorted(result_status)
    require(result_status == {"FINISHED"}, "render_operator_not_finished", "failed")
    verify_device(preferences, scene, args.backend, receipt["device_selection"])

    receipt["stage"] = "export"
    result = bpy.data.images.get("Render Result")
    require(result is not None, "render_result_missing", "failed")
    directory = args.output_dir / f"samples-{settings['samples']}"
    directory.mkdir(mode=0o700)
    fmt = scene.render.image_settings
    try:
        # Preserve the DEC-005 recipe: write both encodings from the same Combined buffer.
        for name, requested_image_settings in IMAGE_SETTINGS.items():
            effective = set_image_settings(dec, fmt, requested_image_settings)
            require(effective == requested_image_settings, "image_settings_not_read_back")
            path = directory / name
            result.save_render(str(path), scene=scene)
            header, stamps = inspect_image(oiio, path, scene)
            if path.suffix == ".exr":
                run["native_cycles_metadata"] = stamps
                require("samples" not in stamps or str(stamps["samples"]) == str(settings["samples"]),
                        "render_sample_stamp_mismatch", "failed")
            run["outputs"].append({
                "file": path.relative_to(args.output_dir).as_posix(),
                "encoding": ("scene-linear Rec.709; no display transform" if path.suffix == ".exr"
                             else "AgX view on sRGB display"),
                "settings": effective, "header": header, "bytes": path.stat().st_size,
                "sha256": dec.file_sha256(path),
            })
    finally:
        set_image_settings(dec, fmt, original_image_settings)


def execute(dec, args, receipt):
    blender = receipt["blender"] = dec.app_info()
    require(
        blender["version_tuple"] == BUILD_VERSION and blender["build_hash"] == BUILD_HASH
        and blender["build_config_sha256"] == BUILD_CONFIG_SHA256 and blender["build_platform"] == "Windows"
        and blender["build_options"]["cycles"] and blender["build_options"]["image_openexr"],
        "pinned_blender_release_not_read_back",
    )
    receipt["stage"] = "ocio"
    ocio = receipt["ocio"] = dec.inspect_ocio()
    require(ocio["source"] == "bundled_resource" and ocio["library_supported"]
            and ocio["library_version"] == [2, 4, 1] and not ocio["override_variables_set"]
            and ocio["sha256"] == OCIO_SHA256, "pinned_bundled_ocio_not_read_back")

    receipt["stage"] = "fixture"
    scene, receipt["fixture"] = dec.make_scene()
    require(receipt["fixture"]["input_sha256"] == FIXTURE_SHA256, "dec005_fixture_identity_mismatch")
    cycles = bpy.context.preferences.addons.get("cycles")
    require(cycles is not None, "cycles_addon_not_available")
    scene.render.engine = "CYCLES"
    selector = receipt["cycles_device_selector"] = {
        "property": "Scene.cycles.device",
        "present": hasattr(scene, "cycles") and "device" in scene.cycles.bl_rna.properties,
        "applies_to_active_engine": scene.render.engine == "CYCLES",
    }
    require(selector["present"] and selector["applies_to_active_engine"], "cycles_device_selector_not_applicable")
    receipt["stage"] = "device_enumeration" if args.list_devices else "device_selection"
    selection = receipt["device_selection"] = {
        "enumerated": [], "selected": None, "preferences": [], "compute_device_type": None,
        "active_gpu_count": None, "scene_device": None,
    }
    preferences = cycles.preferences
    configure_device(preferences, scene, args, selection)
    if args.list_devices:
        return "enumerated"

    receipt["stage"] = "image_contract"
    try:
        import OpenImageIO as oiio
    except (ImportError, OSError) as exc:
        raise GateError("bundled_image_header_api_unavailable") from exc
    receipt["openimageio_version"] = getattr(oiio, "VERSION_STRING", None)
    require(receipt["openimageio_version"] == OIIO_VERSION, "pinned_openimageio_not_read_back")
    fmt = scene.render.image_settings
    # The new scene has a byte-image format with no explicit linear colorspace.
    # Restoring its format restores the bundled byte role; do not set an unset enum.
    original_image_settings = {key: getattr(fmt, key) for key in IMAGE_FIELDS}
    try:
        image_settings = {name: set_image_settings(dec, fmt, settings) for name, settings in IMAGE_SETTINGS.items()}
        require(image_settings == IMAGE_SETTINGS, "image_settings_not_read_back")
    finally:
        set_image_settings(dec, fmt, original_image_settings)

    receipt["stage"] = "render_config"
    settings = {**dec.CYCLES_RENDER, "device": selection["scene_device"], "samples": args.samples[0]}
    require(dec.set_settings(scene.cycles, settings) == settings, "cycles_settings_not_read_back")
    config = receipt["matched_config"] = {
        "engine": scene.render.engine,
        "fixture_input_sha256": receipt["fixture"]["input_sha256"],
        "ocio_sha256": ocio["sha256"],
        "blender_build_hash": blender["build_hash"],
        "blender_build_config_sha256": blender["build_config_sha256"],
        "cycles_settings": {key: value for key, value in settings.items() if key not in ("device", "samples")},
        "image_settings": image_settings,
    }
    receipt["matched_config_sha256"] = dec.data_sha256(config)
    for samples in args.samples:
        receipt["stage"] = "render_config"
        settings["samples"] = scene.cycles.samples = samples
        render_sample(dec, oiio, scene, preferences, args, receipt, settings, original_image_settings)
    receipt["stage"] = "complete"
    return "completed"


def main():
    args = parse_args()
    args.output_dir.mkdir(mode=0o700)
    receipt = {
        "schema": "lc.gpu006-cycles-pair/1",
        "requested": {"backend": args.backend, "device_id": args.device_id, "samples": args.samples},
        "runs": [],
    }
    try:
        receipt["stage"] = "toolchain"
        with load_reference(args.output_dir) as dec:
            receipt["status"] = execute(dec, args, receipt)
    except GateError as exc:
        receipt.update(status=exc.status, reason=str(exc))
        raise
    except Exception as exc:
        receipt.update(status="failed", reason="unexpected_exception", error_type=type(exc).__name__)
        raise
    finally:
        payload = json.dumps(receipt, indent=2, sort_keys=True, allow_nan=False)
        with (args.output_dir / "receipt.json").open("x", encoding="utf-8", newline="\n") as stream:
            stream.write(payload + "\n")
        print("GPU006_CYCLES_PAIR " + json.dumps(receipt, sort_keys=True, allow_nan=False), flush=True)


if __name__ == "__main__":
    main()
