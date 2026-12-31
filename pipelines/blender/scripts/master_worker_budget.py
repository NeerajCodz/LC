"""Local admission for trusted, synchronous master jobs.

This module does not import Blender or the isolated runner, spawn job processes,
or enforce OS resource limits. Each batch accounts only for its own declared
reservations; these are not measurements of memory usage.
"""

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from functools import partial
from inspect import (
    CORO_CREATED,
    getattr_static,
    getcoroutinestate,
    isasyncgenfunction,
    iscoroutinefunction,
    isgeneratorfunction,
)
from threading import Condition
from time import monotonic_ns
from types import AsyncGeneratorType, CoroutineType, GeneratorType
from typing import Callable, cast


# Calling the built-in descriptor directly bypasses exception metaclass overrides.
_TYPE_NAME = type.__dict__["__name__"].__get__


@dataclass(frozen=True, slots=True)
class WorkerClass:
    name: str
    slots: int
    reservation_bytes: int


@dataclass(frozen=True, slots=True)
class MasterRequest:
    id: str
    worker_class: str


@dataclass(frozen=True, slots=True)
class JobObservation:
    id: str
    worker_class: str
    outcome: str
    duration_ns: int
    error_type: str | None


@dataclass(frozen=True, slots=True)
class BatchObservation:
    jobs: tuple[JobObservation, ...]
    peak_active: int
    peak_reserved_bytes: int


def run_bounded(
    requests: list[MasterRequest] | tuple[MasterRequest, ...],
    classes: list[WorkerClass] | tuple[WorkerClass, ...],
    *,
    max_workers: int,
    max_reserved_bytes: int,
    run: Callable[[MasterRequest], None],
) -> BatchObservation:
    """Validate a concrete batch, then admit jobs in FIFO order.

    A blocked head is never bypassed. Admission order does not guarantee thread
    start or completion order; observations are always returned in request order.
    Callback outcomes are ``success`` or ``error``. A callback error is recorded
    by type name only and does not stop the batch. A returned coroutine or
    (async) generator is recorded as a ``TypeError`` and is not run.
    """
    _require_positive_int(max_workers, "max_workers")
    _require_positive_int(max_reserved_bytes, "max_reserved_bytes")
    _require_synchronous_callback(run)
    if type(requests) not in (list, tuple):
        raise ValueError("requests must be a list or tuple")
    if type(classes) not in (list, tuple):
        raise ValueError("classes must be a list or tuple")

    by_name: dict[str, WorkerClass] = {}
    for worker in classes:
        if type(worker) is not WorkerClass:
            raise ValueError("classes must contain WorkerClass entries")
        _require_name(worker.name, "WorkerClass.name")
        _require_positive_int(worker.slots, "WorkerClass.slots")
        _require_positive_int(worker.reservation_bytes, "WorkerClass.reservation_bytes")
        if worker.name in by_name:
            raise ValueError("duplicate worker class name")
        by_name[worker.name] = worker

    batch = tuple(requests)
    ids: set[str] = set()
    for request in batch:
        if type(request) is not MasterRequest:
            raise ValueError("requests must contain MasterRequest entries")
        _require_name(request.id, "MasterRequest.id")
        _require_name(request.worker_class, "MasterRequest.worker_class")
        if request.id in ids:
            raise ValueError("duplicate request id")
        ids.add(request.id)
        worker = by_name.get(request.worker_class)
        if worker is None:
            raise ValueError("request names an unknown worker class")
        if worker.reservation_bytes > max_reserved_bytes:
            raise ValueError("request reservation exceeds max_reserved_bytes")

    return _run_fifo(batch, by_name, max_workers, max_reserved_bytes, run)


def _require_synchronous_callback(run: Callable[[MasterRequest], None]) -> None:
    if not callable(run):
        raise ValueError("run must be a synchronous callback")

    target: object = run
    while issubclass(type(target), partial):
        call = getattr_static(type(target), "__call__")
        if call is partial.__call__:
            target = partial.func.__get__(target)
        else:
            # Inspect the override, not the partial instance: inspect would
            # otherwise unwrap its .func even though the override controls the call.
            target = call.__func__ if isinstance(call, (classmethod, staticmethod)) else call

    if callable(target) and any(
        check(target) or check(type(target).__call__)
        for check in (iscoroutinefunction, isasyncgenfunction, isgeneratorfunction)
    ):
        raise ValueError("run must be a synchronous callback")


def _require_name(value: str, field: str) -> None:
    if type(value) is not str or not value or value.isspace():
        raise ValueError(f"{field} must be a non-blank string")


def _require_positive_int(value: int, field: str) -> None:
    if type(value) is not int or value <= 0:
        raise ValueError(f"{field} must be a positive integer")


def _run_fifo(
    batch: tuple[MasterRequest, ...],
    classes: dict[str, WorkerClass],
    max_workers: int,
    max_reserved_bytes: int,
    run: Callable[[MasterRequest], object],
) -> BatchObservation:
    if not batch:
        return BatchObservation((), 0, 0)

    worker_limit = min(max_workers, len(batch))
    capacity = Condition()
    active_by_class = dict.fromkeys(classes, 0)
    active = reserved = peak_active = peak_reserved = 0

    def execute(request: MasterRequest, worker: WorkerClass) -> JobObservation:
        nonlocal active, reserved
        try:
            error_type = None
            started = monotonic_ns()
            try:
                result = run(request)
                result_type = type(result)
                if (
                    result_type is CoroutineType
                    or result_type is GeneratorType
                    or result_type is AsyncGeneratorType
                ):
                    if result_type is CoroutineType:
                        coroutine = cast(CoroutineType, result)
                        # Only an unstarted coroutine needs closing to avoid a warning.
                        if getcoroutinestate(coroutine) == CORO_CREATED:
                            coroutine.close()
                    raise TypeError("run must not return deferred work")
            except BaseException as error:
                # Even an exit raised by the callback is local to this job.
                error_type = _TYPE_NAME(type(error))
            duration_ns = max(1, monotonic_ns() - started)
            return JobObservation(
                request.id, request.worker_class,
                "success" if error_type is None else "error", duration_ns, error_type,
            )
        finally:
            with capacity:
                active -= 1
                active_by_class[worker.name] -= 1
                reserved -= worker.reservation_bytes
                capacity.notify()

    with ThreadPoolExecutor(max_workers=worker_limit) as executor:
        jobs = []
        for request in batch:
            worker = classes[request.worker_class]
            reserved_limit = max_reserved_bytes - worker.reservation_bytes
            with capacity:
                while (
                    active == worker_limit
                    or active_by_class[worker.name] == worker.slots
                    or reserved > reserved_limit
                ):
                    capacity.wait()
                active += 1
                active_by_class[worker.name] += 1
                reserved += worker.reservation_bytes
                peak_active = max(peak_active, active)
                peak_reserved = max(peak_reserved, reserved)
            jobs.append(executor.submit(execute, request, worker))

    return BatchObservation(tuple(job.result() for job in jobs), peak_active, peak_reserved)
