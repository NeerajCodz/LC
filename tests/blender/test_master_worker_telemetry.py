"""Direct-child telemetry controls without launching Blender."""

from pathlib import Path
import subprocess
import sys
from threading import Timer
from time import monotonic_ns
import unittest


REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "pipelines" / "blender" / "scripts"))
from master_worker_telemetry import observe_native_worker


TOUCHED_BYTES = 32 * 1024 * 1024
TOUCH_PAGES = """
import mmap
import sys

size = int(sys.argv[1])
with mmap.mmap(-1, size) as pages:
    for offset in range(0, size, mmap.PAGESIZE):
        pages[offset] = 1
"""


class MasterWorkerTelemetryTest(unittest.TestCase):
    def test_exited_child_reports_platform_basis_and_real_peak(self) -> None:
        start = monotonic_ns()
        with subprocess.Popen([sys.executable, "-I", "-c", TOUCH_PAGES, str(TOUCHED_BYTES)]) as process:
            self.assertEqual(process.wait(), 0)
            duration = monotonic_ns() - start
            observation = observe_native_worker(process, wall_duration_ns=duration)

        if sys.platform == "win32":
            self.assertEqual(observation["status"], "measured")
            self.assertEqual(observation["basis"], "windows-process-peak-working-set")
            self.assertEqual(observation["wallDurationNs"], duration)
            peak = observation["peakWorkingSetBytes"]
            self.assertIs(type(peak), int)
            self.assertGreaterEqual(peak, TOUCHED_BYTES)
        else:
            self.assertEqual(observation, {
                "status": "not-measured",
                "basis": "unsupported-platform",
                "wallDurationNs": duration,
            })

    def test_unfinished_child_is_rejected_without_reaping_it(self) -> None:
        with subprocess.Popen(
            [sys.executable, "-I", "-c", "import sys; sys.stdin.buffer.read(1)"],
            stdin=subprocess.PIPE,
        ) as process:
            # Closing stdin releases the child. The watchdog also releases it if
            # a regression makes the observer wait for exit before returning.
            watchdog = Timer(30, process.stdin.close)
            watchdog.start()
            try:
                with self.assertRaises(ValueError):
                    observe_native_worker(process, wall_duration_ns=1)
                self.assertIsNone(process.returncode)
            finally:
                watchdog.cancel()
                watchdog.join()
        self.assertEqual(process.returncode, 0)

    def test_malformed_durations_are_rejected_for_an_exited_child(self) -> None:
        with subprocess.Popen([sys.executable, "-I", "-c", "pass"]) as process:
            self.assertEqual(process.wait(), 0)
            for duration in (0, -1, True, 1.0, "1", None):
                with self.subTest(duration=duration), self.assertRaises(ValueError):
                    observe_native_worker(process, wall_duration_ns=duration)


if __name__ == "__main__":
    unittest.main()
