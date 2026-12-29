"""DEC-005 neutral fixture, not a species benchmark or toolchain approval.

Run each invocation in a separate Blender process, with a different nonexistent
output directory under a caller-controlled private parent:

    blender --background --factory-startup --python-exit-code 1 \
      --python toolchain-probe.py -- --output-dir <new-private-directory>

Add --engine BLENDER_EEVEE for the CPU-only capability gate (no render).
Capture the DEC005_PROBE JSON line from stdout; do not track generated images.
"""

import argparse
from collections import Counter
import hashlib
import importlib
import json
import os
from pathlib import Path
import platform
from random import Random
import sys

import bpy
from mathutils import Vector


SEED = 11057
RECEIPT_PREFIX = "DEC005_PROBE "
COMMON_RENDER = {
    "resolution_x": 192,
    "resolution_y": 144,
    "resolution_percentage": 100,
    "pixel_aspect_x": 1.0,
    "pixel_aspect_y": 1.0,
    "threads_mode": "FIXED",
    "threads": 1,
    "film_transparent": False,
    "dither_intensity": 0.0,
    "use_border": False,
    "use_compositing": False,
    "use_motion_blur": False,
    "use_multiview": False,
    "use_persistent_data": False,
    "use_sequencer": False,
    "use_stamp": False,
}
CYCLES_RENDER = {
    "device": "CPU",
    "feature_set": "SUPPORTED",
    "samples": 24,
    "seed": SEED,
    "use_animated_seed": False,
    "use_adaptive_sampling": False,
    "use_denoising": False,
    "use_guiding": False,
    "shading_system": False,
    "max_bounces": 4,
    "diffuse_bounces": 2,
    "glossy_bounces": 2,
    "transmission_bounces": 2,
    "volume_bounces": 0,
    "transparent_max_bounces": 4,
}
OCIO_DIRECTORY = "colormanagement"
OCIO_FILENAME = "config.ocio"


def file_sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def data_sha256(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",", ":"),
                                     allow_nan=False).encode("utf-8")).hexdigest()


def emit(receipt):
    print(RECEIPT_PREFIX + json.dumps(receipt, sort_keys=True, allow_nan=False), flush=True)


def parse_args():
    parser = argparse.ArgumentParser(allow_abbrev=False, description=__doc__.splitlines()[0])
    _, separator, arguments = sys.argv.partition("--") if isinstance(sys.argv, str) else (None, None, None)
    if "--" in sys.argv:
        separator = sys.argv.index("--")
        blender_args, arguments = sys.argv[1:separator], sys.argv[separator + 1:]
    else:
        blender_args, arguments = sys.argv[1:], []
    parser.add_argument("--output-dir", type=Path, required=True,
                        help="Nonexistent directory beneath an existing private parent")
    parser.add_argument("--engine", choices=("CYCLES", "BLENDER_EEVEE"), default="CYCLES")
    args = parser.parse_args(arguments)
    if not bpy.app.background or "--factory-startup" not in blender_args or bpy.data.filepath:
        parser.error("use --background --factory-startup without an input .blend")
    if "--python-use-system-env" in blender_args:
        parser.error("do not enable system Python imports")
    args.output_dir = args.output_dir.absolute()
    if not args.output_dir.parent.is_dir():
        parser.error("--output-dir must have an existing private parent directory")
    if args.output_dir.exists() or args.output_dir.is_symlink():
        parser.error("--output-dir must not already exist")
    return args


