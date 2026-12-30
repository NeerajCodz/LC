# CORE-001 Task A: evidence-local evaluation boundary

This is a bounded contract-and-CPU-witness addition to #581/#51, not an exported
`@lc/core` evaluator, a frozen V2 API, a complete botanical implementation, or full
#51 acceptance. Functional additions stay in this evidence directory; the sole root change excludes
this directory from the unrelated legacy TypeScript project. The legacy application,
core exports, Math ownership, existing surface tables and prior receipts stay
unchanged. Remaining field accounting and real adapter ingestion are separate
work; this directory does **not** account `PlantMotion` state fields.

## Exact source and consumer

- Frozen functions are executed from Git revision
  `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`: `anchoredHeadCluster`,
  `specimenClusterPoint`, `hashString` and `seededRandom`. The loader verifies the
  exact transitive source blobs before transpilation. No original source is copied
  into this artifact, and no replacement RNG is authored.
- The consumer imports the **actual private** `@lc/core/preview` export from
  `cbc9626a7bf5e8e860df492ca0b47d94443342d7`, the merged post-#53 package. Source,
  package/config and emitted artifact hashes are in [source-lock.json](source-lock.json).
  This is not a TypeScript alias to an evidence-local facsimile.
- Node 24.24.0, actual transpiler TypeScript 6.0.3 and Three revision 185 are
  independently checked. The separate native TypeScript 7.0.2 checker is pinned
  and verified by [verify-typechecker.mjs](verify-typechecker.mjs).

## AC2 / AC3 disposition

| Boundary              | Implemented witness and explicit limit                                                                                                                                                                                                                                                                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Definition / identity | Versioned `lc-evaluation-1` evidence definition; separate branded definition, organ and instance IDs; actual core graph validation; immutable detached nested values. IDs are not role/name/index keys.                                                                                                                                                                                          |
| Coordinate frame      | Right-handed, +Y up, +Z front; local translation plus unit XYZW quaternion. The actual frozen source uses Euler rotation internally, not the neutral wire quaternion.                                                                                                                                                                                                                            |
| Units / calibration   | Constructed 0.10 m axis is explicitly synthetic SI; angles radians and host time seconds. The separate synthetic probe through frozen V1 math retains `source-unit`, exact source locator, and null `metersPerSourceUnit`, `dimensionalReference`, `uncertaintyMeters`, `legacyToSI`. No measured plant scale or SI force is inferred.                                                           |
| Transform checks      | Actual source identity case; synthetic head-offset forward/inverse; nonidentity X rotation π/2, scale 2, anchored translation with analytic inverse and preserved insertion; independent Z rotation/translation/scale case. Numerical tolerance 1e-12, no display/biological claim.                                                                                                              |
| Host evaluation       | Explicit definition/version/instance, elapsed and delta seconds, authored stage, bloom, growth, per-organ local poses and exact pose locks. First frame of each reset epoch is elapsed=delta=0; subsequent elapsed is monotonic and delta agrees within relative tolerance 1e-12 (floor 1 second). No global clock, host callbacks or automatic conversion of authored delays/phases to seconds. |
| Pose constraints      | Known unique organ IDs, finite translations, unit XYZW quaternions, immutable values; rooted origin cannot shift. A conflicting explicit lock is rejected, not solved. Targets do not prove motion, collision or growth evaluation.                                                                                                                                                              |
| Seed                  | Immutable per-instance seed input uses frozen UTF-16 FNV-1a hash and frozen Mulberry32. Empty input and the supplementary Unicode seed are covered. `legacy-raw` is the only supported mode: no hidden prefix and no new canonical namespace derivation. The older fixture's namespace proposal is not silently activated.                                                                       |
| Ordering              | A declared ordinal UTF-16 organ-ID traversal is independent of caller node-array order. Separately declared legacy traversal must contain every existing ID exactly once and retains its supplied order. This is not whole-generator traversal/tie-order compatibility.                                                                                                                          |
| Instance/reset        | Mutable witness cursor/time/frame state is per instance; immutable definition can be shared. Same seed and host inputs replay; changed seed changes draws; reset A rewinds only A and leaves B/definition unchanged. Interleaving is equivalent to isolated runs.                                                                                                                                |
| Reentrancy / failure  | Same-instance nested step/reset is rejected; another instance may run. A throwing observer rolls back all witness state, even after earlier success. Observer is synchronous test instrumentation only, outside serialized contract; thenables cannot commit.                                                                                                                                    |

`instance-witness.mts` deliberately rebuilds the frozen random stream to provide
transactional replay of this small fixture. That is a bounded test technique,
not a scalable or newly released runtime implementation. Definitions are
constructed probes, not reconstructed Rose/Borage/species graphs. Source-bound
provenance identifies the executed math, not a dimensional measurement.

