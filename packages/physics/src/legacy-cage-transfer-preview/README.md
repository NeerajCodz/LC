# Renderer-neutral legacy cage-transfer preview

Refs #111. **Isolated V2 draft, not the PHY-004 implementation or an acceptance-criteria completion.** Rooted pose/state dependencies #109/#110 and QA-M5 remain prerequisites to production integration. Nothing here registers a workspace, replaces the V1 app, or supplies a solver.

## Implemented slice

Three small functions replace renderer-coupled data manipulation with typed buffers:

- `bindLegacyCage(uv, grid, offset, mapping?)` allocates Float32 node indices, bilinear weights and signed skin offsets. UV pairs and vertex order must match the legacy sealed shell: positive side first, negative side second. A mapped periodic cage wraps U; an unmapped periodic cage preserves the original seam behavior. Side taper intentionally uses **original V**, not mapped V.
- `packLegacyCageState(state, inverses, target)` accepts caller-owned solved position/rest/normal/rest-normal Float64 triples and Uint16 surface slots. It writes two RGBA-shaped Float32 rows: local displacement, then local normal delta. Padding is zeroed. Each supplied inverse is a column-major Float64 4×4 matrix. Translation is ignored for vector differences. Normalization and Float32 write order match the frozen legacy implementation.
- `deformLegacyCagePositions(base, binding, packed, nodeCount, enabled, target)` accepts **already-morphed** Float64 local positions. It adds bilinear displacement plus signed offset times normal delta, preserving the arithmetic of the legacy CPU vertex query. Target is caller-owned Float64, or an exact in-place view of base. Disabled state copies base unchanged.

The runtime has no imports. It does not construct renderer objects, textures, meshes, clocks or solver state, and does not perform matrix inversion. Surface numbers are caller-local array slots, **not botanical graph IDs**. Authored legacy coordinates and thickness carry no new SI/calibration assertion.

### Ownership and bounded input domain

Bindings allocate once. Packing and position evaluation reuse the supplied output and allocate no array/vector scratch internally. Outputs must not overlap their inputs, except exact in-place position evaluation; partial overlap is rejected. All state, inverse and binding validation occurs before caller output writes. Bindings are mutable caller-owned arrays and are checked again when evaluated. Independent callers own independent buffers. This is not a concurrent/shared-memory API.

This preview deliberately bounds accepted input, rather than claiming general numerical robustness:

- At most **2,048 cage nodes/inverses** and **262,144 display vertices**. The node ceiling follows the legacy full-tier solver; the display ceiling is a preview guard, not a measured render budget.
- Finite UV, mapped UV, thickness, state, base position and inverse components with absolute value at most **1,000,000**. Thickness is nonnegative. These are numeric safety limits, not physical units.
- Only proper rigid transforms and **positive uniform scale** with inverse scale from `1e-6` to `1e6`. Normalized orthogonality/equal-scale tolerance is `1e-10`; the affine bottom-right element tolerates `1e-12` round-off from inversion. Singular, reflection, shear, nonuniform scale and perspective inputs are rejected. No arbitrary affine-normal claim.
- Packed buffers have exactly `max(1, nodeCount) * 8` floats, including the legacy eight-float empty minimum. Finite packed values are required; node indices and weights are checked before evaluation. Each vertex has four weights in [0,1] with sum within `1e-6` of one.

## Design and implementation plan

The separately planned physics slice identified three coupled operations in frozen `lib/three/petalDeformation.ts`: binding, state packing and CPU vertex evaluation. A straight relocation of the already-neutral solver would not remove those dependencies; a new rooted-pose solver would require unresolved contracts. The chosen approach extracts only these operations behind buffer inputs, with the original renderer implementation confined to tests.

1. Pin the actual production oracle and its transitive local source dependencies by SHA-256 at `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`; assert Three r185.
2. Write comparison tests first; initial red run: 33 behavior failures and two passing oracle/boundary guards.
3. Implement binding, packing and CPU positions; preserve arithmetic order and caller ownership.
4. Add actual legacy solved-state inputs, input-domain and alias checks. The inverse-count regression failed before its capacity guard was added.
5. Run source and emitted-runtime tests, package-local type/lint checks and three fault injections before independent review.

## Verification

Verified on Node 24.22.3, TypeScript 7.0.2, tsx 4.23.13, Three 0.185.0:

- **40/40** scoped tests against source and **40/40** against emitted JavaScript.
- **204,180 exact `Mesh.getVertexPosition` comparisons per run**, plus exact Float32 binding arrays and packed displacement/normal delta. No numerical tolerance hides differences in those outputs.
- Synthetic open and periodic cages at display grids **8×8 and 24×24**, with identity, rigid and positive uniform-scale inverses.
- Authored first Torenia trumpet at **128-node full / 48-node constrained cages**, each with low and high display resolution. Perturbed-state fixtures and separate actual legacy solver state after twelve wind steps. Every comparison crosses morph influences 0, 0.5, 1 and deformation disabled/enabled. Tests compare all vertices, not only chosen samples.
- Mapped periodic attachment, nonzero multi-surface offset, UV seam/clamping, zero normals, empty state, output reuse, malformed lengths/indices/nonfinite values, unsupported transforms and overlap rejection.
- Three emitted-code faults (missing bilinear weight, missing normal delta, discarded signed skin offset) each rejected by the tests.
- Scoped source/test typecheck and lint pass. Three existing legacy deformation/raycast/Torenia tests pass unchanged.

From the repository root, after installing the pinned dependencies:

```sh
node --import tsx --test packages/physics/tests/legacy-cage-transfer-preview/transfer.test.mts
node node_modules/@typescript/native/bin/tsc --project packages/physics/tests/legacy-cage-transfer-preview/tsconfig.json
node node_modules/eslint/bin/eslint.js packages/physics/src/legacy-cage-transfer-preview/index.ts packages/physics/tests/legacy-cage-transfer-preview/*.{mts,mjs}
OUT=$(mktemp -d)
node node_modules/@typescript/native/bin/tsc --ignoreConfig --strict --declaration --target es2022 --module nodenext --moduleResolution nodenext --lib es2022 --types node --skipLibCheck --outDir "$OUT" packages/physics/src/legacy-cage-transfer-preview/index.ts
LC_CAGE_RUNTIME="file://$OUT/index.js" node --import tsx --test packages/physics/tests/legacy-cage-transfer-preview/transfer.test.mts
node packages/physics/tests/legacy-cage-transfer-preview/mutation-check.mjs "$OUT/index.js"
```

The test-only oracle imports existing V1 modules and verifies all ten pinned local sources before parity can be considered a pass. It is not a second handwritten reference implementation. A future change to those sources must update or isolate the oracle deliberately, not silently reinterpret the frozen evidence.

## Explicitly unproven

This is partial transfer work toward R4. It does not implement CPU contacts or the rooted V2 pose/clock contracts, calibrate mechanics, allocate stable botanical IDs, or satisfy PHY-004 AC1–AC6 as a whole. Packed CPU normal delta is **not final shader-normal parity**. No renderer integration, GPU/Playwright/browser image, shadows, ray-intersection/bounds adapter lifecycle, full-plant motion, phone performance, timing/allocation benchmark, alternate solver adoption, public SDK packaging or production cutover was tested here. The full root suite was intentionally not run in this isolated parallel lane; the exact commands above define the evidence boundary. Issue #111 remains open.
