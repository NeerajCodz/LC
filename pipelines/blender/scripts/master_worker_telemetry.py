"""Observe a native worker using the process handle retained by its caller."""

import ctypes
import subprocess
import sys


_LOAD_LIBRARY_SEARCH_SYSTEM32 = 0x00000800


class _ProcessMemoryCounters(ctypes.Structure):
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
            peak = _read_windows_peak_working_set(handle)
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


def _read_windows_peak_working_set(handle: int) -> int | None:
    try:
        kernel32 = ctypes.WinDLL("kernel32.dll", winmode=_LOAD_LIBRARY_SEARCH_SYSTEM32)
        get_process_memory_info = kernel32.K32GetProcessMemoryInfo
        get_process_memory_info.argtypes = (
            ctypes.c_void_p,
            ctypes.POINTER(_ProcessMemoryCounters),
            ctypes.c_uint32,
        )
        get_process_memory_info.restype = ctypes.c_int32
        counters = _ProcessMemoryCounters()
        counters.cb = ctypes.sizeof(counters)
        if get_process_memory_info(handle, ctypes.byref(counters), counters.cb):
            return counters.PeakWorkingSetSize
    except (AttributeError, OSError):
        # The DLL, export, or counter may not be available on this host.
        return None
    return None
