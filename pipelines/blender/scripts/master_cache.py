"""Owner-managed cache for exact local Blender master build keys.

Use a dedicated, operator-selected local root and private candidate and restore
staging paths. The operator must control those locations and their ancestors,
provide private permissions/ACLs, and keep them stable while jobs run. Concurrent
jobs using this module may share a root on a native volume that supports atomic
no-replace hard links. This is not an authenticity check or protection against
an administrator editing the cache, and it does not repair or evict entries.
"""

import os
import re
import stat
from contextlib import contextmanager
from dataclasses import dataclass
from hashlib import sha256 as _sha256
from pathlib import Path
from struct import Struct
from tempfile import mkstemp
from typing import BinaryIO, Iterator


_LIMIT = 64 * 1024 * 1024
_CHUNK = 128 * 1024
_NAMESPACE = ".lc-blender-master-cache-v1"
_MAGIC = b"lc.blender.master-cache.v1\0"
# Magic, raw build key, big-endian artifact length, raw artifact digest, then bytes.
_HEADER = Struct(f">{len(_MAGIC)}s32sQ32s")
_DIGEST = re.compile(r"[0-9a-f]{64}")
_DEVICE = re.compile(r"(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³])", re.IGNORECASE)


class CacheError(ValueError):
    """A cache operation could not complete safely."""


@dataclass(frozen=True, slots=True)
class CachedMaster:
    byte_length: int
    sha256: str


def _digest(value: str, field: str) -> bytes:
    if not isinstance(value, str) or not _DIGEST.fullmatch(value):
        raise CacheError(f"{field} must be a lowercase SHA-256 digest")
    return bytes.fromhex(value)


def _local_path(path: Path, field: str) -> Path:
    path = Path(path)
    if not path.is_absolute() or not path.name or ".." in path.parts or "\x00" in str(path):
        raise CacheError(f"{field} must be an explicit absolute path")
    if os.name == "nt" and (
        not re.fullmatch(r"[A-Za-z]:", path.drive)
        or any(
            name.endswith((" ", "."))
            or any(ord(char) < 32 or char in '<>:"|?*' for char in name)
            or _DEVICE.fullmatch(name.partition(".")[0].rstrip(" "))
            for name in path.parts[1:]
        )
    ):
        raise CacheError(f"{field} must be a drive-letter path without Windows device names or streams")
    return path


def _reparse(info: os.stat_result) -> bool:
    return bool(getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)


def _directory(path: Path) -> os.stat_result:
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or _reparse(info):
        raise CacheError("Cache paths require real directories, not links or reparse points")
    return info


def _directory_chain(path: Path, *, outside: os.stat_result | None = None) -> os.stat_result:
    for directory in (*reversed(path.parents), path):
        info = _directory(directory)
        if outside is not None and os.path.samestat(info, outside):
            raise CacheError("Candidate and restore staging paths must be outside the cache namespace")
    return info


def _new_directory(path: Path) -> os.stat_result:
    try:
        path.mkdir(mode=0o700)
    except FileExistsError:
        pass  # A cooperating job may have claimed this name first.
    return _directory(path)


def _root_exists(root: Path) -> bool:
    _directory_chain(root.parent)
    try:
        _directory(root)
    except FileNotFoundError:
        return False
    return True


def _namespace_stat(root: Path, entries: Path) -> os.stat_result | None:
    try:
        return _directory(entries)
    except FileNotFoundError:
        pass

    # Only an empty root can be claimed. Recheck the marker if another
    # cooperating job may have claimed it between the lookup and the scan.
    with os.scandir(root) as children:
        if next(children, None) is None:
            return None
    try:
        return _directory(entries)
    except FileNotFoundError:
        raise CacheError("Refusing to claim a nonempty root without a cache namespace") from None