def app_info():
    app = bpy.app
    text_fields = ("build_branch", "build_commit_date", "build_commit_time", "build_date",
                   "build_time", "build_system", "build_type", "build_hash", "build_platform")
    build = {key: getattr(app, key).decode("utf-8", "replace") for key in text_fields}
    # Flags can include absolute build paths. Fingerprint them, don't print them.
    flags = {key: getattr(app, key).decode("utf-8", "replace")
             for key in ("build_cflags", "build_cxxflags", "build_linkflags")}
    # Blender 4.5 exposes image_openexr. Record absent fields as null, not disabled.
    options = {key: getattr(app.build_options, key, None)
               for key in ("cycles", "cycles_osl", "image_openexr", "openexr")}
    return {
        "version": app.version_string,
        "version_tuple": list(app.version),
        "background": app.background,
        **build,
        "build_options": options,
        "build_config_sha256": data_sha256({"flags": flags, "options": options}),
        "system": {
            "system": platform.system(), "release": platform.release(),
            "os_version": platform.version(), "machine": platform.machine(),
            "processor": platform.processor(), "logical_cpu_count": os.cpu_count(),
        },
        "sys_version": sys.version,
    }


def module_info():
    modules = {}
    observed = {}
    for name in ("mathutils", "numpy", "PyOpenColorIO", "OpenImageIO", "MaterialX", "pxr.Usd",
                 "OpenEXR", "PIL", "scipy"):
        try:
            module = importlib.import_module(name)
        except (ImportError, OSError) as exc:
            # Import failures may refer to local paths; the type is enough here.
            observed[name] = {"importable": False, "error_type": type(exc).__name__}
        else:
            modules[name] = module
            observed[name] = {"importable": True}
            version = getattr(module, "__version__", None)
            if isinstance(version, str):
                observed[name]["version"] = version
    return modules, observed


def inspect_ocio():
    # v4.5.18 colormanagement_init / BKE_appdir_folder_id(BLENDER_DATAFILES):
    # OCIO, then first existing user/system/local colormanagement directory, then fallback.
    # bpy.app.ocio exposes the linked library version, not the loaded config filename.
    env_names = ("OCIO", "BLENDER_USER_DATAFILES", "BLENDER_USER_RESOURCES",
                 "BLENDER_SYSTEM_DATAFILES", "BLENDER_SYSTEM_RESOURCES",
                 "OCIO_ACTIVE_DISPLAYS", "OCIO_ACTIVE_VIEWS", "OCIO_INACTIVE_COLORSPACES")
    info = {
        "library_supported": bpy.app.ocio.supported,
        "library_version": list(bpy.app.ocio.version),
        "override_variables_set": [name for name in env_names if os.environ.get(name)],
        "relative_path": None,
        "sha256": None,
    }
    explicit = os.environ.get("OCIO")
    if explicit:
        if explicit.lower().startswith("ocio://"):
            return {**info, "source": "ocio_builtin_uri"}
        path = Path(explicit)
        return {**info, "source": "ocio_env_file", "sha256": file_sha256(path) if path.is_file() else None}

    local_root = Path(bpy.utils.resource_path("LOCAL"))
    local_dir = local_root / "datafiles" / OCIO_DIRECTORY
    candidates = []
    for scope in ("USER", "SYSTEM"):
        datafiles = os.environ.get(f"BLENDER_{scope}_DATAFILES")
        if datafiles:
            candidates.append((f"{scope.lower()}_datafiles_override", Path(datafiles) / OCIO_DIRECTORY))
        root = bpy.utils.resource_path(scope)
        if root:
            candidates.append((f"{scope.lower()}_resource", Path(root) / "datafiles" / OCIO_DIRECTORY))
    candidates.append(("bundled_resource", local_dir))
    for source, directory in candidates:
        if not directory.is_dir():
            continue
        path = directory / OCIO_FILENAME
        if not path.is_file():
            return {**info, "source": "blender_builtin_fallback", "shadowing_directory": source}
        # On the Windows distribution the system and local roots can coincide.
        if source == "system_resource" and directory.resolve() == local_dir.resolve():
            source = "bundled_resource"
        relative = (Path(local_root.name) / "datafiles" / OCIO_DIRECTORY / OCIO_FILENAME
                    if source == "bundled_resource" else Path(OCIO_DIRECTORY) / OCIO_FILENAME)
        return {**info, "source": source, "relative_path": relative.as_posix(), "sha256": file_sha256(path)}
    return {**info, "source": "blender_builtin_fallback"}


