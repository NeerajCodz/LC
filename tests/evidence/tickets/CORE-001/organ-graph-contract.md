# CORE-001 • review draft, not a public API

This is the renderer-neutral contract review candidate for #51, not a public SDK or complete evaluator. The evidence definition/input version is `lc-evaluation-1`; the private graph parser retains its own `core-preview-1` schema. The original fixtures describe a synthetic axis and two petals. [QA-M0 #147](https://github.com/NeerajCodz/LC/issues/147), [DEC-001 #56](https://github.com/NeerajCodz/LC/issues/56) and the private [CORE-003 workspace #53](https://github.com/NeerajCodz/LC/pull/577) provide the scoped prerequisites. Joint acceptance requires independent review of the exact integrated evidence; no real organism, calibration, rights, renderer appearance or publication is certified.

Each authored node has a persistent opaque ID within its definition. A placement keys mutable pose by (instance ID, organ ID); role, name, array index, mesh index and catalog slug are not identifiers. Parentage describes containment; attachment separately identifies the carrier, insertion coordinates and local orientation. Lineage is an authored source key, not a taxonomy claim. Preserve IDs across quality, retessellation, grouping, material substitution and changes in insertion order. Resolve corrections and constraints by ID. Reject cycles, unresolved carriers and duplicate keys before evaluation.

Canonical frame: right-handed, +Y up, +Z front, +X right. Canonical translations use metres for explicitly synthetic or independently calibrated inputs; unknown legacy scale stays source-local. Local quaternions use XYZW, angles radians, time seconds. Apply local rotation then translation into parent space. A legacy head anchor is not the rooted planting origin. Do not derive SI forces from visual-scale stiffness. Preserve local organ frames rather than flattening small structures into world coordinates.

| Frozen field | Proposed owner | Preserve at boundary |
|---|---|---|
| FlowerType, FlowerProps | catalog / host | slug is lookup only; exclude onClick/onHover, React, quality scheduling and global time |
| PetalLayer, PetalProfile, FlowerStructure | species and geometry | count, variation, delay, folds, edge and shape coefficients; headCenter, headRadius, portraitBounds stay head-relative where authored; previewScale and cameraElevation are host hints |
| SpecimenSurface | geometry | sample(u,v,open) over normalized UV; preserve periodic seam, thickness, outerSide; use versioned neutral sampler descriptors, not callbacks or Three objects |
| pressureSample, cageAttachment, closedCohesion | physics | retain pressure vs rest shape, same-cluster carrier UV, compliance/shapeCompliance, midrib pin and contact policy; no assumed force units |
| minimumColumns/Rows, overviewColumns/Rows | geometry/LOD | preserve authored lower bounds; quality is not identity |
| SpecimenOrgan | geometry/materials | preserve points vs foldedPoints, foldedRadius, endRadius, tangent sectionRoll, tipColor/tissue slots; a material slot is not an organ |
| SpecimenCluster, SpecimenInstanceGroup | placement / instances | retain local rotation, nod, folded position, delay/phase; share only immutable prototype data |
| BufferGeometry, Matrix4, scene callbacks | renderer/host | adapters consume neutral value arrays; forbid browser, Three, React and host clocks in core |

The evaluation contract receives explicit definition version, seed, instance, elapsed and step seconds, stage, bloom, growth, per-organ poses and constraints. The host owns time stepping. Reset clears mutable state and rewinds RNG for that instance only. Preserve existing generator traversal, tie order and time interpretation in compatibility mode; do not reinterpret authored phase or delay as seconds without a unit declaration. New deterministic canonical enumeration uses ordinal stable organ ID, not localized name sorting. Use separately versioned seed modes; never silently prefix or change a legacy hash input. The namespace proposal in the retained seed fixture is not adopted by this candidate.

Sources at [frozen types](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/lib/flowers/types.ts), [specimen model](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/lib/three/specimenModel.ts), [noise](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/lib/three/noise.ts).

