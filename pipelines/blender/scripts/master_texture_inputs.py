"""Private manifest and bounded PNG contracts for packed Blender master inputs."""

from dataclasses import dataclass
from itertools import pairwise
import json
from struct import Struct
from zlib import crc32, decompressobj, error as ZlibError


MANIFEST_LIMIT = 32 * 1024
PNG_LIMIT = 512 * 1024
TOTAL_BYTES_LIMIT = 4 * 1024 * 1024
_TOTAL_PIXELS_LIMIT = 1024 * 1024
_MAX_DIMENSION = 256
_MAX_TEXTURES = 32
_MAX_PATH_LENGTH = 512
_SOURCE_SCHEMA = "lc.blender.texture-manifest.v1"
_STAGED_SCHEMA = "lc.blender.staged-texture-bindings.v1"
_SOURCE_FIELDS = {"ref", "role", "file", "bytes", "sha256"}
_STAGED_FIELDS = {"ref", "role", "bytes", "sha256", "width", "height"}
_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_CHUNK = Struct(">I4s")
_CRC = Struct(">I")
_HEADER = Struct(">IIBBBBB")


class TextureInputError(ValueError):
    def __init__(self, code, message, path):
        super().__init__(message)
        self.code = code
        self.path = path


@dataclass(frozen=True, slots=True)
class TextureBinding:
    ref: str
    role: str
    byte_length: int
    sha256: str
    width: int
    height: int
    filename: str


def staged_texture_name(index):
    return f"texture-{index:03d}.png"


