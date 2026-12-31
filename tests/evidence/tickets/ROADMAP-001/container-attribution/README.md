# Curated container attribution (draft supplement)

Refs #174. This preserves **one** manually read, container-explicit scope
association without changing the parent crosswalk, direct-reference counts or
dependency graph. It is not a general parent-inheritance algorithm.

`MAT-003` (#106) has no parsed direct §24.2 reference. `MAT-EPIC` (#107)
explicitly assigns its workstream to M3.2 at body line 22 and names MAT-003's
multi-light/color comparison output at line 28. Together, those statements
support the curated **container-explicit** label. They do not make the leaf a
direct reference, prove deliverable/exit-intent equivalence, or validate the work.
MAT-001 and MAT-002 already have direct references and are not counted again.

GEO-003 (#77) and GEO-004 (#78) stay unresolved. GEO-EPIC (#83) lists them but
has multiple work packages and does not uniquely allocate these outputs. A
parent mention or title similarity is insufficient. The two unresolved records
are deliberate controls, not a complete inventory of unresolved tickets.

## Source and review boundary

The base is #592 commit `b8c9e64bbb2b96534c597b6eb1f9285d5926a8cc`.
Five public issue bodies were re-read; their body hashes match that crosswalk's
sanitized snapshot. The ledger retains issue URLs, observation metadata, body
hashes, and two exact public source lines with 1-based positions and hashes.
Positions belong to the hashed body, not an immutable GitHub line URL. No
private plan, source-body dumps, comments, or new issue edits are included.

The association is a human/agent-curated reading which needs independent
review. Offline validation checks identities, unique/single-package scope,
anchor integrity, the named child, lane separation, collisions and uncertainty.
It cannot interpret arbitrary natural language or prove that matching hashes
came from GitHub. Optional raw verification checks source body/line identity
against separately supplied public issue records. Reviewers must assess the
actual scope statements; changing text and recomputing its hash is not review.

## Checks

From this directory, Python 3 standard library only:

```sh
python3 -B -m unittest -v test_attribution.py
python3 -B validate.py
# Optional independently collected raw issue records, kept outside the repo:
python3 -B validate.py --raw-issues /path/to/public-issues.json
```

Six methods cover the narrow positive, no mutation of direct coverage,
duplicate/conflicting mappings, stale sources, wrong/missing anchors,
parent-only/direct promotion, mixed lanes, ambiguous packages, double counting,
and missing/duplicate/changed raw sources. A stub first failed all five original
methods (16 assertions); after implementation all pass. The raw-source check
also passed against the fetched five public records. The nine existing
crosswalk tests remain separate. No product, browser, GPU or Playwright checks
are performed by this metadata-only supplement. Keep #174 open and #592 draft.
