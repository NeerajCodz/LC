"""Compare two DEC-005 output directories without rerendering or modifying them.

blender --background --factory-startup --python-exit-code 1 \
  --python compare-reference.py -- --first-dir <dir> --repeat-dir <dir>

DEC005_COMPARE reports file hashes, exact decoded samples, and differences in
metadata exposed by OpenImageIO. Unequal file hashes do not by themselves fail
this comparison, and visible metadata differences do not explain every byte.
"""

import argparse
from fractions import Fraction
import hashlib
import json
from pathlib import Path
import sys

import bpy
import numpy as np
import OpenImageIO as oiio


CHANNELS = ("R", "G", "B", "A")


def parse_args():
    parser = argparse.ArgumentParser(allow_abbrev=False, description=__doc__.splitlines()[0])
    parser.add_argument("--first-dir", type=Path, required=True)
    parser.add_argument("--repeat-dir", type=Path, required=True)
    separator = sys.argv.index("--") if "--" in sys.argv else len(sys.argv)
    args = parser.parse_args(sys.argv[separator + 1:])
    if (not bpy.app.background or not bpy.app.factory_startup
            or "--python-use-system-env" in sys.argv[1:separator]):
        parser.error("use --background --factory-startup without system Python imports")
    if bpy.app.version != (4, 5, 18):
        parser.error("use the pinned Blender 4.5.18 binary")
    bundled_python = (Path(bpy.utils.resource_path("LOCAL")) / "python").resolve()
    if not Path(oiio.__file__).resolve().is_relative_to(bundled_python):
        parser.error("use Blender's bundled OpenImageIO")
    first, repeat = args.first_dir.resolve(), args.repeat_dir.resolve()
    if not first.is_dir() or not repeat.is_dir() or first.samefile(repeat):
        parser.error("provide two distinct existing output directories")
    return first, repeat


def buffer_sha256(data):
    return hashlib.sha256(memoryview(data).cast("B")).hexdigest()


def readback(directory, name, format_name, sample_type, dtype, lane):
    path = directory / name
    label = f"{lane} {name}"
    if path.is_symlink() or not path.is_file():
        raise RuntimeError(f"Expected a regular file for {label}")
    config = oiio.ImageSpec()
    if format_name == "png":
        # Preserve decoded PNG code values, including RGB under non-opaque alpha.
        config.attribute("oiio:UnassociatedAlpha", 1)
    image = oiio.ImageInput.open(str(path), config)
    if image is None:
        raise RuntimeError(f"OpenImageIO could not open {label}")
    try:
        spec = image.spec()
        channels = tuple(spec.channelnames)
        if (image.format_name() != format_name or spec.deep or spec.depth != 1
                or min(spec.width, spec.height) <= 0 or spec.nchannels != len(CHANNELS)
                or set(channels) != set(CHANNELS)
                or any(spec.channelformat(i).basetype != sample_type for i in range(spec.nchannels))):
            raise RuntimeError(f"Unexpected format, geometry or stored channel type for {label}")
        pixels = image.read_image(format=oiio.TypeDesc(sample_type))
        if (pixels is None or pixels.shape != (spec.height, spec.width, len(CHANNELS))
                or pixels.dtype != np.dtype(dtype).newbyteorder("=")):
            raise RuntimeError(f"Unexpected decoded array for {label}")
        if image.seek_subimage(0, 1) or image.seek_subimage(1, 0):
            raise RuntimeError(f"Unexpected extra image data for {label}")
        if sample_type == oiio.FLOAT and not np.isfinite(pixels).all():
            raise RuntimeError(f"Non-finite decoded sample in {label}")
        if channels != CHANNELS:
            pixels = pixels[:, :, [channels.index(channel) for channel in CHANNELS]]
        pixels = np.ascontiguousarray(pixels, dtype=dtype)
        metadata = {}
        for attribute in spec.extra_attribs:
            # Report value fingerprints, not possibly private free-form metadata.
            value = attribute.value
            value_sha = (buffer_sha256(value) if isinstance(value, np.ndarray)
                         else hashlib.sha256(repr(value).encode("utf-8")).hexdigest()
                         if value is not None else None)
            metadata[attribute.name] = {"type": str(attribute.type), "value_sha256": value_sha}
    finally:
        image.close()
    with path.open("rb") as stream:
        file_sha = hashlib.file_digest(stream, "sha256").hexdigest()
    return pixels, metadata, {
        "file_sha256": file_sha,
        "decoded_sha256": buffer_sha256(pixels),
        "data_window": [spec.x, spec.y, spec.z, spec.width, spec.height, spec.depth],
        "display_window": [spec.full_x, spec.full_y, spec.full_z,
                           spec.full_width, spec.full_height, spec.full_depth],
        "decoder_channels": channels,
    }


