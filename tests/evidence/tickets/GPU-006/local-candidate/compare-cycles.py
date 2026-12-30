"""Describe matched GPU-006 DEC-005 candidate deltas without rerendering.

blender --background --factory-startup --python-exit-code 1 \
  --python compare-cycles.py -- --cpu-dir <private-arm> --gpu-dir <private-arm>

GPU006_COMPARE reports observations only. This is not BLD-005 or GPU-G1.
"""

import argparse
import hashlib
from itertools import combinations
import json
from math import ceil
from pathlib import Path
import sys

import bpy
import numpy as np
import OpenImageIO as oiio


BLENDER_VERSION = (4, 5, 18)
BUILD_HASH = "4b433dc91dcc"
BUILD_CONFIG_SHA = "fb67017b35703909296bfa6149d98275a539bcbad098d00b5a4388309320dbba"
OIIO_VERSION = "3.0.19.1"
OCIO_SHA = "eaeb3b633cfc1ab190e0e7e1c9d6155ef43a08bb3b2e94fd5db7060bbfe59416"
FIXTURE_SHA = "d34f9e0165e404900236c37675161b07e49b2c6e098654f1613134b4d050698c"
SOURCE_SHA = "1ead2f0006780d86ac284edbef168f2c2120233bea2395357ad22b6f70d403f0"
RECEIPT_SCHEMA = "lc.gpu006-cycles-pair/1"
CHANNELS = ("R", "G", "B", "A")
WINDOW = (0, 0, 0, 192, 144, 1)
LINEAR_FILE = "neutral-linear.exr"
LINEAR_ENCODING = "scene-linear Rec.709; no display transform"
MAX_EXR_BYTES = 2 * 1024 * 1024  # Fixed 192 × 144 RGBA float32, with room for container overhead.
COMMON_IMAGE_SETTINGS = {"color_mode": "RGBA", "color_management": "FOLLOW_SCENE"}
MATCHED_CONFIG = {
    "engine": "CYCLES",
    "fixture_input_sha256": FIXTURE_SHA,
    "ocio_sha256": OCIO_SHA,
    "blender_build_hash": BUILD_HASH,
    "blender_build_config_sha256": BUILD_CONFIG_SHA,
    "cycles_settings": {
        "feature_set": "SUPPORTED", "seed": 11057, "use_animated_seed": False,
        "use_adaptive_sampling": False, "use_denoising": False, "use_guiding": False,
        "shading_system": False, "max_bounces": 4, "diffuse_bounces": 2,
        "glossy_bounces": 2, "transmission_bounces": 2, "volume_bounces": 0,
        "transparent_max_bounces": 4,
    },
    "image_settings": {
        LINEAR_FILE: {**COMMON_IMAGE_SETTINGS, "file_format": "OPEN_EXR", "color_depth": "32",
                      "exr_codec": "ZIP", "linear_colorspace": "Linear Rec.709"},
        "neutral-display.png": {**COMMON_IMAGE_SETTINGS, "file_format": "PNG", "color_depth": "8",
                                "compression": 15},
    },
}


class InvalidEvidence(ValueError):
    pass


def require(condition, detail):
    if not condition:
        raise InvalidEvidence(detail)


def canonical_sha256(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",", ":"),
                                     allow_nan=False).encode("utf-8")).hexdigest()


def parse_args():
    parser = argparse.ArgumentParser(allow_abbrev=False, description=__doc__.splitlines()[0])
    parser.add_argument("--cpu-dir", type=Path, required=True)
    parser.add_argument("--gpu-dir", type=Path, required=True)
    separator = sys.argv.index("--") if "--" in sys.argv else len(sys.argv)
    args = parser.parse_args(sys.argv[separator + 1:])
    app = bpy.app
    if (not app.background or not app.factory_startup
            or "--python-use-system-env" in sys.argv[1:separator]):
        parser.error("use --background --factory-startup without system Python imports")
    options = {key: getattr(app.build_options, key, None)
               for key in ("cycles", "cycles_osl", "image_openexr", "openexr")}
    flags = {key: getattr(app, key).decode("utf-8", "replace")
             for key in ("build_cflags", "build_cxxflags", "build_linkflags")}
    if (app.version != BLENDER_VERSION or app.build_hash.decode() != BUILD_HASH
            or canonical_sha256({"flags": flags, "options": options}) != BUILD_CONFIG_SHA):
        parser.error("use the exact DEC-005 Blender 4.5.18 Windows release build")
    bundled_python = (Path(bpy.utils.resource_path("LOCAL")) / "python").resolve()
    if (oiio.VERSION_STRING != OIIO_VERSION
            or not Path(oiio.__file__).resolve().is_relative_to(bundled_python)):
        parser.error("use the pinned Blender-bundled OpenImageIO")
    cpu, gpu = args.cpu_dir.resolve(), args.gpu_dir.resolve()
    if not cpu.is_dir() or not gpu.is_dir() or cpu.samefile(gpu):
        parser.error("provide distinct existing private CPU and GPU arm directories")
    return cpu, gpu


