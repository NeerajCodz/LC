"""Integration contracts for the opt-in cumulative static verifier."""
from contextlib import chdir, redirect_stderr, redirect_stdout
from fractions import Fraction
from hashlib import sha256
from io import StringIO
from pathlib import Path
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch


ROOT = Path(__file__).resolve().parents[2]
MODULE = "scripts.rose_lower_v1"
PY = [sys.executable, "-B", "-ES"]
LOCAL = {
    "p5": (208793, "151e2d4a19eadd08ad4022198757a264bee8fa01bad0a0d2a1146799265da077"),
    "p2": (132382, "e876892c88b1fa9f229667156060e82a8a2a2e5652493faabe5a3ab1eb389496"),
    "p0": (148792, "bea59aa0dbdd1529be56d44131134b989153f4a0ba9a506d53981d1d3b9f164f"),
    "p3": (161097, "a7d08e5ee2f25b9f809cd070e87036b19ea3d327759a085dbb10ccadd30b45a5"),
    "p4b": (160046, "cfeb40c1aad550c9c4404cc2a7f80d535ad91e73e73c88cc679b4ac09cdf12e1"),
    "w": (350911, "29628256abc6bcc9e1ce522da0f23b2bda288b56ac924636de2fe65e3e937232"),
}
DISPATCH = {
    "p5": ("serial_join", "serial_contact", "main", ()),
    "p2": ('serial_p2', 'serial_contact_p2', 'main', ('e876892c88b1fa9f229667156060e82a8a2a2e5652493faabe5a3ab1eb389496',)),
    "p0": ('serial_p0', 'serial_contact_p0', 'replay', ('bea59aa0dbdd1529be56d44131134b989153f4a0ba9a506d53981d1d3b9f164f',)),
    "p3": ("serial_p3", "serial_contact_p3", "replay", ("a7d08e5ee2f25b9f809cd070e87036b19ea3d327759a085dbb10ccadd30b45a5",)),
    "p4b": ("serial_p4", "serial_contact_p4", "replay", ("cfeb40c1aad550c9c4404cc2a7f80d535ad91e73e73c88cc679b4ac09cdf12e1",)),
    "w": ("serial_w", "serial_contact_w", "full_report", ("29628256abc6bcc9e1ce522da0f23b2bda288b56ac924636de2fe65e3e937232",)),
}


class Facade(unittest.TestCase):
    def test_import_does_not_load_donor_or_any_stage(self):
        run = subprocess.run(
            [*PY, "-c", f"import {MODULE}.__main__; import sys; "
             "assert not any(m.startswith(('scripts.rose_p1', 'scripts.rose_lower_v1.serial')) "
             "for m in sys.modules)"],
            cwd=ROOT, capture_output=True,
        )
        self.assertEqual(run.returncode, 0, run.stderr.decode())
        self.assertEqual(run.stdout, b"")

    def test_dispatch_uses_exact_prefix_mode_and_compact_lf_json(self):
        from scripts.rose_lower_v1 import __main__ as port

        for stage, (local, full, method, pin) in DISPATCH.items():
            for mode in ("local", "sweep", "bvh"):
                with self.subTest(stage=stage, mode=mode):
                    proof = {"z": Fraction(2, 7), "a": 1}
                    report = Mock(return_value=proof)
                    module, routine = (local, "local_report") if mode == "local" else (full, method)
                    out = StringIO()
                    with patch.object(port, "check_sources") as lock, \
                            patch.object(port, "import_module", return_value=SimpleNamespace(
                                **{routine: report})) as load, redirect_stdout(out):
                        port.main([stage, mode])
                    lock.assert_called_once_with(stage)
                    load.assert_called_once_with("." + module, MODULE)
                    report.assert_called_once_with(*(() if mode == "local" else (mode, *pin)))
                    self.assertEqual(out.getvalue().encode(), b'{"a":1,"z":[2,7]}\n')

    def test_invalid_cli_arguments_stop_before_loading_sources(self):
        from scripts.rose_lower_v1 import __main__ as port

        for args in ([], ["q", "local"], ["p5", "bad"], ["p5", "local", "decoy.mjs"], ["p4", "local"], ["p4b", "both"],
                     ["p4b", "sweep", "output.json"], ["w", "both"], ["w", "bvh", "output.json"]):
            with self.subTest(args=args), patch.object(port, "check_sources") as lock, \
                    patch.object(port, "import_module") as load, redirect_stderr(StringIO()) as err:
                with self.assertRaises(SystemExit) as raised:
                    port.main(args)
                self.assertEqual(raised.exception.code, 2)
                self.assertIn("usage:", err.getvalue())
                lock.assert_not_called()
                load.assert_not_called()

    def test_source_roots_ignore_foreign_working_directory(self):
        from scripts.rose_lower_v1._source_lock import check_sources
        from scripts.rose_p1.lower_p1 import GENERATOR, pinned_source

        with tempfile.TemporaryDirectory() as folder, chdir(folder):
            for stage in LOCAL:
                check_sources(stage)
            self.assertEqual(sha256(pinned_source()).hexdigest(), GENERATOR)

    def test_invalid_implementation_pin_stops_before_donor_loading(self):
        from scripts.rose_lower_v1 import __main__ as port, _source_lock as lock

        with patch.dict(lock.P1, {"rose_p1/lower_p1.py": "0" * 64}), \
                patch.object(port, "import_module") as load, redirect_stdout(StringIO()) as out:
            with self.assertRaisesRegex(ValueError, "source pin.*rose_p1/lower_p1.py"):
                port.main(["p5", "local"])
            load.assert_not_called()
            self.assertEqual(out.getvalue(), "")

    def test_p3_rejects_equal_foreign_event_and_sector_types(self):
        from scripts.rose_lower_v1 import lower_p3 as site
        from scripts.rose_p1 import lower_p1 as foreign

        class NoGeometryRead:
            @property
            def tri(self):
                raise AssertionError("the P3 metadata gate should decide before reading geometry")

        sector = site.Sector((0, 1), ((), ()))
        events = tuple(site.Event(pid, (0, 0, 0), (0, 1), (sector, sector))
                       for pid in site.SEAM_LABELS)
        with self.assertRaisesRegex(AssertionError, "should decide before"):
            site.verify_cut(NoGeometryRead(), events)
        event = events[0]
        for invalid, why in (
            (foreign.Event(*event), "seam label"),
            (event._replace(sectors=(foreign.Sector(*sector), sector)), "seam original face label"),
        ):
            self.assertEqual(invalid, event)
            with self.assertRaisesRegex(ValueError, why):
                site.verify_cut(NoGeometryRead(), (invalid, *events[1:]))

    def test_p4b_rejects_equal_foreign_event_and_sector_types(self):
        from scripts.rose_lower_v1 import serial_p4 as serial
        from scripts.rose_p1 import lower_p1 as foreign

        site = serial.p4
        sector = site.Sector((0, 1), ((), ()))
        events = tuple(site.Event(pid, (0, 0, 0), (0, 1), (sector, sector))
                       for pid in serial.LABELS)
        serial.typed(events)
        event = events[0]
        for invalid, why in (
            (foreign.Event(*event), "P4 event identity type"),
            (event._replace(sectors=(foreign.Sector(*sector), sector)), "P4 donor identity type"),
        ):
            self.assertEqual(invalid, event)
            with self.assertRaisesRegex(ValueError, why):
                serial.typed((invalid, *events[1:]))

    def test_actual_local_receipts_match_the_sealed_bytes(self):
        for stage, (size, pin) in LOCAL.items():
            with self.subTest(stage=stage):
                run = subprocess.run(
                    [*PY, "-m", MODULE, stage, "local"],
                    cwd=ROOT, capture_output=True,
                )
                self.assertEqual(run.returncode, 0, run.stderr.decode())
                # Some inherited local prefixes classify one physical bin in
                # both methods. Progress belongs only on stderr.
                for line in run.stderr.splitlines():
                    self.assertRegex(line, rb"^(sweep|bvh): [0-9]+ bins, [0-9]+ candidates$")
                self.assertEqual((len(run.stdout), sha256(run.stdout).hexdigest()), (size, pin))


