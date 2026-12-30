# CORE-001 AC4: remaining legacy field accounting

This **evidence-local proposal** extends the [reviewed surface accounting](../surface-field-evidence.md) without changing its 23 surface, 3 cohesion or 2 attachment rows. It does not implement a generic portable specimen, sampler, shader or plant evaluator. No application or package source is modified.

QA-M0 (#147) and DEC-001 (#56) are completed and permit bounded M1 preparation. This artifact alone does not complete AC4/#51, adopt the contract, prove rendered parity or clear rights/publication. Evaluation semantics and actual two-backend ingestion are separate evidence slices.

## Exact inventory

The machine-readable [field matrix](field-matrix.ts) uses literal `Record<keyof ActualSourceType, FieldDisposition>` maps with **type-only imports from the pinned real source**, not copied interfaces or declarations. The tests compile those imports, execute the emitted metadata with all runtime imports denied, and inspect the actual source declarations for exact key equality.

| Source group                                     |  Fields |
| ------------------------------------------------ | ------: |
| `FlowerProps`                                    |      24 |
| `PetalProfile`                                   |      19 |
| `PetalLayer`                                     |       9 |
| `FlowerStructure`                                |      24 |
| `SpecimenOrgan`                                  |      14 |
| `SpecimenCluster`                                |       4 |
| `SpecimenModel`                                  |       5 |
| `SpecimenInstancePose`                           |       6 |
| `SpecimenInstanceGroup`                          |       5 |
| **Top-level total**                              | **110** |
| Nested `portraitBounds` / blossom pose           |   2 + 3 |
| Additional actual `PetalPalette` material inputs |       7 |
| Additional mutable `PlantMotion` state           |       6 |

Each field records a proposed owner, explicit disposition, source-unit classification, preservation requirement and pinned consumer/declaration reference. This is accounting, not a new canonical schema. A `preserve-value` row retains the authored meaning; it does not assert that the future neutral field or runtime is already implemented. Surface executable samplers and object-reference bindings remain as explicitly unsupported in the unchanged surface map.

The separate [motion-state matrix](plant-motion-matrix.ts) adds all six actual
`PlantMotion` keys from the existing frozen wind source, using the same disposition
type without changing the 110+5+7 reviewed product/material rows. `x`, `z` and
`drop` are unresolved source-local lengths; `contact` and `air` are authored
response/load scalars, not SI pressure or wind speed; `contactAngle` is radians.
All six are mutable per-instance state, never shared immutable definition data.
Scheduling remains host-owned. On unpaused frames, `air` is computed even under
reduced motion while coupling is suppressed, so it may remain nonzero.

The motion tests check real source types and pinned AST assignments/consumers,
including initialization, spring/contact correction, drop derivation and the
reduced-motion branch boundary. They do not execute React callbacks, step a new
solver or claim runtime replay evidence.

## Distinctions protected by this slice

- **Units:** uncalibrated positions, lengths and thickness remain source-local. `PetalProfile.twist` is additive displacement, not an angle; `lobes` is a margin modulation amplitude, not a botanical lobe count. `curl` has branch-dependent coefficient use. Layer/instance delay and phase are not elapsed seconds. Section roll and Euler rotations retain their actual angular meanings.
- **Anatomy and LOD:** keep folded/open carrier points, effective folded radius, proportionally scaled distal radius, tip pigment, flattening and tangent roll. Preserve explicit bloom membership even when false, source-order fine-organ selection, overview cross-section overrides and original carrier axial detail.
- **Static versus folded:** a missing folded target inside a mixed morph partition gets identity position and normal targets. An included batch with no folded geometry anywhere in its partition uses the distinct legacy half-scale-position/original-normal fallback. Static tissue retains identity targets. These are different cases.
- **Mesh data:** shell geometry has UVs; ordinary tube geometry does not. Closed and optional pressure targets carry paired positions/normals in source order. Ambient batches move those targets into named attributes and clear morph arrays. `tissueSide`, `lcBloomStart`, `lcClusterIndex`, `lcClosed*` and optional `lcPressed*` have separate meanings.
- **Bounds and placement:** batch vertex buffers remain cluster-local while bounding boxes account for cluster transforms and the source padding. Head-relative bounds, fixed planting origin, blossom insertion and camera-only hints are not interchangeable. Bounds are not a calibrated SI envelope.
- **Instances:** immutable prototypes may share draw resources; that does not share simulation state or change per-pose identity. The frozen instanced surface path does not universally consume the general surface path's pressure, attachment, minimum sampling or outer-side controls. The inventory records that limitation instead of inventing parity.
- **Material boundary:** the actual seven `createPetalMaterial` and four `createSpecimenMaterial` parameter names are checked against frozen source ASTs. Palette inputs stay distinct from renderer material objects, shader composition/cache keys, uniforms, textures and shadow passes. Callback bodies remain unsupported executable bindings. No shader or texture is evaluated by this slice.

## Verification boundary

[Source lock](source-lock.json) pins frozen revision `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, Git blobs and SHA-256 for 21 source files. Twelve complete unchanged CPU modules are executed in memory. The rest are read-only declaration/consumer references. Matching working-tree bytes are checked before actual type imports, so edited or stale source cannot silently satisfy this evidence. The frozen Git object must already be present in the checkout; tests disable replacement objects, lazy fetch and credential prompts rather than obtaining missing sources during a run.

The [test-only oracle](frozen-oracle.mjs) permits only that explicit source closure, real Three r185 and its real geometry-merging utility. It pins Node, actual TypeScript 6.0.3, the compiler facade/implementation bytes, Three CJS/module/core entries and utility bytes. There are no copied geometry formulas, renderer mocks, serialized callbacks or species definitions in the candidate. These dependencies belong to tests, not the neutral core runtime.

The CPU fixtures are synthetic planes, tubes and a radial profile. They inspect finite positions, normal/target pairing, actual geometry attribute inventories, source-order LOD, folding and batching metadata. They do not step a solver, create a browser/WebGL context, compile a shader or assess morphology, visual quality or performance.

Negative controls reject every omitted field, extra keys, unspecified classifications, false callback/unit claims, mutable prototype sharing, false LOD/bounds/material declarations and changed source pins. Every map also gets compiler-level missing/extra-key controls against the actual imported type. Positive fixtures are checked first.

```sh
node --test tests/evidence/tickets/CORE-001/remaining-field-accounting/*.test.mjs
node --test tests/evidence/tickets/CORE-001/surface-fields.test.mjs tests/evidence/tickets/CORE-001/surface-cpu.test.mjs
node_modules/.bin/tsc --noEmit --incremental false
node_modules/.bin/tsc6 --noEmit --incremental false
node_modules/.bin/eslint tests/evidence/tickets/CORE-001/remaining-field-accounting --no-cache
node scripts/check-documentation.mjs
```

Actual command outcomes belong in the separate review receipt. Listed commands are reproduction instructions, not claims of a hosted CI pass. The ordinary root test launcher and any fallback must be reported separately.

## Still outside this artifact

Contract adoption and end-to-end AC4 acceptance require the independently reviewed evaluation/units contract and real adapter ingestion evidence at the integrated head. Portable sampler/reference/material implementations, measured calibration, complete runtime/solver behavior, browser/GPU/shadow/texture parity, species/source rights and release approval remain distinct work. Source locators and null calibration reference/uncertainty document provenance gaps; they do not fill them or convert authored choices into measurements.
