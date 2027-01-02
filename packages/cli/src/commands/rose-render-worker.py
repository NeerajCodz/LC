"""Private, one-shot Blender worker for the original rooted open Rose GLB."""

from array import array
import json
from pathlib import Path
import stat
import struct
import sys

import bpy
from mathutils import Vector


VERSION = (4, 5, 18)
BUILD_HASH = b"4b433dc91dcc"
SIZE = 256
SAMPLES = 16
CAMERA_POSITION = (0.40, -0.72, 0.44)
CAMERA_TARGET = (0.007, 0.0, 0.146)
NEUTRAL_LIGHTS = (
    ("Key", (-0.28, -0.33, 0.49), (0.0, 0.0, 0.17), 7.5, 0.36),
    ("Fill", (0.32, -0.12, 0.31), (0.0, 0.0, 0.14), 3.5, 0.30),
    ("Rim", (0.03, 0.27, 0.46), (0.0, 0.0, 0.17), 5.0, 0.28),
)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def stage_paths():
    args = sys.argv[sys.argv.index("--") + 1:]
    names = ("input.glb", "output.png", "receipt.json")
    require(len(args) == len(names), "Expected three private Rose stage paths")
    stage = Path.cwd().resolve()
    paths = tuple(Path(arg) for arg in args)
    for path, name in zip(paths, names):
        require(path.is_absolute() and path.name == name and path.parent.resolve(strict=True) == stage,
                f"Expected {name} inside the private working directory")
    source, output, receipt = paths
    require(stat.S_ISREG(source.lstat().st_mode), "Rose input must be a staged regular file")
    for path in (output, receipt):
        try:
            path.lstat()
        except FileNotFoundError:
            continue
        raise RuntimeError(f"Refusing to replace staged {path.name}")
    config = bpy.utils.user_resource("CONFIG")
    require(config and stage in Path(config).resolve().parents, "Blender user config is not isolated")
    return source, output, receipt


def read_glb(path):
    with path.open("rb") as stream:
        magic, version, length = struct.unpack("<4sII", stream.read(12))
        require((magic, version, length) == (b"glTF", 2, path.stat().st_size), "Invalid staged GLB header")
        json_size, json_tag = struct.unpack("<I4s", stream.read(8))
        require(json_tag == b"JSON" and json_size <= length - 28, "Invalid staged GLB JSON chunk")
        document = json.loads(stream.read(json_size))
        bin_size, bin_tag = struct.unpack("<I4s", stream.read(8))
        require(bin_tag == b"BIN\0" and stream.tell() + bin_size == length, "Invalid staged GLB binary chunk")
    # The offline exporter has no resources outside its single embedded buffer.
    require(document.keys() == {"asset", "scene", "scenes", "nodes", "meshes", "materials",
                               "accessors", "bufferViews", "buffers"}, "Expected the static Rose GLB profile")
    buffer, = document["buffers"]
    require(buffer.keys() == {"byteLength"} and 0 <= bin_size - buffer["byteLength"] <= 3,
            "Expected a self-contained Rose mesh buffer")
    nodes, meshes = document["nodes"], document["meshes"]
    require(document["asset"]["version"] == "2.0" and document["scene"] == 0 and len(document["scenes"]) == 1
            and len(nodes) == len(meshes) == 67 and len(document["materials"]) == 6
            and sorted(node["mesh"] for node in nodes) == list(range(67)), "Unexpected open Rose mesh profile")
    return document


