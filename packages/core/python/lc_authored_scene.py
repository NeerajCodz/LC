"""Independent stdlib decoder for the bounded, internally authored scene wire.

This is not a public SDK, renderer, procedural evaluator, or historical importer.
It validates the recipe metadata and evaluated master independently; it does not
reconstruct missing geometry from a recipe or give a source-null scene a lineage.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path
from typing import Any, Literal, NoReturn, TypedDict
import json
import math
import re
import struct
import sys

MAX_SAFE_INTEGER = (1 << 53) - 1
MAX_DESCRIPTOR_UNITS = 65536
MAX_ID_UNITS = 128
MAX_RECORDS = 256
MAX_BUFFER_BYTES = 16 * 1024 * 1024
MAX_MESH_VERTICES = 65536
MAX_MESH_INDICES = 196608
ANCHOR_TOLERANCE = 1e-10
UINT = re.compile(r"(?:0|[1-9][0-9]*)")
DIGEST = re.compile(r"[0-9a-f]{64}")
TRIM_CHARACTERS = "\u0009\u000a\u000b\u000c\u000d \u00a0\u1680\u2000\u2001" \
                  "\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a" \
                  "\u2028\u2029\u202f\u205f\u3000\ufeff"
CONTROLS = re.compile(r"[\x00-\x1f\x7f]")
SURROGATES = re.compile(r"[\ud800-\udfff]")
FRAME = "RH_Y_UP_Z_FRONT"
GRAPH_VERSION = "core-preview-1"

Vector3 = tuple[float, float, float]
Vector4 = tuple[float, float, float, float]
Matrix3 = tuple[Vector3, Vector3, Vector3]
Triangle = tuple[int, int, int]


class SceneSummary(TypedDict):
    schemaVersion: int
    definitionId: str
    organIds: list[str]
    instanceIds: list[str]
    meshIds: list[str]
    materialIds: list[str]
    vertexCount: int
    indexCount: int
    lengthUnit: Literal["m"]
    coordinateFrame: Literal["RH_Y_UP_Z_FRONT"]
    bufferSha256: str


class SceneReport(TypedDict):
    summary: SceneSummary


class Unsupported(TypedDict):
    path: str
    code: str


class Migration(TypedDict):
    descriptor: dict[str, Any] | None
    bytes: bytes | None
    unsupported: list[Unsupported]


class SceneError(ValueError):
    """One actionable failure, never a partially accepted scene."""

    def __init__(self, code: str, path: str):
        self.code = code
        self.path = path
        super().__init__(f"{path}: {code}")


def _fail(code: str, path: str) -> NoReturn:
    raise SceneError(code, path)


@dataclass(frozen=True)
class _Number:
    # JSON may spell an integer "1.0", "1e0", or "-0". The three forms
    # are not canonical unsigned control tokens even when numerically integral.
    token: str


def _object_pairs(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    obj: dict[str, Any] = {}
    for key, value in pairs:
        if key in obj:
            _fail("json", "$")
        obj[key] = value
    return obj


def _invalid_constant(_: str) -> NoReturn:
    _fail("json", "$")


def _utf16_units(value: str) -> int:
    return len(value.encode("utf-16-le", errors="surrogatepass")) // 2


def _load(text: str) -> Any:
    if (not isinstance(text, str) or not text or len(text) > MAX_DESCRIPTOR_UNITS or
            _utf16_units(text) > MAX_DESCRIPTOR_UNITS):
        _fail("argument", "$")
    # The string API may be passed literal surrogate pairs. Treat these like
    # their Unicode scalars before checking duplicate keys and stable IDs.
    if SURROGATES.search(text):
        text = text.encode("utf-16-le", "surrogatepass").decode("utf-16-le", "surrogatepass")
    try:
        return json.loads(
            text, object_pairs_hook=_object_pairs, parse_int=_Number,
            parse_float=_Number, parse_constant=_invalid_constant,
        )
    except (json.JSONDecodeError, RecursionError):
        _fail("json", "$")


def _record(
    value: Any, path: str, required: tuple[str, ...], optional: tuple[str, ...] = (),
) -> dict[str, Any]:
    if not isinstance(value, dict):
        _fail("shape", path)
    allowed = set(required) | set(optional)
    for key in value:
        if key not in allowed:
            _fail("unknown-field", f"{path}.{key}")
    for key in required:
        if key not in value:
            _fail("shape", f"{path}.{key}")
    return value


def _array(
    value: Any, path: str, length: int | None = None,
    *, nonempty: bool = False, maximum: int | None = None,
) -> list[Any]:
    if (not isinstance(value, list) or (length is not None and len(value) != length) or
            (nonempty and not value) or (maximum is not None and len(value) > maximum)):
        _fail("shape", path)
    return value


def _text(value: Any, path: str, code: str = "text") -> str:
    if (not isinstance(value, str) or not value or
            value != value.strip(TRIM_CHARACTERS) or CONTROLS.search(value)):
        _fail(code, path)
    return value


def _identity(value: Any, path: str) -> str:
    text = _text(value, path, "identity")
    if _utf16_units(text) > MAX_ID_UNITS or SURROGATES.search(text):
        _fail("identity", path)
    return text


def _texture_ref(value: Any, path: str) -> None:
    ref = _identity(value, path)
    if (ref.startswith((".", "/")) or any(token in ref for token in ":\\?#") or
            ".." in ref.split("/")):
        _fail("reference", path)


def _literal(value: Any, expected: str | None, path: str, code: str = "literal") -> None:
    if value != expected:
        _fail(code, path)


def _number(value: Any, path: str) -> float:
    if not isinstance(value, _Number):
        _fail("number", path)
    number = float(value.token)
    if not math.isfinite(number):
        _fail("nonfinite", path)
    return number


def _uint(value: Any, path: str, maximum: int = MAX_SAFE_INTEGER, range_code: str = 'number') -> int:
    if not isinstance(value, _Number):
        _fail("number", path)
    if not UINT.fullmatch(value.token):
        _fail("json", "$")
    # Check length before conversion so even very long input never hits Python's
    # environment-dependent integer conversion limit.
    if len(value.token) > len(str(maximum)):
        _fail(range_code, path)
    integer = int(value.token)
    if integer > maximum:
        _fail(range_code, path)
    return integer


def _fraction(value: Any, path: str) -> float:
    number = _number(value, path)
    if not 0 <= number <= 1:
        _fail("range", path)
    return number


def _vec(value: Any, path: str, count: int) -> tuple[float, ...]:
    return tuple(_number(number, f"{path}[{i}]") for i, number in enumerate(_array(value, path, count)))


def _sort_ids(ids: Iterable[str]) -> list[str]:
    # Python's scalar ordering differs from CORE-001 UTF-16 ordinal comparison
    # for supplementary characters. Big-endian code units sort bytewise.
    return sorted(ids, key=lambda value: value.encode("utf-16-be", errors="surrogatepass"))


def _add(a: Vector3, b: Vector3) -> Vector3:
    return a[0] + b[0], a[1] + b[1], a[2] + b[2]


def _sub(a: Vector3, b: Vector3) -> Vector3:
    return a[0] - b[0], a[1] - b[1], a[2] - b[2]


def _scale(a: Vector3, scale: float) -> Vector3:
    return a[0] * scale, a[1] * scale, a[2] * scale


def _dot(a: Vector3, b: Vector3) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _cross(a: Vector3, b: Vector3) -> Vector3:
    return (
        a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _apply(rows: Matrix3, vector: Vector3) -> Vector3:
    return _dot(rows[0], vector), _dot(rows[1], vector), _dot(rows[2], vector)


@dataclass(frozen=True)
class _Frame:
    translation: Vector3
    rotation: Vector4


def _frame(value: Any, path: str) -> _Frame:
    record = _record(value, path, ("translation", "rotationXYZW"))
    x, y, z = _vec(record["translation"], f"{path}.translation", 3)
    qx, qy, qz, qw = _vec(record["rotationXYZW"], f"{path}.rotationXYZW", 4)
    if abs(math.hypot(qx, qy, qz, qw) - 1) > 1e-10:
        _fail("quaternion", f"{path}.rotationXYZW")
    return _Frame((x, y, z), (qx, qy, qz, qw))


def _rotate(rotation: Vector4, point: Vector3) -> Vector3:
    x, y, z, w = rotation
    imag = (x, y, z)
    twice_cross = _scale(_cross(imag, point), 2)
    return _add(point, _add(_scale(twice_cross, w), _cross(imag, twice_cross)))


def _quaternion_product(parent: Vector4, local: Vector4) -> Vector4:
    x, y, z, w = parent
    a, b, c, d = local
    return (
        w * a + x * d + y * c - z * b, w * b - x * c + y * d + z * a,
        w * c + x * b - y * a + z * d, w * d - x * a - y * b - z * c,
    )


@dataclass(frozen=True)
class _Organ:
    identifier: str
    parent: str | None
    carrier: str | None
    frame: _Frame
    path: str


def _graph(value: Any) -> tuple[str, dict[str, _Frame]]:
    path = "$.graph"
    graph = _record(value, path, ("schemaVersion", "coordinateFrame", "origin", "units", "calibration", "nodes"))
    _literal(graph["schemaVersion"], GRAPH_VERSION, f"{path}.schemaVersion")
    _literal(graph["coordinateFrame"], FRAME, f"{path}.coordinateFrame", "coordinates")
    units = _record(graph["units"], f"{path}.units", ("length", "angle", "time"))
    calibration = graph["calibration"]
    if not isinstance(calibration, dict):
        _fail("shape", f"{path}.calibration")
    # This narrower profile cannot assert an SI conversion for an uncalibrated
    # CORE-001 legacy graph, regardless of which length-unit string it carries.
    if calibration.get("status") == "unknown" or units["length"] != "m":
        _fail("units", f"{path}.units.length")
    _literal(units["angle"], "rad", f"{path}.units.angle", "units")
    _literal(units["time"], "s", f"{path}.units.time", "units")
    _literal(graph["origin"], "rooted", f"{path}.origin", "coordinates")
    calibration = _record(calibration, f"{path}.calibration", ("status", "reference"))
    _literal(calibration["status"], "synthetic", f"{path}.calibration.status")
    _text(calibration["reference"], f"{path}.calibration.reference")

    organs: dict[str, _Organ] = {}
    for index, item in enumerate(_array(graph["nodes"], f"{path}.nodes", nonempty=True, maximum=MAX_RECORDS)):
        at = f"{path}.nodes[{index}]"
        node = _record(item, at, ("id", "role", "lineage", "parent", "attachment", "frame"), ("name", "symmetry"))
        identifier = _identity(node["id"], f"{at}.id")
        if identifier in organs:
            _fail("duplicate-id", f"{at}.id")
        _identity(node["role"], f"{at}.role")
        _identity(node["lineage"], f"{at}.lineage")
        if "name" in node:
            _text(node["name"], f"{at}.name")
        if "symmetry" in node:
            symmetry = _record(node["symmetry"], f"{at}.symmetry", ("group", "member"))
            _text(symmetry["group"], f"{at}.symmetry.group")
            _uint(symmetry["member"], f"{at}.symmetry.member")
        parent = None if node["parent"] is None else _text(node["parent"], f"{at}.parent")
        carrier = None
        if parent is not None and node["attachment"] is None:
            _fail("attachment", f"{at}.attachment")
        if node["attachment"] is not None:
            p = f"{at}.attachment"
            attachment = _record(node["attachment"], p, ("kind", "carrier", "axialFraction", "azimuthRad"))
            _literal(attachment["kind"], "inserts-on", p + ".kind")
            carrier = _text(attachment["carrier"], p + ".carrier")
            _fraction(attachment["axialFraction"], p + ".axialFraction")
            _number(attachment["azimuthRad"], p + ".azimuthRad")
        organs[identifier] = _Organ(identifier, parent, carrier, _frame(node["frame"], f"{at}.frame"), at)

    dependents: dict[str, list[str]] = defaultdict(list)
    remaining: dict[str, int] = {}
    for organ in organs.values():
        dependencies: set[str] = set()
        if organ.parent is not None:
            if organ.parent not in organs:
                _fail("unresolved-parent", f"{organ.path}.parent")
            dependencies.add(organ.parent)
        if organ.carrier is not None:
            if organ.carrier not in organs:
                _fail("unresolved-carrier", f"{organ.path}.attachment.carrier")
            dependencies.add(organ.carrier)
        remaining[organ.identifier] = len(dependencies)
        for dependency in dependencies:
            dependents[dependency].append(organ.identifier)

    queue = [key for key in organs if remaining[key] == 0]
    for key in queue:
        for child in dependents[key]:
            remaining[child] -= 1
            if remaining[child] == 0:
                queue.append(child)
    if len(queue) != len(organs):
        _fail("cycle", f"{path}.nodes")

    roots = [organ for organ in organs.values() if organ.parent is None]
    if len(roots) != 1:
        _fail("root-count", f"{path}.nodes")
    root = roots[0]
    if root.frame.translation != (0, 0, 0):
        _fail("root-origin", f"{root.path}.frame.translation")

    composed: dict[str, _Frame] = {}
    for identifier in queue:
        organ = organs[identifier]
        local = organ.frame
        if organ.parent is None:
            composed[identifier] = local
            continue
        parent_frame = composed[organ.parent]
        point = _add(parent_frame.translation, _rotate(parent_frame.rotation, local.translation))
        if not all(map(math.isfinite, point)):
            _fail("transform", f"{organ.path}.frame.translation")
        composed[identifier] = _Frame(point, _quaternion_product(parent_frame.rotation, local.rotation))
    return root.identifier, composed


def _anchors(value: Any, root: str, frames: dict[str, _Frame]) -> None:
    path = "$.anchors"
    anchors = _record(value, path, ("root", "head"))
    for field, item in anchors.items():
        at = f"{path}.{field}"
        anchor = _record(item, at, ("organId", "point"))
        identifier = _identity(anchor["organId"], at + ".organId")
        if identifier not in frames or (field == "root") != (identifier == root):
            _fail("reference", at + ".organId")
        point = _vec(anchor["point"], at + ".point", 3)
        if any(abs(actual - expected) > ANCHOR_TOLERANCE
               for actual, expected in zip(point, frames[identifier].translation, strict=True)):
            _fail("anchor", at + ".point")


def _recipe(value: Any) -> None:
    path = "$.recipe"
    recipe = _record(value, path, (
        "algorithm", "version", "seed", "namespace", "dependencies",
        "stemHeight", "halfWidth", "petalHeight",
    ))
    _literal(recipe["algorithm"], "fan-polygon", f"{path}.algorithm")
    if _uint(recipe["version"], f"{path}.version") != 1:
        _fail("version", f"{path}.version")
    _uint(recipe["seed"], f"{path}.seed", (1 << 32) - 1, "range")
    _identity(recipe["namespace"], f"{path}.namespace")
    dependencies_path = f"{path}.dependencies"
    dependencies = _array(recipe["dependencies"], dependencies_path, nonempty=True, maximum=MAX_RECORDS)
    seen: set[str] = set()
    for index, item in enumerate(dependencies):
        dep_path = f"{dependencies_path}[{index}]"
        dependency = _record(item, dep_path, ("id", "version"))
        identity = _identity(dependency["id"], dep_path + ".id")
        version = _identity(dependency["version"], dep_path + ".version")
        if identity in seen:
            _fail("duplicate-id", dep_path + ".id")
        seen.add(identity)
        if identity == "graph" and version != GRAPH_VERSION:
            _fail("unsupported", dep_path + ".version")
    if "graph" not in seen:
        _fail("reference", dependencies_path)
    for field in ("stemHeight", "halfWidth", "petalHeight"):
        if _number(recipe[field], f"{path}.{field}") <= 0:
            _fail("range", f"{path}.{field}")


def _materials(value: Any) -> list[str]:
    path = "$.materials"
    ids: list[str] = []
    seen: set[str] = set()
    for index, item in enumerate(_array(value, path, nonempty=True, maximum=MAX_RECORDS)):
        at = f"{path}[{index}]"
        material = _record(item, at, ("id", "baseColor", "colorEncoding", "roughness", "textures"))
        identifier = _identity(material["id"], at + ".id")
        if identifier in seen:
            _fail("duplicate-id", at + ".id")
        seen.add(identifier)
        ids.append(identifier)
        _literal(material["colorEncoding"], "linear-srgb", at + ".colorEncoding", "encoding")
        for component, channel in enumerate(_array(material["baseColor"], at + ".baseColor", 4)):
            _fraction(channel, f"{at}.baseColor[{component}]")
        _fraction(material["roughness"], at + ".roughness")
        roles: set[str] = set()
        for t_index, item in enumerate(_array(material["textures"], at + ".textures", maximum=2)):
            t_at = f"{at}.textures[{t_index}]"
            texture = _record(item, t_at, ("role", "ref", "encoding"))
            role = _text(texture["role"], t_at + ".role")
            if role not in ("baseColor", "roughness"):
                _fail("literal", t_at + ".role")
            if role in roles:
                _fail("duplicate-id", t_at + ".role")
            roles.add(role)
            _texture_ref(texture["ref"], t_at + ".ref")
            _literal(texture["encoding"], "srgb" if role == "baseColor" else "linear",
                     t_at + ".encoding", "encoding")
    return ids


def _instances(value: Any, version: int, frames: dict[str, _Frame]) -> set[str]:
    path = "$.instances"
    ids: set[str] = set()
    clock = "timeMs" if version == 1 else "timeSeconds"
    for index, item in enumerate(_array(value, path, nonempty=True, maximum=MAX_RECORDS)):
        at = f"{path}[{index}]"
        instance = _record(item, at, ("id", "frame", "stage", "bloom", "growth", clock, "poses"))
        identifier = _identity(instance["id"], at + ".id")
        if identifier in ids:
            _fail("duplicate-id", at + ".id")
        ids.add(identifier)
        _frame(instance["frame"], at + ".frame")
        if instance["stage"] not in ("bud", "opening", "open", "closing"):
            _fail("literal", at + ".stage")
        _fraction(instance["bloom"], at + ".bloom")
        _fraction(instance["growth"], at + ".growth")
        if version == 1:
            _uint(instance[clock], at + "." + clock)
        elif _number(instance[clock], at + "." + clock) < 0:
            _fail("range", at + "." + clock)
        placements: set[str] = set()
        for p_index, item in enumerate(_array(instance["poses"], at + ".poses", maximum=MAX_RECORDS)):
            p_at = f"{at}.poses[{p_index}]"
            pose = _record(item, p_at, ("organId", "frame"))
            organ = _identity(pose["organId"], p_at + ".organId")
            if organ not in frames:
                _fail("reference", p_at + ".organId")
            if organ in placements:
                _fail("duplicate-id", p_at + ".organId")
            placements.add(organ)
            _frame(pose["frame"], p_at + ".frame")
    return ids


def _interchange_units(value: float, power: int) -> int:
    # Finite binary32 and binary64 are integer multiples of their smallest
    # positive subnormal (2**-149 or 2**-1074). This conversion is exact.
    numerator, denominator = value.as_integer_ratio()
    return numerator << (power + 1 - denominator.bit_length())


@dataclass(frozen=True)
class _Affine:
    linear: Matrix3
    inverse_transpose: Matrix3
    translation: Vector3
    reflection: bool


def _affine(value: Any, path: str) -> _Affine:
    m = _vec(value, path, 16)
    if (m[3], m[7], m[11], m[15]) != (0, 0, 0, 1):
        _fail("transform", path)
    rows: Matrix3 = (m[0], m[4], m[8]), (m[1], m[5], m[9]), (m[2], m[6], m[10])
    a, b, c = rows
    cofactors: Matrix3 = _cross(b, c), _cross(c, a), _cross(a, b)
    determinant = _dot(a, cofactors[0])
    if determinant == 0 or not math.isfinite(determinant):
        _fail("transform", path)
    exact_a, exact_b, exact_c = (tuple(_interchange_units(value, 1074) for value in row) for row in rows)
    exact_sign_operand = _dot(exact_a, _cross(exact_b, exact_c))
    # Rounded cancellation can make a singular transform appear invertible or
    # reverse its sign. Do not derive orientation from a false determinant.
    if exact_sign_operand == 0 or (determinant < 0) != (exact_sign_operand < 0):
        _fail("transform", path)
    inverse_transpose: Matrix3 = (
        tuple(value / determinant for value in cofactors[0]),
        tuple(value / determinant for value in cofactors[1]),
        tuple(value / determinant for value in cofactors[2]),
    )
    if not all(math.isfinite(lane) for row in inverse_transpose for lane in row):
        _fail("transform", path)
    return _Affine(rows, inverse_transpose, (m[12], m[13], m[14]), determinant < 0)


# Ordered, not inferred from object key iteration. The globally tight cursor is
# also required across mesh boundaries; v1 does not add alignment padding.
_ATTRIBUTES = (("position", 3), ("normal", 3), ("tangent", 4), ("uv", 2), ("color", 4))


@dataclass(frozen=True)
class _View:
    offset: int
    count: int
    stride: int

    @property
    def end(self) -> int:
        return self.offset + self.count * self.stride


def _layout(
    value: Any, path: str, scalar: str, components: int,
    offset: int, count: int | None,
) -> _View:
    item = _record(value, path, ("type", "components", "offset", "count", "stride"))
    _literal(item["type"], scalar, path + ".type", "layout")
    if _uint(item["components"], path + ".components") != components:
        _fail("layout", path + ".components")
    stride = components * {"f32": 4, "u16": 2, "u32": 4}[scalar]
    if _uint(item["stride"], path + ".stride") != stride:
        _fail("layout", path + ".stride")
    if _uint(item["offset"], path + ".offset") != offset:
        _fail("layout", path + ".offset")
    actual_count = _uint(item["count"], path + ".count")
    maximum = MAX_MESH_VERTICES if scalar == "f32" else MAX_MESH_INDICES
    if ((count is None and not 3 <= actual_count <= maximum) or
            (count is not None and actual_count != count) or
            (scalar != "f32" and actual_count % 3 != 0)):
        _fail("layout", path + ".count")
    view = _View(offset, actual_count, stride)
    if view.end > MAX_BUFFER_BYTES:
        _fail("layout", path)
    return view


def _float_vectors(
    payload: memoryview, view: _View, components: int, path: str,
) -> tuple[tuple[float, ...], ...]:
    values = tuple(struct.iter_unpack(f"<{components}f", payload[view.offset:view.end]))
    if not all(math.isfinite(lane) for vector in values for lane in vector):
        _fail("nonfinite", path)
    return values


def _unit(vector: Vector3, path: str) -> Vector3:
    length = math.hypot(*vector)
    if not math.isfinite(length) or length == 0:
        _fail("transform", path)
    # Divide each component directly. Multiplying by the reciprocal of a
    # subnormal magnitude can overflow before otherwise finite normalization.
    return vector[0] / length, vector[1] / length, vector[2] / length


def _triangles(
    payload: memoryview, view: _View, version: int, vertex_count: int, path: str,
) -> tuple[Triangle, ...]:
    packing = "<3H" if version == 1 else "<3I"
    triangles = tuple(struct.iter_unpack(packing, payload[view.offset:view.end]))
    for face in triangles:
        if max(face) >= vertex_count:
            _fail("index-range", path)
        if len(set(face)) != 3:
            _fail("degenerate", path)
    return triangles


def _source_lattice(points: tuple[Vector3, ...]) -> tuple[tuple[int, int, int], ...]:
    return tuple(tuple(_interchange_units(component, 149) for component in point) for point in points)


def _check_exact_area(
    triangles: tuple[Triangle, ...], positions: tuple[Vector3, ...], path: str,
) -> None:
    # A rounded cross can be nonzero even for exact collinearity. Check the
    # stored triangle in the integer lattice before floating renderer math.
    for a, b, c in triangles:
        if _cross(_sub(positions[b], positions[a]), _sub(positions[c], positions[a])) == (0, 0, 0):
            _fail("degenerate", path)


def _check_faces(
    triangles: tuple[Triangle, ...],
    positions: tuple[Vector3, ...],
    path: str,
    normals: tuple[Vector3, ...] | None = None,
) -> None:
    for a, b, c in triangles:
        cross = _cross(_sub(positions[b], positions[a]), _sub(positions[c], positions[a]))
        if not all(map(math.isfinite, cross)):
            _fail("nonfinite", path)
        if cross == (0, 0, 0):
            _fail("degenerate", path)
        if normals is not None:
            for vertex in a, b, c:
                facing = _dot(cross, normals[vertex])
                if not math.isfinite(facing):
                    _fail("nonfinite", path)
                if facing <= 0:
                    _fail("winding", path)


@dataclass(frozen=True)
class DecodedMesh:
    """One mesh in organ-local space with locally oriented triangles."""

    identifier: str
    organ_id: str
    material_id: str
    positions: tuple[Vector3, ...]
    normals: tuple[Vector3, ...]
    tangents: tuple[Vector4, ...]
    uv: tuple[tuple[float, float], ...]
    colors: tuple[Vector4, ...]
    triangles: tuple[Triangle, ...]
    deltas: tuple[Vector3, ...] | None


@dataclass(frozen=True)
class _MeshLayout:
    identifier: str
    organ_id: str
    material_id: str
    path: str
    bounds: Any
    floats: tuple[tuple[str, int, _View], ...]
    indices: _View


def _plan_mesh(
    value: Any, path: str, version: int, frames: dict[str, _Frame],
    materials: list[str], start: int,
) -> _MeshLayout:
    material_key = "materialIndex" if version == 1 else "materialId"
    mesh = _record(value, path, ("id", "organId", material_key, "bounds", "motion", "views"))
    identifier = _identity(mesh["id"], path + ".id")
    organ = _identity(mesh["organId"], path + ".organId")
    if organ not in frames:
        _fail("reference", path + ".organId")
    if version == 1:
        index = _uint(mesh[material_key], path + "." + material_key)
        if index >= len(materials):
            _fail("reference", path + "." + material_key)
        material = materials[index]
    else:
        material = _identity(mesh[material_key], path + "." + material_key)
        if material not in materials:
            _fail("reference", path + "." + material_key)

    motion_path = path + ".motion"
    raw_motion = mesh["motion"]
    if not isinstance(raw_motion, dict):
        _fail("shape", motion_path)
    if "kind" not in raw_motion:
        _fail("shape", motion_path + ".kind")
    kind = raw_motion["kind"]
    if kind == "shape-key":
        motion = _record(raw_motion, motion_path, ("kind", "target", "topology"))
        _identity(motion["target"], motion_path + ".target")
        _literal(motion["topology"], "stable", motion_path + ".topology", "topology")
        attributes = _ATTRIBUTES + (("deltaPosition", 3),)
    elif kind == "static":
        _record(raw_motion, motion_path, ("kind",))
        attributes = _ATTRIBUTES
    else:
        _fail("topology", motion_path + ".kind")

    view_path = path + ".views"
    views = _record(mesh["views"], view_path, tuple(name for name, _ in attributes) + ("indices",))
    cursor = start
    count: int | None = None
    floats: list[tuple[str, int, _View]] = []
    for name, components in attributes:
        at = f"{view_path}.{name}"
        laid_out = _layout(views[name], at, "f32", components, cursor, count)
        cursor = laid_out.end
        count = laid_out.count
        floats.append((name, components, laid_out))
    index_view = _layout(
        views["indices"], view_path + ".indices", "u16" if version == 1 else "u32", 1, cursor, None,
    )
    return _MeshLayout(identifier, organ, material, path, mesh["bounds"], tuple(floats), index_view)


def _decode_mesh(layout: _MeshLayout, version: int, affine: _Affine, payload: memoryview) -> DecodedMesh:
    view_path = layout.path + ".views"
    indices_path = view_path + ".indices"
    floats = {
        name: _float_vectors(payload, view, components, f"{view_path}.{name}")
        for name, components, view in layout.floats
    }
    positions = floats["position"]
    indices = _triangles(payload, layout.indices, version, len(positions), indices_path)
    normals = floats["normal"]
    tangents = floats["tangent"]
    uv = floats["uv"]
    colors = floats["color"]
    deltas = floats.get("deltaPosition")

    for normal, tangent in zip(normals, tangents, strict=True):
        if abs(math.hypot(*normal) - 1) > 1e-5:
            _fail("normal", view_path + ".normal")
        if (abs(math.hypot(*tangent[:3]) - 1) > 1e-5 or
                tangent[3] not in (-1, 1) or abs(_dot(tangent[:3], normal)) > 1e-5):
            _fail("tangent", view_path + ".tangent")
    if not all(0 <= value <= 1 for color in colors for value in color):
        _fail("range", view_path + ".color")
    exact_positions = _source_lattice(positions)
    _check_exact_area(indices, exact_positions, indices_path)
    if deltas is not None:
        exact_end = tuple(_add(point, delta) for point, delta in zip(exact_positions, _source_lattice(deltas), strict=True))
        _check_exact_area(indices, exact_end, view_path + ".deltaPosition")
    _check_faces(indices, positions, indices_path, normals)

    local = tuple(_add(_apply(affine.linear, position), affine.translation) for position in positions)
    if not all(math.isfinite(component) for position in local for component in position):
        _fail("nonfinite", view_path + ".position")
    local_normals = tuple(_unit(_apply(affine.inverse_transpose, normal), view_path + ".normal") for normal in normals)
    sign = -1 if affine.reflection else 1
    local_tangents = tuple(
        (*_unit(_apply(affine.linear, tangent[:3]), view_path + ".tangent"), tangent[3] * sign)
        for tangent in tangents
    )
    if any(abs(_dot(normal, tangent[:3])) > 1e-5
           for normal, tangent in zip(local_normals, local_tangents, strict=True)):
        _fail("transform", view_path + ".tangent")
    local_indices = tuple((a, c, b) for a, b, c in indices) if affine.reflection else indices
    _check_faces(local_indices, local, indices_path, local_normals)

    local_deltas = None
    if deltas is not None:
        local_deltas = tuple(_apply(affine.linear, delta) for delta in deltas)
        displaced = tuple(_add(a, b) for a, b in zip(local, local_deltas, strict=True))
        if not all(math.isfinite(lane) for vertex in displaced for lane in vertex):
            _fail("nonfinite", view_path + ".deltaPosition")
        # Check the declared full shape-key endpoint. This does not claim
        # continuously valid interpolation or collision-free motion.
        _check_faces(local_indices, displaced, view_path + ".deltaPosition")

    bounds_path = layout.path + ".bounds"
    bounds = _record(layout.bounds, bounds_path, ("min", "max"))
    axes = tuple(zip(*local, strict=True))
    for field, extrema in (("min", min), ("max", max)):
        expected = _vec(bounds[field], f"{bounds_path}.{field}", 3)
        actual = tuple(extrema(axis) for axis in axes)
        if actual != expected:
            _fail("bounds", f"{bounds_path}.{field}")

    return DecodedMesh(
        layout.identifier, layout.organ_id, layout.material_id, local, local_normals,
        local_tangents, uv, colors, local_indices, local_deltas,
    )


def _snapshot(
    value: Any, version: int, frames: dict[str, _Frame], materials: list[str], payload: bytes,
) -> tuple[str, tuple[DecodedMesh, ...]]:
    path = "$.snapshot"
    snapshot = _record(value, path, ("kind", "space", "matrixOrder", "sourceToLocal", "frontFace", "meshes", "buffer"))
    _literal(snapshot["kind"], "evaluated-master", path + ".kind")
    _literal(snapshot["space"], "organ-local", path + ".space", "coordinates")
    _literal(snapshot["matrixOrder"], "column-major", path + ".matrixOrder", "transform")
    _literal(snapshot["frontFace"], "CCW", path + ".frontFace", "winding")
    affine = _affine(snapshot["sourceToLocal"], path + ".sourceToLocal")
    buffer_at = path + ".buffer"
    buffer = _record(snapshot["buffer"], buffer_at, ("byteLength", "sha256", "littleEndian"))
    byte_length = _uint(buffer["byteLength"], buffer_at + ".byteLength")
    if buffer["littleEndian"] is not True:
        _fail("encoding", buffer_at + ".littleEndian")
    wire_digest = buffer["sha256"]
    if not isinstance(wire_digest, str) or not DIGEST.fullmatch(wire_digest):
        _fail("checksum", buffer_at + ".sha256")

    # Validate all descriptor spans and the declared end before trusting any
    # payload bytes. The combined cap also holds when a view is on a later mesh.
    cursor = 0
    layouts: list[_MeshLayout] = []
    ids: set[str] = set()
    for index, item in enumerate(_array(snapshot["meshes"], path + ".meshes", nonempty=True, maximum=MAX_RECORDS)):
        at = f"{path}.meshes[{index}]"
        layout = _plan_mesh(item, at, version, frames, materials, cursor)
        if layout.identifier in ids:
            _fail("duplicate-id", at + ".id")
        layouts.append(layout)
        ids.add(layout.identifier)
        cursor = layout.indices.end
    if cursor != byte_length:
        _fail("layout", buffer_at + ".byteLength")
    if byte_length != len(payload):
        _fail("length", buffer_at + ".byteLength")
    actual_digest = sha256(payload).hexdigest()
    if actual_digest != wire_digest:
        _fail("checksum", buffer_at + ".sha256")
    view = memoryview(payload)
    return actual_digest, tuple(_decode_mesh(layout, version, affine, view) for layout in layouts)


@dataclass(frozen=True)
class DecodedScene:
    """Validated native descriptor, wire summary, and meshes in descriptor order."""

    descriptor: dict[str, Any]
    summary: SceneSummary
    geometry: tuple[DecodedMesh, ...]


def _numbers_for_transport(value: Any) -> Any:
    """Reify validated tokens without rounding unsigned wire controls."""
    if isinstance(value, _Number):
        if UINT.fullmatch(value.token) and len(value.token) <= 16:
            integer = int(value.token)
            if integer <= MAX_SAFE_INTEGER:
                return integer
        return float(value.token)
    if isinstance(value, dict):
        return {key: _numbers_for_transport(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_numbers_for_transport(item) for item in value]
    return value


def _compact_number(number: float) -> str:
    # Python repr and JS's binary64 decimal conversion both start from a
    # shortest round-tripping decimal. Place its point with JS's cutovers
    # ([1e-6, 1e21) fixed, otherwise signed scientific; no signed zero).
    if number == 0:
        return "0"
    prefix = "-" if number < 0 else ""
    mantissa, sep, exponent = repr(abs(number)).partition("e")
    whole, _, fraction = mantissa.partition(".")
    point = len(whole) + (int(exponent) if sep else 0)
    digits = whole + fraction
    trimmed = digits.lstrip("0")
    point -= len(digits) - len(trimmed)
    digits = trimmed.rstrip("0")
    if -5 <= point <= 0:
        return prefix + "0." + "0" * -point + digits
    if 0 < point <= 21:
        if point >= len(digits):
            return prefix + digits + "0" * (point - len(digits))
        return prefix + digits[:point] + "." + digits[point:]
    tail = "." + digits[1:] if len(digits) > 1 else ""
    return prefix + digits[0] + tail + f"e{point - 1:+d}"


def _compact_json(value: Any) -> str:
    """Serialize the validated native descriptor for the portable wire budget."""
    if isinstance(value, dict):
        return "{" + ",".join(f"{_compact_json(key)}:{_compact_json(item)}" for key, item in value.items()) + "}"
    if isinstance(value, list):
        return "[" + ",".join(map(_compact_json, value)) + "]"
    if isinstance(value, str):
        quoted = json.dumps(value, ensure_ascii=False)
        # Astral scalars occupy two wire units, not two escapes. Any lone
        # surrogate in CORE-001 free text is serialized as a JSON escape.
        return SURROGATES.sub(lambda match: f"\\u{ord(match.group()):04x}", quoted)
    if isinstance(value, float):
        return _compact_number(value)
    return json.dumps(value, allow_nan=False, separators=(",", ":"))


def decode_scene(text: str, payload: bytes) -> DecodedScene:
    """Validate v1 or v2 text and its exact payload, or raise SceneError."""
    if type(payload) is not bytes:
        _fail("argument", "bytes")
    value = _load(text)
    if not isinstance(value, dict):
        _fail("shape", "$")
    if "schemaVersion" not in value:
        _fail("shape", "$.schemaVersion")
    version = _uint(value["schemaVersion"], "$.schemaVersion")
    if version not in (1, 2):
        _fail("version", "$.schemaVersion")
    descriptor = _record(value, "$", (
        "format", "schemaVersion", "definitionId", "source", "graph", "recipe",
        "anchors", "materials", "instances", "snapshot",
    ), ("legacyFields",) if version == 1 else ())
    _literal(descriptor["format"], "lc-authored-scene", "$.format")
    _literal(descriptor["source"], None, "$.source")
    if "legacyFields" in descriptor:
        legacy = _record(descriptor["legacyFields"], "$.legacyFields", ("phaseCoefficient",))
        _number(legacy["phaseCoefficient"], "$.legacyFields.phaseCoefficient")
    definition_id = _identity(descriptor["definitionId"], "$.definitionId")
    root, frames = _graph(descriptor["graph"])
    _recipe(descriptor["recipe"])
    _anchors(descriptor["anchors"], root, frames)
    materials = _materials(descriptor["materials"])
    instances = _instances(descriptor["instances"], version, frames)
    digest, meshes = _snapshot(descriptor["snapshot"], version, frames, materials, payload)
    summary: SceneSummary = {
        "schemaVersion": version,
        "definitionId": definition_id,
        "organIds": _sort_ids(frames),
        "instanceIds": _sort_ids(instances),
        "meshIds": _sort_ids(mesh.identifier for mesh in meshes),
        "materialIds": _sort_ids(materials),
        "vertexCount": sum(len(mesh.positions) for mesh in meshes),
        "indexCount": 3 * sum(len(mesh.triangles) for mesh in meshes),
        "lengthUnit": "m",
        "coordinateFrame": FRAME,
        "bufferSha256": digest,
    }
    return DecodedScene(_numbers_for_transport(descriptor), summary, meshes)


def read_scene(text: str, payload: bytes) -> SceneReport:
    """Read one complete valid v1 or v2 descriptor and its exact payload."""
    return {"summary": decode_scene(text, payload).summary}


def _replace_key(value: dict[str, Any], old: str, new: str, replacement: Any) -> dict[str, Any]:
    return {new if key == old else key: replacement if key == old else item for key, item in value.items()}


def migrate_scene(text: str, payload: bytes, target: int) -> Migration:
    """Migrate the supported v1→v2 edge or report the known ambiguous v1 term."""
    scene = decode_scene(text, payload)
    if type(target) is not int or target != 2 or scene.summary["schemaVersion"] != 1:
        _fail("unsupported-edge", "$.schemaVersion")
    migrated = scene.descriptor
    unsupported: list[Unsupported] = []
    if "legacyFields" in migrated:
        unsupported.append({"path": "$.legacyFields.phaseCoefficient", "code": "ambiguous-time"})
    instances: list[dict[str, Any]] = []
    for index, instance in enumerate(migrated["instances"]):
        millis = instance["timeMs"]
        seconds = millis / 1000
        projected = seconds * 1000
        whole = math.floor(projected)
        # Recover nearest milliseconds, with positive ties up. Do not add
        # 0.5 before flooring: high binary64 integers can double-round.
        recovered = whole + int(projected - whole >= 0.5)
        if recovered != millis:
            unsupported.append({"path": f"$.instances[{index}].timeMs", "code": "lossy-time"})
        instances.append(_replace_key(instance, "timeMs", "timeSeconds", seconds))
    if unsupported:
        return {"descriptor": None, "bytes": None, "unsupported": unsupported}
    if len(payload) + 2 * scene.summary["indexCount"] > MAX_BUFFER_BYTES:
        _fail("layout", "$.snapshot.buffer.byteLength")
    migrated["schemaVersion"] = 2
    migrated["instances"] = instances
    snapshot = migrated["snapshot"]
    old_view = memoryview(payload)
    result = bytearray()
    for index, mesh in enumerate(snapshot["meshes"]):
        views = mesh["views"]
        # Repack the validated canonical order, regardless of object-key order
        # in the input JSON. Copy attribute slices byte-for-byte.
        names = [name for name, _ in _ATTRIBUTES]
        if mesh["motion"]["kind"] == "shape-key":
            names.append("deltaPosition")
        for name in (*names, "indices"):
            view = views[name]
            offset, count, stride = view["offset"], view["count"], view["stride"]
            raw = old_view[offset:offset + count * stride]
            view["offset"] = len(result)
            if name == "indices":
                for (value,) in struct.iter_unpack("<H", raw):
                    result.extend(struct.pack("<I", value))
                view["type"], view["stride"] = "u32", 4
            else:
                result.extend(raw)
        material_id = scene.geometry[index].material_id
        snapshot["meshes"][index] = _replace_key(mesh, "materialIndex", "materialId", material_id)
    frozen_payload = bytes(result)
    snapshot["buffer"]["byteLength"] = len(frozen_payload)
    snapshot["buffer"]["sha256"] = sha256(frozen_payload).hexdigest()
    compact = _compact_json(migrated)
    if _utf16_units(compact) > MAX_DESCRIPTOR_UNITS:
        return {"descriptor": None, "bytes": None, "unsupported": [{"path": "$", "code": "output-budget"}]}
    decode_scene(compact, frozen_payload)
    return {"descriptor": migrated, "bytes": frozen_payload, "unsupported": []}


def _main(argv: list[str]) -> int:
    try:
        if len(argv) not in (3, 4):
            _fail("usage", "$")
        action, descriptor_path, payload_path = argv[:3]
        if (action, len(argv)) not in (("read", 3), ("migrate", 4)):
            _fail("usage", "$")
        try:
            source = Path(descriptor_path).read_bytes().decode("utf-8")
            payload = Path(payload_path).read_bytes()
        except UnicodeDecodeError:
            _fail("json", "$")
        except OSError:
            _fail("io", "$")
        if action == "read":
            result: dict[str, Any] = read_scene(source, payload)["summary"]
        else:
            # 2 is the entire supported selector domain, not an arbitrary int
            # to parse from an unbounded command-line argument.
            target = 2 if argv[3] == "2" else 0
            migration = migrate_scene(source, payload, target)
            data = migration["bytes"]
            result = {**migration, "bytes": None if data is None else data.hex()}
        print(json.dumps(result, allow_nan=False, separators=(",", ":")))
        return 0
    except SceneError as error:
        print(json.dumps({"code": error.code, "path": error.path}, separators=(",", ":")), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(_main(sys.argv[1:]))
