# Taxonomy identity history preview

Refs #189. **Provisional executable V2 code, not an approved schema.** This
package-local preview implements bounded identity-history and source-qualified
record preparation for R1/R2/R5. CORE-001 #51, DEC-002 #57 and QA-M0 are
completed. This narrow taxonomy increment still requires independent review;
full #189 acceptance and production core/taxonomy integration are not claimed.
This identity-history increment does not move the legacy app, expose a public
package entry, or claim issue completion.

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

Supply plain data, such as parsed JSON, rather than arbitrary live JavaScript
objects. These readers are validators, not an isolation or security sandbox:
reflective inspection can invoke Proxy traps. Ordinary accessors are rejected,
but this does not guarantee that arbitrary live objects are inert.

IDs, slugs and source metadata are opaque nonempty text;
the preview does not redefine core identifier semantics or provide a
specimen/taxon ID parser. No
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

The package is wired into the local pnpm workspace as private
`@lc/taxonomy`. Only `@lc/taxonomy/preview/catalog` is exposed, for
renderer-free authored metadata in the workspace consumer fixture. The
identity and evidence modules below remain package-local. This is not an
npm publication or public SDK export. `dist/` is an ignored build output
with JavaScript and declarations. Source tests use Node 24.

The private authored view follows the current V1 [catalog
records](../../lib/flowers/catalog.ts) and [declared
order](../../lib/flowers/types.ts). The static exporter derives these records
and their V1 locators without importing specimen implementations. The frozen V1
catalog used by the identity fixtures below is historical evidence, not the
source of this view.

## Pinned plan inputs, not approvals