def preflight_root(root: Path) -> None:
    """Validate a potential cache root without creating or claiming it."""
    root = _local_path(root, "Cache root")
    try:
        if _root_exists(root):
            _namespace_stat(root, root / _NAMESPACE)
    except OSError as error:
        raise CacheError(f"Could not open cache root: {error.strerror or type(error).__name__}") from None


def _claim_root(root: Path) -> tuple[Path, os.stat_result]:
    if not _root_exists(root):
        _new_directory(root)
    # The versioned, atomically created ownership marker is the only part of
    # the root in which the cache creates files.
    entries = root / _NAMESPACE
    info = _namespace_stat(root, entries)
    return entries, info if info is not None else _new_directory(entries)


def _entry_stat(path: Path) -> os.stat_result | None:
    try:
        return path.lstat()
    except FileNotFoundError:
        return None


def _regular_stamp(info: os.stat_result) -> tuple[int, ...]:
    if not stat.S_ISREG(info.st_mode) or _reparse(info):
        raise CacheError("Cache files and candidates must be regular files, not symlinks or reparse points")
    # Installing the entry and cleaning up its private scratch link can change
    # ctime while another job verifies the same inode. Check its data and mode.
    return info.st_dev, info.st_ino, info.st_mode, info.st_size, info.st_mtime_ns


@contextmanager
def _open_regular(path: Path, before: os.stat_result) -> Iterator[BinaryIO]:
    stamp = _regular_stamp(before)
    flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_NOFOLLOW", 0)
    with os.fdopen(os.open(path, flags), "rb", buffering=0) as stream:
        opened = os.fstat(stream.fileno())
        opened_stamp = _regular_stamp(opened)
        if os.name == "nt":
            # Windows can omit inode/volume data from one API and report
            # different mode or ctime fields. Compare common fields across APIs.
            matches = (
                (not before.st_dev or not opened.st_dev or before.st_dev == opened.st_dev)
                and (not before.st_ino or not opened.st_ino or before.st_ino == opened.st_ino)
                and before.st_size == opened.st_size
                and before.st_mtime_ns == opened.st_mtime_ns
                and getattr(before, "st_birthtime_ns", before.st_ctime_ns)
                == getattr(opened, "st_birthtime_ns", opened.st_ctime_ns)
            )
        else:
            matches = opened_stamp == stamp
        if not matches:
            raise CacheError("Cache entry or candidate changed while opening")
        yield stream
        if _regular_stamp(os.fstat(stream.fileno())) != opened_stamp or _regular_stamp(path.lstat()) != stamp:
            raise CacheError("Cache entry or candidate changed while reading")


