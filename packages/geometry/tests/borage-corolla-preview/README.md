# Borage corolla preview verification

Refs #76. This remains a bounded, unintegrated CPU preview even after the
foundation tickets (#148, #53 and #56) closed.

## Independent oracle

`frozen-sources.json` pins revision
`6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, SHA-256 of all nine local runtime
source dependencies of the legacy oracle, and Three.js `0.185.0`. The guard
checks source bytes and installed version **before importing the oracle** and
fails on drift, allowing only Git's uniform CRLF checkout conversion. It does
not silently bless future changes or regenerate expected output
from the implementation under test. A changed main branch needs the frozen
files restored in a separate test checkout, not relaxed hashes.

For current-main-derived drafts, set `BORAGE_FROZEN_CHECKOUT` explicitly to
the **absolute Git root** of a separate checkout at the pinned revision. That
checkout must already have its own dependencies installed, including the pinned
Three.js version; it is not installed by the observer. The external guard checks
the Git root and HEAD, source hashes and installed Three.js version before
loading the oracle. Its isolated module graph resolves the pinned checkout's
sources and Three.js rather than letting the caller's tsx `@/` aliases or
package resolution substitute current-draft files. It requires a real Node
runtime with synchronous `registerHooks` and TypeScript transformation support
(Node 24 on the recorded toolchain).

Without `BORAGE_FROZEN_CHECKOUT`, the observer uses the local checkout and
refuses to run when its pinned source files or Three.js version have drifted.
Setting the variable does not relax the guards or constitute a signoff.

The oracle executes the real `BORAGE_MODEL` surface callbacks through
`specimenGeometry` and `createParametricShell`. For intermediate bloom it uses
real `createSurfaceBatch` and `surfaceBatchVertex` / `surfaceBatchNormal`, with
pose texture omitted and pressure zero. It rounds CPU outputs to Float32 to
match the preview output contract. These are CPU geometry comparisons, not
images, shader execution, or visual quality measurements.

## Checks and observed results (2026-12-10)

Base checkout: `5334a3d40f11d7391186a3b6de82b4c2f92ddcbe`.
Toolchain: Node `24.22.3`, pnpm `10.28.2`, TypeScript `7.0.2` via the existing
`@typescript/native` alias, tsx `4.23.13`, Three.js `0.185.0`.

- **51 source tests passed**, and **the same 51 passed against emitted `.mjs`**.
- Exact ordered typed-array equality (zero tolerance, signed zero included) for
  all six surfaces at all five quality tiers: positions, normals, folded
  positions/normals, indices, UV, white colours, tissue side.
- Exact local CPU morph equality at bloom `0`, `0.003`, `0.016`, `0.25`, `0.5`,
  `0.75`, `1` for every quality, plus each Float32 start and ±`0.00001` in overview.
- Closed manifold edge pairing, correct periodic/nonperiodic vertex counts,
  finite coordinates, unit normals within `1e-6`, no output-buffer aliasing,
  deterministic repeat evaluation, rejected invalid inputs.
- Negative control confirms an intermediate analytic lobe sample is **not**
  interchangeable with the production endpoint morph.
- Three temporary emitted mutants (zero bloom delay, changed shell thickness,
  removed perimeter joins) each failed its targeted test as intended.
- Emitted smoke test passed with all external runtime module imports denied.
- Focused runtime/test typechecks and lint passed. Initial test-typecheck lacked
  explicit Node types; adding them to the **test-local** config fixed it.
  A later root-options compatibility check exposed five TS5097 import-extension
  errors; using `.js`/`.mjs` module specifiers fixed them without changing root
  settings. The final harness passes with `allowImportingTsExtensions=false`.
- Existing `borage-specimen.test.ts` and `specimen-geometry.test.ts`: **24 passed**
  using `node --import tsx`. These are legacy regression checks, not completion
  of the full-plant extraction.
- Exact scoped `corepack pnpm exec tsx --test …/preview.test.mts` failed before
  test execution with `listen EPERM` creating the tsx IPC pipe. The successful
  loader-based command below is supplemental evidence, not that exact command.
- No broad root suite, app build, browser/Playwright, visual inspection, GPU,
  detailed contact simulation, deployment, or full issue-acceptance check ran.

TDD: before implementation, the API test failed (`undefined` vs `function`) and
all five endpoint comparisons failed. After endpoint implementation all six
passed. New morph/input tests then showed 37 failures with the original six
still passing; implementing those behaviors produced 43 passes. Subsequent
invariant/negative-control tests raised the total to 51.

## Static cyme verification

`cyme.test.mts` uses the same guarded oracle. It checks all seven frames
against `specimenClusterPoint` (absolute basis tolerance 1e-14) and the axis
and six pedicel records against `BORAGE_STALKS` (exact points and radii;
incoming unit-direction distance <1e-13). It verifies the single placed
corolla's evaluated positions and normals against Three's transform and
inverse-transpose normal matrix at all five qualities and bloom 0, 0.5 and 1
(exact Float32 arrays; normal length error ≤1e-6). Invalid IDs, swapped
placements, axis/order/scale changes and shared buffers are negative controls.
The emitted smoke consumes both APIs without a renderer or DOM.

The static preview previously omitted the three leafy cyme bracts in frozen
`BORAGE_STALKS` slots 7–9, losing their axis attachments. Through the same
guarded LC source, the regression compares all three ordered head-local
control-point triples, their owner, radii and flattening exactly at overview
bloom 0, 0.5 and 1. Each bract retains its root on the analytic axis at `0.14`,
`0.30` or `0.46`, coincident with but independently owned from the matching
pedicel root. The middle bract's opposite lateral offset is retained. These
records do not create bract meshes, establish a welded attachment, or use
original Borage readers or draft renders as evidence of V1 parity.

These are frozen transform comparisons, not repairs for the previously
reported [local shell intersections and normal inversions](https://github.com/NeerajCodz/LC/pull/605#issuecomment-7649371253).
They do not establish contact-free motion or visual acceptance.

## Reproduce from repository root

Use the existing pinned install. Do not add a dependency to the preview.

For a current-main-derived draft, the following POSIX examples scope the
external checkout to the observer commands. Replace the example with the
absolute root of an independently installed frozen checkout. The emitted
example uses the output of the focused runtime compile below; it still observes
the draft implementation, while the oracle comes from the frozen checkout.

```bash
BORAGE_FROZEN_CHECKOUT=/absolute/path/to/frozen-checkout \
  node --import tsx --test packages/geometry/tests/borage-corolla-preview/cyme.test.mts packages/geometry/tests/borage-corolla-preview/frozen-source-origin.test.mts

BORAGE_FROZEN_CHECKOUT=/absolute/path/to/frozen-checkout \
  BORAGE_PREVIEW_MODULE=file:///tmp/lc-borage-corolla-emitted/borage/legacy-corolla-preview/index.mjs \
  node --import tsx --test packages/geometry/tests/borage-corolla-preview/cyme.test.mts packages/geometry/tests/borage-corolla-preview/frozen-source-origin.test.mts
```

The following historical commands and results use the original local-checkout
setup; they do not set the external checkout.

```bash
# Exact tsx CLI attempt (may hit the described host IPC restriction)
corepack pnpm exec tsx --test packages/geometry/tests/borage-corolla-preview/preview.test.mts

# IPC-independent source run
node --import tsx --test packages/geometry/tests/borage-corolla-preview/*.test.mts

# Focused runtime compile; use a new temporary output directory
node node_modules/@typescript/native/bin/tsc \
  -p packages/geometry/src/borage/legacy-corolla-preview/tsconfig.json \
  --outDir /tmp/lc-borage-corolla-emitted
node node_modules/@typescript/native/bin/tsc \
  -p packages/geometry/tests/borage-corolla-preview/tsconfig.json

# Same independent oracle tests, now exercising the compiled implementation
BORAGE_PREVIEW_MODULE=file:///tmp/lc-borage-corolla-emitted/borage/legacy-corolla-preview/index.mjs \
  node --import tsx --test packages/geometry/tests/borage-corolla-preview/*.test.mts

# No tsx/renderer imports in the emitted runtime (Node 24 registerHooks)
BORAGE_PREVIEW_MODULE=file:///tmp/lc-borage-corolla-emitted/borage/legacy-corolla-preview/index.mjs \
  node packages/geometry/tests/borage-corolla-preview/emitted-smoke.mjs

node --import tsx --test tests/borage-specimen.test.ts tests/specimen-geometry.test.ts
node node_modules/eslint/bin/eslint.js \
  packages/geometry/src/borage/legacy-corolla-preview/*.mts \
  packages/geometry/tests/borage-corolla-preview/*.{mts,mjs}
```

The `/tmp` commands are POSIX examples; use an absolute `file:` URL for the
emitted entry on other operating systems. Numerical equality above was observed
on the recorded Node toolchain, not proven for every JavaScript engine.
