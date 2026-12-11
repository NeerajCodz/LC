# Core runtime preview

**Provisional CORE-001 subset, not the frozen V2 API.** This is actual runnable
TypeScript under `packages/core`, isolated from the V1 app. It has no runtime
imports or dependencies and does not change application routes, specimen
generators, adapters, taxonomy, or release behavior. CORE-003 links this same
source as the private local workspace package `@lc/core`, with only the
provisional `@lc/core/preview` subpath. There is no package root import, registry
publication or stable SDK export.

## Pinned inputs and dependency boundary

- [CORE-001 / #51](https://github.com/NeerajCodz/LC/issues/51) defines the broader
  contract. This preview implements only a narrow organ-graph boundary.
- [#581 at e65e8934](https://github.com/NeerajCodz/LC/tree/e65e89348d022281d7c821a9030f7ca08f14e9ef/tests/evidence/tickets/CORE-001)
  supplies the provisional node shape and synthetic 0.10 m axis/two-petal example.
  Those three nodes are reproduced in tests; the example is not a measured plant.
- [DEC-001 / #56 adopted record](https://github.com/NeerajCodz/LC/blob/74b289755e074edca845f1a950e4ec223eb886cd/tests/evidence/tickets/DEC-001/architecture-boundary-decision.md)
  records library-first ownership and migration direction, not acceptance of this
  graph API.
- [QA-M0 / #147 merged record](https://github.com/NeerajCodz/LC/blob/a84f5960d7a64414edf7478a1e7d09a24d7b1bf8/tests/evidence/gates/QA-M0/signoff.json)
  records a scoped normal-lane baseline-evidence pass.

The merged QA-M0 and DEC-001 records satisfy the prerequisites for M1
contract/workspace work. This preview remains a bounded organ-graph
implementation; it does not complete #51, freeze the V2 contract, or promote any
other gate. Its new
`core-preview-1` envelope is a local implementation proposal around the pinned
node shape, not a claim that #581 already specified a serialized schema. CORE-002
owns the eventual portable schema and binary format. CORE-003 owns workspace and
import-boundary integration. No prototype implementation existed in `packages/`
on base `f25e73cdada35d0ab07df4b7457a590feceb7b10`; #581 remains independent.

## Run locally without publishing

Use Node 24 (verified with 24.22.3). With the repository's pinned dependencies
already installed, run from the repository root:

```sh
pnpm run v2:build
pnpm run v2:typecheck
pnpm run v2:test
pnpm run v2:consumer
pnpm run v2:boundaries
```

Tests execute TS through Node's built-in type stripping, not the browser or a
renderer. The standalone config has only `ES2022` libraries and no ambient type
packages. The workspace build uses the package-local pinned
`@typescript/native` compiler (TypeScript 7.0.2). After the frozen workspace
install, these commands do not download runtime inputs.
Generated JS and declarations remain in ignored `packages/core/dist/`; only the
private fixture imports the preview via the workspace dependency. The root V1
application does not import it. This proves a linked synthetic graph preview,
not a complete core contract or installed specimen geometry.

## API

```ts
import { parseOrganGraph, parseOrganId, parseInstanceId, placementKey } from './src/index.ts';

const graph = parseOrganGraph({
  schemaVersion: 'core-preview-1',
  coordinateFrame: 'RH_Y_UP_Z_FRONT',
  origin: 'rooted',
  units: { length: 'm', angle: 'rad', time: 's' },
  calibration: { status: 'synthetic', reference: 'Constructed example, not observed' },
  nodes: [{
    id: 'axis/1', role: 'axis', lineage: 'axis/prototype',
    parent: null, attachment: null,
    frame: { translation: [0, 0, 0], rotationXYZW: [0, 0, 0, 1] },
  }],
});
const key = placementKey(parseInstanceId('plant/1'), parseOrganId('axis/1'));
// graph and every nested output are frozen; key encodes both identities.
```

`parseOrganGraph(unknown)` validates plain data and returns an independent,
deeply frozen graph in UTF-16 code-unit ordinal ID order. It does not mutate or
normalize input. The parser rejects unsupported fields rather than dropping
semantics. Failures are `CoreValidationError` with a stable `code` and data `path`.
Inputs are plain JSON-like data, not executable objects or hostile Proxies.

Organ IDs are opaque authored keys scoped to a definition. Name, role, slug,
array index and quality level are not identities. The parser validates supplied
keys; it cannot prove their authors maintained the same organ across revisions.
`OrganId` and `InstanceId` are distinct branded string types. `placementKey` uses
JSON tuple encoding so separator characters cannot collide. A placement key is
scoped to one definition's instance namespace, not a global registry identifier.
There is no mutable pose/evaluator store in this preview.

### Node semantics and invariants

- Exact node fields from #581: ID, role, optional name, parent, lineage, optional
  symmetry, attachment, frame. Symmetry group is a string; member is a nonnegative
  safe integer. Role and lineage are metadata, not taxonomy claims.
- One containment root; every parent and `inserts-on` carrier resolves. Parent
  and carrier may differ. Their combined dependency graph must be acyclic. A
  carrier may be shared; it is not forced to equal the parent. Cycle validation
  is iterative rather than recursive.
- Attachment `axialFraction` is in `[0,1]`; `azimuthRad` is finite. No forces or
  pressure coefficients are inferred from these coordinates.
- Frames are right-handed, +Y up, +Z front, +X right. Local XYZW quaternions are
  finite and unit length within `1e-10`; invalid values are rejected, never
  silently normalized. The eventual transform convention is local rotation then
  translation into parent space, but this module does not evaluate transforms.
- Synthetic rooted graphs require root translation `[0,0,0]`. Exactly specified
  synthetic SI inputs are not measured botanical calibration.

### Unknown legacy scale remains unknown

The only alternative to synthetic SI in this preview is an explicit legacy-head
space:

```ts
{
  origin: 'legacy-head',
  units: { length: 'source-unit', angle: 'rad', time: 's' },
  calibration: {
    status: 'unknown', sourceReference: 'Frozen legacy authoring anchor',
    metersPerSourceUnit: null, dimensionalReference: null,
    uncertaintyMeters: null, legacyToSI: null,
  },
}
```

This preserves source coordinates, including a nonzero head anchor, without
converting them or claiming meters. It requires the caller to declare radians
and seconds; legacy phase/delay coefficients must not be fed here as seconds
without evidence. Actual calibrated measurements/transforms are deliberately
unsupported pending the reviewed provenance contract. Unknown scale labeled as
meters is rejected.

## Explicitly not implemented or evidenced

No RNG changes or legacy hash/traversal replacement; no fixed-seed evaluator,
instance reset, motion/physics, parametric samplers, mesh/material payload,
calibrated conversion, multi-adapter parity, browser/GPU/Blender validation,
application migration, registry publication, or full CORE-001 acceptance.
Fields in those areas are rejected until a versioned contract can preserve them.
The V1 app stays the runnable product; this module is isolated implementation
progress, not a completed migration or a substitute for M0 acceptance.