def read_arm(root, lane):
    path = root / "receipt.json"
    require(path.resolve() == path and path.is_file(), f"{lane}: expected a regular receipt.json")
    raw = path.read_bytes()
    receipt = json.loads(raw)
    require(receipt["schema"] == RECEIPT_SCHEMA, f"{lane}: wrong receipt schema")
    status, requested = receipt["status"], receipt["requested"]
    require(status in ("completed", "enumerated", "unsupported", "blocked", "failed"),
            f"{lane}: unknown arm status")
    backend, device_id = requested["backend"], requested["device_id"]
    if lane == "cpu":
        require(backend == "CPU" and device_id is None, "cpu: expected the candidate CPU arm")
    else:
        require(backend in ("OPTIX", "CUDA"), "gpu: expected an OPTIX or CUDA arm, never CPU")
    summary = {"receipt_sha256": hashlib.sha256(raw).hexdigest(), "status": status,
               "backend": backend, "requested_device_id": device_id}
    for key in ("stage", "reason", "error_type"):
        if key in receipt:
            summary[key] = receipt[key]
    return receipt, summary


def validate_arm(receipt, lane):
    # Pin the effective recipe independently; equal but changed recipes are not matched evidence.
    blender, fixture, ocio = (receipt[key] for key in ("blender", "fixture", "ocio"))
    require(tuple(blender["version_tuple"]) == BLENDER_VERSION and blender["build_hash"] == BUILD_HASH
            and blender["build_config_sha256"] == BUILD_CONFIG_SHA and blender["background"] is True
            and blender["build_platform"] == "Windows" and receipt["openimageio_version"] == OIIO_VERSION,
            f"{lane}: unpinned Blender build or decoder")
    require(receipt["stage"] == "complete" and receipt["cycles_device_selector"] == {
        "property": "Scene.cycles.device", "present": True, "applies_to_active_engine": True,
    }, f"{lane}: no completed render with an applicable Cycles device selector")
    require(fixture["input_sha256"] == FIXTURE_SHA and fixture["source_sha256"] == SOURCE_SHA
            and canonical_sha256({key: value for key, value in fixture.items()
                                  if key != "input_sha256"}) == FIXTURE_SHA,
            f"{lane}: unpinned fixture source, scene or color settings")
    require(ocio["source"] == "bundled_resource" and ocio["sha256"] == OCIO_SHA
            and ocio["library_supported"] is True and ocio["library_version"] == [2, 4, 1]
            and ocio["override_variables_set"] == [], f"{lane}: unpinned OCIO configuration")
    config_sha = canonical_sha256(receipt["matched_config"])
    require(config_sha == receipt["matched_config_sha256"] == canonical_sha256(MATCHED_CONFIG),
            f"{lane}: unpinned matched Cycles or output settings")

    requested = receipt["requested"]
    samples, runs = requested["samples"], receipt["runs"]
    require(isinstance(samples, list) and 1 <= len(samples) <= 3
            and all(type(n) is int and 1 <= n <= 64 for n in samples)
            and samples == sorted(set(samples)), f"{lane}: invalid bounded sample schedule")
    require(canonical_sha256([run["samples"] for run in runs]) == canonical_sha256(samples),
            f"{lane}: sample schedule differs from the actual runs")
    cpu = lane == "cpu"
    selected_type, scene_device = ("CPU", "CPU") if cpu else (requested["backend"], "GPU")
    selected_id = "CPU" if cpu else requested["device_id"]
    devices = receipt["device_selection"]
    selected = devices["selected"]
    enabled = [device for device in devices["preferences"] if device["use"] is True]
    require(isinstance(selected_id, str) and bool(selected_id)
            and selected["id"] == selected_id and selected["type"] == selected_type
            and devices["enumerated"].count(selected) == 1
            and enabled == [{**selected, "use": True}]
            and devices["scene_device"] == scene_device
            and devices["compute_device_type"] == ("NONE" if cpu else selected_type)
            and devices["active_gpu_count"] == (0 if cpu else 1),
            f"{lane}: did not select only the requested device")
    for run in runs:
        require(run["render_operator_status"] == ["FINISHED"], f"{lane}: render did not finish")
        cycles = {**MATCHED_CONFIG["cycles_settings"], "samples": run["samples"], "device": scene_device}
        require(canonical_sha256(run["cycles_settings"]) == canonical_sha256(cycles),
                f"{lane}: effective Cycles settings differ at {run['samples']} samples")
    return samples, selected