def max_absolute_error(first, repeat, floating):
    error = np.subtract(first, repeat, dtype=np.float64 if floating else np.int16)
    np.abs(error, out=error)
    peak = error.max()
    if not floating or peak == 0:
        return str(int(peak))
    # Float64 subtraction can round when float32 exponents are far apart. The
    # exact maximum must be among the samples tied at the rounded maximum.
    left, right = first.ravel(), repeat.ravel()
    return str(max(abs(Fraction(float(left[i])) - Fraction(float(right[i])))
                   for i in np.flatnonzero(error.ravel() == peak)))


def compare_image(first_dir, repeat_dir, name, format_name, sample_type, dtype):
    first, first_metadata, first_info = readback(first_dir, name, format_name, sample_type, dtype, "first")
    repeat, repeat_metadata, repeat_info = readback(repeat_dir, name, format_name, sample_type, dtype, "repeat")
    windows_equal = all(first_info[key] == repeat_info[key] for key in ("data_window", "display_window"))
    floating = sample_type == oiio.FLOAT
    differing_samples = maximum = None
    if first.shape == repeat.shape:
        # Compare float bits so even a sign change on zero is observable.
        bits = "<u4" if floating else "u1"
        differing_samples = int(np.count_nonzero(first.view(bits) != repeat.view(bits)))
        maximum = max_absolute_error(first, repeat, floating) if differing_samples else "0"
    return {
        "file": name,
        "decoded_channels": CHANNELS,
        "decoded_dtype": dtype,
        "first": first_info,
        "repeat": repeat_info,
        "file_sha256_equal": first_info["file_sha256"] == repeat_info["file_sha256"],
        "windows_equal": windows_equal,
        "decoded_equal": windows_equal and differing_samples == 0,
        "differing_channel_samples": differing_samples,
        "max_absolute_error_exact": maximum,
        "error_unit": "float32 sample value" if floating else "uint8 code value",
        "metadata_differences": {
            key: {"first": first_metadata.get(key), "repeat": repeat_metadata.get(key)}
            for key in sorted(first_metadata.keys() | repeat_metadata.keys())
            if first_metadata.get(key) != repeat_metadata.get(key)
        },
        "metadata_values_unavailable": {
            lane: sorted(key for key, value in metadata.items() if value["value_sha256"] is None)
            for lane, metadata in (("first", first_metadata), ("repeat", repeat_metadata))
        },
    }


def main():
    first, repeat = parse_args()
    images = [compare_image(first, repeat, *fmt) for fmt in (
        ("neutral-linear.exr", "openexr", oiio.FLOAT, "<f4"),
        ("neutral-display.png", "png", oiio.UINT8, "|u1"),
    )]
    mismatches = [image for image in images if not image["decoded_equal"]]
    receipt = {
        "schema": "dec005-reference-comparison-v1",
        "status": "decoded_mismatch" if mismatches else "completed",
        "blender_version": bpy.app.version_string,
        "openimageio_version": oiio.VERSION_STRING,
        "all_file_sha256_equal": all(image["file_sha256_equal"] for image in images),
        "all_decoded_equal": not mismatches,
        "images": images,
    }
    print("DEC005_COMPARE " + json.dumps(receipt, sort_keys=True, allow_nan=False), flush=True)
    if mismatches:
        details = "; ".join(f"{image['file']}: exact max absolute error "
                            f"{image['max_absolute_error_exact']} ({image['error_unit']}), "
                            f"windows equal={image['windows_equal']}" for image in mismatches)
        raise RuntimeError(f"Decoded comparison failed: {details}")


if __name__ == "__main__":
    main()
