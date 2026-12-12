# Private legacy head-stalk endpoint preview

This is a **partial numerical preview for LC #110**, not a migrated Lantana,
head-pose implementation, installed package or completed issue. It is separate
from the Canna blade carrier and the plant-spring replay. Nothing imports it from
V1 or a running application. #110 and #155 remain open acceptance gates.

## Contract

`writeLegacyHeadStalkEndpointsPreview(target, input)` returns the same
caller-owned `Float64Array(6)` after writing:

```text
[rootX, rootY, rootZ, tipX, tipY, tipZ] in shared stem-local space
```

Supply the exact authored first/last points, an explicit resolved **H mapping
head-local to shared stem-local**, positive finite stem length, and resolved
growth/support/motion (`x`, `z`, `drop`). H is a column-major `Float64Array(16)`
with last row `[0, 0, 0, 1]`. There is no fallback H and no derivation from a
head center, replay `headY`, clock, wind, contact or species-specific pose.

- Root Y below zero: retain V1's supported/grown stem insertion through its
  **H(root) + correction × amount** arithmetic. The tip remains carried by H.
- Root Y at or above zero: **both endpoints** follow H. A descending tip is
  valid here, including the actual lowest Canna cincinnus.
- V1's growth floor `max(0.03, growth)` and supported bend clamping are retained.
  Finite out-of-range growth/support is not reinterpreted as a new animation.
- Finite affine H may include scale, shear, reflection or singularity. Position
  mapping needs no inverse. This explicitly makes **no normal/Jacobian or
  invertibility guarantee**. Perspective matrices are not supported.
- The writer snapshots inputs, computes and validates all six finite results,
  and only then writes. Invalid inputs, nonpositive/nonfinite below-head spans,
  nonfinite results, detached/shared/wrong-size buffers, typed-array subclasses,
  proxy wrappers and shadowed buffer metadata are rejected. An intrinsic view
  check runs before property/prototype checks, without invoking proxy traps.
  Ordinary same-realm Float64Array subviews are accepted. The target may overlap H.
- Output storage is supplied by the caller; the runtime imports no dependencies,
  allocates no vectors/matrices and touches no DOM, renderer, process or clock.

H is the local matrix used by V1's attachment path, **not `head.matrixWorld`**.
Ancestor and optional rooted translation composition is the caller's job. The
scoped test applies `M_ancestor * M_plant * T(0, stemLength, 0)` for rooted mode,
or the same chain without T for head-origin mode. It uses actual Three objects
and rotated, nonuniform ancestors, without TRS decomposition/recomposition.

## Actual V1 provenance and limits

All source/oracle reads are pinned to:
`6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`.

- `components/flowers/lantana/LantanaStem.tsx` opts into
  `headExtras: LANTANA_STALKS` through `BotanicalStem`.
- `lantanaGeometry.ts` creates the two early **axillary lantana peduncles** from
  `lantanaLeaf.ts` node indices **6 and 4**, shoot length **1.8**. Their roots
  have Y approximately **-0.288 and -0.576**; their exact tips are
  `[-0.62, 0.01, 0]` and `[0.62, -0.31, 0.14]`.
- Tests use those actual executed source arrays. The subsequently appended
  **short lantana receptacle axes are deliberately not selected**. This is not
  evidence for all four Lantana headExtras or whole rendered stalk geometry.
- The oracle executes the whole, unmodified, hash-pinned
  `lib/three/plantAttachments.ts` and `lib/flowers/wind.ts` using actual
  **Three 0.185.0** vectors/matrices. Geometry modules and their transitive
  `organicTube.ts` import are also unmodified and hash-pinned, not mocked.
- Independent checks use actual V1 `writeStemVertex` and `writeStemNodeMatrix`
  for the two real sockets, and actual `CANNA_STALKS` for the non-bridge control.
  Frozen TSX callers are read/hash-checked for provenance, not React-mounted.
- Transform-plus-correction is intentionally not simplified to directly writing
  the stem point: extreme finite H translation exposes floating cancellation in
  V1. A dedicated regression preserves that operation order. Normal-scale
  authored cases also coincide with the independent stem/root socket oracle.

Runtime mathematics is ported from these LC files; no Three source is copied
into the runtime. Existing source rights/provenance remain unchanged. This
private preview does not assert a new license for the frozen repository/assets.

## Verification

Run from this checkout with the dependency versions in its frozen lockfile:

```sh
node --test packages/physics/tests/legacy-head-stalk-endpoints-preview/endpoints.test.mjs
node node_modules/typescript/bin/tsc6 -p packages/physics/tests/legacy-head-stalk-endpoints-preview/tsconfig.json
node node_modules/eslint/bin/eslint.js packages/physics/src/legacy-head-stalk-endpoints-preview packages/physics/tests/legacy-head-stalk-endpoints-preview
node node_modules/prettier/bin/prettier.cjs --check packages/physics/src/legacy-head-stalk-endpoints-preview packages/physics/tests/legacy-head-stalk-endpoints-preview
git diff --check
```

The frozen `typescript` dependency is the `@typescript/typescript6@6.0.2` alias;
its CLI is `tsc6`, not `tsc`. No root test/build scripts or packages are changed.
The tests typecheck and emit the actual preview as ES2022-target CommonJS, then
execute that emitted artifact in a VM denying imports and host/renderer/clock
globals. Every behavioral case exercises that emitted writer. The additional
scoped tsconfig checks its public types without DOM or ambient package types.

Coverage: 14 tests, including **648 combinations** of two authored Lantana
peduncles, independently varied H, growth, support and motion; separate real
sockets; independent H/stem changes; exact cancellation; all actual Canna
non-bridge stalks; external rooted/head-origin world chains; singular/reflected
H; caller subviews/aliasing; malformed/overflow/span failures; and detached,
shared and spoofed buffer metadata; plus intrinsic-brand rejection of proxy
wrappers before any property trap. Tests first failed because the writer was
missing. The later spoofed-length and unsupported-wrapper cases also failed before
their validation fixes.

**Not run or claimed:** root/broad suite, browser/Playwright/GPU, rendered visual
acceptance, normals, actual head/contact pose production, animated stalk mesh,
bounds, exports, framework integration, benchmark, mobile or whole V2 parity.
No push, PR, publication, merge, issue comment or closure is part of this preview.