def decode_linear(root, run, lane):
    samples = run["samples"]
    relative = f"samples-{samples}/{LINEAR_FILE}"
    label = f"{lane} {relative}"
    outputs = [output for output in run["outputs"] if output["file"] == relative]
    require(len(outputs) == 1, f"{label}: missing or ambiguous EXR output receipt")
    output = outputs[0]
    require(output["encoding"] == LINEAR_ENCODING
            and output["settings"] == MATCHED_CONFIG["image_settings"][LINEAR_FILE],
            f"{label}: unexpected linear output settings")
    path = root / relative
    require(path.resolve() == path and path.is_file(), f"{label}: expected a regular EXR in the arm")
    size = path.stat().st_size
    require(0 < size <= MAX_EXR_BYTES and size == output["bytes"], f"{label}: bad EXR size")
    with path.open("rb") as stream:
        container_sha = hashlib.file_digest(stream, "sha256").hexdigest()
    require(container_sha == output["sha256"], f"{label}: EXR hash differs from the arm receipt")

    # DEC-005's empty ImageSpec config for EXR: no color or alpha conversion.
    image = oiio.ImageInput.open(str(path), oiio.ImageSpec())
    require(image is not None, f"{label}: OpenImageIO could not open EXR")
    try:
        spec = image.spec()
        data_window = (spec.x, spec.y, spec.z, spec.width, spec.height, spec.depth)
        display_window = (spec.full_x, spec.full_y, spec.full_z,
                          spec.full_width, spec.full_height, spec.full_depth)
        channels = tuple(spec.channelnames)
        require(image.format_name() == "openexr" and not spec.deep
                and data_window == display_window == WINDOW
                and spec.nchannels == len(CHANNELS) and set(channels) == set(CHANNELS)
                and all(spec.channelformat(i).basetype == oiio.FLOAT for i in range(spec.nchannels)),
                f"{label}: expected the fixed float32 RGBA EXR and windows")
        require(output["header"] == {"width": spec.width, "height": spec.height,
                                     "channels": list(channels), "channel_type": str(spec.format)},
                f"{label}: actual EXR header differs from the arm receipt")
        sample_stamp = next((attr.value for attr in spec.extra_attribs
                             if attr.name == "cycles.ViewLayer.samples"), None)
        require(sample_stamp == run["native_cycles_metadata"].get("samples")
                and (sample_stamp is None or str(sample_stamp) == str(samples)),
                f"{label}: inconsistent native Cycles sample stamp")
        pixels = image.read_image(format=oiio.TypeDesc(oiio.FLOAT))
        require(pixels is not None and pixels.shape == (WINDOW[4], WINDOW[3], len(CHANNELS))
                and pixels.dtype == np.dtype("=f4"), f"{label}: invalid decoded float32 array")
        require(not image.seek_subimage(0, 1) and not image.seek_subimage(1, 0),
                f"{label}: unexpected mip or subimage")
        require(np.isfinite(pixels).all(), f"{label}: non-finite decoded float32 sample")
    finally:
        image.close()
    if channels != CHANNELS:
        pixels = pixels[:, :, [channels.index(channel) for channel in CHANNELS]]
    pixels = np.ascontiguousarray(pixels, dtype="<f4")
    return path, pixels, {
        "file": relative, "container_sha256": container_sha, "container_bytes": size,
        "decoder_channels": channels, "native_cycles_sample_stamp": sample_stamp,
        "decoded_sha256": hashlib.sha256(memoryview(pixels).cast("B")).hexdigest(),
    }


def summarize(delta, magnitude, different_bits):
    ordered = np.sort(magnitude, axis=None)
    count = ordered.size
    tail_count = ceil(count / 100)
    flat_delta = delta.ravel()
    return {
        "channel_samples": count, "float32_bits_different": int(np.count_nonzero(different_bits)),
        "mean_signed_delta": float(np.mean(delta)), "mean_absolute_error": float(np.mean(magnitude)),
        "rmse": float(np.sqrt(np.vdot(flat_delta, flat_delta) / count)),
        "absolute_error_percentiles_nearest_rank": {
            f"p{p:g}": float(ordered[ceil(count * p / 100) - 1]) for p in (50, 95, 99, 99.9)
        },
        "top_one_percent_count": tail_count,
        "top_one_percent_mean_absolute_error": float(np.mean(ordered[-tail_count:])),
        "max_absolute_error": float(ordered[-1]),
    }


