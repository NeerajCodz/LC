# Rose legacy shell preview

**Experimental draft for GEO-001 (#75) with a partial GEO-004 (#78) support-body extension. Not a complete Rose evaluator or accepted V2 migration.**

`createLegacyRoseShellPreview(sourceLayerIndex, seed, quality?)` generates reusable,
renderer-neutral typed buffers for **one local shell profile** from frozen LC
`6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`. Runtime has no imports, Three objects,
React, DOM, material objects or ambient Node dependency.

```ts
import { createLegacyRoseShellPreview } from "./index";

const shell = createLegacyRoseShellPreview(0, 1607, "high");
// shell.positions/normals/colors: xyz/rgb Float32Array triples
// shell.uvs: Float32Array pairs; shell.indices: Uint16Array triangles
// shell.closedPositions/closedNormals: absolute folded endpoint buffers
```

The arrays are fresh, caller-owned and mutable. Their order and topology are shared
between open and closed endpoints. This preview does not interpolate a pose or
provide a renderer adapter. The index type is bounded by these inputs: the largest
shell has 10,146 vertices, safely below the Uint16 index ceiling.

## Bounded inputs

- `sourceLayerIndex`: integer 0 through 5, the exact source-array order in frozen
  `components/flowers/rose/roseStructure.ts`. It is a source locator, **not an organ ID**.
- `seed`: explicit uint32 integer, 0 through 4,294,967,295. Other numbers are
  rejected rather than adopting the legacy function's implicit bitwise coercion.
- `quality`: `overview`, `low`, `medium`, `high` (default), or `ultra`.
- Out-of-contract values throw `RangeError` before generating buffers. Arbitrary
  petal profiles and other species are deliberately not exposed.

| Source layer | Profile length × width | Authored placement count (not generated here) |
| ------------ | ---------------------- | --------------------------------------------- |
| 0            | 1.02 × 1.12            | 7                                             |
| 1            | 0.97 × 1.07            | 8                                             |
| 2            | 0.82 × 0.86            | 7                                             |
| 3            | 0.66 × 0.59            | 8                                             |
| 4            | 0.49 × 0.43            | 7                                             |
| 5            | 0.35 × 0.28            | 5                                             |

These are **six shell definitions**, shared by **42 authored petal placements** in
the legacy app. This API generates neither the placement transforms nor a plant.
All values retain **unknown legacy units**, explicitly labeled `legacy-unmeasured`.
No metres, botanical calibration, stable identities or accepted core schema are inferred.

## Bounded support bodies (partial #78)

`createLegacyRoseSupportShellPreview(supportKind, quality?)` generates exactly two
additional reusable bodies. `supportKind` is only `"sepal"` or `"leaf-blade"`;
quality uses the same five tiers and defaults to `"high"`. The original authored
seed is fixed internally: **32 for sepal**, **73 for leaf-blade**. No profile or seed
override is exposed. Invalid kinds and qualities throw `RangeError`.

```ts
import { createLegacyRoseSupportShellPreview } from "./index";

const sepal = createLegacyRoseSupportShellPreview("sepal", "high");
const leaf = createLegacyRoseSupportShellPreview("leaf-blade", "overview");
// Same seven typed arrays plus supportKind/sourceSeed, not sourceLayerIndex.
```

These profiles are resolved from the frozen `Calyx.tsx` and `LeafSprig.tsx` calls,
`FOLIAGE.rose` and `PETAL` defaults. They are **pointed**, not rounded whorl petals
resized to fit. Sepal inherits ripple `0.015` and twist `0.025`; leaf overrides
ripple to `0.006`, keeps twist `0.025`, and has 15 margin teeth of depth `0.09`.
The leaf teeth force **45 rows in overview, 90 in every other tier**. Both retain
the legacy default folded wrap of `1.13`.

One sepal body is reused by five authored sepal placements; one leaf body is reused
by fifteen authored leaf placements across three sprigs. **This wrapper emits two
local bodies, not twenty placed meshes.** Their transforms and instance identities
remain separate work. The original support callers use the open bodies with morph
weights zero. Absolute folded targets are retained to match the original buffers,
not to claim that sepals or leaves close during the bloom animation.

The support wrapper shares only the private same-module numerical implementation
with the existing six-layer wrapper. That wrapper's signature, accepted inputs,
defaults and buffers are unchanged. Neither wrapper imports Three or an adapter.

## Numerical contract and real oracle

The kernel preserves legacy sampling order, the two Mulberry32 draws (phase then
asymmetry), triangle winding, float32 position/normal accumulation boundaries,
normal-directed thickness, UV/color values and absolute folded endpoints.
Tests execute the actual hash-pinned frozen `createPetalGeometry` with **Three
0.185.0**. They do not compare the preview against its own implementation.

The tested comparison tolerance is **zero**: ordered float32 and uint16 bytes must
match for positions, normals, UVs, colors, indices, closed positions and closed
normals. Tests cover all six profiles × all five qualities × three seeds (`0`,
`1607`, `4294967295`) = **90 cases**, plus **10 support cases** (two fixed-seed
bodies × five qualities). The support oracle evaluates the hash-checked original
call expressions with the original frozen geometry and Three, without importing
the new profiles. This is CPU buffer agreement in the tested JS runtime, not an exhaustive all-seed proof or a cross-engine transcendental-math
bit-stability guarantee. No screenshot, silhouette, animation, plant or biological
quality conclusion follows from it.

See [isolated verification](../../../tests/rose-shell-preview/README.md).

## Gates deliberately left open

GEO-001 graph/IDs, seeded per-instance placement, intermediate bloom poses,
full-plant/normal/silhouette comparison and compatibility adapter remain separate
work. QA-M1 #148, workspace decision #56 and core-contract gates remain applicable.
This draft supplies a narrow reusable implementation for later integration; it
changes no root configuration, package manifest, application import or production
behavior and claims none of #75's full acceptance criteria. The support extension
is only partial #78 body geometry: no rachis/stem/collar integration, complete
leaf/vein material, shader, pubescence, visual or physics parity is claimed, and
neither #75 nor #78 is closed by this slice.
