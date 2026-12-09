# BAS-003 · ten authored specimen rigs in motion

These are **untimed solver states**, not a benchmark. The earlier geometry evidence cannot show where a node moved after an integration step. This fixture captures hellebore, primrose, petunia, lily-of-the-valley, snowdrop, gladiolus, delphinium, alstroemeria, gerbera and zinnia in desktop and constrained cage configurations. The two configurations ran on the same CPU. Neither represents a rendered or physical device.

Verified with Node 24.22.3 on Linux x64 and dependencies installed by pnpm 10.28.2 from the frozen lockfile (SHA-256 `27f5dd836f001d486749d7fde9a3c8ca1f63f73eb7748ed52f0bf942066eb83b`). The capture used an isolated frozen checkout and shared only that unchanged dependency installation, not another worker's generated output.

Use a clean disposable checkout of 6c3604f3b660f96d1cb708fa9261b44c0e8a78d5 with its lockfile-installed dependencies. From this evidence-bearing checkout run:

    node tests/evidence/tickets/BAS-003/motion-cohorts/ten-specimen/replay.mjs /absolute/path/to/frozen-checkout

Use the recorded Node version/platform/architecture for byte equality. The runner rejects tracked changes and adapts the existing BAS-005 checkpoint recorder's model imports and output location, not its solver, pin or stepping code. It creates then cleans a unique temporary directory under the frozen checkout. Two new Node processes must return the same complete records, and those must match the committed JSON. The five sampled position digests must all differ for each rig/tier. The bundled environment and helper digest are part of the byte-level comparison, not a portability guarantee.

Each model is the authored singleton imported by the frozen production benchmark; no random seed is supplied by this instrument. The model's own generation settings are retained. At full bloom, compose each cluster translation, Euler rotation and uniform scale, set rest, initialize the production pins then reset. The 90 inputs are 1/60 s apart with the benchmark's fixed wind, proximity and pointer values. The 0, 1, 30, 60 and 90 completed-step records hash positions, previous positions and velocities separately as finite little-endian Float64 arrays; they also retain the first mobile node's coordinates and velocity. No elapsed durations, browser, GPU, full-plant articulation, material appearance, FPS or visual parity are claimed. This does not close #16.

## Scoped verification

- `node --import tsx --test tests/ten-specimen-geometry.test.ts`: 59 passed, 0 failed. These tests validate fixture prerequisites; they are not the motion receipt.
- `node --check tests/evidence/tickets/BAS-003/motion-cohorts/ten-specimen/replay.mjs`: passed.
- Record mode and replay mode each use two new processes. Twenty records preserve 100 sampled states, with separately hashed positions, previous positions and velocities.
- Other catalog motion groups, shared reconciliation, production code and lockfiles are unchanged. No GPU, Playwright or browser tests were run.
- Negative control: changing the first recorded position digest to 64 zeroes made replay exit nonzero with `recorded baseline mismatch`; the original receipt was restored.
