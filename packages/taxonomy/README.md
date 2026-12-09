# Taxonomy identity history preview

Refs #189. **Provisional executable V2 code, not an approved schema.** This
package-local preview implements the identity-history subset of R1/R5 and
AC1/AC5 preparation. It remains draft until the actual #51/#57 and M0 decisions
are accepted. Main is still the V1 app; this directory does not wire a workspace,
move the app, claim issue completion or publish a package.

## What runs

A dependency-free TypeScript library separates a stable authored specimen
`id`/`slug` from source-versioned taxon assertions and artifact revisions.

- `createIdentitySnapshot(specimen)` creates revision 1 with no inferred taxon.
- `readIdentitySnapshot(unknown)` validates and returns a detached, deeply frozen
  snapshot. It rejects ID collisions, extra/nested state, missing source versions,
  malformed records, dangling conflict links and future/foreign artifact origins.
- `appendIdentityRevision(previous, additions)` atomically adds records at the
  next revision. Prior assertions, conflicts and artifact origins remain intact.
  An empty addition is permitted as an explicit new revision. A failed append
  never mutates either input. IDs already present cannot be reused or overwritten.
- `validateIdentityTransition(previous, current)` validates imported snapshots
  and rejects deletions, rewrites, non-increasing revisions or changed stable
  specimen identity. Record order may change; values, including conflict-link
  order, must remain unchanged. Revision gaps are allowed, not certified.
- `findSourceAssertions(snapshot, source)` returns all assertions for one exact
  authority/version/source-local-identifier triple. It never chooses a winner.

All input is plain data. IDs, slugs and source metadata are opaque nonempty text;
the preview does not define the future neutral core's identifier grammar. No
clock, randomness, filesystem, network, renderer, React or global application
state is used by `src/`. List order is retained, and the same input produces the
same values. Revision counters use positive JavaScript safe integers. Outputs
are readonly in TypeScript and frozen at runtime.

## Local CPU use

Use the repository's pinned Node and TypeScript toolchain; no new dependency is
introduced. From the repository root:

```sh
node --test packages/taxonomy/tests/*.test.mjs
node_modules/.bin/tsc -p packages/taxonomy/tsconfig.json
node --input-type=module <<'JS'
import { createIdentitySnapshot, appendIdentityRevision } from './packages/taxonomy/dist/index.js';

const first = createIdentitySnapshot({ id: 'study:demo', slug: 'demo-study' });
const second = appendIdentityRevision(first, {
  assertions: [{
    id: 'assertion:demo',
    source: { authority: 'invented-source', version: 'example-1', identifier: 'demo' },
    statement: 'An invented statement, not a botanical fact.',
    provenance: 'fixture://demo',
  }],
  conflicts: [],
  assets: [],
});
console.log(first.revision, second.revision, second.specimen.slug); // 1 2 demo-study
JS
```

The package manifest is private and intentionally has no npm name, scope,
release version, publication configuration or root workspace wiring. `dist/` is
an ignored local build output with JavaScript and declarations. Source imports
in the Node CPU tests use the pinned Node 24 runtime's TypeScript stripping.

## Pinned plan inputs, not approvals

- Identity/evidence preparation [#586 at
  `8e143fbc5531ed5df3953d2fdfc14bc9f54ef710`](https://github.com/NeerajCodz/LC/pull/586).
- DEC-002 proposal [#578 at
  `735e106c0383d36c0fe98ae2ae90a6f6f2b0a922`](https://github.com/NeerajCodz/LC/pull/578).

The optional compatibility test consumes the original synthetic conflict-history
JSON directly from its pinned Git object, rather than duplicating its fixture or
Python validator. If that object is not present, fetch the known PR and verify
its history contains the pinned commit, then run the test. It intentionally
fails instead of skipping or fetching anything automatically:

```sh
git fetch origin refs/pull/586/head
node --test packages/taxonomy/tests/plan/*.test.mjs
```

Only the old fixture's draft `schema` marker is removed by the test adapter; this
is not a persistence-format migration. Unit tests also exercise the actual API
with handwritten, explicitly invented records and malformed controls.

## Deliberate limits

This does not prove a source statement is correct or that a provenance locator
is available/licensed. It stores assertions, not accepted identity. It neither
looks up WFO nor converts a catalog slug/common name into a taxon. Competing
assertions must be linked explicitly by the caller; semantic conflicts are not
automatically detected. Only `unresolved` conflicts are supported. There is no
winner, veto, synonym-direction rule, correction event or resolution operation.
A legitimate correction must wait for an approved append-only event design.

An artifact reference is opaque: it preserves the declared specimen revision,
not its bytes, existence, integrity, rights, availability or a complete revision
chain. Separate snapshot validation cannot prove an assertion was present in a
missing historical revision. Callers retaining history must validate each
transition and retain the originals; there is no storage service here.

Accepted-name/synonym structures, evidence grades and trait claims,
cultivar/variety/individual/variant records, aliases, R4/AC4 organ-frame
corrections, surface recovery and bounded healthy variation remain outside this
subset. So do official core integration, schema migration, authority acceptance,
GPU/browser validation and package/asset publication. These limits keep the
unapproved decisions reversible rather than turning draft fixtures into policy.
