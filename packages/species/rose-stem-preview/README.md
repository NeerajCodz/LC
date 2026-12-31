# Rose stem and sprig-support preview

Private partial work for GEO-001 (#75) and Rose/Borage validation (#78). This
module is not part of LC V2's package registry, the app, a renderer adapter,
or an accepted species export.

```ts
import { createLegacyRoseStemPreview } from "./index";

const { units, stem, rachis, sprigs } = createLegacyRoseStemPreview();
// Use one rachis mesh at each sprig.toStem; leaflets are mount matrices only.
const firstLeafInStemSpace = sprigs[0].leaflets[0].toStem;
```

- One mature, quiescent authored Rose stem (`growth=1`, zero wind and plant
  motion), with 319 vertices and 560 triangles. Its two ends remain uncapped;
  the seam's duplicate vertices are preserved. Positions, evaluated normals and
  UVs are float32; triangle indices are uint16, in V1 order.
- One shared closed rachis mesh, with 212 vertices and 420 triangles (including
  both caps), containing float32 positions, vertex normals and **linear** RGB,
  plus uint16 indices. The frozen rachis uses three collinear, evenly spaced
  centers, so this module evaluates its constant frame analytically. It does
  not bring in a generic curve/tube kernel or Three at runtime.
- Three ordered sprig placements and five ordered leaflet mounts per sprig.
  Matrices are column-major float64; `sprig.toStem = nodeToStem * sprigToNode`.
  The rachis and leaflet mounts are **siblings** under the sprig. The rachis
  uses its sprig's `toStem`; each leaflet's `toStem` is
  `sprig.toStem * leaf.localToSprig`. The terminal leaflet sits at
  `[0, .56, .0196]` within the sprig, not at the rachis endpoint
  `[0, .56, .02]`. These indices are internal array order, not stable organ IDs.
- All positions use the original **unknown source units** (`legacy-unmeasured`).
  The unrooted stem frame is used: ground on the stem axis is `[0,-2.15,0]`
  and the nominal head origin is `[0,0,0]`. There is no root/world wrapper,
  head tilt, fitted head weld or conversion to metric units. All arrays are
  mutable and caller-owned; each call returns fresh data.

This module does not provide leaf blade geometry, leaflet materials or
deformation, thorns, calyx, head/petals, stem material, growth/dynamic pose
sampling, botanical measurements, Borage, serialization/export, or rendering.
It makes no whole-plant, browser, GPU, visual or production parity claim.

## Exact-source CPU evidence

The oracle reads frozen Git objects at
`6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, checks each object's source
SHA-256, then transpiles the unmodified source. It does not read the production
preview or use stored fixture assets to compute expectations. Real Three
**0.185.0** supplies the scene graph, geometry and transforms. The test-only
React/JSX lifecycle shim mounts the actual `Stem` and `LeafSprig` components,
applies their props and refs, then invokes the actual active Stem frame once
for the mature no-motion case. It keeps both before-frame and after-frame
matrices, so it can distinguish the initial JSX from evaluated poses. The
inactive Lotus component is a fail-on-use sentinel; no Rose geometry or pose
arithmetic is mocked.

Coverage includes every stem position, normal, UV and index; every rachis
position, normal, RGB channel and index at all three frozen sprigs; node and
sprig-local matrices; and local/composed transforms and asymmetric landmarks for
all 18 placements (3 rachises and 15 leaflet mounts). Indices, stem positions
and UVs compare exactly by numerical value. Allowed absolute tolerances are
`2e-7` for stem normals, `2e-8` for rachis positions and linear RGB, `3e-7`
for rachis normals, and `3e-15` for matrices and landmarks. Rachis tolerances
account for numerical arc mapping and float32 rounding; there is no
cross-engine bit-stability promise.

From the repository root with the locked dependencies and frozen history
present:

```sh
TSX_DISABLE_CACHE=1 node --import tsx --test packages/species/rose-stem-preview/test/parity.test.ts
node_modules/.bin/tsc -p packages/species/rose-stem-preview/tsconfig.runtime.json
node_modules/.bin/tsc -p packages/species/rose-stem-preview/tsconfig.test.json
node_modules/.bin/eslint packages/species/rose-stem-preview
```

Temporary single-change checks also rejected reversed sprig composition,
initial JSX poses in place of evaluated poses, a missing rachis cap, reversed
cap winding and a terminal leaflet snapped to the rachis endpoint. Emitted
JavaScript was loaded directly in Node with all external imports denied.
