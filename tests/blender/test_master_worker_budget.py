"""Admission and observations for local master workers, without Blender."""

from concurrent.futures import Future
from pathlib import Path
import sys
from threading import Event, Lock, Thread
import unittest


REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "pipelines" / "blender" / "scripts"))
from master_worker_budget import BatchObservation, MasterRequest, WorkerClass, run_bounded


WATCHDOG = 5
PRIVATE_DETAIL = "private callback details"


class RenderFailure(Exception):
    pass


class _ControlledBatch:
    def __init__(
        self,
        requests: tuple[MasterRequest, ...],
        classes: tuple[WorkerClass, ...],
        *,
        max_workers: int,
        max_reserved_bytes: int,
        fail: str | None = None,
    ) -> None:
        self.started = {request.id: Event() for request in requests}
        self.released = {request.id: Event() for request in requests}
        self.returning = {request.id: Event() for request in requests}
        self.trace: list[tuple[str, str]] = []
        self.result: Future[BatchObservation] = Future()
        lock = Lock()

        def callback(request: MasterRequest) -> None:
            job_id = request.id
            with lock:
                self.trace.append(("start", job_id))
                self.started[job_id].set()
            if not self.released[job_id].wait(WATCHDOG):
                raise AssertionError(f"callback for {job_id!r} was not released")
            with lock:
                self.trace.append(("return", job_id))
                self.returning[job_id].set()
            if job_id == fail:
                raise RenderFailure(PRIVATE_DETAIL)

        def coordinate() -> None:
            try:
                result = run_bounded(
                    requests,
                    classes,
                    max_workers=max_workers,
                    max_reserved_bytes=max_reserved_bytes,
                    run=callback,
                )
            except BaseException as error:
                self.result.set_exception(error)
            else:
                self.result.set_result(result)

        self.thread = Thread(target=coordinate, daemon=True)
        self.thread.start()

    def close(self) -> None:
        for gate in self.released.values():
            gate.set()
        self.thread.join(WATCHDOG)
        if self.thread.is_alive():
            raise AssertionError("batch did not stop after all callbacks were released")


