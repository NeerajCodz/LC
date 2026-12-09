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