@contextmanager
def _scratch(parent: Path) -> Iterator[tuple[Path, BinaryIO]]:
    fd, name = mkstemp(prefix=".lc-master-", dir=parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            yield Path(name), stream
    finally:
        os.unlink(name)


def _checked_copy(source: BinaryIO, length: int, digest: bytes, sink: BinaryIO | None) -> None:
    hashed = _sha256()
    remaining = length
    while remaining:
        data = source.read(min(_CHUNK, remaining))
        if not data:
            raise CacheError("Cache entry or candidate is shorter than declared")
        remaining -= len(data)
        hashed.update(data)
        if sink is not None:
            sink.write(data)
    if source.read(1) or hashed.digest() != digest:
        raise CacheError("Cache entry or candidate does not match its declared length and SHA-256")


class LocalMasterCache:
    """One closed package per key; the first verified installation wins.

    A missing final root directory may be created if its parent exists. An
    existing root is usable only if empty or marked by the v1 cache namespace.
    The size cap applies to each uncompressed master, not aggregate disk usage.
    """

    def __init__(self, root: Path, *, max_bytes: int = _LIMIT):
        if type(max_bytes) is not int or not 0 < max_bytes <= _LIMIT:
            raise CacheError(f"Cache max_bytes must be between 1 and {_LIMIT}")
        self._max_bytes = max_bytes
        try:
            self._entries, self._namespace_stat = _claim_root(_local_path(root, "Cache root"))
        except OSError as error:
            raise CacheError(f"Could not open cache root: {error.strerror or type(error).__name__}") from None

    def _entry(self, key: str) -> tuple[Path, bytes]:
        key_bytes = _digest(key, "Build key")
        if not os.path.samestat(_directory_chain(self._entries), self._namespace_stat):
            raise CacheError("Cache namespace changed after opening")
        return self._entries / f"{key}.entry", key_bytes

    def _read_entry(
        self, entry: Path, before: os.stat_result, key: bytes, sink: BinaryIO | None = None
    ) -> CachedMaster:
        if not _HEADER.size < before.st_size <= _HEADER.size + self._max_bytes:
            raise CacheError("Cache entry size is outside the configured limit")
        with _open_regular(entry, before) as source:
            header = source.read(_HEADER.size)
            if len(header) != _HEADER.size:
                raise CacheError("Cache entry header is truncated")
            magic, stored_key, length, digest = _HEADER.unpack(header)
            if magic != _MAGIC or stored_key != key or length != before.st_size - _HEADER.size:
                raise CacheError("Cache entry header does not match its format, key, or length")
            _checked_copy(source, length, digest, sink)
        return CachedMaster(length, digest.hex())

    def restore(self, key: str, destination: Path) -> CachedMaster | None:
        """Copy a verified hit to a new file in private staging, or return a miss.

        A corrupt hit, unsafe path, or existing destination is an error on a
        hit. Unverified bytes never appear at the requested destination.
        """
        try:
            entry, key_bytes = self._entry(key)
            before = _entry_stat(entry)
            if before is None:
                return None
            destination = _local_path(destination, "Restore destination")
            _directory_chain(destination.parent, outside=self._namespace_stat)
            if _entry_stat(destination) is not None:
                raise CacheError("Refusing to replace a restore destination")
            with _scratch(destination.parent) as (candidate, sink):
                artifact = self._read_entry(entry, before, key_bytes, sink)
                sink.close()
                try:
                    os.link(candidate, destination)
                except FileExistsError:
                    raise CacheError("Refusing to replace a restore destination") from None
            return artifact
        except OSError as error:
            raise CacheError(f"Could not restore cache entry: {error.strerror or type(error).__name__}") from None

    def publish(self, key: str, source: Path, *, byte_length: int, sha256: str) -> CachedMaster:
        """Verify a private candidate and return the immutable entry that wins.

        A valid earlier artifact stays in place even if the new build produced
        different bytes. A damaged or colliding entry is never replaced.
        """
        if type(byte_length) is not int or not 0 < byte_length <= self._max_bytes:
            raise CacheError("Candidate byte length is outside the configured limit")
        digest = _digest(sha256, "Candidate SHA-256")
        try:
            entry, key_bytes = self._entry(key)
            source = _local_path(source, "Candidate source")
            _directory_chain(source.parent, outside=self._namespace_stat)
            before = source.lstat()
            if before.st_size != byte_length:
                raise CacheError("Candidate size does not match its declared byte length")

            existing = _entry_stat(entry)
            if existing is not None:
                artifact = self._read_entry(entry, existing, key_bytes)
                with _open_regular(source, before) as stream:
                    _checked_copy(stream, byte_length, digest, None)
                return artifact

            with _scratch(entry.parent) as (candidate, sink):
                sink.write(_HEADER.pack(_MAGIC, key_bytes, byte_length, digest))
                with _open_regular(source, before) as stream:
                    _checked_copy(stream, byte_length, digest, sink)
                sink.close()
                try:
                    os.link(candidate, entry)
                except FileExistsError:
                    return self._read_entry(entry, entry.lstat(), key_bytes)
            return CachedMaster(byte_length, sha256)
        except OSError as error:
            raise CacheError(f"Could not publish cache entry: {error.strerror or type(error).__name__}") from None
