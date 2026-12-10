# Rose shell to Three: isolated source preview

This covers part of [#77 (GEO-003)](https://github.com/NeerajCodz/LC/issues/77):
convert one trusted, local Rose petal shell into a Three mesh without consulting
the legacy renderer. It is not acceptance for #77, a standalone specimen
([#178](https://github.com/NeerajCodz/LC/issues/178)), a rendering proof
([#179](https://github.com/NeerajCodz/LC/issues/179)), or a resource/context
recovery implementation ([#181](https://github.com/NeerajCodz/LC/issues/181)).

The input is [#604](https://github.com/NeerajCodz/LC/pull/604) at
`160cad2096777bc6b31041a3693b259814c11b2e`, still a draft at verification. This
preview imports its type only. The host passes the result of
`createLegacyRoseShellPreview(layer, seed, quality)` and a Three material to
`createRoseShellMeshPreview`. No app-facing import, package/export change or
build configuration outside this directory is required. The test oracle uses
unmodified, SHA-verified files from frozen V1 revision
`6c3604f3b660f96d1cb708fa9261b44c0e8a78d5` through #604's test helper; it is never
imported by the bridge. Three is pinned to `0.185.0` in the base lockfile and
asserted by the oracle loader.

## Contract

- The bridge takes a trusted generated buffer set, not arbitrary imported mesh
  data. It copies positions and normals (XYZ), UVs (XY), colors (RGB), Uint16
  triangle indices, and absolute folded position/normal targets with the same
  topology. It does not normalize, calibrate, change axes, or reinterpret unknown
  legacy units. The bridge does not validate generic topology, handedness or UVs.
- The host supplies and owns the material, mesh placement, attachment and
  timing. `setFoldWeight(weight)` accepts finite values in `[0, 1]`: 0 is open
  (default), 1 folded. For this one linear absolute position morph, the endpoint
  union box and enclosing sphere cover all intermediate poses. Three's plain
  `Mesh` applies the active weight when CPU picking. This is not an
  `InstancedMesh` picking contract. Stored endpoint normals are exact; shaded
  appearance, interpolated-normal rendering, and shadow parity are not assessed.
- Each handle owns its geometry and fold state. The host may attach and
  transform the borrowed mesh, but must not replace, mutate, share or dispose
  its managed geometry or morph state. `dispose()` removes it from its current
  parent and disposes the owned geometry once. It never disposes the material
  or its maps. Further handle access and updates throw. Drop borrowed mesh
  references afterwards; a raw Three object cannot be revoked from callers.

## Run from the repository root

With the pinned workspace dependencies installed:

```sh
node --import tsx --test packages/three/previews/rose-shell/rose-shell.test.ts
node node_modules/@typescript/native/bin/tsc -p packages/three/previews/rose-shell/tsconfig.json
node node_modules/@typescript/native/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js packages/three/previews/rose-shell
```

The focused Node fixture compares all seven ordered arrays exactly against the
frozen legacy oracle for two real inputs and tests independent buffers and fold
state, finite weights, and borrowed-material cleanup. Ray probes on layer 0 /
seed 1607 / overview check misses and first-hit face, point and distance at
weights 0, 0.5 and 1. Legacy-oracle and adapter hits agree exactly; the oracle
distances also match the independently recorded constants within `1e-7` legacy
units. Replacing the box with an open-only box suppresses a folded hit. A
different authored profile (layer 5, same seed and quality) has folded vertices
outside its open-only sphere. CPU coverage uses a plain Three scene and no DOM
or renderer; the scoped compiler also checks with no DOM or Node declarations.

No browser, Playwright, GPU, shading, visual, full-plant, built package,
production integration or V2-acceptance verification. The root test glob does
not include this source-only preview.
