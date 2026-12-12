# CORE-001 AC4: bounded frozen surface-field accounting

This is an **evidence-local proposed disposition map**, not an implemented portable
API or completion of AC4/#51. It extends the existing draft contract only. Legacy
application code, `packages/core`, `packages/math`, root configuration, packages
and renderer integration are unchanged. QA-M0 (#147) and DEC-001 (#56) are
completed, permitting bounded M1 preparation only. #51/full AC4 remain incomplete;
this is not runtime, rights, or publication acceptance.

## Exhaustive inventory, tied to real types

[`surface-field-map.ts`](surface-field-map.ts) has literal maps checked against
actual type-only imports with `Record<keyof SpecimenSurface, Disposition>`,
`Record<keyof ClosedCohesion, Disposition>` and
`Record<keyof NonNullable<SpecimenSurface["cageAttachment"]>, Disposition>`.
It does not copy those interfaces or replace them with declaration mocks.
The frozen contract contains **23 surface fields, 3 cohesion fields and 2
attachment fields**. Each has an explicit proposed owner and disposition.

| Fields                                                             | Required preservation / explicit disposition                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tissue`, `name`, `cluster`, `role`                                | Preserve optional material-selection metadata, authored names, source cluster binding and the exact eight role values. Names/indices are not stable organ IDs; tissue labels are not measured classification.                                                                  |
| `sample`, `pressureSample`                                         | **Unsupported executable bindings.** Preserve immutable source binding, signature and optional pressure presence. Do not serialize callback code or fabricate a portable replacement. The pressure shape is distinct from folded/rest shape and not a physical pressure value. |
| `thickness`, `outerSide`, `periodic`                               | Unresolved source length, offset-skin classification and seam topology remain distinct. No meter conversion, winding reversal or blanket seam clamp.                                                                                                                           |
| `flexible`, `contactObstacle`, `pinMidrib`                         | Preserve cage participation and distinct first-row/all-row/additional center-column pins, including periodic stride. Absence does not imply flexible tissue.                                                                                                                   |
| `delay`                                                            | Preserve authored bloom parameter and source ordinal phase; default zero, not seconds.                                                                                                                                                                                         |
| `compliance`, `shapeCompliance`                                    | Separate authored solver coefficients. Default compliance is `0.00008`; missing shape compliance is effective compliance ×125. No measured SI material claim.                                                                                                                  |
| `overviewColumns`, `overviewRows`, `minimumColumns`, `minimumRows` | Preserve overview overrides separately from minimum anatomical sampling floors, applied after tier selection. Absent overview columns: periodic 24, otherwise 6; rows 6. Missing minima contribute zero.                                                                       |
| `cage`, `mobileCage`                                               | Independent unconstrained/constrained solver-grid selection, not shell tessellation. Exact rule `(constrained ? mobileCage : cage) ?? [3,5]`. Missing mobile settings do **not** inherit an authored desktop cage. “Constrained” is not physical-phone evidence.               |
| `closedCohesion`                                                   | Separate authored structured mechanics, retaining group/release/persistence and all coupled constraints below.                                                                                                                                                                 |
| `cageAttachment`                                                   | Separate carrier-reference/mapping requirements. Neither is silently dropped or declared portable. Root following uses the sampled carrier grid, not simple parent-transform inheritance.                                                                                      |

Nested fields are accounted individually in the typed maps:

- `closedCohesion.group`: nonnegative safe-integer source group key, not identity.
- `closedCohesion.release`: finite `(0,1]` authored openness threshold, not time or
  measured anthesis.
- `closedCohesion.persistent`: optional boolean; absence behaves false. True
  prevents openness-driven release.
- `cageAttachment.surface`: **unsupported reference binding**. The actual source
  object must be a carrier in the same model/cluster. Future stable identity
  mapping is unresolved; an ordinal or name is not automatically a stable ID.
- `cageAttachment.uv`: **unsupported executable binding**, preserving the actual
  mapping signature and source locator without serializing its callback.

## Compatibility details that must not be simplified

Nominal UV is normalized, but the frozen periodic shell computes derivatives
using `u - 0.0001` and `u + 0.0001`; a negative seam probe is actually observed.
Clamping/rejecting every sample outside `[0,1]` changes existing behavior. This
does not grant arbitrary unbounded-domain support.

Closed cohesion requires flexible same-cluster tissue without independent midrib
pins or attachments. A group needs at least two nonperiodic cages with matching
columns, rows, pin rows, release and effective persistence.

An attachment carrier must be an actual member of the same model/cluster,
flexible, and without its own attachment or pressure sampler. Attached tissue
cannot itself be flexible, a contact obstacle or pressure-sampled. These are
observed authored compatibility requirements, not biological validation.

## Source and verification boundary

[`surface-source-lock.json`](surface-source-lock.json) pins revision
`6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, source SHA-256/Git blobs and the actual
local Node/TypeScript/Three entries used. The primary blobs are:

| Frozen file                    | Git blob                                   |
| ------------------------------ | ------------------------------------------ |
| `lib/three/specimenModel.ts`   | `8d7c1b2576d5b8246753cdf196d00f9ddcde4323` |
| `lib/three/petalDynamics.ts`   | `83731e3984320ab4648e4f950898fc870e7a6c54` |
| `lib/three/parametricShell.ts` | `3f6a6291f5e79fc3b045d11e759ea867ff408a86` |

The test-only oracle verifies immutable Git bytes and matching working type-source
bytes before compilation. It loads six complete unchanged runtime modules:
specimenModel, parametricShell, organicTube, petalDynamics, wind and petalContacts.
`lib/flowers/types.ts` is additionally pinned as a type dependency. Real Three
r185 runs on CPU; there are no geometry, solver or type-interface mocks.
TypeScript is actual runtime 6.0.3, not the 6.0.2 compiler-facade package label.
These test dependencies do not enter a neutral core runtime.

The finite fixtures use synthetic planes/rings and metadata, not unpublished
species definitions or raw assets. They check actual cage selection, finite
positions, compliance and pinning; actual shell sampling floors, seam probes,
outerSide and pressure/closed distinctions; actual valid/invalid cohesion and
attachment constraints. A read-only observation of the frozen solver's internal
cohesion weight distinguishes persistent behavior; that internal field is not
promoted to a public API. No dynamics step, rendering or performance claim.

The inventory tests compile the literal map against actual source, then execute
its emitted metadata with runtime imports denied. Controlled omitted/extra fields,
uncertain/omitted dispositions, falsely portable callbacks/references, wrong mobile
fallback and seam clamping are rejected. A changed source signature fails its
immutable pin. The positive fixtures must pass before negatives are meaningful.

```sh
node --test tests/evidence/tickets/CORE-001/surface-fields.test.mjs tests/evidence/tickets/CORE-001/surface-cpu.test.mjs
node_modules/.bin/tsc --noEmit --incremental false
node_modules/.bin/tsc6 --noEmit --incremental false
node_modules/.bin/eslint tests/evidence/tickets/CORE-001/surface-*.{ts,mjs} --no-cache
node_modules/.bin/prettier --check tests/evidence/tickets/CORE-001/surface-*.{ts,mjs,json,md}
```

Local command outcomes belong in the separate verification receipt; commands
listed here are reproduction instructions, not a hosted-CI or suite-pass claim.
No source rights or release clearance is inferred from this inventory.

## Explicitly remaining AC4 work

All 14 `SpecimenOrgan` fields; mesh attributes including batch-only fields and
shell-versus-tube UV differences; material inputs/slots and renderer-owned shader
state; motion and instance data; head-relative bounds/anchors versus camera hints;
provenance and unresolved calibration/rights; portable sampler/reference schemas;
and actual cross-adapter sample parity remain separate work. The surface count
must not be used to imply these rows are complete or to close #51.