def set_settings(owner, values):
    for key, value in values.items():
        setattr(owner, key, value)
    return {key: getattr(owner, key) for key in values}


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def principled_material(name, gray, roughness):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    shader = nodes.new("ShaderNodeBsdfPrincipled")
    output = nodes.new("ShaderNodeOutputMaterial")
    # Keep only the nodes we control, not the use_nodes defaults.
    for node in list(nodes):
        if node != shader and node != output:
            nodes.remove(node)
    shader.inputs["Base Color"].default_value = (gray, gray, gray, 1)
    shader.inputs["Roughness"].default_value = roughness
    material.node_tree.links.new(shader.outputs["BSDF"], output.inputs["Surface"])
    return material, shader


def shell(scene):
    root = bpy.data.objects.new("Neutral root", None)
    scene.collection.objects.link(root)
    root["semantic"] = "root anchor at first cross-section"

    rng = Random(SEED)
    widths = (0.24, 0.43, 0.56, 0.59, 0.53, 0.42, 0.26, 0.12)
    verts, weights = [], []
    for i, half_width in enumerate(widths):
        t = i / (len(widths) - 1)
        y = 2.6 * t
        center = 0.24 * t * t + rng.uniform(-0.025, 0.025) * t
        z = 0.48 * t * t + 0.21 * (1 - t) * t
        h = 0.09 - 0.045 * t
        verts.extend(((center - half_width, y, z - h), (center + half_width, y, z - h),
                      (center + half_width, y, z + h), (center - half_width, y, z + h)))
        weights.extend((1 - t,) * 4)

    faces, slots = [(0, 1, 2, 3)], [1]
    for i in range(len(widths) - 1):
        base = 4 * i
        for j in range(4):
            a, b = base + j, base + (j + 1) % 4
            faces.append((a, a + 4, b + 4, b))
            slots.append(j % 2)
    faces.append(tuple(range(len(verts) - 1, len(verts) - 5, -1)))
    slots.append(1)

    mesh = bpy.data.meshes.new("Neutral closed thickness shell")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    if mesh.validate():
        raise RuntimeError("Blender repaired the neutral mesh")
    uses = Counter(key for face in mesh.polygons for key in face.edge_keys)
    if len(uses) != len(mesh.edges) or any(count != 2 for count in uses.values()):
        raise RuntimeError("Neutral shell does not have two faces per edge")

    obj = bpy.data.objects.new("Neutral shell", mesh)
    scene.collection.objects.link(obj)
    obj.parent = root
    root_weight = mesh.attributes.new("root_weight", "FLOAT", "POINT")
    root_weight.data.foreach_set("value", weights)
    surface, shader = principled_material("Shell faces", 0.38, 0.48)
    nodes, links = surface.node_tree.nodes, surface.node_tree.links
    attribute = nodes.new("ShaderNodeAttribute")
    attribute.attribute_name = root_weight.name
    mix = nodes.new("ShaderNodeMixRGB")
    mix.inputs[1].default_value = (0.46, 0.46, 0.46, 1)
    mix.inputs[2].default_value = (0.17, 0.17, 0.17, 1)
    links.new(attribute.outputs["Fac"], mix.inputs[0])
    links.new(mix.outputs[0], shader.inputs["Base Color"])
    rim, _ = principled_material("Thickness and caps", 0.22, 0.55)
    mesh.materials.append(surface)
    mesh.materials.append(rim)
    for polygon, slot in zip(mesh.polygons, slots, strict=True):
        polygon.material_index = slot

    geometry = {
        "vertices": [list(vertex.co) for vertex in mesh.vertices],
        "polygons": [list(face.vertices) for face in mesh.polygons],
        "material_indices": [face.material_index for face in mesh.polygons],
        "root_weight": [item.value for item in root_weight.data],
    }
    return {
        "root": obj.parent.name,
        "root_attribute": root_weight.name,
        "faces": len(mesh.polygons),
        "edges": len(mesh.edges),
        "vertices": len(mesh.vertices),
        "material_slots": [material.name for material in mesh.materials],
        "geometry_sha256": data_sha256(geometry),
    }