- Identity/evidence preparation [#586 at
  `8e143fbc5531ed5df3953d2fdfc14bc9f54ef710`](https://github.com/NeerajCodz/LC/pull/586).
- DEC-002 proposal [#578 at
  `735e106c0383d36c0fe98ae2ae90a6f6f2b0a922`](https://github.com/NeerajCodz/LC/pull/578).

A depth-one checkout also needs both public evidence commits for the regular
taxonomy suite. The workspace CPU workflow fetches only these two commits:

```sh
git fetch --no-tags --depth=1 origin \
  6c3604f3b660f96d1cb708fa9261b44c0e8a78d5 \
  8e143fbc5531ed5df3953d2fdfc14bc9f54ef710
```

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
winner, veto, global synonym-direction reconciliation, correction event or
resolution operation.
A legitimate correction must wait for an approved append-only event design.

An artifact reference is opaque: it preserves the declared specimen revision,
not its bytes, existence, integrity, rights, availability or a complete revision
chain. Separate snapshot validation cannot prove an assertion was present in a
missing historical revision. Callers retaining history must validate each
transition and retain the originals; there is no storage service here.

Evidence grades and trait claims, cultivar/variety/individual/variant records,
aliases, R4/AC4 organ-frame corrections, surface recovery and bounded healthy variation remain outside this
subset. So do official core integration, schema migration, authority acceptance,
GPU/browser validation and package/asset publication. These limits keep the
unapproved decisions reversible rather than turning draft fixtures into policy.

## Versioned source-qualified envelope (partial TAX-001 increment)

`readIdentityEnvelope(unknown)` validates format
`lc-taxonomy-identity-envelope/1` and returns a detached, deeply frozen union:

- `kind: "authored-specimen"` wraps the **unchanged** identity snapshot and
  adds structured source treatments. Each treatment links one existing assertion
  and must match its exact authority/version/source-local identifier and
  provenance. Its accepted name is that **source's attributed treatment**, not
  global acceptance or confirmed identification of the authored specimen.
- `kind: "taxonomy-target"` is explicitly `implemented: false` and
  `downloadable: false`. It carries one source-qualified name treatment, no
  authored specimen/history, asset, validation or download field. It cannot be
  converted into an authored specimen by a transition or returned by a specimen
  treatment query.

Version meaning is explicit: `dataset-release`,
`repository-documented-review-date` (validated Gregorian `YYYY-MM-DD`), or
`synthetic-release`. This does not certify that the caller chose the correct
meaning. Unknown synonym data is `{status: "unknown", reason: ...}`, distinct
from `{status: "known", names: []}`. A known list is qualified by its enclosing
source triple; names are not separate taxon IDs. The library does not reverse
synonym direction, combine authorities, fill unknown lists or normalize names.
Exact duplicate names and an exact self-synonym are rejected; semantic equivalence
between differently written names is not determined.

An authored identity is `unresolved`, `conflicted`, or `source-qualified`.
Source qualification requires explicit treatment links and is not a global
`accepted` state. Every unresolved historical conflict must remain explicit;
there is no winner field or resolution operation. Undeclared semantic conflicts
are not discovered automatically. No specimen ID is generated from a slug or
cast to core `InstanceId`: core does not supply a specimen/taxon ID parser here.
ID collisions are checked within the envelope; global registry uniqueness is
not implemented.

`validateIdentityEnvelopeTransition(previous, current)` delegates the original
snapshot transition to `validateIdentityTransition` and additionally rejects
structured treatment removal or rewrite. Stable IDs/slugs and old artifact
origins are retained. A new history revision may add source treatments but must
not silently remove previous source-qualified links. Unknown-to-known synonym
data is a **new assertion/treatment**, not an overwrite. Targets have no revision
history API in this slice. The format discriminator is not a schema migration;
there is no persisted migration runner or target-promotion workflow.

`findSourceTreatments(envelope, source)` queries an authored specimen by the exact
source triple, without choosing a winner. Source metadata and accepted-name
strings remain attributed declarations: syntax/link validation cannot determine
biological truth, the availability of a provenance URL, or permission to reuse a
source. No external source is fetched by the implementation or tests.

### Frozen examples and reproducible checks

The [fixture](tests/fixtures/source-qualified-records.json) uses synthetic local
identity IDs with only already-public frozen repository statements:

- Rose and Lily keep their exact slugs but remain unresolved. Their catalog
  display names do not establish WFO IDs, cultivars or a `Rosa gallica` mapping.
- Tuberose preserves WFO's `2026-06` **candidate** `wfo-0001425429` / _Agave
  amica_, with WFO synonyms explicitly unknown. Separately, the October 13, 2026
  repository dossier reports POWO accepting _Polianthes tuberosa_ and including
  _Agave amica_ as a synonym. That date is a **documented review date**, not an
  invented POWO release or a current external lookup. The conflict remains open.
- The target-only example reuses the expressly synthetic target/concept
  expectations from pinned #586. No real inventory row is declared unimplemented
  merely because its mapping is absent. Adapting these selected fixture values
  is not a schema migration.

```sh
node --test packages/taxonomy/tests/*.test.mjs packages/taxonomy/tests/plan/*.test.mjs
npm --prefix packages/taxonomy run build
LC_TAXONOMY_EMITTED=1 node --test packages/taxonomy/tests/identity-records.test.mjs
```

The fixture test requires the exact frozen V1 and #586 Git objects already
available locally; it does not fetch them or skip missing inputs. It checks Git
blob identities, catalog literals via the TypeScript AST, version metadata,
repo-documented treatments, and the original synthetic Python fixture's literal
values without executing its code. The same behavior and declaration-consumer
suite runs against source and emitted ESM.

This increment does **not** close #189: evidence-backed cultivar versus botanical
variety, bounded variants, observed individuals, full compiled-asset links,
trait/E0–E4 validation, organ-frame correction/provenance, recoverable source
geometry, healthy variation, alias policy and schema migration remain outside it.
No species, authority, model, texture, package or asset distribution rights are
certified by these tests.

Scoped results and limits are recorded in the
[identity-envelope evidence receipts](../../tests/evidence/tickets/TAX-001/identity-envelope/identity-schema-check.json),
[command results](../../tests/evidence/tickets/TAX-001/identity-envelope/contract-test-results.json)
and [provenance review](../../tests/evidence/tickets/TAX-001/identity-envelope/provenance-review.json).
These do not replace earlier TAX-001 history or claim full acceptance.

## Specimen roles (separate structural preview for AC2)

The history and envelope formats above are unchanged. The optional
`lc-taxonomy-specimen-roles/1` wrapper adds related declarations around an
authored specimen, not around a target-only row. Use
`readSpecimenRoleBundle(unknown)` on plain data. It returns a detached, frozen
bundle. Empty role lists are valid: nothing about an existing slug, common name
or unresolved identity supplies an identification.

- A **cultivar** is not a rank. A **botanical variety** must declare rank
  `variety` and name the treatment whose accepted name exactly matches its
  designation. Each requires a purpose-specific E1 identification reference
  matching the specimen, role ID and exact claim. These are caller declarations,
  not independent checks of the source, its credibility or the plant.
- The **authored variant** example bounds a rotation in radians with a finite,
  in-range default. Its specification must repeat the parameter, units, bounds
  and default at that specimen revision. It is not a biological range or a
  species approval.
- An **observed individual** needs its own observation record with matching
  conditions and accession. Explicit unknown conditions and a null accession
  are allowed. A seed or a runtime instance is not an observation.
- A **compiled asset detail** enriches an existing artifact ID, preserving its
  specimen, original specimen revision and artifact revision. It declares a
  build profile, versioned inputs, byte count and SHA-256. The reader validates
  links and syntax, not file existence or the bytes. Only the tests hash the two
  tiny synthetic payloads. No asset is made downloadable.

References carry source, version and provenance. Permission is always explicitly
unknown. The [synthetic fixture](tests/fixtures/specimen-roles.json) supplies no
real identifications. Rose and Lily remain unresolved and Tuberose remains
conflicted in the earlier examples.

Use `validateSpecimenRoleTransition(previous, current)` for each revision. It
checks the envelope transition and retains every old reference, designation,
variant, individual and artifact detail by ID and exact value. Rows can be
reordered or appended but not removed or rewritten. It cannot reconstruct
missing history, authenticate claims or migrate stored data.

```sh
node --test packages/taxonomy/tests/specimen-roles.test.mjs
npm --prefix packages/taxonomy run build
LC_TAXONOMY_EMITTED=1 node --test packages/taxonomy/tests/specimen-roles.test.mjs
```

See [scoped test results](../../tests/evidence/tickets/TAX-001/specimen-roles/contract-test-results.json)
and [fixture provenance](../../tests/evidence/tickets/TAX-001/specimen-roles/provenance.json).
These checks cover structural distinctions only, not full #189 acceptance,
formal taxon ranks generally, biological variation, trait evidence grading,
organ-frame correction, aliases, publication rights or workspace registration.

## Synthetic trait ledger (AC3 structural preview)

`readTraitEvidenceLedger(unknown)` reads `lc-taxonomy-trait-evidence/1`.
It wraps, rather than changes, the specimen role bundle. Supply plain parsed
data. The returned ledger is detached and deeply frozen. This is a neutral
record contract, not a species definition, geometry evaluator or source of
traits inferred from names. Its only scope is `synthetic-only`.

A claim is about one facet, specimen revision and optional individual and organ.
The ID of a source row resolves locally, not over the network. A reference must
name that exact claim, subject and facet, identify its source revision, locator,
provenance and permission state, and be used exactly once. A reference offering
direct support must repeat the exact value and uncertainty. An attribution or
candidate is context, not direct support. An unqualified source grade does not
transfer across traits.

- **Unknown** has a rationale, null value and null uncertainty. It may retain
  incompatible contextual reports. No number, unit or winner is inferred.
- **Authored** is a choice, not an observation. An optional numerical tolerance
  must state its meaning and match the quantity's unit. E0 is inspiration only.
- **Inferred** is a conditional interpretation of attributed qualitative cues.
  It cannot be promoted to a measurement by changing its label.
- **Source-backed** is limited here to E1 organ arrangement and E2 visible
  shape. E1 requires a cited description. E2 requires distinct uncalibrated
  views and conditions. Neither supports a dimension, measured color or ID.
- **Measured** is limited to a specified organ on an observed individual at
  the stated revision. Conditions must match the observation. E3 separates
  multi-view scale in metres from chart-calibrated CIELAB lightness. One
  calibration target cannot serve both modalities. E4 covers sampled thickness
  in metres with instrument, settings, sampling and repeatability. All require
  finite, unit-matched uncertainty. The protocol is a declaration, not proof
  that an instrument, observation or calibration exists.

Use `validateTraitEvidenceTransition(previous, current)` at each change. It
delegates role history checks and preserves existing rows by ID and exact value.
New claims must be on a later revision. Repeated dispositions for a single scoped
facet are rejected. Competing interpretations can be retained on one unknown
row; a later judgment does not erase the old one.

The [fixture](tests/fixtures/trait-evidence.json) is a delta: see
[makeLedger in the tests](tests/trait-evidence.test.mjs) for assembly against
the unchanged, hash-pinned synthetic roles. It adds one synthetic observation
at revision 2. No measurements or trait claims are added to any real specimen.

```sh
node --test packages/taxonomy/tests/trait-evidence.test.mjs
npm --prefix packages/taxonomy run build
LC_TAXONOMY_EMITTED=1 node --test packages/taxonomy/tests/trait-evidence.test.mjs
```

The [check results](../../tests/evidence/tickets/TAX-001/trait-evidence/contract-test-results.json)
and [input notes](../../tests/evidence/tickets/TAX-001/trait-evidence/provenance.json)
are scoped to this synthetic subset of [DEC-002](../../tests/evidence/tickets/DEC-002/identity-and-evidence-decision.md).
The vocabulary intentionally omits other traits, full color/spectral fields,
mechanics and real capture protocols. The reader cannot verify source truth,
independence, consent or rights. This does not register a workspace package,
migrate persisted data, correct geometry or close TAX-001.

**Uncertainty limit:** The trait reader checks finite nonnegative magnitude,
units, interpretation and agreement with the source. It does not check interval
endpoints. For example, a declared L\* of 55 with a matching half-width of 60
passes even though its interval goes outside [0, 100]. Standard uncertainty is
not necessarily a physical bound. No previous record or rule is changed here.

## Organ-local correction records (AC4 synthetic preview)

`readOrganCorrectionArchive(unknown)` validates `lc-taxonomy-correction-evidence/1`
over the earlier trait ledger. Each authored correction links three separate
versioned sources by ID, revision and SHA-256: the organ definition, the
recoverable base surface and the sculpt instruction. Each source has its own
locator, byte count, origin, conditions and explicit non-grant. The record holds
links and limits, not geometry, executable callbacks or renderer state.

A declaration alone **does not verify bytes or a graph**. The
[test-only consumer](../../tests/evidence/tickets/TAX-001/organ-corrections/witness.mjs)
checks the independent fixture pins and uses the actual core graph parser. It
selects the opaque organ ID `o-22`, not the shared petal name or array position,
then checks the lineage, attachment, cluster and local frame. The `corolla`
symmetry group is the synthetic cluster, not a new containment node. The
definition is explicitly synthetic and rooted in metres. Unknown legacy scale
cannot be converted to metres by this witness. No previous trait becomes
measured and no calibration or real capture is asserted.

`readHealthyCorrectionGains(unknown)` accepts only three finite gains in [0, 1]:
specimen, cluster and organ. Defaults are zero; damage and independent vertex
jitter are off. Stored gain bounds, amplitude, defaults and runtime gain
overrides must use positive zero: a JSON `-0` is rejected, not silently changed
before comparing revision history. UV inputs are sampling coordinates, not
declarations. The test witness maps either zero sign to the same boundary and
returns positive zero for zero displacement, preserving exact restored bytes.

This preview admits one coherent authored layer per organ and
specimen revision, not a stack of layers. Use
`validateOrganCorrectionTransition(previous, current)` to preserve the ledger,
old links and exact declarations. Changed sources or layers need new IDs and a
later study revision; do not apply a previous correction to a new base by name.

### What the fixture proves

On a closed UV square the [base](../../tests/evidence/tickets/TAX-001/organ-corrections/base-v1.json)
is `B(u,v) = (0.02u, 0.05v, 0)` metres. The separate
[instruction](../../tests/evidence/tickets/TAX-001/organ-corrections/overlay-v1.json)
adds only `Δz = A s c o · 16u(1-u)v(1-v)` in the organ frame. Since each
`4t(1-t)` is in [0, 1], the offset is between zero and `A ≤ 0.002 m`.
It vanishes along the entire boundary, including the insertion at (0, 0).
The unchanged XY projection is one-to-one and the +Z component of the tangent
cross product is `0.02 × 0.05 > 0`. Thus this one rectangular height field
cannot fold over or overlap itself. This argument does not extend to arbitrary
meshes, shells, adjacent organs, biological plausibility or real capture data.

A nonidentity Y rotation carries the local +Z displacement to parent −Z.
The parent translation applies to points only. Recovery reads the original
source again and verifies its digest before sampling. It never subtracts a
rounded offset. The [fixture](tests/fixtures/organ-corrections.json) binds
the earlier synthetic ledger without changing the prior examples.

```sh
node --test packages/taxonomy/tests/organ-corrections.test.mjs packages/taxonomy/tests/organ-witness.test.mjs
npm --prefix packages/taxonomy run build
npm run v2:build
LC_TAXONOMY_EMITTED=1 node --test packages/taxonomy/tests/organ-corrections.test.mjs packages/taxonomy/tests/organ-witness.test.mjs
```

Keep pinned input bytes unchanged (including LF endings). See the
[checks](../../tests/evidence/tickets/TAX-001/organ-corrections/contract-test-results.json)
and [provenance](../../tests/evidence/tickets/TAX-001/organ-corrections/provenance.json).
No workspace registration, production evaluator, general recovery service,
approval, public grant or TAX-001 closure is implied.

## Private identity register: exact v1 to v2 bridge

The [four persisted envelopes](tests/fixtures/source-qualified-records.json)
are the previous version for this **fixture** migration. They use
`lc-taxonomy-identity-envelope/1`. The original unversioned history API
in the draft is not that format and is never guessed to be v1. No production
database, taxonomy inventory or application route is migrated.

1. Pass one v1 envelope or a nonempty, dense array to
   `migrateIdentityEnvelopeV1`. For the fixture, select
   `examples.map(example => example.envelope)`, not the surrounding report.
   The new `lc-taxonomy-identity-register/2` retains the v1 records, their
   histories and spellings. Every existing treatment has an exact owner,
   source and provenance link. Only a target has null treatment/assertion
   IDs. Missing classifications remain explicitly unrecorded. Missing route
   decisions are not aliases inferred from taxonomic synonyms.
2. Add separately cited classifications, aliases or typed evidence only by
   supplying a new register to `validateIdentityRegisterTransition` with its
   predecessor. Existing treatment links retain their unclassified baseline;
   they can acquire one declaration, not a succession of silent overwrites.
   Further source decisions need new treatments. This bridge recognizes
   pinned inventory releases, separately cited reviews and synthetic releases.
   Other dispositions stay unclassified. A known rank requires the literal
   matching formal value and a source, provenance and locus. Unknown rank
   requires a reason. Unmapped rank retains its literal. Readers check
   correspondence, **not** whether the source actually makes that claim.
3. Stable local row IDs, canonical specimen slugs and alias spellings must
   not collide in the register. Source identifiers stay scoped to their
   authority and edition. `lookupIdentityRoute` compares exact, case-sensitive
   single-segment spellings. It distinguishes canonical slugs, resolved
   aliases, ambiguity without a winner, and misses. Only authored IDs can be
   targets. A target-only concept cannot be promoted in place. No URL
   decoding, router redirects, tie-breaking, repointing or implicit renames.
4. Each optional attachment is one typed role bundle, trait ledger or
   correction archive with the **identical** authored envelope. Attach the
   outermost layer only. Existing attachments keep their schema and use
   their own revision validators. A botanical variety and a known formal
   rank on the **same specimen and treatment** must agree. A missing, unknown
   or unmapped rank is never filled from a designation. Separate treatments
   may retain conflicting ranks without choosing a winner. Cultivars and
   observed individuals do not dictate the formal rank.
   `readIdentityRegister` validates an exact
   v2 snapshot, not continuity with a previous one.
5. Persist with `serializeIdentityRegister` and read with
   `readIdentityRegister(JSON.parse(text))`. The encoder fixes key order but
   retains array order. Plain `JSON.stringify` alone loses a valid signed
   zero in older role data; this encoder preserves it. Neutral correction
   declarations still reject negative zero. Inputs are plain parsed data,
   not live objects, and duplicate JSON object keys cannot be detected after
   parsing.

The [supplement](tests/fixtures/identity-register.json) leaves Rose and Lily
unresolved. Both Tuberose treatments remain in conflict, without a known
rank. October 13, 2026 is a dossier review date, not a POWO release. All
positive rank, route and nested evidence examples are synthetic.

```sh
node --test packages/taxonomy/tests/identity-register.test.mjs
npm --prefix packages/taxonomy run build
LC_TAXONOMY_EMITTED=1 node --test packages/taxonomy/tests/identity-register.test.mjs
```

See the [schema](../../tests/evidence/tickets/TAX-001/identity-register/identity-schema-check.json),
[checks](../../tests/evidence/tickets/TAX-001/identity-register/contract-test-results.json)
and [source comparison](../../tests/evidence/tickets/TAX-001/identity-register/provenance-review.json).
These are scoped records, not the ticket-level acceptance reports. No
workspace registration, biological adjudication, permission grant, public
package or whole-issue acceptance is implied.