def import_rose(scene, path, document):
    operator = bpy.ops.import_scene.gltf
    operator_type = bpy.types.Operator.bl_rna_get_subclass_py(operator.get_rna_type().identifier)
    importer = Path(sys.modules[operator_type.__module__].__file__).resolve()
    stock = Path(bpy.utils.system_resource("SCRIPTS")) / "addons_core" / "io_scene_gltf2" / "__init__.py"
    require(importer == stock.resolve(strict=True), "Expected Blender's stock glTF importer")
    require(operator(filepath=str(path), merge_vertices=False, import_shading="NORMALS") == {"FINISHED"},
            "Blender could not import the static Rose")
    bpy.context.view_layer.update()
    nodes = document["nodes"]
    objects = {obj.name: obj for obj in scene.objects}
    require(objects.keys() == {node["name"] for node in nodes} and len(objects) == len(nodes),
            "Blender did not import the complete Rose hierarchy")
    root, = document["scenes"][0]["nodes"]
    require(nodes[root]["name"] == "vcavqwu", "Expected the original rooted Rose stem")
    pending = [(root, None, (0.0, 0.0, 0.0))]
    visited = set()
    vertices = triangles = 0
    while pending:
        index, parent, origin = pending.pop()
        node = nodes[index]
        obj = objects[node["name"]]
        require(index not in visited and obj.type == "MESH" and obj.parent == parent,
                f"Unexpected imported Rose attachment: {obj.name}")
        visited.add(index)
        x, y, z = translation = tuple(a + b for a, b in zip(origin, node["translation"]))
        require((obj.matrix_world.translation - Vector((x, -z, y))).length < 2e-7,
                f"Unexpected imported Rose translation: {obj.name}")
        pending.extend((child, obj, translation) for child in node.get("children", ()))

        mesh = obj.data
        primitive, = document["meshes"][node["mesh"]]["primitives"]
        material, = mesh.materials
        expected_material = document["materials"][primitive["material"]]["name"]
        colors, = mesh.color_attributes
        require(material.name == expected_material and mesh.has_custom_normals and
                len(colors.data) in (len(mesh.vertices), len(mesh.loops)),
                f"Blender did not preserve the Rose material or mesh attributes: {obj.name}")
        accessors = document["accessors"]
        require(len(mesh.vertices) == accessors[primitive["attributes"]["POSITION"]]["count"] and
                len(mesh.loops) == 3 * len(mesh.polygons) == accessors[primitive["indices"]]["count"],
                f"Blender did not preserve the Rose mesh topology: {obj.name}")
        vertices += len(mesh.vertices)
        triangles += len(mesh.polygons)
    require(len(visited) == 67 and vertices == 205096 and triangles == 409840, "Incomplete open Rose geometry")


def select_cpu(scene):
    if not bpy.app.build_options.cycles:
        return False
    from _cycles import available_devices

    if not any(device[1] == "CPU" for device in available_devices("CPU")):
        return False
    try:
        scene.render.engine = "CYCLES"
        scene.cycles.device = "CPU"
    except TypeError:
        # Blender rejected the engine or device enum for this build.
        return False
    return scene.render.engine == "CYCLES" and scene.cycles.device == "CPU"


def place(scene, name, data, location, target):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()
    return obj


def configure(scene, output):
    # Framing and neutral lighting from the native static GLB proof.
    camera = bpy.data.cameras.new("Rose Orthographic")
    camera.type = "ORTHO"
    camera.ortho_scale = 0.348
    camera.clip_start = 0.001
    camera.clip_end = 10.0
    scene.camera = place(scene, "front", camera, CAMERA_POSITION, CAMERA_TARGET)
    for name, location, target, power, diameter in NEUTRAL_LIGHTS:
        data = bpy.data.lights.new(name, type="AREA")
        data.shape = "DISK"
        data.color = (1.0, 1.0, 1.0)
        data.energy = power
        data.size = diameter
        place(scene, name, data, location, target)
    scene.world = bpy.data.worlds.new("neutral")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0.5, 0.5, 0.5, 1.0)
    background.inputs["Strength"].default_value = 0.35

    cycles = scene.cycles
    cycles.samples = SAMPLES
    cycles.seed = 710
    cycles.use_animated_seed = False
    cycles.use_adaptive_sampling = False
    cycles.use_sample_subset = False
    cycles.use_denoising = False
    cycles.time_limit = 0
    bpy.context.view_layer.samples = 0
    scene.use_nodes = False
    render = scene.render
    render.use_compositing = False
    render.use_sequencer = False
    render.threads_mode = "FIXED"
    render.threads = 2
    render.resolution_x = render.resolution_y = SIZE
    render.resolution_percentage = 100
    render.film_transparent = True
    render.image_settings.file_format = "PNG"
    render.image_settings.color_mode = "RGBA"
    render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    render.filepath = str(output)


