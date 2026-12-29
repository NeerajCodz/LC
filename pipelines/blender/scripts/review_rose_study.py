"""Render one authored pose diagnostic from a CLI-opened Blender rose study."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import sys

import bpy
from mathutils import Vector


VIEW_DIRECTIONS = {
    # Directions point from the subject to the camera. Blender +Z is up;
    # the source's front maps to Blender -Y.
    "front": (0, -1, 0),
    "side": (1, 0, 0),
    "three-quarter": (1, -1, 0.24),
    "macro": (0.60, -1, 0.45),
    "insertion": (0.85, -1, -0.4),
}
LIGHT_DIRECTIONS = {
    # In the camera's horizontal frame: right, toward camera, up.
    "front": (-0.35, 1, 0.55),
    "grazing": (1, 0.12, 0.18),
    "back": (0.42, -1, 0.37),
}
HEAD_ROLES = {"petal", "sepal"}
REVIEW_FORMAT = "lc-rose-blender-review/1"
S1_STUDIO_RECEIPTS = {
    "macro": "36928ff8dd47c555c5c34cf6efa8e3b68a3e1784e5b8206e96dab3e65278eb51",
    "insertion": "f130c75194d925eaebb5c17ed4b949f51433a21efcbda993918389e1173e78e9",
}
S1_RENDER = (768, 24, 4)


def parse_args():
    parser = argparse.ArgumentParser(
        prog=Path(__file__).name,
        description=__doc__,
        usage="blender -b STUDY.blend --python-exit-code 1 --python %(prog)s -- "
        "--output NEW_DIRECTORY --view VIEW --light LIGHT --size N --samples N [--threads N] "
        "[--studio-from-receipt RECEIPT_JSON]",
    )
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--view", choices=VIEW_DIRECTIONS, required=True)
    parser.add_argument("--light", choices=LIGHT_DIRECTIONS, required=True)
    parser.add_argument("--size", type=int, required=True, help="Square resolution in pixels")
    parser.add_argument("--samples", type=int, required=True, help="Cycles samples per pixel")
    parser.add_argument("--threads", type=int, default=0, help="CPU threads (0: Blender automatic)")
    parser.add_argument("--studio-from-receipt", type=Path, metavar="RECEIPT_JSON",
                        help="Reuse the original local S1 full-open macro or insertion grazing "
                        "studio (requires --size 768 --samples 24 --threads 4)")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if not 4 <= args.size <= 65536:
        parser.error("--size must be between 4 and 65536")
    if not 1 <= args.samples <= 16777216:
        parser.error("--samples must be between 1 and 16777216")
    if not 0 <= args.threads <= 1024:
        parser.error("--threads must be between 0 and 1024")
    if args.studio_from_receipt is not None:
        if args.view not in S1_STUDIO_RECEIPTS or args.light != "grazing":
            parser.error("--studio-from-receipt requires macro or insertion with --light grazing")
        if (args.size, args.samples, args.threads) != S1_RENDER:
            parser.error("--studio-from-receipt requires --size 768 --samples 24 --threads 4")
    return args


def _bounded_number(value, low, high):
    return type(value) in (int, float) and low <= value <= high


def _bounded_vector(values, length, low, high):
    return (isinstance(values, list) and len(values) == length
            and all(_bounded_number(value, low, high) for value in values))


def _load_s1_studio(args, source, tool):
    def require(condition, message):
        if not condition:
            raise SystemExit(f"--studio-from-receipt: {message}")

    path = args.studio_from_receipt
    try:
        require(path.is_file(), "expected a local receipt JSON file")
        with path.open("rb") as stream:
            data = stream.read(8193)
        require(len(data) <= 8192, "expected a receipt no larger than 8 KiB")
        receipt = json.loads(data)
    except (OSError, ValueError, RecursionError):
        raise SystemExit("--studio-from-receipt: could not read a receipt JSON file") from None

    require(isinstance(receipt, dict) and receipt.get("format") == REVIEW_FORMAT,
            f"expected {REVIEW_FORMAT}")
    fields = ("source", "tool", "camera", "key", "world", "render", "display", "images")
    require(all(isinstance(receipt.get(field), dict) for field in fields),
            "missing or malformed review fields")
    require((receipt.get("view"), receipt.get("light")) == (args.view, args.light),
            "receipt view/light does not match the requested review")
    prior_source = receipt["source"]
    require((prior_source.get("bloom"), prior_source.get("frame"), prior_source.get("subframe"))
            == (source["lc_bloom"], source.frame_current, source.frame_subframe) == (1, 1, 0),
            "receipt and opened study must be full-open at frame 1, subframe 0")
    prior_tool = receipt["tool"]
    require((tool["blender_version"], tool["blender_build_hash"],
             prior_tool.get("blender_version"), prior_tool.get("blender_build_hash"))
            == ("4.5.18 LTS", "4b433dc91dcc", "4.5.18 LTS", "4b433dc91dcc"),
            "receipt and runtime must use pinned Blender 4.5.18 LTS (4b433dc91dcc)")
    require(all(prior_tool.get(field) == tool[field] for field in
                ("python_version", "ocio_version", "bundled_ocio_file_sha256")),
            "bundled native runtime/color configuration does not match the original review")
    render = receipt["render"]
    require((render.get("resolution_px"), render.get("resolution_percent"),
             render.get("pixel_aspect"), render.get("samples"),
             render.get("threads_mode"), render.get("threads"))
            == ([768, 768], 100, [1, 1], 24, "FIXED", 4),
            "receipt does not record the original square render viewport and sampling")

    camera, key = receipt["camera"], receipt["key"]
    historical_roles = ["collar"] if args.view == "insertion" else sorted(HEAD_ROLES)
    require(camera.get("type") == "ORTHO" and camera.get("depth_of_field") is False
            and camera.get("framed_roles") == historical_roles
            and key.get("type") == "AREA" and key.get("shape") == "DISK",
            "unexpected orthographic camera or disk light settings")
    clip = camera.get("clip_m")
    scale = camera.get("ortho_scale_m")
    require(_bounded_vector(clip, 2, 0.0001, 2) and _bounded_number(scale, 0.001, 1)
            and clip[0] < scale < clip[1]
            and _bounded_number(key.get("size_m"), 0.001, 1)
            and _bounded_number(key.get("energy_w"), 0.001, 100)
            and all(_bounded_vector(obj.get("target_m"), 3, -1, 1)
                    and _bounded_vector(obj.get("location_m"), 3, -1, 1)
                    and _bounded_vector(obj.get("rotation_euler_xyz_rad"), 3, -3.142, 3.142)
                    for obj in (camera, key)),
            "camera or key transforms, clipping, or physical values are out of bounds")

    # Lock the original receipt bytes, not a file name or arbitrary lookalike. No
    # blend, image, OCIO path or other asset named by the receipt is ever opened.
    digest = hashlib.sha256(data).hexdigest()
    require(digest == S1_STUDIO_RECEIPTS[args.view],
            "receipt is not the pinned original S1 review for this view")
    return receipt, digest


class Bounds:
    def __init__(self):
        self.low = [float("inf")] * 3
        self.high = [float("-inf")] * 3

    def include(self, point):
        for i, value in enumerate(point):
            if value < self.low[i]:
                self.low[i] = value
            if value > self.high[i]:
                self.high[i] = value

    @property
    def center(self):
        return (Vector(self.high) + Vector(self.low)) / 2

    @property
    def extent(self):
        return Vector(self.high) - Vector(self.low)


def frame_study(study, view):
    backward = Vector(VIEW_DIRECTIONS[view]).normalized()
    right = Vector((0, 0, 1)).cross(backward).normalized()
    up = backward.cross(right)
    nearest = float("-inf")
    farthest = float("inf")
    head = Bounds()
    projected = Bounds()
    framed_roles = {"collar"} if view == "insertion" else HEAD_ROLES if view == "macro" else None
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in study.all_objects:
        if obj.type != "MESH":
            continue
        role = obj["lc_role"]
        is_head = role in HEAD_ROLES
        evaluated = obj.evaluated_get(depsgraph)
        matrix = evaluated.matrix_world
        for vertex in evaluated.data.vertices:
            position = matrix @ vertex.co
            depth = position.dot(backward)
            nearest = max(nearest, depth)
            farthest = min(farthest, depth)
            if is_head:
                head.include(position)
            if framed_roles is None or role in framed_roles:
                projected.include((position.dot(right), position.dot(up), depth))
    head_scale = head.extent.length
    center = projected.center
    extent = projected.extent
    scale = max(extent.x, extent.y) * (2.4 if view == "insertion" else 1.12)
    target = right * center.x + up * center.y + backward * center.z
    # Every vertex remains in front of the camera, even those cropped out of macro.
    distance = nearest - center.z + scale
    location = target + backward * distance
    clip_end = nearest - farthest + 2 * scale
    return target, location, scale, clip_end, head.center, head_scale, right, backward


def make_studio(source, study, args, prior=None):
    if prior is None:
        target, location, scale, clip_end, head, head_scale, right, backward = frame_study(study, args.view)
        camera_rotation = (-backward).to_track_quat("-Z", "Y").to_euler()
        clip_start = 0.001
        # Keep the same key distance, size and power when comparing directions or crops.
        horizontal_backward = Vector((backward.x, backward.y, 0)).normalized()
        x, y, z = LIGHT_DIRECTIONS[args.light]
        key_direction = (x * right + y * horizontal_backward + Vector((0, 0, z))).normalized()
        key_location = head + key_direction * (2.8 * head_scale)
        key_rotation = (-key_direction).to_track_quat("-Z", "Y").to_euler()
        key_size, key_energy = 0.9 * head_scale, 100 * head_scale ** 2
    else:
        # The joined study has no visible collar to auto-frame. Only reuse
        # transforms and optical settings; keep the study's existing visibility.
        camera_pose, key_pose = prior["camera"], prior["key"]
        target, location = camera_pose["target_m"], camera_pose["location_m"]
        camera_rotation = camera_pose["rotation_euler_xyz_rad"]
        scale = camera_pose["ortho_scale_m"]
        clip_start, clip_end = camera_pose["clip_m"]
        head, key_location = key_pose["target_m"], key_pose["location_m"]
        key_rotation = key_pose["rotation_euler_xyz_rad"]
        key_size, key_energy = key_pose["size_m"], key_pose["energy_w"]

    scene = bpy.data.scenes.new("LC Rose Study Review")
    scene.collection.children.link(study)
    scene.frame_set(source.frame_current, subframe=source.frame_subframe)

    camera_data = bpy.data.cameras.new("Review orthographic")
    camera = bpy.data.objects.new(camera_data.name, camera_data)
    scene.collection.objects.link(camera)
    camera.location = location
    camera.rotation_euler = camera_rotation
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = scale
    camera_data.clip_start = clip_start
    camera_data.clip_end = clip_end
    camera_data.dof.use_dof = False
    scene.camera = camera

    light_data = bpy.data.lights.new("Review key", "AREA")
    key = bpy.data.objects.new(light_data.name, light_data)
    scene.collection.objects.link(key)
    key.location = key_location
    key.rotation_euler = key_rotation
    light_data.shape = "DISK"
    light_data.size = key_size
    light_data.energy = key_energy
    light_data.color = (1, 1, 1)

    world = bpy.data.worlds.new("Review neutral studio")
    scene.world = world
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    ambient = nodes.get("Background")
    ambient.inputs["Color"].default_value = (0.18, 0.18, 0.18, 1)
    ambient.inputs["Strength"].default_value = 0.35
    backdrop = nodes.new("ShaderNodeBackground")
    backdrop.inputs["Color"].default_value = (0.18, 0.18, 0.18, 1)
    backdrop.inputs["Strength"].default_value = 1
    ray = nodes.new("ShaderNodeLightPath")
    mix = nodes.new("ShaderNodeMixShader")
    links.new(ray.outputs["Is Camera Ray"], mix.inputs[0])
    links.new(ambient.outputs[0], mix.inputs[1])
    links.new(backdrop.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], nodes.get("World Output").inputs["Surface"])

    settings = {
        "camera": {
            "type": camera_data.type,
            "target_m": list(target),
            "location_m": list(camera.location),
            "rotation_euler_xyz_rad": list(camera.rotation_euler),
            "ortho_scale_m": camera_data.ortho_scale,
            "clip_m": [camera_data.clip_start, camera_data.clip_end],
            "depth_of_field": camera_data.dof.use_dof,
            "framed_roles": (["collar"] if args.view == "insertion"
                             else sorted(HEAD_ROLES) if args.view == "macro" else "all"),
        },
        "key": {
            "type": light_data.type,
            "shape": light_data.shape,
            "target_m": list(head),
            "location_m": list(key.location),
            "rotation_euler_xyz_rad": list(key.rotation_euler),
            "size_m": light_data.size,
            "energy_w": light_data.energy,
            "color": list(light_data.color),
        },
        "world": {
            "other_rays": {
                "linear_rgb": list(ambient.inputs["Color"].default_value)[:3],
                "strength": ambient.inputs["Strength"].default_value,
            },
            "camera_rays": {
                "linear_rgb": list(backdrop.inputs["Color"].default_value)[:3],
                "strength": backdrop.inputs["Strength"].default_value,
            },
        },
    }
    return scene, settings


def render_review(scene, args, output):
    render = scene.render
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = args.samples
    scene.cycles.seed = 1234
    scene.cycles.use_animated_seed = False
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    render.resolution_x = render.resolution_y = args.size
    render.resolution_percentage = 100
    render.pixel_aspect_x = render.pixel_aspect_y = 1
    render.film_transparent = False
    render.threads_mode = "FIXED" if args.threads else "AUTO"
    if args.threads:
        render.threads = args.threads

    scene.display_settings.display_device = "sRGB"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1

    exr = output / "review.exr"
    png = output / "review.png"
    image_format = render.image_settings
    image_format.color_management = "FOLLOW_SCENE"
    image_format.file_format = "OPEN_EXR"
    image_format.color_mode = "RGB"
    image_format.color_depth = "32"
    image_format.exr_codec = "ZIP"
    render.filepath = str(exr)
    bpy.ops.render.render(write_still=True, scene=scene.name)

    # Derive the display PNG from the same unclamped linear EXR, not a second render.
    image = bpy.data.images.load(str(exr), check_existing=False)
    linear_color_space = image.colorspace_settings.name
    image_format.file_format = "PNG"
    image_format.color_depth = "8"
    image_format.color_mode = "RGB"
    image.save_render(str(png), scene=scene)
    bpy.data.images.remove(image)
    return {
        "render": {
            "engine": render.engine,
            "device": scene.cycles.device,
            "samples": scene.cycles.samples,
            "seed": scene.cycles.seed,
            "adaptive_sampling": scene.cycles.use_adaptive_sampling,
            "denoising": scene.cycles.use_denoising,
            "resolution_px": [render.resolution_x, render.resolution_y],
            "resolution_percent": render.resolution_percentage,
            "pixel_aspect": [render.pixel_aspect_x, render.pixel_aspect_y],
            "threads_mode": render.threads_mode,
            "threads": render.threads,
            "film_transparent": render.film_transparent,
        },
        "display": {
            "device": scene.display_settings.display_device,
            "view_transform": scene.view_settings.view_transform,
            "look": scene.view_settings.look,
            "exposure": scene.view_settings.exposure,
            "gamma": scene.view_settings.gamma,
        },
        "images": {
            "linear": {
                "file": exr.name, "sha256": sha256(exr), "format": "OpenEXR RGB float32 ZIP",
                "color_space": linear_color_space,
            },
            "display": {"file": png.name, "sha256": sha256(png), "format": "PNG RGB uint8"},
        },
    }


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    args = parse_args()
    source = bpy.context.scene
    if not bpy.data.filepath or "lc_bloom" not in source:
        raise SystemExit("Open an imported rose study .blend before running this script.")
    bloom = source["lc_bloom"]
    if bloom not in (0, 0.5, 1):
        raise SystemExit("Expected an authored rose study bloom pose (0, 0.5 or 1).")
    study = next((c for c in source.collection.children_recursive if c.name == "LC Rose Study"), None)
    if study is None:
        raise SystemExit("The opened scene has no 'LC Rose Study' collection.")
    if os.environ.get("OCIO"):
        raise SystemExit("Unset OCIO to use Blender's bundled color configuration.")
    ocio = Path(bpy.utils.system_resource("DATAFILES")) / "colormanagement"
    ocio_files = {f.relative_to(ocio).as_posix(): sha256(f)
                  for f in sorted(ocio.rglob("*")) if f.is_file()}
    if "config.ocio" not in ocio_files:
        raise SystemExit("Bundled OpenColorIO configuration was not found.")
    tool = {
        "script": Path(__file__).name,
        "sha256": sha256(Path(__file__)),
        "blender_version": bpy.app.version_string,
        "blender_build_hash": bpy.app.build_hash.decode("ascii"),
        "python_version": sys.version.split()[0],
        "ocio_version": bpy.app.ocio.version_string.strip(),
        "bundled_ocio_file_sha256": ocio_files,
    }
    prior = None
    if args.studio_from_receipt is not None:
        prior, studio_digest = _load_s1_studio(args, source, tool)

    blend = Path(bpy.data.filepath)
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=False)
    scene, studio = make_studio(source, study, args, prior)
    if prior is not None and any(value != prior[field] for field, value in studio.items()):
        raise SystemExit("--studio-from-receipt: native studio settings differ from the source receipt")

    print(f"Rose study diagnostic: bloom={bloom:g}, {args.view}/{args.light}, "
          f"{args.size}x{args.size}, {args.samples} CPU Cycles samples", flush=True)
    receipt = {
        "format": REVIEW_FORMAT,
        "scope": "Authored static pose diagnostic; not calibrated or production validation.",
        "source": {
            "blend": blend.name,
            "sha256": sha256(blend),
            "scene": source.name,
            "bloom": bloom,
            "frame": source.frame_current,
            "subframe": source.frame_subframe,
        },
        "tool": tool,
        "view": args.view,
        "light": args.light,
        **studio,
        **render_review(scene, args, output),
    }
    if prior is not None:
        receipt["studio_from_receipt"] = {
            "sha256": studio_digest,
            "framed_roles_refer_to_source_review": True,
            "scope": "Camera, key and world settings only; no source geometry imported or re-framed.",
        }
    (output / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote review.exr, review.png and receipt.json to {output}", flush=True)


if __name__ == "__main__":
    main()
