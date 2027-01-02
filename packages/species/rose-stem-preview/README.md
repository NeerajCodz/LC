# Rose stem and foliage preview

Private partial work for GEO-001 (#75), Rose/Borage validation (#78), and
GEO-005 (#79). This preview is not part of LC V2's package registry, the app,
a renderer adapter, or an accepted species export.

```ts
import { createLegacyRoseStemPreview } from "./index";
import { sampleLegacyRoseLeafletBlade } from "./leaflet.mjs";

const { units, stem, rachis, sprigs } = createLegacyRoseStemPreview();
const blade = sampleLegacyRoseLeafletBlade("high");
// Place the shared rachis with each sprig.toStem, and the shared blade
// with each leaflet.toStem (shown here for the first of the 15 mounts).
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

## Frozen leaflet blade

The blade sampler returns one occurrence-neutral prototype per call, in its
own attachment frame: X across the blade, +Y toward the tip, Z for depth.
Its authored profile has length `0.43`, width `0.26`, nominal thickness
`0.005`, and 15 margin teeth. The dimensions and positions are in the same
`legacy-unmeasured` source units as the stem and mounts, not metres or
botanical measurements.

The scope is the mature, quiescent V1 stem stage (`growth=1`, zero wind and
plant motion), one V1 Rose leaflet profile, and fixed blade seed `73`. Only
quality is selectable. The five original grids are:

| Quality | Columns × rows (intervals per skin) | Vertices | Triangles |
| --- | ---: | ---: | ---: |
| `overview` | 6 × 45 | 644 | 1,284 |
| `low` | 16 × 90 | 3,094 | 6,184 |
| `medium` | 23 × 90 | 4,368 | 8,732 |
| `high` | 33 × 90 | 6,188 | 12,372 |
| `ultra` | 44 × 90 | 8,190 | 16,376 |

The caller owns the fresh buffers and can reuse one blade at all 15 real
`leaflet.toStem` mounts. The stem preview supplies the mount matrices; it
does not sample blades or bake copies into stem space. V1 created one blade geometry
per sprig and shared it across its five leaflets; the three V1 geometries
had identical blade data at the same quality.

The sampler stores float32 open positions/normals, absolute folded
positions/normals, linear RGB and UVs, and uint16 indices. The original V1
leaflet runtime uses the **open** morph weight (`[0]` on each blade in the
frozen frame). The folded target is stored data, not an observed folded
leaflet or an animation supplied by this preview.

The source has two skins joined by a shared-rim wall. At all five qualities,
the indexed shell is connected and closed, with two oppositely directed
faces per edge and Euler characteristic 2. The probe measured nonzero
triangle areas and positive signed volume at folded-target weights `0`,
`0.25`, `0.5`, `0.75`, and `1`; this does not certify intersection-free
geometry or every intermediate state. The preserved smooth vertex normals
are not per-face outward: in the open blade, 56–173 corner/face pairs
(depending on quality) had a nonpositive normal dot product. The skins reuse
the same UV coordinates with opposite winding. Wall triangles use those
same rim vertices and have zero UV area; the UV tangent builder rejects the
first wall triangle at every quality. No tangent-ready chart or correction
to the source normals is supplied.

There is no full plant: leaflet materials and motion, thorns, calyx,
head/petals, stem material, other growth stages and dynamic poses, Borage,
serialization/export, and rendering are out of scope. This work makes no
whole-plant, browser, GPU, visual or production parity claim.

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

Before this port, the scratch CPU blade probe matched all seven stored
channels at the five qualities against the pinned V1 JSX/Three blade geometry:
open and folded positions and normals, RGB, UVs, and indices. It also checked
asymmetric blade landmarks at both stored endpoints through all 15 real
mounts, within the same `3e-15` placement tolerance. The probe measured local
buffers and composed placements, not shaded appearance.

From the repository root with the locked dependencies and frozen history
present:

```sh
TSX_DISABLE_CACHE=1 node --import tsx --test packages/species/rose-stem-preview/test/*.test.ts
node_modules/.bin/tsc -p packages/species/rose-stem-preview/tsconfig.runtime.json
node_modules/.bin/tsc -p packages/species/rose-stem-preview/tsconfig.test.json
node_modules/.bin/eslint packages/species/rose-stem-preview
```

For the original mount-only preview, temporary single-change checks rejected
reversed sprig composition, initial JSX poses in place of evaluated poses, a
missing rachis cap, reversed cap winding and a terminal leaflet snapped to the
rachis endpoint. That preview's emitted JavaScript was loaded directly in Node
with all external imports denied; that check did not include the blade sampler.