def observe_settings(scene):
    render, cycles = scene.render, scene.cycles
    settings = render.image_settings
    require(render.engine == "CYCLES" and cycles.device == "CPU" and cycles.samples == SAMPLES and
            cycles.seed == 710 and not cycles.use_animated_seed and not cycles.use_adaptive_sampling and
            not cycles.use_sample_subset and not cycles.use_denoising and cycles.time_limit == 0 and
            bpy.context.view_layer.samples == 0 and
            render.threads_mode == "FIXED" and render.threads == 2, "Blender did not apply the fixed Cycles CPU recipe")
    require(scene.camera.name == "front" and scene.camera.data.type == "ORTHO" and scene.world.name == "neutral" and
            not (scene.use_nodes or render.use_compositing or render.use_sequencer) and render.film_transparent and
            (render.resolution_x, render.resolution_y, render.resolution_percentage) == (SIZE, SIZE, 100) and
            (settings.file_format, settings.color_mode, settings.color_depth) == ("PNG", "RGBA", "8"),
            "Blender did not apply the fixed transparent front/neutral scene")
    return {
        "version": ".".join(map(str, bpy.app.version)), "buildHash": bpy.app.build_hash.decode("ascii"),
        "engine": render.engine, "device": cycles.device.lower(), "camera": scene.camera.name,
        "light": scene.world.name, "width": render.resolution_x, "height": render.resolution_y, "samples": cycles.samples,
    }


def read_frame(path):
    # Reopen the saved PNG, not the render buffer, to prove native RGBA readback.
    image = bpy.data.images.load(str(path), check_existing=False)
    try:
        require(image.file_format == "PNG" and tuple(image.size) == (SIZE, SIZE) and
                image.channels == 4 and image.depth == 32, "Unexpected staged PNG format")
        pixels = array("f", [0.0]) * (SIZE * SIZE * 4)
        image.pixels.foreach_get(pixels)
    finally:
        bpy.data.images.remove(image)
    foreground = opaque = 0
    colors = set()
    lit = False
    for index in range(3, len(pixels), 4):
        alpha = pixels[index]
        if alpha <= 0:
            continue
        foreground += 1
        y, x = divmod(index // 4, SIZE)
        require(0 < x < SIZE - 1 and 0 < y < SIZE - 1, "Rose foreground touches the PNG border")
        if alpha == 1:
            opaque += 1
            rgb = (pixels[index - 3], pixels[index - 2], pixels[index - 1])
            # 0.05 linear is about a quarter of the 8-bit sRGB range.
            lit = lit or max(rgb) > 0.05
            if len(colors) <= 32:
                colors.add(rgb)
    require(SIZE < foreground < SIZE * SIZE - SIZE and opaque > SIZE and len(colors) > 32 and lit,
            "Rose PNG is empty or trivial")
    return foreground


def write_receipt(path, value):
    with path.open("x", encoding="utf-8") as stream:
        json.dump(value, stream, allow_nan=False)
        stream.write("\n")


def main():
    require(bpy.app.version == VERSION and bpy.app.build_hash == BUILD_HASH, "Unexpected Blender version or build")
    require(bpy.app.background and bpy.app.online_access_override and not bpy.app.online_access and
            not bpy.context.preferences.filepaths.use_scripts_auto_execute,
            "Rose worker requires offline Blender background mode with automatic scripts disabled")
    source, output, receipt = stage_paths()
    require(bpy.ops.wm.read_factory_settings(use_empty=True) == {"FINISHED"}, "Could not start an empty factory scene")
    scene = bpy.context.scene
    if not select_cpu(scene):
        write_receipt(receipt, {"error": "DEVICE_UNAVAILABLE"})
        raise RuntimeError("Cycles CPU is unavailable in this Blender build")
    import_rose(scene, source, read_glb(source))
    configure(scene, output)
    observe_settings(scene)
    require(bpy.ops.render.render(write_still=True) == {"FINISHED"}, "Cycles did not finish rendering the Rose")
    actual = observe_settings(scene)
    actual["foregroundPixels"] = read_frame(output)
    write_receipt(receipt, actual)


if __name__ == "__main__":
    main()
