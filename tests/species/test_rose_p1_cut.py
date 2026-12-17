"""Executable P1 contract. No external state, old reports or upper solver."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from copy import deepcopy
from fractions import Fraction as Q

from scripts.rose_p1 import lower_p1 as p


class Cut(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = p.donor()
        cls.events = p.cut(cls.d)

    def test_lock_retains_order_and_exact_words(self):
        d = self.d
        self.assertEqual(p.lock(d), p.PROTECTED)
        for i in (891, 5020, 4278, 4824, 4825):
            x = deepcopy(d)
            x.pos[i] = (x.pos[i][0] + 1, *x.pos[i][1:])
            with self.subTest(vertex=i), self.assertRaises(ValueError):
                p.lock(x)
        for i in (1782, 10008, 8554, 9600, 9601, 10249):
            x = deepcopy(d)
            a, b, c = x.tri[i]
            x.tri[i] = b, c, a  # cyclic shift, same geometry, wrong bytes
            with self.subTest(face=i), self.assertRaises(ValueError):
                p.lock(x)

    def test_rims_are_directed_not_sets(self):
        self.assertEqual(p.boundary(self.d.tri, p.SPINE),
                         (891, 892, 893, 918, 942, 966, 965, 940, 915))
        self.assertEqual(p.boundary(self.d.tri, p.CHILD),
                         (5020, *range(5031, 5020, -1)))
        t = list(self.d.tri)
        t[1782] = t[1782][::-1]
        with self.assertRaises(ValueError):
            p.boundary(t, p.SPINE)

    def test_closed_exact_lineage(self):
        e = self.events
        self.assertEqual(len(set(k.pt for k in e)), 36)
        self.assertEqual(e[0].pt, min(k.pt for k in e))
        for i, k in enumerate(e):
            self.assertEqual(k.pid, f"P1:{i}")
            self.assertEqual(k.sectors[0].faces, e[i - 1].sectors[1].faces)
            for side in k.sectors:
                for f, w in zip(side.faces, side.bary, strict=True):
                    self.assertEqual(sum(w), 1)
                    self.assertGreaterEqual(min(w), 0)
                    tri = self.d.tri[f]
                    P = tuple(sum(x * self.d.pos[v][j] for x, v in zip(w, tri))
                              for j in range(3))
                    self.assertEqual(P, k.pt)

    def test_original_piercing_is_not_an_indexed_edge(self):
        q = p.piercing(self.d)
        self.assertIn(q, [e.pt for e in self.events])
        e = next(e for e in self.events if e.pt == q)
        self.assertEqual({s.faces for s in e.sectors},
                         {(1782, 10014), (1783, 10014)})
        self.assertEqual(e.edge, (891, 916))
        self.assertTrue(all(min(s.bary[1]) > 0 for s in e.sectors))

    def test_corrupt_event_order_and_displacement(self):
        events = list(self.events)
        events[1], events[2] = events[2], events[1]
        with self.assertRaises(ValueError):
            p.verify_cut(self.d, events)
        e = self.events[0]
        bad = e._replace(pt=(e.pt[0] + Q(1, 10**50), *e.pt[1:]))
        with self.assertRaises(ValueError):
            p.verify_cut(self.d, [bad, *self.events[1:]])

class Input(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = Path(p.__file__).resolve().parents[2]
        cls.tracked = cls.root / "packages/species/src/rose/vegetation.mjs"

    def test_namespace_import_is_inert(self):
        from importlib import reload
        with patch.object(subprocess, "check_output") as child, \
             patch.object(os, "open", side_effect=AssertionError("opened during import")):
            reload(p)
            child.assert_not_called()

    def test_snapshot_survives_cwd_decoy_and_invalid_node_environment(self):
        expected = self.tracked.read_bytes()
        cwd = Path.cwd()
        with tempfile.TemporaryDirectory() as work:
            fake = Path(work)
            (fake / "verified").mkdir()
            (fake / "verified/vegetation.mjs").write_text("invalid decoy")
            (fake / "sandbox").mkdir()
            os.chdir(fake / "sandbox")
            try:
                with patch.dict(os.environ, {"NODE_OPTIONS": "--invalid-p1-test-flag",
                                            "NODE_PATH": str(fake)}), \
                     patch.object(subprocess, "check_output",
                                  wraps=subprocess.check_output) as child:
                    d = p.donor()
                child.assert_called_once()
                positional, kwargs = child.call_args
                self.assertEqual(kwargs["input"], expected)
                self.assertEqual(positional[0][:4],
                                 ["node", "--no-global-search-paths", "--input-type=module", "-e"])
                self.assertFalse(any(name.startswith("NODE_") for name in kwargs["env"]))
                self.assertNotIn("../verified", positional[0][-1])
                self.assertIn("readFileSync(0)", positional[0][-1])
                self.assertEqual(p.lock(d), p.PROTECTED)
            finally:
                os.chdir(cwd)

    def test_bad_pin_is_rejected_before_any_node_call(self):
        rel = Path("packages/species/src/rose/vegetation.mjs")
        expected = self.tracked.read_bytes()
        for case in ("missing", "malformed", "oversized", "directory", "fifo", "symlink",
                     "in_tree_symlink", "symlink_directory"):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as work:
                top = Path(work)
                mock_module = top / "repo/scripts/rose_p1/lower_p1.py"
                target = top / "repo" / rel
                mock_module.parent.mkdir(parents=True)
                target.parent.mkdir(parents=True)
                if case == "malformed":
                    target.write_bytes(b"X" + expected[1:])
                elif case == "oversized":
                    target.write_bytes(expected + b"X")
                elif case == "directory":
                    target.mkdir()
                elif case == "fifo":
                    os.mkfifo(target)
                elif case == "symlink_directory":
                    target.parent.rmdir()
                    outside = top / "outside"
                    outside.mkdir()
                    (outside / "vegetation.mjs").write_bytes(expected)
                    target.parent.symlink_to(outside, target_is_directory=True)
                elif case.endswith("symlink"):
                    other = target.parent / "actual.mjs" if case == "in_tree_symlink" else (
                        top / "outside.mjs")
                    other.write_bytes(expected)
                    target.symlink_to(other)
                with patch.object(p, "__file__", str(mock_module)), \
                     patch.object(subprocess, "check_output") as child, \
                     self.assertRaisesRegex(ValueError, r"generator (path|identity)"):
                    p.donor()
                child.assert_not_called()

    def test_real_metadata_corruptions_leave_geometry_unchanged(self):
        d = p.donor()
        i = next(i for i, m in enumerate(d.owners) if m[0] == "gckplws")
        name, role, parent, pb, tb = d.owners[i]
        self.assertEqual((role, parent), ("leaflet", "wyxlsqc"))
        for bad_role, bad_parent in ((role, "jvfkscr"), ("rachis", parent), (False, parent)):
            owners = d.owners[:i] + ((name, bad_role, bad_parent, pb, tb),) + d.owners[i+1:]
            self.assertEqual(d.owners[i][-2:], owners[i][-2:])
            with self.subTest(role=bad_role, parent=bad_parent), \
                 self.assertRaisesRegex(ValueError, "owner metadata"):
                p.lock(d._replace(owners=owners))