def _unique_keys(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("duplicate key")
    return result


def _unsupported_number(token):
    raise ValueError("expected integer numbers")


def _manifest(data, schema, fields, materials):
    path = "texture-manifest"
    try:
        manifest = json.loads(
            data.decode("utf-8"), object_pairs_hook=_unique_keys,
            parse_constant=_unsupported_number, parse_float=_unsupported_number,
        )
    except (ValueError, RecursionError):
        raise TextureInputError("texture-manifest", "Expected strict UTF-8 JSON without duplicate keys", path) from None
    if not isinstance(manifest, dict) or manifest.keys() != {"schema", "textures"} or manifest["schema"] != schema:
        raise TextureInputError("texture-manifest", f"Expected a {schema} object", path)
    rows = manifest["textures"]
    if not isinstance(rows, list) or len(rows) > _MAX_TEXTURES:
        raise TextureInputError("texture-manifest", f"Expected an array of up to {_MAX_TEXTURES} texture rows", path)

    expected = {}
    for material in materials:
        for texture in material["textures"]:
            ref, role = texture["ref"], texture["role"]
            if expected.setdefault(ref, role) != role:
                raise TextureInputError("texture-role", "An authored texture reference has conflicting roles", path)
    refs = set()
    digests = set()
    total_bytes = 0
    for index, row in enumerate(rows):
        at = f"{path}.textures[{index}]"
        if not isinstance(row, dict) or row.keys() != fields:
            raise TextureInputError("texture-manifest", "Unexpected texture row fields", at)
        ref, role, count, digest = row["ref"], row["role"], row["bytes"], row["sha256"]
        if not isinstance(ref, str) or ref not in expected:
            raise TextureInputError("texture-extra", "Texture reference was not declared by the authored scene", at)
        if role != expected[ref]:
            raise TextureInputError("texture-role", "Texture role does not match the authored reference", at)
        if type(count) is not int or not 0 < count <= PNG_LIMIT:
            raise TextureInputError("byte-limit", f"Expected a texture length of 1 to {PNG_LIMIT} bytes", at)
        if not isinstance(digest, str) or len(digest) != 64 or any(char not in "0123456789abcdef" for char in digest):
            raise TextureInputError("pin", "Expected a lowercase texture SHA-256 digest", at)
        if ref in refs or digest in digests:
            raise TextureInputError("texture-manifest", "Each texture row must have a unique reference and SHA-256", at)
        refs.add(ref)
        digests.add(digest)
        total_bytes += count
    if expected.keys() != refs:
        raise TextureInputError("texture-missing", "An authored texture reference has no pinned input", path)
    if not rows:
        raise TextureInputError("texture-manifest", "Packed mode requires authored texture references", path)
    if total_bytes > TOTAL_BYTES_LIMIT:
        raise TextureInputError("byte-limit", f"Texture inputs exceed {TOTAL_BYTES_LIMIT} total bytes", path)
    return rows


def source_rows(data, materials):
    rows = _manifest(data, _SOURCE_SCHEMA, _SOURCE_FIELDS, materials)
    for index, row in enumerate(rows):
        file = row["file"]
        if (not isinstance(file, str) or not 0 < len(file) <= _MAX_PATH_LENGTH
                or any(0xD800 <= ord(char) <= 0xDFFF for char in file)):
            raise TextureInputError("path", "Expected a relative PNG input path", f"texture-manifest.textures[{index}].file")
    return sorted(enumerate(rows), key=lambda entry: entry[1]["ref"])


def encode_staged_rows(rows):
    return json.dumps(
        {"schema": _STAGED_SCHEMA, "textures": rows}, ensure_ascii=False, sort_keys=True, separators=(",", ":"),
    ).encode("utf-8")


def staged_bindings(data, materials):
    rows = _manifest(data, _STAGED_SCHEMA, _STAGED_FIELDS, materials)
    if any(first["ref"] >= second["ref"] for first, second in pairwise(rows)):
        raise TextureInputError("texture-manifest", "Private texture rows must be ordered by reference", "texture-manifest")
    check_total_pixels(rows)
    return {
        row["ref"]: TextureBinding(
            row["ref"], row["role"], row["bytes"], row["sha256"], row["width"], row["height"], staged_texture_name(index),
        )
        for index, row in enumerate(rows)
    }


def _valid_dimensions(width, height):
    return all(type(value) is int and 1 <= value <= _MAX_DIMENSION for value in (width, height))


def check_total_pixels(rows):
    total = 0
    for row in rows:
        width, height = row["width"], row["height"]
        if not _valid_dimensions(width, height):
            raise TextureInputError("texture-png", "Invalid PNG dimensions in the private manifest", "texture-manifest")
        total += width * height
    if total > _TOTAL_PIXELS_LIMIT:
        raise TextureInputError("texture-png", f"Texture inputs exceed {_TOTAL_PIXELS_LIMIT} total pixels", "texture-manifest")


def png_dimensions(data, path):
    """Constrain Blender input to original RGB(A) PNG bytes without ancillary streams."""
    def bad_png():
        return TextureInputError(
            "texture-png", f"Expected a valid non-interlaced 8-bit RGB or RGBA PNG up to {_MAX_DIMENSION}×{_MAX_DIMENSION}", path,
        )

    if not data.startswith(_SIGNATURE):
        raise bad_png()
    view = memoryview(data)
    offset = len(_SIGNATURE)

    def chunk():
        nonlocal offset
        if len(data) - offset < _CHUNK.size + _CRC.size:
            raise bad_png()
        count, kind = _CHUNK.unpack_from(data, offset)
        start = offset + _CHUNK.size
        end = start + count
        if end > len(data) - _CRC.size or _CRC.unpack_from(data, end)[0] != crc32(view[start - 4:end]):
            raise bad_png()
        offset = end + _CRC.size
        return kind, view[start:end]

    kind, header = chunk()
    if kind != b"IHDR" or len(header) != _HEADER.size:
        raise bad_png()
    width, height, bits, color, compression, filtering, interlace = _HEADER.unpack(header)
    if not _valid_dimensions(width, height) or bits != 8 or color not in (2, 6) or compression or filtering or interlace:
        raise bad_png()
    stride = width * (3 if color == 2 else 4) + 1
    scan_bytes = height * stride
    inflater = decompressobj()
    raw = bytearray()
    try:
        kind, payload = chunk()
        while kind == b"IDAT":
            raw.extend(inflater.decompress(payload, scan_bytes + 1 - len(raw)))
            if len(raw) > scan_bytes or inflater.unused_data or inflater.unconsumed_tail:
                raise bad_png()
            kind, payload = chunk()
    except ZlibError:
        raise bad_png() from None
    if (kind != b"IEND" or payload or offset != len(data) or not inflater.eof or len(raw) != scan_bytes
            or any(raw[index] > 4 for index in range(0, scan_bytes, stride))):
        raise bad_png()
    return width, height
