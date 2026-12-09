# BAS-EPIC: historical evidence index (#19)

This normal-lane index pins the merged receipts for all five children without asserting all five are complete. From this directory, run `python -B index.py` to validate the checked-in JSON using Git objects and `python -B -m unittest test_index` for mutation checks. Use a full clone containing the pinned commits. No package install, network, rendering, or browser is needed.

Every artifact path is relative to that child's root; open it at its evidenceMainCommit. The captureSource is instead the revision the child examined. BAS-001's source map and capture describe ownership, port, toolchain, and package fingerprints. BAS-002's original commands, retries, and diagnostic supplements stay separate: a passing supplement does not replace a failed original. “missing-at-snapshot” means no evidence root was merged at that snapshot, not a verdict or live GitHub issue state.

This partial index does not verify later changes, clear asset rights, authorize publication, close child issues, or sign off M0. GPU and Playwright were not run here. QA-M0 and the two specialist lanes retain their own verdicts. To reconcile subsequent receipts, advance the pinned main commit, add a reader that checks each new child's actual provenance and limitations, regenerate with `python -B index.py --emit > baseline-index.json`, then review the changes and rerun both checks.

At snapshot `46a4c754bfa790acc3bb4dbc8d5f7c598f6e43ce`, the historical
reconciliation has 84 local-geometry, 3 distinct per-head mesh-hash, 15
organ-morphology and 73 pose/morph witnesses. Three subsequent motion cohorts
bring scoped timed-solver coverage to 61 of 87 catalog specimens. These are
counts of distinct kinds of evidence, not equivalent quality or fully validated
flowers. Fresh visual coverage remains zero. BAS-005 now includes the original
hosted commands passing, without erasing original-host failures. Issue closures
are tracked independently on GitHub and are not inferred by this reader.

## Reconciliation reader update

The index now understands the immutable BAS-003 reconciliation separately from
subsequent CPU-motion cohorts. It resolves every non-null witness pointer and
checks historical source/blob digests. Supplemental motion requires the complete
explicit specimen × cage-tier matrix, the frozen source hashes, and steps
0/1/30/60/90. This indexes previously reviewed receipts; it does not rerun the
solver or establish visual similarity. Geometry, organ morphology, pose/morph,
per-head hashes, timed solver states and visual coverage remain separate.

BAS-005's original hosted CPU commands are a distinct record alongside the old
failed CLI runs and alternate-loader runs. Manifest paths are normalized within
the child root, including `hosted/../equivalence/`; escaping the root is rejected.
Hosted command logs, exits, ten timing rows and 600 finite samples are validated.
No browser, GPU, physical-device or performance comparison is inferred.

Issue states are not inferred from artifacts. This file and the JSON are an
immutable evidence snapshot, not a live tracker, acceptance verdict or release
clearance. BAS-003's visual gap and the separate specialist lanes remain open.
