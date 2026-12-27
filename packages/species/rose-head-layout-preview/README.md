# Rose authored head-layout preview

**Private branch-local partial GEO-001 (#75). Not accepted V2 migration, not the
Three adapter (#77), and not completion of Rose/Borage QA (#78).**

Built on exact #604 head `160cad2096777bc6b31041a3693b259814c11b2e`. The runtime
reuses its renderer-neutral shell kernel; it does not change it. This directory
has no package manifest, app import, root/workspace configuration or production
integration. Importing this preview requires the sibling kernel from that base.

## API and bounded scope

```ts
import { createLegacyRoseHeadLayoutPreview } from "./index";

const head = createLegacyRoseHeadLayoutPreview(); // FNV("rose"), high quality
const half = head.sample(0.5); // 42 ordered head-local TRS/matrix/weight records
const placement = head.placements[0]; // head/outer-low/h12
const whorl = head.organGraph.layers.find(
  (layer) => layer.organId === placement.parentOrganId,
);
const shell = head.shells[placement.shellIndex]; // one of SIX reusable shells
const fullBloomRest = placement.rest;
```

- Base seed: uint32 integer, default `272766982` (frozen FNV-1a of `rose`). Each
  whorl seed is `(baseSeed + 127 * sourceLayerIndex) >>> 0`.
- Quality: `overview`, `low`, `medium`, `high` (default), `ultra`.
- Bloom: finite number in `[0,1]`; invalid inputs throw `RangeError`, not silent
  legacy coercion. This is a no-motion authored bloom sample, not an animation.
- Six source whorls contain `[7, 8, 7, 8, 7, 5]` placements, **42 total**. Order is
  source-layer first, then source-petal index. `sourceLayerIndex`,
  `sourcePetalIndex` and `shellIndex` are locators, not identities.
- `organGraph` is an immutable, plain-data preview subset, version `1`. The
  `head` root owns six named `whorl` records in source order. Each whorl's
  ordered `petalIds` resolve to `placements[].organId`; each `petal` placement
  names its whorl as `parentOrganId`. Its `rest` and the corresponding ordered
  `sample(bloom)` entry supply head-local placement. The `petal-surface`
  material role identifies the source whorl's petal material use, not a
  material definition or canonical material ID.
- Whorl names describe three outer-to-inner pairs by radius and low/high
  position within each pair. The authored `hNN` slot labels mark the frozen
  unjittered azimuth's nearest clock hour (`+Z` is twelve, `+X` is three).
  Labels are fixed correspondences, not recalculated from source indices,
  angle, seed or tessellation. These IDs belong only to this no-motion preview;
  they are not taxonomy, assessed anatomy, or reviewed production IDs.
- Whorl records expose count, radius, height, angle, delay, offset and effective
  variation (including the legacy default). Profile data is not duplicated
  from the shell kernel: the graph's `sourceRevision`, `sourcePath` and each
  `sourceLayerIndex` locate the original `layers[sourceLayerIndex].profile`.
- `shells` contains six distinct reusable buffer sets, keyed by source index,
  derived whorl seed and quality. Petal records reference them by `shellIndex`;
  no 42 duplicated geometries or renderer meshes are generated.
- `translation`, `rotation` (quaternion x/y/z/w) and `scale` describe **head-local**
  authored TRS. `matrix` is column-major `T*R*S` in a fresh `Float64Array`.
  Rotation order is `Ry(theta) * Rx(tilt) * Rz(twist)`, not XYZ Euler angles.
- `rest` means the authored no-motion **full-bloom** pose. It is not a zero-morph
  bind pose: the folded-target weight remains `1-open+open*tilt*0.12`, including
  negative values at bloom 1. Do not clamp it. The shell's closed endpoints are
  absolute buffers, not deltas.
- `color` is the linear RGB per-instance shade multiplier, not a material or the
  flower's pigment color. Base shell vertex colors remain in the shell buffers.
- All coordinates retain **unknown source units**, labeled `legacy-unmeasured`.
  No metre/centimetre conversion, botanical calibration or measured realism is
  inferred.
- Arrays are caller-owned and mutable despite readonly record fields. Each sample
  is fresh; changing returned rest matrices, sampled arrays or shell buffers does
  not alter later pose sampling. Creating another layout produces fresh shells.

The two random streams restart independently from each whorl seed. The #604 shell
kernel consumes phase/asymmetry (two draws); placement consumes theta, length,
width, tilt, twist, shade, phase (seven draws per petal). Advancing the placement
stream by the geometry draws is incorrect.

### Explicit omissions

Root/world position, rooted stem offset, global scale/rotation, authored head tilt
(`0.65` in the frozen Rose), growth, stem, foliage, calyx, other organs, materials,
wind, contact, interaction, pulses and temporal bloom damping are outside this
preview. Borage is untouched. A downstream adapter must deliberately compose any
plant/head transforms and implement its own renderer ownership/disposal contract.
There is no claimed unit, dynamic, GPU, browser, visual, silhouette, normal-under-
placement or whole-plant parity, cross-engine bit stability, production readiness,
performance guarantee or acceptance of #75/#77/#78. The private QA-M1 signoff
(#148) allows bounded internal neutral bridge work, not production IDs, a full
organ/IR schema, calibrated units, canonical material bindings or release.

## Independent exact-source oracle

The test oracle reads **Git objects**, not working-tree copies or copied fixture
assets, at `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`. A missing revision is a test
blocker: retain/fetch that history before testing; do not fall back to current
source. SHA-256 is checked before TypeScript transpilation. Executed source bytes
are never rewritten. The pinned real Three package must be **0.185.0**.

| Frozen file                                | SHA-256                                                            |
| ------------------------------------------ | ------------------------------------------------------------------ |
| `components/flowers/FlowerPlant.tsx`       | `4ad32b088aaf18b7302281d7bf41bfd6e545b3527e8822e42ab74b168459b83f` |
| `components/flowers/PetalWhorl.tsx`        | `f13a3891d320d1ddd0d737ce07460dfad248a152394c20d14c229c6bf1492626` |
| `components/flowers/rose/roseStructure.ts` | `b0bebc188406f563933379420922d70a239135805c186786751221a273164e02` |
| `lib/three/geometry.ts`                    | `7a2f746e46b76fc9e53fcb8d8d89b965255452370018cfa611dd48b0ecb191e6` |
| `lib/three/noise.ts`                       | `d5ace314791867e7f82b1cf489d1fad7708a0f7cf8bae09594cdc7d831e92b14` |
| `lib/three/easing.ts`                      | `7c3b6a185c560c526727d8edd8c92f5793fd4c91bf4bca736b55bd9a783028a8` |
| `lib/flowers/wind.ts`                      | `9bdb7211c382ca629a1c035777ee4058c1b4f68403b5b182254c93e7a285fcb1` |

The oracle invokes the real `FlowerPlant` component to obtain its real ordered
`PetalWhorl` props. It then invokes all six real whorl components, their layout
callbacks and the actual plant/whorl frame callbacks. React hooks/JSX are inert
CPU lifecycle plumbing; bloom and interaction hooks supply static no-motion refs.
Only irrelevant GPU material creation is replaced with a real `MeshBasicMaterial`.
Omitted organ components are nonexecuted sentinels. Real `Group`, `Object3D`,
`Color`, `Mesh`, `InstancedMesh`, geometry, easing, noise and wind code remain.
No expected geometry, transform, weight or color equation comes from the preview.

At default seed this tests the actual FlowerPlant FNV and seed mapping. Since
FlowerPlant has no base-seed override, explicit seed tests substitute the captured
**input** to each real whorl using unwrapped `baseSeed + index*127`. Frozen
Mulberry's own uint32 coercion independently checks the preview's wrapped seed
contract. This is not an alternate-seed FlowerPlant API claim.

Comparison reads head-local `instanceMatrix`, instance colors and `getMorphAt`
from real Three objects. Preview binary64 matrices/weights are rounded to the
same float32 storage boundary and must match **exactly**. All seven shell arrays
must match exactly. Exposed TRS must independently compose to the returned matrix
within `2e-15` using real Three. Passing this does not establish arbitrary-seed or
cross-JavaScript-runtime transcendental equivalence.

## Scoped verification

Run from the repository root with its locked dependencies and frozen Git object:

```sh
node --import tsx --test packages/species/rose-head-layout-preview/test/*.test.ts
node --import tsx packages/species/rose-head-layout-preview/test/verify-emitted.mjs
node node_modules/@typescript/native/bin/tsc --project packages/species/rose-head-layout-preview/tsconfig.test.json
node node_modules/eslint/bin/eslint.js packages/species/rose-head-layout-preview
node node_modules/prettier/bin/prettier.cjs --check packages/species/rose-head-layout-preview
# Narrow dependency regression, not the repository-wide suite:
node --import tsx --test packages/geometry/tests/rose-shell-preview/shell.test.ts
```

Historical evidence for the layout before the organ graph (2026-12-10):

- TDD red: the initial builder-availability test failed; all 27 expanded runtime
  contracts then failed against the absent builder before its implementation.
- Green: **32/32** scoped tests, including actual-source oracle smoke and four
  behavioral mutation controls. The comparator rejects clamped signed weights,
  shifted/shared random draws, reversed rotation order and wrong whorl seed stride.
- Source tests cover 42 matrices/weights/colors at bloom `0/.15/.5/1`, default,
  `0`, `1607`, `4294967295` seeds; six shell bindings at all five qualities;
  rest, input validation, fresh outputs and noncommuting rotation controls.
- Standalone emitted runtime: **80 cases** (five qualities × four seeds × four
  blooms), every case compares 42 matrices/weights/colors and six shells' seven
  arrays. The runtime is compiled with `lib:["ES2022"]`, `types:[]` and runs in a
  VM without Node, DOM, React or Three. The only permitted import is the emitted
  renderer-neutral #604 kernel. A consumer of emitted declarations also passes,
  including negative type checks.
- Scoped TypeScript, ESLint and formatting checks pass. Narrow #604 dependency
  regression: **95/95** tests pass.
- Broad root suite, browser, GPU and Playwright were deliberately not run under
  the requested bounded scope. No production build or app integration was made.
