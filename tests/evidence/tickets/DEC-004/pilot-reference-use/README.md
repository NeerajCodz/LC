# DEC-004: Rose and Borage reference-use provenance

Partial factual evidence for #59. The immutable source is `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`. No product code, source reference material, permission record or other rights-register row is changed.

## What this adds

Eight selected source-use rows distinguish botanical citations, taxonomic labels/identifiers, procedural parameters and unresolved contributor/permission provenance. Every row has full-file Git/SHA-256 identities and line-range hashes, with public links to the frozen repository. The receipt contains identifiers and original summaries, not copied source paragraphs or external media.

- Rose has a genus-level botanical citation and a catalog ornamental label. The frozen notes themselves leave taxonomic clarification open. Neither establishes a precise taxon, a permission grant, or the origin of every line of implementation.
- Borage's dossier records named sources and WFO/IPNI identifiers separately from construction, pigments and unmeasured mechanics. Several named floristic treatments lack direct links in the selected prose; that attribution limitation remains explicit. No current external taxonomic status or dataset license was checked here.
- Numeric geometry, foliage and pigment definitions are linked to the implementation as procedural choices. The dossier's word “authored” is not a contributor authorization or proof of originality.
- The six selected Rose/Borage implementation modules declare 32 direct imports. Their ordinary local file targets are resolved against the frozen Git tree, yielding 22 distinct pinned files overall. Four import declarations name external packages. Type-only declarations remain marked; this is **not** a transitive graph, runtime reachability analysis or shipped-dependency inventory.

No row is classified as detected copied/embedded material. This limited inspection does not determine whether such material exists elsewhere, nor prove its absence or originality. No images, capture data or external page contents were downloaded. A full copyright audit would require evidence outside this scope.

## Disposition

All selected uses retain `ownership: unverified` and `redistribution: unresolved-not-granted`. These describe this receipt's evidence, not a finding that an actual right cannot exist. The existing MIT choice for supported LC-owned code is unchanged. It does not grant downstream model, texture, definition, dataset or reference reuse. Applicable contributor authorization, source-specific attribution/permission, asset reuse choices and qualified advice remain separate questions.

This evidence does not clear public distribution, produce visual or mechanical validation, or close DEC-004. Unresolved entries are permissible records of a gap; the purpose is not to expand this ticket into endless release clearance work.

## Reproduce

From any repository checkout containing the frozen Git objects:

```sh
python -B tests/evidence/tickets/DEC-004/pilot-reference-use/capture.py > /tmp/pilot-receipt.json
cmp /tmp/pilot-receipt.json tests/evidence/tickets/DEC-004/pilot-reference-use/receipt.json
python -B tests/evidence/tickets/DEC-004/pilot-reference-use/capture.py --check /tmp/pilot-receipt.json
python -B -m unittest discover -s tests/evidence/tickets/DEC-004/pilot-reference-use -p 'test_*.py' -v
```

The scanner reads frozen Git objects, not potentially edited working files, executes no app code, contacts no network and writes only stdout. The selected-source and anchor declarations are intentionally curated, not an automated interpretation of legal meaning. Direct-import parsing is deliberately limited to this pinned syntax and fails on missing/ambiguous ordinary-file targets. Independent review must assess whether the selected anchors actually support each summary.

## Verification recorded

- Seven scoped test methods passed; controls reject unsafe paths, missing/ambiguous anchors, altered source/anchor hashes, wrong line ranges or dependency targets, omitted/duplicated rows, and rights promotion.
- Two independent capture processes emitted byte-identical receipts; fresh `--check` matched.
- `git diff --check` passed.
- Root `npm test` was attempted in the isolated checkout but stopped at `tsx: not found` (exit 127). No root-suite pass is claimed. No production code changed.
- GPU, Playwright, browser and image-generation checks were not run and are not evidence for this slice.