class MasterWorkerBudgetTest(unittest.TestCase):
    def controlled(self, requests, classes, **options) -> _ControlledBatch:
        batch = _ControlledBatch(requests, classes, **options)
        self.addCleanup(batch.close)
        return batch

    def wait_for(self, events: dict[str, Event], job_id: str) -> None:
        self.assertTrue(events[job_id].wait(WATCHDOG), f"no callback signal for {job_id!r}")

    def assert_before(
        self, batch: _ControlledBatch, earlier: tuple[str, str], later: tuple[str, str]
    ) -> None:
        self.assertLess(batch.trace.index(earlier), batch.trace.index(later), batch.trace)

    def test_distinct_classes_overlap_but_one_slot_serializes_its_class(self) -> None:
        requests = (
            MasterRequest("long", "large"),
            MasterRequest("first-small", "small"),
            MasterRequest("next-small", "small"),
        )
        classes = (WorkerClass("large", 1, 6), WorkerClass("small", 1, 2))
        batch = self.controlled(requests, classes, max_workers=3, max_reserved_bytes=10)

        self.wait_for(batch.started, "long")
        self.wait_for(batch.started, "first-small")
        batch.released["first-small"].set()
        self.wait_for(batch.started, "next-small")
        batch.released["next-small"].set()
        self.wait_for(batch.returning, "next-small")
        batch.released["long"].set()

        observation = batch.result.result(WATCHDOG)
        self.assert_before(batch, ("return", "first-small"), ("start", "next-small"))
        self.assertEqual(
            tuple((job.id, job.worker_class, job.outcome) for job in observation.jobs),
            (
                ("long", "large", "success"),
                ("first-small", "small", "success"),
                ("next-small", "small", "success"),
            ),
        )
        self.assertEqual((observation.peak_active, observation.peak_reserved_bytes), (2, 8))

    def test_total_worker_limit_applies_across_classes(self) -> None:
        requests = (MasterRequest("hold-a", "a"), MasterRequest("hold-b", "b"), MasterRequest("next", "c"))
        classes = (WorkerClass("a", 2, 2), WorkerClass("b", 2, 3), WorkerClass("c", 2, 1))
        batch = self.controlled(requests, classes, max_workers=2, max_reserved_bytes=100)

        self.wait_for(batch.started, "hold-a")
        self.wait_for(batch.started, "hold-b")
        batch.released["hold-b"].set()
        self.wait_for(batch.started, "next")
        batch.released["next"].set()
        batch.released["hold-a"].set()

        observation = batch.result.result(WATCHDOG)
        self.assert_before(batch, ("return", "hold-b"), ("start", "next"))
        self.assertEqual((observation.peak_active, observation.peak_reserved_bytes), (2, 5))
        self.assertEqual(tuple(job.outcome for job in observation.jobs), ("success",) * 3)

    def test_byte_limit_leaves_workers_idle_and_does_not_skip_the_head(self) -> None:
        requests = (
            MasterRequest("hold-a", "a"),
            MasterRequest("hold-b", "b"),
            MasterRequest("head", "all-bytes"),
            MasterRequest("tail", "one-byte"),
        )
        classes = (
            WorkerClass("a", 1, 4),
            WorkerClass("b", 1, 2),
            WorkerClass("all-bytes", 1, 7),
            WorkerClass("one-byte", 1, 1),
        )
        # The tail fits even while both holders are busy, but must not bypass the head.
        batch = self.controlled(requests, classes, max_workers=4, max_reserved_bytes=7)

        self.wait_for(batch.started, "hold-a")
        self.wait_for(batch.started, "hold-b")
        batch.released["hold-b"].set()
        self.wait_for(batch.returning, "hold-b")
        batch.released["hold-a"].set()
        self.wait_for(batch.started, "head")
        batch.released["head"].set()
        self.wait_for(batch.started, "tail")
        batch.released["tail"].set()

        observation = batch.result.result(WATCHDOG)
        self.assert_before(batch, ("return", "hold-a"), ("start", "head"))
        self.assert_before(batch, ("return", "hold-b"), ("start", "head"))
        self.assert_before(batch, ("return", "head"), ("start", "tail"))
        self.assertEqual((observation.peak_active, observation.peak_reserved_bytes), (2, 7))
        self.assertEqual(tuple(job.outcome for job in observation.jobs), ("success",) * 4)

    def test_failure_releases_all_capacity_and_reports_only_the_error_type(self) -> None:
        requests = (MasterRequest("broken", "render"), MasterRequest("replacement", "render"))
        classes = (WorkerClass("render", 1, 8),)
        batch = self.controlled(requests, classes, max_workers=1, max_reserved_bytes=8, fail="broken")

        self.wait_for(batch.started, "broken")
        batch.released["broken"].set()
        self.wait_for(batch.started, "replacement")
        batch.released["replacement"].set()

        observation = batch.result.result(WATCHDOG)
        self.assert_before(batch, ("return", "broken"), ("start", "replacement"))
        self.assertEqual(
            tuple((job.id, job.outcome, job.error_type) for job in observation.jobs),
            (("broken", "error", "RenderFailure"), ("replacement", "success", None)),
        )
        self.assertNotIn(PRIVATE_DETAIL, repr(observation))
        for job in observation.jobs:
            self.assertGreater(job.duration_ns, 0)
        self.assertEqual((observation.peak_active, observation.peak_reserved_bytes), (1, 8))

    def test_invalid_batch_is_rejected_before_any_callback(self) -> None:
        first = MasterRequest("first", "render")
        second = MasterRequest("second", "render")
        valid_classes = (WorkerClass("render", 2, 3),)
        defaults = dict(max_workers=2, max_reserved_bytes=6)
        cases = (
            ("duplicate ID", (first, first), valid_classes, {}),
            ("unknown class", (first, MasterRequest("second", "unknown")), valid_classes, {}),
            ("blank ID", (first, MasterRequest(" ", "render")), valid_classes, {}),
            ("non-request entry", (first, "second"), valid_classes, {}),
            ("non-concrete batch", iter((first, second)), valid_classes, {}),
            ("duplicate class", (first, second), (*valid_classes, WorkerClass("render", 1, 2)), {}),
            ("blank class", (first, second), (*valid_classes, WorkerClass(" ", 1, 2)), {}),
            ("invalid slots", (first, second), (*valid_classes, WorkerClass("other", True, 2)), {}),
            ("invalid reservation", (first, second), (*valid_classes, WorkerClass("other", 1, 0)), {}),
            ("zero worker budget", (first, second), valid_classes, dict(max_workers=0)),
            ("negative byte budget", (first, second), valid_classes, dict(max_reserved_bytes=-1)),
            (
                "late unfit request",
                (first, MasterRequest("second", "too-large")),
                (*valid_classes, WorkerClass("too-large", 1, 7)),
                {},
            ),
        )
        for label, requests, classes, options in cases:
            with self.subTest(label=label):
                callbacks: list[MasterRequest] = []
                with self.assertRaises(ValueError):
                    run_bounded(requests, classes, run=callbacks.append, **(defaults | options))
                self.assertEqual(callbacks, [])


if __name__ == "__main__":
    unittest.main()
