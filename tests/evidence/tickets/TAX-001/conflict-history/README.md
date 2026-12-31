# Synthetic conflict history, draft only

Refs #189, R1/R5 and AC1/AC5 preparation. This isolated prototype follows the identity-separation proposal in DEC-002 draft #578 at `735e106c0383d36c0fe98ae2ae90a6f6f2b0a922`. It does not approve that decision or claim full acceptance. #51/#57/M0 remain gates.

The two source authorities, identifiers, names/statements, versions, plant ID and artifact are **invented fixture data**. `fixture://` denotes those inline synthetic records, not retrieved publications or botanical evidence. There is no WFO assignment, source-content certification, biological claim or actual distributed asset.

A snapshot records source-versioned assertions and explicit unresolved conflicts. Revision validation requires the same stable specimen ID/slug, preserves every prior assertion, conflict and artifact record verbatim, and permits additions. An old artifact remains linked to the original specimen revision. Missing sources, duplicated assertion IDs, dangling/repeated conflict links and silent rewrites are rejected. The validator has no automatic winner, veto or synonym-direction inference. A legitimate correction would require a future explicit append-only correction event; it cannot silently replace the original assertion. This draft intentionally cannot resolve a conflict.

Run separately from the parent fixture suite (Python discovery does not recurse into this hyphenated directory):

```sh
PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s tests/evidence/tickets/TAX-001/conflict-history -p 'test_*.py' -v
```

This is not a canonical schema or migration service, does not validate a complete evidence graph, does not address E4 protocols, and does not fulfill AC4 correction correspondence/healthy geometry variation. No package/config edits or GPU/Playwright work.
