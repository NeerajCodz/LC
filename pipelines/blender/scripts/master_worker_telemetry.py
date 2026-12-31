"""Observe a native worker using the process handle retained by its caller."""

from functools import cache
import subprocess
import sys


_LOAD_LIBRARY_SEARCH_SYSTEM32 = 0x00000800


def observe_native_worker(process: subprocess.Popen, *, wall_duration_ns: int) -> dict:
    """Report the peak working set of an already exited direct child on Windows.

    The caller must have observed the exit and must keep the ``Popen`` and its
    handle open through this call. This function neither polls nor owns it.
    """
    if type(wall_duration_ns) is not int or wall_duration_ns <= 0:
        raise ValueError("wall_duration_ns must be a positive integer")
    if type(process) is not subprocess.Popen:
        raise TypeError("process must be an owning subprocess.Popen")
    if process.returncode is None:
        raise ValueError("process exit must already have been observed")

    if sys.platform != "win32":
        return {
            "status": "not-measured",
            "basis": "unsupported-platform",
            "wallDurationNs": wall_duration_ns,
        }

    # CPython keeps the process handle even after wait() records the exit.
    peak = None
    if sys.implementation.name == "cpython" and process._child_created:
        handle = getattr(process, "_handle", None)
        if type(handle) is getattr(subprocess, "Handle", None) and not handle.closed:
            read_peak = _load_windows_peak_reader()
            if read_peak is not None:
                peak = read_peak(handle)
    if peak is None:
        return {
            "status": "not-measured",
            "basis": "native-counter-unavailable",
            "wallDurationNs": wall_duration_ns,
        }
    return {
        "status": "measured",
        "basis": "windows-process-peak-working-set",
        "wallDurationNs": wall_duration_ns,
        "peakWorkingSetBytes": peak,
    }


@cache
def _load_windows_peak_reader():
    try:
        import ctypes

        class ProcessMemoryCounters(ctypes.Structure):
            _fields_ = [
                ("cb", ctypes.c_uint32),
                ("PageFaultCount", ctypes.c_uint32),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        kernel32 = ctypes.WinDLL("kernel32.dll", winmode=_LOAD_LIBRARY_SEARCH_SYSTEM32)
        get_process_memory_info = kernel32.K32GetProcessMemoryInfo
        get_process_memory_info.argtypes = (
            ctypes.c_void_p,
            ctypes.POINTER(ProcessMemoryCounters),
            ctypes.c_uint32,
        )
        get_process_memory_info.restype = ctypes.c_int32
    except (ImportError, AttributeError, OSError):
        return None

    size = ctypes.sizeof(ProcessMemoryCounters)

    def read_peak(handle: int) -> int | None:
        counters = ProcessMemoryCounters()
        counters.cb = size
        try:
            if get_process_memory_info(handle, ctypes.byref(counters), size):
                return counters.PeakWorkingSetSize
        except OSError:
            pass
        return None

    return read_peak