class WBoundary(unittest.TestCase):
    def test_w_stage_has_explicit_stdout_dispatch_and_anchored_closure(self):
        from scripts.rose_lower_v1 import __main__ as port, _source_lock as lock

        pin = "29628256abc6bcc9e1ce522da0f23b2bda288b56ac924636de2fe65e3e937232"
        self.assertIn("w", port.STAGES)
        self.assertEqual(port.STAGES["w"], ("serial_w", "serial_contact_w", "full_report", (pin,)))
        self.assertEqual(lock.CLOSURES["w"][:-1], lock.CLOSURES["p4b"])
        self.assertIn("rose_lower_v1/w_receipt_codec.py", lock.CLOSURES["w"][-1])
        with patch.dict(lock.CLOSURES["w"][-1], {"rose_lower_v1/serial_w.py": "0" * 64}), \
                patch.object(port, "import_module") as load:
            with self.assertRaisesRegex(ValueError, "source pin.*rose_lower_v1/serial_w.py"):
                port.main(["w", "local"])
            load.assert_not_called()


    def test_w_rejects_equal_foreign_site_records_before_geometry(self):
        from scripts.rose_lower_v1 import lower_wyx as site, lower_p3 as foreign

        donor = site.Donor({}, {}, ())
        self.assertEqual(foreign.Donor(*donor), donor)
        with self.assertRaisesRegex(ValueError, "organ identity"):
            site.lock(foreign.Donor(*donor))
        edge = (site.S(0), site.S(1))
        weights = (Fraction(1), Fraction(0), Fraction(0))
        sector = site.Sector((site.S(0), site.R(0)), (weights, weights))
        event = site.Event(site.E(0), (Fraction(0),) * 3, edge, (sector, sector))
        for invalid in (foreign.Event(*event),
                        event._replace(sectors=(foreign.Sector(*sector), sector))):
            self.assertEqual(invalid, event)
            with self.assertRaisesRegex(ValueError, "cut structure or ID type"):
                site.verify_cut(None, (invalid,) * 46)

    def test_w_checks_actual_local_digest_before_replay(self):
        from scripts.rose_lower_v1 import serial_contact_w as whole

        wire = {"checks": {"volume6HexV1": [["5", "3"], ["0", "1"]]}}
        local = ((), wire)
        with patch.object(whole.s, "local_packet", return_value=local),                 patch.object(whole, "replay") as replay:
            with self.assertRaisesRegex(ValueError, "expected canonical W"):
                whole.full_report("sweep", "0" * 64)
            replay.assert_not_called()