def make_scene():
    scene = bpy.data.scenes.new("DEC-005 neutral CPU fixture")
    scene.frame_set(1)
    scene.world = bpy.data.worlds.new("Neutral studio world")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (0.15, 0.15, 0.15, 1)
    background.inputs["Strength"].default_value = 0.45
    geometry = shell(scene)

    camera = bpy.data.objects.new("Neutral orthographic camera", bpy.data.cameras.new("Neutral camera"))
    scene.collection.objects.link(camera)
    camera.location = (3.4, -2.5, 3.0)
    aim(camera, (0.03, 1.23, 0.15))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 3.65
    scene.camera = camera

    for name, location, power, size in (("Key", (2.4, 0.0, 4.1), 430, 3.0),
                                         ("Fill", (-2.5, 2.3, 2.4), 130, 2.0)):
        lamp = bpy.data.lights.new(name, "AREA")
        lamp.energy, lamp.size = power, size
        obj = bpy.data.objects.new(name, lamp)
        scene.collection.objects.link(obj)
        obj.location = location
        aim(obj, (0, 1.2, 0.2))

    common = set_settings(scene.render, COMMON_RENDER)
    scene.display_settings.display_device = "sRGB"
    color = set_settings(scene.view_settings, {"view_transform": "AgX", "look": "None", "exposure": 0.0,
                                                "gamma": 1.0, "use_curve_mapping": False})
    color["display_device"] = scene.display_settings.display_device
    color["scene_linear_space"] = "Linear Rec.709"
    source_sha = file_sha256(Path(__file__))
    fixture = {
        "id": "neutral-closed-thickness-shell-v1",
        "seed": SEED,
        "frame": scene.frame_current,
        "source_sha256": source_sha,
        "geometry": geometry,
        "common_render": common,
        "color_management": color,
    }
    fixture["input_sha256"] = data_sha256(fixture)
    return scene, fixture


def image_header(oiio, path, width, height, base_type):
    image = oiio.ImageInput.open(str(path))
    if image is None:
        raise RuntimeError(f"Unable to open produced {path.name}")
    try:
        spec = image.spec()
        if ((spec.width, spec.height) != (width, height)
                or set(spec.channelnames) != {"R", "G", "B", "A"}
                or any(spec.channelformat(i).basetype != base_type for i in range(spec.nchannels))):
            raise RuntimeError(f"Unexpected dimensions, channels, or data type in {path.name}")
        return {"width": spec.width, "height": spec.height, "channels": list(spec.channelnames),
                "channel_type": str(spec.format)}
    finally:
        image.close()


def render_pair(scene, directory, oiio):
    directory.mkdir(mode=0o700)
    if bpy.ops.render.render(write_still=False, scene=scene.name) != {"FINISHED"}:
        raise RuntimeError("Cycles CPU render did not finish")
    result = bpy.data.images.get("Render Result")
    if result is None:
        raise RuntimeError("Blender did not produce a Render Result")
    # Write the same Combined buffer twice, not two separately sampled renders.
    outputs = []
    for name, settings, base_type, encoding in (
        ("neutral-linear.exr", {"file_format": "OPEN_EXR", "color_depth": "32", "exr_codec": "ZIP"},
         oiio.FLOAT, "scene-linear Rec.709; no display transform"),
        ("neutral-display.png", {"file_format": "PNG", "color_depth": "8", "compression": 15},
         oiio.UINT8, "AgX view on sRGB display"),
    ):
        fmt = scene.render.image_settings
        settings.update(color_mode="RGBA", color_management="FOLLOW_SCENE")
        effective = set_settings(fmt, settings)
        if name.endswith(".exr"):
            fmt.linear_colorspace_settings.name = "Linear Rec.709"
            effective["linear_colorspace"] = fmt.linear_colorspace_settings.name
        path = directory / name
        if path.exists() or path.is_symlink():
            raise FileExistsError(f"Refusing to overwrite {name}")
        result.save_render(str(path), scene=scene)
        header = image_header(oiio, path, scene.render.resolution_x, scene.render.resolution_y, base_type)
        outputs.append({"file": name, "encoding": encoding, "settings": effective, "header": header,
                        "bytes": path.stat().st_size, "sha256": file_sha256(path)})
    return outputs


