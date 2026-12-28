"""Adversarial saved-file controls for the private study A.

Run with Blender --background --disable-autoexec CANDIDATE.blend
--python-exit-code 1 --python this_file.py -- --input ORIGINAL_OPEN_PACK
--original-blend ORIGINAL_OPEN.blend --seated-input SEATED_OPEN_PACK.
Only throwaway fixtures are saved, in temporary directories.
"""

import argparse
from importlib.util import find_spec
from pathlib import Path
import sys
import tempfile
import unittest


HAS_BLENDER = find_spec("bpy") is not None
if HAS_BLENDER:
    import bpy

    if __name__ == "__main__":
        sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from pipelines.blender.scripts import verify_rose_contact_study as saved


@unittest.skipUnless(HAS_BLENDER, "requires private Rose inputs and Blender's background CLI")
class RoseContactRoundtrip(unittest.TestCase):
    candidate = None

    def setUp(self):
        if self.candidate is None:
            self.skipTest("supply the private inputs via the documented Blender CLI")

    def open_blend(self, path):
        self.assertEqual(bpy.ops.wm.open_mainfile(filepath=str(path), use_scripts=False), {"FINISHED"})

    def save_fixture(self, path):
        self.assertEqual(bpy.ops.wm.save_as_mainfile(filepath=str(path), copy=True), {"FINISHED"})
        self.open_blend(path)

    def test_reopened_candidate_matches_unseated_original(self):
        self.open_blend(self.candidate)
        before = self.candidate.stat()
        edited = next(obj for obj in bpy.context.scene.objects if obj.get("lc_organ_id") == saved.PAIR[0])
        # A stale in-memory change must not alter the verdict about the saved file.
        del edited[saved.MARKER]
        receipt = saved.verify(self.source)
        self.assertEqual(receipt["geometry"]["movedVertices"], 64)
        self.assertEqual(receipt["geometry"]["movedFaces"], 174)
        self.assertEqual(receipt["targetAfter"], {kind: (0, None) for kind in saved.BASELINE})
        after = self.candidate.stat()
        self.assertEqual((after.st_size, after.st_mtime_ns), (before.st_size, before.st_mtime_ns))

    def test_seated_pack_is_not_the_original(self):
        self.open_blend(self.candidate)
        with self.assertRaisesRegex(ValueError, "exact original unseated open-pack manifest"):
            saved.verify(self.seated)

    def test_unedited_original_cannot_pass_even_with_a_copied_marker(self):
        self.open_blend(self.candidate)
        target, _ = saved.PAIR
        candidate = next(obj for obj in bpy.context.scene.objects if obj.get("lc_organ_id") == target)
        marker = candidate[saved.MARKER]
        self.open_blend(self.original)
        with self.assertRaisesRegex(ValueError, "missing saved contact-study marker"):
            saved.verify(self.source)
        original = next(obj for obj in bpy.context.scene.objects if obj.get("lc_organ_id") == target)
        original[saved.MARKER] = marker
        with tempfile.TemporaryDirectory() as tmp:
            self.save_fixture(Path(tmp) / "spoofed-original.blend")
            with self.assertRaisesRegex(ValueError, "unexpected patch: exact paired vertex mask differs"):
                saved.verify(self.source)
            self.open_blend(self.candidate)

    def test_wrong_blend_is_not_a_rose_candidate(self):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        with self.assertRaisesRegex(ValueError, "open the saved candidate"):
            saved.verify(self.source)
        with tempfile.TemporaryDirectory() as tmp:
            self.save_fixture(Path(tmp) / "empty.blend")
            with self.assertRaisesRegex(ValueError, "saved scene source_format differs"):
                saved.verify(self.source)
            self.open_blend(self.candidate)

    def test_saved_unexpected_balanced_patch_is_rejected(self):
        self.open_blend(self.candidate)
        target, _ = saved.PAIR
        mesh = next(obj.data for obj in bpy.context.scene.objects if obj.get("lc_organ_id") == target)
        # Match the displacement on both skins at a basal station. This is
        # not a one-sided dent and leaves the marker and all graph data intact.
        for index in (0, saved.STATIONS):
            mesh.vertices[index].co.z += 0.000125
        mesh.update()
        with tempfile.TemporaryDirectory() as tmp:
            self.save_fixture(Path(tmp) / "out-of-patch.blend")
            with self.assertRaisesRegex(ValueError, "unexpected patch: exact paired vertex mask differs"):
                saved.verify(self.source)
            self.open_blend(self.candidate)


if __name__ == "__main__" and HAS_BLENDER:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--original-blend", required=True, type=Path)
    parser.add_argument("--seated-input", required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if not bpy.data.filepath:
        parser.error("open the saved candidate before running the tests")
    RoseContactRoundtrip.candidate = Path(bpy.data.filepath).resolve()
    RoseContactRoundtrip.source = args.input.resolve()
    RoseContactRoundtrip.original = args.original_blend.resolve()
    RoseContactRoundtrip.seated = args.seated_input.resolve()
    unittest.main(argv=[__file__])
elif __name__ == "__main__":
    unittest.main()
