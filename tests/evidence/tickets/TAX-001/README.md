# TAX-001 · Identity and evidence checks

The three reports here describe the private TypeScript candidate for
[#189](https://github.com/NeerajCodz/LC/issues/189). Start with the
[schema and migration](identity-schema-check.json), [test results](contract-test-results.json)
and [provenance comparison](provenance-review.json). Each identifies its
component reports. Earlier component records are dated evidence, not competing
current schemas or an instruction to replace a newer result. Use the current
[package notes](../../../../packages/taxonomy/README.md) and the
[adopted identity decision](../DEC-002/identity-and-evidence-decision.md)
for the distinctions between claims, evidence and identity.

- **TypeScript** is the only implementation under consideration for the
  package. The private emitted-file probe uses a direct relative import.
  Neither that probe nor the scoped boundary manifest registers a workspace,
  adds a public export, changes application routes or verifies hosted CI.
- **Historical Python** is test evidence from
  [#586 at 8e143fbc](https://github.com/NeerajCodz/LC/tree/8e143fbc5531ed5df3953d2fdfc14bc9f54ef710/tests/evidence/tickets/TAX-001).
  The original [schema](prior-proof/586/schema.json),
  [checks](prior-proof/586/checks.json) and [origins](prior-proof/586/origins.json)
  are retained byte-for-byte under archival names. The Python files and
  [conflict fixture](conflict-history/README.md) remain in place. They are
  not package imports, a migration source, an alternate validator for current
  records or evidence of real measurements.
- The old gate statements below and in the conflict notes describe the
  original draft. #51, #57 and #147 have since closed. Their limited scope
  does not itself approve this candidate, any biological identification or
  reuse rights. The Python draft still lacks AC4. The later TypeScript proof
  covers **one synthetic rectangular patch**, not general reconstructed
  geometry. No application cutover or release is asserted.

## Reproduce locally

Use the repository's existing dependencies, Node 24, Python 3, Git, LF fixture
bytes and historical objects `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5` and
`8e143fbc5531ed5df3953d2fdfc14bc9f54ef710`. A shallow checkout without these
pins is not sufficient. A missing pin is a failure, not a skipped assertion.
Run from the repository root:

```sh
npm --prefix packages/taxonomy run build
npm run v2:build
node --test packages/taxonomy/tests/*.test.mjs packages/taxonomy/tests/plan/*.test.mjs
LC_TAXONOMY_EMITTED=1 node --test packages/taxonomy/tests/identity-records.test.mjs packages/taxonomy/tests/specimen-roles.test.mjs packages/taxonomy/tests/trait-evidence.test.mjs packages/taxonomy/tests/organ-corrections.test.mjs packages/taxonomy/tests/organ-witness.test.mjs packages/taxonomy/tests/identity-register.test.mjs
node --test tests/evidence/tickets/TAX-001/acceptance.test.mjs
npm run test:taxonomy
PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s tests/evidence/tickets/TAX-001 -p 'test_*.py' -v
PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s tests/evidence/tickets/TAX-001/conflict-history -p 'test_*.py' -v
```

The last two commands are separate because discovery in the parent does not
descend into the hyphenated child directory. The detached consumer uses a fresh
temporary directory for just the private manifest, ESM, declarations and
consumer code. The compiler runs outside it. The reader neither visits fixture
locators nor grants rights. The current checks do not require GPU rendering.

---

**Historical #586 README follows verbatim.** Its references to the three
original reports mean the archived bytes linked above, not today's reports.

# TAX-001 identity fixtures: draft preparation only

Refs #189. **Do not merge, promote or close #189:** #51/#57 and M0 are not approved. This directory is an isolated executable proposal, not `packages/taxonomy`, an approved schema, production migration or biological certification. Draft inputs are pinned in `identity-schema-check.json`; they are not imported or modified.

`identity.py` validates a deliberately small one-specimen fixture bundle. `fixtures.py` separates a taxon concept, LC specimen, bounded authored variant, observed individual, compiled asset and target-only inventory entry. The `rose` slug is preserved but no real taxon or cultivar is assigned. The accepted concept, measurements, individual and assets are explicitly synthetic, not observations about Rose. `fixture://` references resolve to the corresponding synthetic reference records in that file; no captured data or external license claim is implied.

The tests exercise explicit unknowns, all five evidence statuses, unsupported claims, alias/ID collisions, extra taxonomy fields (including nested renderer state), dangling links and classification revision preserving both ID and slug. Existing compiled asset provenance remains attached to its original specimen revision. A new taxon revision does not rewrite that history.

Run from the repo root:

```sh
PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s tests/evidence/tickets/TAX-001 -p 'test_*.py' -v
PYTHONDONTWRITEBYTECODE=1 npm run test:taxonomy
```

The baseline source hashes and comparison observations are in `provenance-review.json`. Draft validation is structural; it cannot establish whether references truly support a biological assertion. Source/capture vetting is still required. AC4 organ-frame corrections, recoverable source surfaces and healthy variation validation are deliberately **not implemented**. Full multi-source conflicts, E4 sampling/instrument protocols, integration with the eventual neutral core and a production migration runner remain pending. No GPU/browser work or package changes are included.

## Review regression controls

Taxonomy names and synonyms require nonempty text, so nested state cannot be smuggled through name values. This restricted draft accepts only E1 descriptive identification references for a cultivar designation; E0 inspiration, E2 imagery and E3/E4 calibration-only records cannot establish that identity. An E1 label is still not proof of suitable source content: independent source review remains required. Measured values must be finite numbers (not booleans, strings, dictionaries, NaN or infinities). Negative, zero and positive finite values remain structurally allowed because trait-specific physical domains are not defined by this prototype.
