"""Local master-cache contracts using only inert, disposable bytes."""

from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Barrier
import unittest


REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "pipelines" / "blender" / "scripts"))
import master_cache
from master_cache import CacheError, CachedMaster, LocalMasterCache


def digest(data: bytes) -> str:
    return sha256(data).hexdigest()


KEY = digest(b"exact input one")
OTHER_KEY = digest(b"exact input two")
MASTER = b"inert master fixture"
OTHER_MASTER = b"a second inert fixture"


def publish(cache: LocalMasterCache, key: str, source: Path, data: bytes) -> CachedMaster:
    return cache.publish(key, source, byte_length=len(data), sha256=digest(data))


class MasterCacheTest(unittest.TestCase):
    def setUp(self) -> None:
        self.work = Path(self.enterContext(TemporaryDirectory())).resolve()
        self.root = self.work / "cache"

    def source(self, name: str, data: bytes) -> Path:
        path = self.work / name
        path.write_bytes(data)
        path.chmod(0o600)
        return path

    def assert_restores(self, cache: LocalMasterCache, key: str, destination: Path, data: bytes) -> None:
        self.assertEqual(cache.restore(key, destination), CachedMaster(len(data), digest(data)))
        self.assertEqual(destination.read_bytes(), data)

    def assert_miss(self, cache: LocalMasterCache, key: str) -> None:
        destination = self.work / "miss.blend"
        self.assertIsNone(cache.restore(key, destination))
        self.assertFalse(destination.exists())

    def test_exact_repeat_and_reopen_copy_the_same_bytes(self) -> None:
        first = self.source("first.blend", MASTER)
        repeat = self.source("repeat.blend", MASTER)
        pin = CachedMaster(len(MASTER), digest(MASTER))
        self.assertEqual(publish(LocalMasterCache(self.root), KEY, first, MASTER), pin)
        first.write_bytes(b"changed after publication")
        self.assertEqual(publish(LocalMasterCache(self.root), KEY, repeat, MASTER), pin)
        repeat.unlink()

        restored = self.work / "restored.blend"
        self.assert_restores(LocalMasterCache(self.root), KEY, restored, MASTER)
        restored.chmod(0o600)
        restored.write_bytes(b"changed after restoration")
        self.assert_restores(LocalMasterCache(self.root), KEY, self.work / "reopened.blend", MASTER)

    def test_distinct_exact_key_is_a_miss_until_published(self) -> None:
        cache = LocalMasterCache(self.root)
        publish(cache, KEY, self.source("first.blend", MASTER), MASTER)
        self.assert_miss(cache, OTHER_KEY)
        publish(cache, OTHER_KEY, self.source("other.blend", OTHER_MASTER), OTHER_MASTER)
        self.assert_restores(cache, KEY, self.work / "first-restored.blend", MASTER)
        self.assert_restores(cache, OTHER_KEY, self.work / "other-restored.blend", OTHER_MASTER)

    def test_corrupt_or_truncated_artifact_refuses_restore_without_destination(self) -> None:
        prior = self.source("prior.blend", MASTER)
        candidate = self.source("candidate.blend", OTHER_MASTER)
        for label, damaged in (
            ("corrupt", bytes([OTHER_MASTER[0] ^ 1]) + OTHER_MASTER[1:]),
            ("truncated", OTHER_MASTER[:-1]),
        ):
            with self.subTest(damage=label):
                root = self.work / f"{label}-cache"
                cache = LocalMasterCache(root)
                publish(cache, KEY, prior, MASTER)
                publish(cache, OTHER_KEY, candidate, OTHER_MASTER)
                entry = root / master_cache._NAMESPACE / f"{OTHER_KEY}.entry"
                entry.chmod(0o600)
                # Change only the payload so the original header pins remain in place.
                with entry.open("r+b") as stream:
                    stream.seek(master_cache._HEADER.size)
                    stream.write(damaged)
                    stream.truncate()
                destination = self.work / f"{label}-not-restored.blend"
                reopened = LocalMasterCache(root)
                with self.assertRaises(CacheError):
                    reopened.restore(OTHER_KEY, destination)
                self.assertFalse(destination.exists())
                self.assert_restores(reopened, KEY, self.work / f"{label}-prior.blend", MASTER)

    def test_concurrent_first_publishers_of_same_key_and_bytes_both_succeed(self) -> None:
        first = self.source("first.blend", MASTER)
        second = self.source("second.blend", MASTER)
        ready = Barrier(2, timeout=5)

        def compete(source: Path) -> CachedMaster:
            ready.wait()
            return publish(LocalMasterCache(self.root), KEY, source, MASTER)

        with ThreadPoolExecutor(max_workers=2) as workers:
            futures = (workers.submit(compete, first), workers.submit(compete, second))
            for future in futures:
                self.assertEqual(future.result(timeout=5), CachedMaster(len(MASTER), digest(MASTER)))
        self.assert_restores(LocalMasterCache(self.root), KEY, self.work / "winner.blend", MASTER)

    def test_failed_input_and_different_valid_output_cannot_replace_prior_record(self) -> None:
        cache = LocalMasterCache(self.root)
        pin = publish(cache, KEY, self.source("first.blend", MASTER), MASTER)
        candidate = self.source("other.blend", OTHER_MASTER)
        wrong = bytes([OTHER_MASTER[0] ^ 1]) + OTHER_MASTER[1:]
        with self.assertRaises(CacheError):
            publish(cache, KEY, candidate, wrong)
        self.assert_restores(cache, KEY, self.work / "after-wrong-pin.blend", MASTER)
        with self.assertRaises(CacheError):
            publish(cache, KEY, self.work / "missing.blend", OTHER_MASTER)
        self.assert_restores(cache, KEY, self.work / "after-missing.blend", MASTER)
        self.assertEqual(publish(cache, KEY, candidate, OTHER_MASTER), pin)
        self.assert_restores(LocalMasterCache(self.root), KEY, self.work / "after-repeat.blend", MASTER)

    def test_unowned_nonempty_root_is_not_claimed_or_modified(self) -> None:
        self.root.mkdir(mode=0o700)
        sentinel = self.root / "unowned.txt"
        sentinel.write_bytes(b"unowned data")
        source = self.source("candidate.blend", MASTER)
        destination = self.work / "not-restored.blend"
        with self.assertRaises(CacheError):
            LocalMasterCache(self.root).restore(KEY, destination)
        with self.assertRaises(CacheError):
            publish(LocalMasterCache(self.root), KEY, source, MASTER)
        self.assertEqual(list(self.root.iterdir()), [sentinel])
        self.assertEqual(sentinel.read_bytes(), b"unowned data")
        self.assertFalse(destination.exists())

    def test_restore_does_not_overwrite_destination(self) -> None:
        cache = LocalMasterCache(self.root)
        publish(cache, KEY, self.source("candidate.blend", MASTER), MASTER)
        destination = self.source("existing.blend", b"destination sentinel")
        with self.assertRaises(CacheError):
            cache.restore(KEY, destination)
        self.assertEqual(destination.read_bytes(), b"destination sentinel")
        self.assert_restores(cache, KEY, self.work / "unused.blend", MASTER)

    def test_publish_rejects_wrong_digest_or_length_without_installing(self) -> None:
        cache = LocalMasterCache(self.root)
        source = self.source("candidate.blend", MASTER)
        for byte_length, sha256_pin in (
            (len(MASTER), digest(bytes([MASTER[0] ^ 1]) + MASTER[1:])),
            (len(MASTER) - 1, digest(MASTER[:-1])),
            (len(MASTER) + 1, digest(MASTER + b"!")),
        ):
            with self.subTest(byte_length=byte_length, sha256_pin=sha256_pin):
                with self.assertRaises(CacheError):
                    cache.publish(KEY, source, byte_length=byte_length, sha256=sha256_pin)
                self.assert_miss(cache, KEY)

    def test_cap_applies_to_both_publication_and_restoration(self) -> None:
        data = b"cap!"
        at_cap = data[:-1]
        limited = LocalMasterCache(self.root, max_bytes=len(at_cap))
        source = self.source("oversized.blend", data)
        with self.assertRaises(CacheError):
            publish(limited, KEY, source, data)
        self.assert_miss(limited, KEY)

        publish(limited, OTHER_KEY, self.source("at-cap.blend", at_cap), at_cap)
        self.assert_restores(limited, OTHER_KEY, self.work / "at-cap-restored.blend", at_cap)
        normal = LocalMasterCache(self.root)
        publish(normal, KEY, source, data)
        destination = self.work / "not-restored.blend"
        with self.assertRaises(CacheError):
            limited.restore(KEY, destination)
        self.assertFalse(destination.exists())
        self.assert_restores(normal, KEY, self.work / "oversized-restored.blend", data)


if __name__ == "__main__":
    unittest.main()
