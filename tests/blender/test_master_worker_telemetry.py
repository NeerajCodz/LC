"""Direct-child telemetry controls without launching Blender."""

from contextlib import contextmanager
from functools import cache
import json
from pathlib import Path
import subprocess
import sys
from textwrap import dedent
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

sys.stdin.buffer.read(1)
size = int(sys.argv[1])
with mmap.mmap(-1, size) as pages:
    for offset in range(0, size, mmap.PAGESIZE):
        pages[offset] = 1
"""


@contextmanager
def _independent_windows_peak_reader(pid):
    if sys.platform != "win32" or sys.implementation.name != "cpython":
        yield None
        return

    try:
        import ctypes

        kernel32 = ctypes.WinDLL("kernel32.dll", winmode=0x00000800)
        psapi = ctypes.WinDLL("psapi.dll", winmode=0x00000800)
        open_process = kernel32.OpenProcess
        close_handle = kernel32.CloseHandle
        get_memory_info = psapi.GetProcessMemoryInfo
    except (AttributeError, ImportError, OSError):
        yield None
        return

    class _PsapiMemoryCountersEx(ctypes.Structure):
        _fields_ = [
            ("size", ctypes.c_uint32),
            ("page_faults", ctypes.c_uint32),
            ("peak_working_set", ctypes.c_size_t),
            ("working_set", ctypes.c_size_t),
            ("peak_paged_pool", ctypes.c_size_t),
            ("paged_pool", ctypes.c_size_t),
            ("peak_nonpaged_pool", ctypes.c_size_t),
            ("nonpaged_pool", ctypes.c_size_t),
            ("pagefile", ctypes.c_size_t),
            ("peak_pagefile", ctypes.c_size_t),
            ("private_usage", ctypes.c_size_t),
        ]

    open_process.argtypes = (ctypes.c_uint32, ctypes.c_int, ctypes.c_uint32)
    open_process.restype = ctypes.c_void_p
    close_handle.argtypes = (ctypes.c_void_p,)
    close_handle.restype = ctypes.c_int
    get_memory_info.argtypes = (ctypes.c_void_p, ctypes.POINTER(_PsapiMemoryCountersEx), ctypes.c_uint32)
    get_memory_info.restype = ctypes.c_int

    # Open this handle by the known child PID before releasing its stdin gate.
    process_query_limited_information = 0x1000
    handle = open_process(process_query_limited_information, False, pid)
    if not handle:
        yield None
        return

    def read_peak():
        counters = _PsapiMemoryCountersEx()
        counters.size = ctypes.sizeof(counters)
        if get_memory_info(handle, ctypes.byref(counters), counters.size):
            return counters.peak_working_set
        return None

    try:
        yield read_peak
    finally:
        close_handle(handle)


@cache
def independent_windows_peak_available():
    if sys.platform != "win32" or sys.implementation.name != "cpython":
        return False

    with subprocess.Popen(
        [sys.executable, "-IBu", "-c", "import sys; sys.stdin.buffer.read(1)"], stdin=subprocess.PIPE,
    ) as process:
        with _independent_windows_peak_reader(process.pid) as read_peak:
            process.stdin.close()
            if process.wait(timeout=15) != 0:
                raise AssertionError("Windows telemetry probe child failed")
            return read_peak is not None and read_peak() is not None


class MasterWorkerTelemetryTest(unittest.TestCase):
    def test_exited_child_reports_platform_basis_and_real_peak(self) -> None:
        start = monotonic_ns()
        with subprocess.Popen(
            [sys.executable, "-I", "-c", TOUCH_PAGES, str(TOUCHED_BYTES)], stdin=subprocess.PIPE,
        ) as process:
            with _independent_windows_peak_reader(process.pid) as read_peak:
                process.stdin.close()
                self.assertEqual(process.wait(timeout=15), 0)
                duration = monotonic_ns() - start
                expected_peak = read_peak() if read_peak is not None else None
                observation = observe_native_worker(process, wall_duration_ns=duration)

        can_measure = sys.platform == "win32" and sys.implementation.name == "cpython"
        if expected_peak is not None or (can_measure and observation["status"] == "measured"):
            peak = observation["peakWorkingSetBytes"]
            self.assertIs(type(peak), int)
            self.assertGreater(peak, 0)
            if expected_peak is not None:
                self.assertEqual(peak, expected_peak)
            self.assertEqual(observation, {
                "status": "measured",
                "basis": "windows-process-peak-working-set",
                "wallDurationNs": duration,
                "peakWorkingSetBytes": peak,
            })
        else:
            self.assertEqual(observation, {
                "status": "not-measured",
                "basis": "native-counter-unavailable" if sys.platform == "win32" else "unsupported-platform",
                "wallDurationNs": duration,
            })

    def test_missing_ctypes_reports_controlled_non_measurement(self) -> None:
        source = dedent("""
            import json
            import subprocess
            import sys

            sys.path.insert(0, sys.argv[1])
            sys.modules["ctypes"] = None
            from master_worker_telemetry import observe_native_worker

            with subprocess.Popen([sys.executable, "-I", "-c", "pass"]) as process:
                if process.wait(timeout=15) != 0:
                    raise AssertionError("Telemetry child failed")
                print(json.dumps(observe_native_worker(process, wall_duration_ns=1)))
        """)
        result = subprocess.run(
            [sys.executable, "-IB", "-c", source, str(REPO / "pipelines" / "blender" / "scripts")],
            capture_output=True, text=True, timeout=30,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout), {
            "status": "not-measured",
            "basis": "native-counter-unavailable" if sys.platform == "win32" else "unsupported-platform",
            "wallDurationNs": 1,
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
