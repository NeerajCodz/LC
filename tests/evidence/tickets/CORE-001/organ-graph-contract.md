# CORE-001 • review draft, not a public API

The fixtures describe a *synthetic* axis and two petals. No real organism, taxonomy, calibration, adapter, or public package is certified. QA-M0 (#147) and DEC-001 (#56) are completed, permitting bounded M1 preparation only; #51/full AC4 remain incomplete. This does not grant runtime, rights, or publication acceptance.

Each authored node has a persistent opaque ID within its definition. A placement keys mutable pose by (instance ID, organ ID); role, name, array index, mesh index and catalog slug are not identifiers. Parentage describes containment; attachment separately identifies the carrier, insertion coordinates and local orientation. Lineage is an authored source key, not a taxonomy claim. Preserve IDs across quality, retessellation, grouping, material substitution and changes in insertion order. Resolve corrections and constraints by ID. Reject cycles, unresolved carriers and duplicate keys before evaluation.

Frame proposal: right-handed, +Y up, +Z front, +X right. Translations are meters only with calibration; local quaternions use XYZW, angles radians, time seconds. Apply local rotation then translation into parent space. A legacy head anchor is not the rooted planting origin. Do not derive SI forces from visual-scale stiffness. Preserve local organ frames rather than flattening small structures into world coordinates.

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

The evaluator receives explicit definition version, seed, instance, elapsed seconds, stage, bloom, growth, per-organ poses and constraints. Reset clears mutable state and rewinds RNG for that instance only. Preserve existing generator traversal, tie order and time interpretation in compatibility mode; do not reinterpret authored phase or delay as seconds without a unit declaration. New deterministic canonical enumeration uses ordinal stable organ ID, not localized name sorting. Use separately versioned seed namespaces; never silently change legacy hash input. No cross-adapter parity or runtime import-boundary claim.

Sources at [frozen types](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/lib/flowers/types.ts), [specimen model](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/lib/three/specimenModel.ts), [noise](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/lib/three/noise.ts).

## Bounded surface-field evidence (AC4 remains incomplete)

[Surface-field accounting](surface-field-evidence.md) and its
[actual-source-typed map](surface-field-map.ts) enumerate all 23 frozen
`SpecimenSurface` members plus the 3 cohesion and 2 attachment members. Sampling
and carrier mapping remain explicit unsupported executable/reference bindings;
source units remain unresolved. Nominal normalized UV must preserve periodic
`u ± 0.0001` derivative probes, and absent constrained `mobileCage` falls directly
to `[3,5]`, not to a supplied desktop `cage`.

This is a proposed compatibility disposition with bounded actual CPU metadata
controls, not a portable surface implementation, clean-core-import proof or full
AC4 acceptance. Organ/mesh/material/motion/instance/bounds/provenance rows,
cross-adapter parity remain outstanding; keep #51 and this PR open.