def main():
    args = parse_args()
    if bpy.app.version[:2] != (4, 5):
        raise RuntimeError("This probe targets Blender 4.5 LTS")
    receipt = {
        "schema": "dec005-toolchain-probe-v1",
        "blender": app_info(),
        "ocio": inspect_ocio(),
        "requested_engine": args.engine,
        "render_status": "not_run",
        "outputs": [],
    }
    ocio = receipt["ocio"]
    if (ocio["source"] != "bundled_resource" or not ocio["library_supported"]
            or any(name.startswith("OCIO_") for name in ocio["override_variables_set"])):
        receipt["status"] = "no_go_ocio"
        emit(receipt)
        raise RuntimeError("The reference lane requires the bundled OCIO configuration without OCIO overrides")

    scene, receipt["fixture"] = make_scene()
    modules, receipt["python_modules"] = module_info()
    # Keep the CLI lane name; Blender 4.5 registers EEVEE under BLENDER_EEVEE_NEXT.
    scene.render.engine = "BLENDER_EEVEE_NEXT" if args.engine == "BLENDER_EEVEE" else args.engine
    receipt["engine_readback"] = scene.render.engine
    receipt["cycles_device_selector"] = {
        "property": "Scene.cycles.device",
        "present": hasattr(scene, "cycles") and "device" in scene.cycles.bl_rna.properties,
        "applies_to_active_engine": scene.render.engine == "CYCLES",
    }
    if scene.render.engine != "CYCLES":
        receipt["status"] = "no_go_no_cpu_device_for_active_engine"
        emit(receipt)
        raise RuntimeError("EEVEE has no supported CPU render mode for this reference lane")

    preferences = bpy.context.preferences.addons["cycles"].preferences
    preferences.compute_device_type = "NONE"
    # Cycles' bundled preference helper with an explicit CPU filter avoids GPU enumeration.
    devices = preferences.get_devices_for_type("CPU")
    receipt["cycles_cpu_devices"] = [{"name": device.name, "type": device.type, "id": device.id}
                                      for device in devices]
    settings = set_settings(scene.cycles, CYCLES_RENDER)
    receipt["cycles_settings"] = settings
    receipt["cycles_compute_device_type"] = preferences.compute_device_type
    if not devices or settings["device"] != "CPU" or preferences.compute_device_type != "NONE":
        receipt["status"] = "no_go_cpu_not_selected"
        emit(receipt)
        raise RuntimeError("Cycles CPU device unavailable or not selected")
    receipt["render_config_sha256"] = data_sha256({
        "fixture": receipt["fixture"]["input_sha256"], "ocio": ocio["sha256"],
        "build": receipt["blender"]["build_hash"], "engine": scene.render.engine,
        "devices": receipt["cycles_cpu_devices"], "cycles": settings,
        "compute_device_type": preferences.compute_device_type,
    })
    if "OpenImageIO" not in modules:
        receipt["status"] = "no_go_image_header_api_unavailable"
        emit(receipt)
        raise RuntimeError("Bundled OpenImageIO is needed for image header verification")
    receipt["outputs"] = render_pair(scene, args.output_dir, modules["OpenImageIO"])
    receipt["status"] = "completed"
    receipt["render_status"] = "cycles_cpu_rendered"
    emit(receipt)


if __name__ == "__main__":
    main()