## Dedicated typecheck and legacy-project isolation

Root `tsconfig.json` explicitly includes `**/*.mts`; without separation it tries
to consume this fixture's private preview dependency and `.mts` imports under
legacy application compiler options. The sole added exclusion is
`tests/evidence/tickets/CORE-001/evaluation-contract`, following the existing
separate-project pattern. Every existing root option, include and exclusion is
preserved. No root dependency, global import option or broad evidence exclusion
is added.

This exclusion is **not** a typecheck waiver. After the supported isolated setup
below, run `node "$E/verify-typechecker.mjs" "$DEPS/@typescript/native"` as the
strict dedicated Task A check. Its local `tsconfig.json` includes all local `.mts`
files, uses NodeNext resolution, exact optional types and unchecked-index checks,
and permits `.mts` import extensions only inside this no-emit project. The actual
TypeScript 6.0.3 checker also passed this same project.

[Root isolation receipt](root-isolation-receipt.json) records clean same-main
before/after controls with **no evidence-local `node_modules` during root checks**:

- Both root compilers passed the integrated pre-A baseline; the unchanged original
  A patch reproduced `TS2307` and `TS5097` in both compilers.
- The narrow exclusion restores both root checks and retains their exact same
  **605 pre-existing root files**, with no prior roots removed.
- A deliberate type error inside A is still rejected by both dedicated compilers;
  root checking remains independent of A and does not detect that error.
- A deliberate type error in existing V1 `lib/flowers/catalog.ts` is rejected by
  both root compilers. All temporary fault bytes were restored; both final root
  checks pass without local fixture modules.

Root commands were the repository's installed `typescript/bin/tsc6` and
`@typescript/native/bin/tsc`, each with `--noEmit --incremental false`, preventing
reuse of incremental results. The root check deliberately does not establish A
correctness; the dedicated check and 51 runtime controls do. No broad application
suite, browser/GPU run or new CI integration is implied.

## Evidence and verification

- [contract.mts](contract.mts): neutral declarations, immutable definition and host
  input validation using the real private core export.
- [consumer-types.mts](consumer-types.mts): positive package consumer plus 15
  compile-time rejection controls (brands, immutability, supported values, null
  calibration). Removing their expected-error annotations produces 15 compiler
  diagnostics; the annotated consumer passes.
- [contract.test.mjs](contract.test.mjs): 24 runtime definition/input controls.
- [frames-seed.test.mjs](frames-seed.test.mjs): 9 actual frozen-source controls.
- [instance.test.mjs](instance.test.mjs): 18 isolated state/RNG/order controls.
- [receipt.json](receipt.json): deterministic outputs produced by
  [replay.mjs](replay.mjs). Two fresh processes matched byte-for-byte, followed by
  `--check` readback. The receipt does not substitute for the tests.

Observed scoped checks: **51/51** new tests, **45/45** existing actual core tests,
**18/18** existing #581 surface tests, native TypeScript consumer check, and
repository documentation check (1,172 links in its existing scope). Links in this
evidence README are checked separately. Full application/browser/GPU tests are outside this addition;
these results do not advance their gates or clear rights/publishing.

## Reproduce without private locations

Use an isolated checkout containing this directory and both pinned Git objects.
Prepare a separate unmodified checkout of the exact `coreConsumer.revision` in
`source-lock.json` and install the repository's locked development dependencies
in a separate tooling checkout. Set `CORE_CHECKOUT` to the former and `DEPS` to
that tooling checkout's `node_modules`. No credentials or network calls are used
by the tests; obtaining the repository/dependencies is a separate setup step.
The recorded native checker pin is Linux x64, not a portability claim.

```sh
E=tests/evidence/tickets/CORE-001/evaluation-contract
node "$DEPS/@typescript/native/bin/tsc" -p "$CORE_CHECKOUT/packages/core/tsconfig.json"
mkdir -p "$E/node_modules/@lc"
ln -s "$CORE_CHECKOUT/packages/core" "$E/node_modules/@lc/core"
ln -s "$DEPS/typescript" "$E/node_modules/typescript"
ln -s "$DEPS/three" "$E/node_modules/three"
node --test "$E/"*.test.mjs
node "$E/verify-typechecker.mjs" "$DEPS/@typescript/native"
node "$E/replay.mjs" --check
node "$E/replay.mjs" > /tmp/core001-task-a-repeat.json
cmp "$E/receipt.json" /tmp/core001-task-a-repeat.json
```

The supplied paths must be absolute before creating symlinks. Do not overwrite an
existing dependency directory. Links/dependencies/build outputs are ignored setup
artifacts and are not included in this evidence change. No package publication,
portable RNG API, full engine, adapter visual parity or scientific validation is
asserted by this receipt.
