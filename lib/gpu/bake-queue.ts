export type OptionalBakeId = "tissue" | "studio";
export type OptionalBakeResult<T> =
  | { state: "complete"; value: T }
  | { state: "unsupported" | "cancelled" }
  | { state: "failed"; error: unknown };
export type OptionalBakeState =
  "idle" | "pending" | OptionalBakeResult<unknown>["state"];

type BakeOptions<T> = {
  supported: () => boolean;
  /** Return data, or null when adapter discovery finds no device to request. */
  run: (signal: AbortSignal) => Promise<T | null>;
};

type BakeJob = {
  state: Exclude<OptionalBakeState, "idle">;
  promise: Promise<OptionalBakeResult<unknown>>;
  cancel?: () => void;
};

type Enqueue = <T>(task: () => Promise<T>) => Promise<T>;

function createSerialQueue(): Enqueue {
  let tail: Promise<unknown> = Promise.resolve();
  return function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = tail.then(task);
    tail = result.catch(() => undefined);
    return result;
  };
}

export function createOptionalBakeQueue() {
  const enqueue = createSerialQueue();
  const jobs: Partial<Record<OptionalBakeId, BakeJob>> = {};

  function queue<T>(
    id: OptionalBakeId,
    options: BakeOptions<T>,
  ): Promise<OptionalBakeResult<T>> {
    const existing = jobs[id];
    // Each id identifies a single producer and therefore a single payload type.
    if (existing) return existing.promise as Promise<OptionalBakeResult<T>>;

    // This also runs on WebGL browsers without Promise.withResolvers.
    let settle!: (result: OptionalBakeResult<T>) => void;
    const promise = new Promise<OptionalBakeResult<T>>((resolve) => {
      settle = resolve;
    });
    const job: BakeJob = { state: "pending", promise };
    jobs[id] = job;

    function finish(result: OptionalBakeResult<T>) {
      if (job.state !== "pending") return;
      job.state = result.state;
      job.cancel = undefined;
      settle(result);
    }

    let controller: AbortController | undefined;
    job.cancel = () => {
      finish({ state: "cancelled" });
      controller?.abort();
    };

    // Unavailable work need not wait for a busy GPU to finish.
    try {
      if (!options.supported()) {
        finish({ state: "unsupported" });
        return promise;
      }
    } catch (error) {
      finish({ state: "failed", error });
      return promise;
    }

    void enqueue(async () => {
      if (job.state !== "pending") return;
      try {
        controller = new AbortController();
        // Cancellation settles the public promise but still awaits run's cleanup here.
        const value = await options.run(controller.signal);
        finish(
          value === null
            ? { state: "unsupported" }
            : { state: "complete", value },
        );
      } catch (error) {
        finish({ state: "failed", error });
      }
    });

    return promise;
  }

  function cancel(id: OptionalBakeId): void {
    jobs[id]?.cancel?.();
  }

  function getState(id: OptionalBakeId): OptionalBakeState {
    return jobs[id]?.state ?? "idle";
  }

  return { queue, cancel, getState };
}

export const {
  queue: queueOptionalBake,
  cancel: cancelOptionalBake,
  getState: getOptionalBakeState,
} = createOptionalBakeQueue();
