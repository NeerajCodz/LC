# BAS-005 · frozen CPU solver sample

**Exact CLI blocked; alternate entry point captured.** Both prescribed tsx CLI invocations exited 1 at IPC setup, before application code. Their stdout was empty. The separate Node tsx loader ran the unchanged benchmark, whose verbatim stdout is [cpu-baseline.json](cpu-baseline.json). Both cage budgets use one shared cloud CPU; they are not separate devices. No performance target, stable throughput, calibrated tolerance, or behavioral/visual gate is asserted.

[Run manifest](run-manifest.json) binds commands, separate results, source/tool identities and host to the [BAS-001 snapshot](../BAS-001/README.md). The production build for BAS-002 finished before timing; BAS-003's CPU captures waited. Host scheduling, exclusive tenancy, throttling and affinity were not controlled.

## Replay and checks

- [Catalog identities](../../../five-floral-forms-catalog.test.ts), [transformed cages](../../../five-floral-forms-dynamics.test.ts) and [shared solver fixtures](../../../petal-dynamics.test.ts) **separately passed 21/21** via the loader. See [complete test output](loader-behavior.stdout). Their stress inputs are not the timing trajectory.
- [checkpoints.ts](checkpoints.ts) replays the authored full-bloom initial rest, pins and fixed inputs **outside** timing. Copy the evidence directory into a checkout of the frozen source with its locked dependencies, then run from root: `node --import tsx tests/evidence/tickets/BAS-005/checkpoints.ts`. Two runs produced byte-identical records for all ten cases. Checkpoints at 0, 1, 30, 60 and 90 completed steps retain full-array digests and one mobile node's actual position/velocity. Input geometry and ordering are bound to the source. Digests are same-runtime identity checks, not a cross-engine float tolerance.
- `node tests/evidence/tickets/BAS-005/verify.mjs` checks the exact case matrix, finite samples, aggregate math, node counts and checkpoint associations. No missing or duplicate case or focused behavioral failure observed via loader; both preferred CLI results remain failed. Historical samples were not used.

## §21.4 coverage

| Workload | Coverage |
|---|---|
| Detailed contact | Only elapsed CPU time of individual PetalDynamics.step calls after warm-up. Candidate counts, penetration/drift, deformation transfer and model/rest setup not measured. |
| First visit / mount | Not run; no network, decoding, upload or GPU resources measured. |
| Macro / bloom scrub | Not run; no camera, articulation or rendering costs. |
| Gallery / garden | Not run; no multiple-flower or interaction workload. |
| Mount/dispose | Not run; no lifecycle or memory time series. |
| Offline compilation / CLI | Not run; benchmark launcher overhead is not a CLI workload result. |

No p99, stalls, browser frame cadence, physical-phone, device thermal, GPU, time-varying memory or optimization verdict. BAS-002 owns general checks; BAS-003 owns geometry/motion snapshots. This bundle does not validate either gate.