## Bounded surface-field predecessor

[Surface-field accounting](surface-field-evidence.md) and its
[actual-source-typed map](surface-field-map.ts) enumerate all 23 frozen
`SpecimenSurface` members plus the 3 cohesion and 2 attachment members. Sampling
and carrier mapping remain explicit unsupported executable/reference bindings;
source units remain unresolved. Nominal normalized UV must preserve periodic
`u ± 0.0001` derivative probes, and absent constrained `mobileCage` falls directly
to `[3,5]`, not to a supplied desktop `cage`.

This remains a compatibility disposition with bounded CPU metadata controls,
not a portable legacy surface implementation. The additional evidence below
does not change the original surface map or its tested source.

## Joint acceptance crosswalk

| Criterion | Evidence and boundary |
| --- | --- |
| AC1: authored graph | The merged [private graph entrypoint](https://github.com/NeerajCodz/LC/blob/cbc9626a7bf5e8e860df492ca0b47d94443342d7/packages/core/src/index.ts) and the retained [synthetic graph](seed-order-fixtures.json) distinguish organ ID, role, containment, carrier/insertion, lineage, symmetry and local pose. Quality changes must not replace identities. |
| AC2: frames and units | The [evaluation boundary](evaluation-contract/README.md) tests actual frozen anchors and nonidentity synthetic rotations, scale and inverse, while the unchanged [unit fixture](legacy-unit-map.json) retains its simpler analytic example. Unknown reference, scale, uncertainty and legacy-to-SI transform stay unset. Rooted and head-relative origins are not interchangeable. |
| AC3: explicit evaluation | The [evaluation boundary](evaluation-contract/README.md) exercises host elapsed/delta seconds, ordinal ID order and explicit complete legacy order, immutable definitions, per-instance RNG/state, reset isolation and failed-step rollback. Only `legacy-raw` is supported in this witness: frozen UTF-16 hashing and Mulberry32 are checked against the unchanged [seed vectors](seed-order-fixtures.json); the prior namespace proposal is not adopted. |
| AC4: field dispositions and sample | The unchanged 23+3+2 surface map and [remaining field accounting](remaining-field-accounting/README.md) cover 110 main fields, 5 nested fields, 7 palette inputs and 6 mutable motion fields, plus actual mesh/material/bounds consumers. [The bilinear witness](adapter-local-mesh/README.md) gives both native Three and Blender the same hashed synthetic rest sample and compares exact local coordinates and ordered triangles. Unsupported callbacks and reference bindings are explicit; no general legacy sampler, solver, world-axis or rendered parity is asserted. |
| AC5: ownership | Governed by adopted [DEC-001](https://github.com/NeerajCodz/LC/blob/74b289755e074edca845f1a950e4ec223eb886cd/tests/evidence/tickets/DEC-001/architecture-boundary-decision.md) and [DEC-002](https://github.com/NeerajCodz/LC/blob/cbc9626a7bf5e8e860df492ca0b47d94443342d7/tests/evidence/tickets/DEC-002/identity-and-evidence-decision.md). The private workspace preview does not make app, taxonomy, host loops, renderers or Blender dependencies of core. |

Taxonomy owns source-specific identity, evidence and unresolved conflicts;
species owns documented traits and authored specimen definitions. A stable LC
slug is a product lookup, not taxon, cultivar or observed individual identity.
Core owns neutral IDs, frames, units, schemas and evaluation interfaces; Math
owns portable numerical and seeded-randomness utilities. Geometry owns shape and
topology, materials owns portable optical values, animation/physics own
phenology and solver state, and engine owns orchestration. Three/React, Blender,
compiler/exporters, Registry/CLI and Web consume those boundaries, not the reverse.

See [review results](review-results.json) for the integrated evidence scope and
verification limits. No unresolved asset/reference rights, distribution,
production integration, browser/GPU, general physical calibration or package
publication follows from this review.
