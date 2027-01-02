# Borage corolla: isolated renderer-free V2 preview

Refs #76. **Draft extraction, not the completed neutral Borage evaluator.**
The foundation tickets (#148, #53, #56) are closed. Nothing here is
wired into the application or a package export; this is not a published SDK,
whole-plant migration, specimen signoff, or a reason to change issue acceptance.

## Executable scope

`evaluateBorageCorollaPreview(quality, bloom)` returns six local sealed shells:
the short fused tube and five star lobes from the **first mature flower** in
[frozen Borage source](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/components/flowers/borage/borageGeometry.ts).
The legacy cluster ordinal is 1; original surface ordinals are
`0, 1, 4, 7, 10, 13`. These ordinals are provenance, **not stable graph IDs**.

Inputs are exactly `overview | low | medium | high | ultra` and a finite numeric
bloom in `[0, 1]`. Other inputs throw `RangeError` without coercion or clamping.
Each call returns fresh caller-owned buffers, with no cache or external imports.
It rebuilds both endpoints and is **not designed as a per-frame API**.

Every surface includes:

- `Uint16Array index`: frozen indexed triangle order and winding;
- `Float32Array position`, `normal`: open endpoint;
- `Float32Array closedPosition`, `closedNormal`: folded endpoint;
- `Float32Array uv`, `color`, `tissueSide`: authored shell attributes;
- `Float32Array evaluatedPosition`, `evaluatedNormal`: the unposed ambient CPU
  morph at the requested bloom, with interpolated normals normalized;
- source ordinal, authored name/role, periodicity, grid dimensions, thickness,
  and the actual Float32 bloom-start threshold.

Coordinates and thickness remain **legacy authored units, unresolved**.
No millimetre/metre conversion or botanical measurement is implied. Space is
local to that flower, before its rotation, scale, or position in the plant.

| Quality  | Tube grid | Lobe grid | Vertices: tube / each lobe |
| -------- | --------- | --------- | -------------------------- |
| overview | 5 × 1     | 2 × 2     | 20 / 18                    |
| low      | 12 × 16   | 12 × 16   | 408 / 442                  |
| medium   | 20 × 24   | 20 × 24   | 1000 / 1050                |
| high     | 32 × 32   | 32 × 32   | 2112 / 2178                |
| ultra    | 48 × 44   | 48 × 44   | 4320 / 4410                |

The tube wraps angular samples without duplicating `u=1`, joining the two skins
at both axial rims. Lobes join both skins around their nonperiodic perimeter.
Finite-difference skin offsets and indexed area-weighted normals preserve the
frozen Float32 storage order. Colours are the shell's original white vertex
attribute, **not Borage's material/shader pigment**.

## Intermediate bloom is not analytic stage resampling

The frozen production ambient path constructs closed/open shells and blends their
stored attributes. Its per-surface start is stored as Float32:

```text
start = Float32(originalSurfaceOrdinal * 0.31 * 0.004)  // this flower has delay 0
progress = clamp((bloom - start) / (1 - start), 0, 1)
open = progress² * (3 - 2 * progress)
point = openEndpoint + (closedEndpoint - openEndpoint) * (1 - open)
```

The preview follows that path, including the six **original** ordinals, rather
than calling the nonlinear Borage sampler at an intermediate analytic stage.
The real `createSurfaceBatch` / `surfaceBatchVertex` / `surfaceBatchNormal` CPU
path is the independent test oracle, with no pose texture, pressure, or hinge.
This establishes sampled local CPU morph equivalence, **not shader/GPU equality**
and not the separately caged/detailed-physics rendering path.

## Static head-local placement

`evaluateBorageCymePreview(quality, bloom)` places those six surfaces once,
under source cluster 1. `firstCorolla.surfaces` contains evaluated Float32
positions and unit normals in **Borage head space**, not world space. The local
preview above remains available separately, including its folded/open endpoints.

The seven frames are the cyme origin (0), four mature and two young placements.
`basis` holds the three scaled XYZ rotation columns; add `position` after
multiplying. Rotation is in radians. Nod and delay are metadata, not simulated
motion. The axis, six pedicels, and three bracts are ordered **control points
and radii**, not meshes. Roots sample the authored curve at `axisT`, not its
nine-point polyline. All stalks belong to cluster 0; each pedicel ends at its
`tipClusterId` origin. Bracts retain independently owned roots and flattening.
IDs like `borage-preview/cluster/1` retain frozen source slots within this
preview, not a public graph identity. Buffers and points belong to the caller.

## Deliberately absent

Surfaces for the other five placements, bract and stalk meshes, world transforms,
faucal scales, calyx, reproductive organs, stem, leaves, hairs;
welds, contact/cage metadata and simulation; pressure states; materials,
optics, textures and GPU work; measured scale; exporting and engine adapters.
The full issue's AC1–AC3 remain unmet. No species-wide parity is claimed.

## Source and verification

The runtime consists of `index.mts`, `cyme.mts`, `samples.mts`, and `shell.mts`.
The local `tsconfig.json` emits `.mjs` and declarations without DOM/Node or
renderer types. No root configuration, dependencies, lockfile, or package
manifests are changed.

See [verification and commands](../../../tests/borage-corolla-preview/README.md).