def measure(left, right):
    delta = np.subtract(right, left, dtype=np.float64)
    magnitude = np.abs(delta)
    different_bits = left.view("<u4") != right.view("<u4")
    peak = int(magnitude.argmax())
    y, x, c = np.unravel_index(peak, magnitude.shape)
    return {
        "observed_decoded_float32_bits_equal": not bool(different_bits.any()),
        "rgb": summarize(delta[:, :, :3], magnitude[:, :, :3], different_bits[:, :, :3]),
        "channels": {channel: summarize(delta[:, :, i], magnitude[:, :, i], different_bits[:, :, i])
                     for i, channel in enumerate(CHANNELS)},
        "first_maximum_rgba_error_location": (
            {"x": int(x), "y": int(y), "channel": CHANNELS[c]} if magnitude[y, x, c] else None
        ),
    }


def compare(cpu_dir, gpu_dir, report):
    cpu, cpu_summary = read_arm(cpu_dir, "cpu")
    gpu, gpu_summary = read_arm(gpu_dir, "gpu")
    report["arms"] = {"cpu": cpu_summary, "gpu": gpu_summary}
    if cpu["status"] != "completed" or gpu["status"] != "completed":
        return "unavailable"
    cpu_samples, cpu_summary["selected"] = validate_arm(cpu, "cpu")
    gpu_samples, gpu_summary["selected"] = validate_arm(gpu, "gpu")
    require(cpu_samples == gpu_samples, "CPU and GPU sample schedules differ")
    cpu_images = [decode_linear(cpu_dir, run, "cpu") for run in cpu["runs"]]
    gpu_images = [decode_linear(gpu_dir, run, "gpu") for run in gpu["runs"]]
    for left, right in combinations([path for path, _, _ in cpu_images + gpu_images], 2):
        require(not left.samefile(right), "Different arms or sample counts must not alias one EXR file")

    report["matched_config_sha256"] = cpu["matched_config_sha256"]
    report["linear_exrs"] = {"channels": CHANNELS, "decoded_dtype": "<f4", "encoding": LINEAR_ENCODING,
                             "data_window": WINDOW, "display_window": WINDOW, "pass": "Combined"}
    report["cross_mode"] = [
        {"samples": n, "cpu": left_info, "gpu": right_info,
         "container_sha256_equal": left_info["container_sha256"] == right_info["container_sha256"],
         "decoded_gpu_minus_cpu": measure(left, right)}
        for n, (_, left, left_info), (_, right, right_info) in zip(cpu_samples, cpu_images, gpu_images)
    ]
    report["same_mode_progression"] = {
        "status": "measured" if len(cpu_samples) > 1 else "unavailable_single_sample_count",
        **{lane: [
            {"from_samples": cpu_samples[i], "to_samples": cpu_samples[j],
             "decoded_higher_minus_lower": measure(images[i][1], images[j][1])}
            for i, j in combinations(range(len(cpu_samples)), 2)
        ] for lane, images in (("cpu", cpu_images), ("gpu", gpu_images))},
    }
    return "measured"


def main():
    cpu_dir, gpu_dir = parse_args()
    report = {
        "schema": "lc.gpu006-cycles-comparison/1",
        "decoder": {"api": "OpenImageIO.ImageInput.read_image", "version": OIIO_VERSION,
                    "blender_build_hash": BUILD_HASH},
        "scope": "Local DEC-005 neutral-shell candidate only; not the BLD-005 reference or GPU-G1 signoff.",
        "limits": [
            "One seed and one run per device/sample count; no run-to-run or cross-device reproducibility claim.",
            "Linear float32 Combined only, undenoised; display PNGs are not read or compared.",
            "Deltas are descriptive, not convergence, parity, feature support or acceptance thresholds.",
            "Same-mode higher sample counts are not ground truth; exact device selection is not allocation telemetry.",
            "High-error tails cover image samples, not semantic masks or representative fine-detail regions.",
        ],
        "absent_passes": ["normal", "depth", "mask", "albedo", "component passes"],
        "absent_passes_status": "not produced by this recipe; no inference of device support",
        "cross_mode": None,
        "same_mode_progression": None,
    }
    try:
        report["status"] = compare(cpu_dir, gpu_dir, report)
    except InvalidEvidence as exc:
        report.update(status="invalid", reason=str(exc))
    except (KeyError, TypeError, ValueError, OSError) as exc:
        report.update(status="invalid", reason=f"Unreadable or malformed input ({type(exc).__name__})")
    print("GPU006_COMPARE " + json.dumps(report, sort_keys=True, allow_nan=False), flush=True)
    if report["status"] == "invalid":
        raise RuntimeError(report["reason"])


if __name__ == "__main__":
    main()
