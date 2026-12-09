# BAS-EPIC: historical evidence index (#19)

This normal-lane index pins the merged receipts for all five children without asserting all five are complete. From this directory, run `python -B index.py` to validate the checked-in JSON using Git objects and `python -B -m unittest test_index` for mutation checks. Use a full clone containing the pinned commits. No package install, network, rendering, or browser is needed.

Every artifact path is relative to that child's root; open it at its evidenceMainCommit. The captureSource is instead the revision the child examined. BAS-001's source map and capture describe ownership, port, toolchain, and package fingerprints. BAS-002's original commands, retries, and diagnostic supplements stay separate: a passing supplement does not replace a failed original. “missing-at-snapshot” means no evidence root was merged at that snapshot, not a verdict or live GitHub issue state.

This partial index does not verify later changes, clear asset rights, authorize publication, close child issues, or sign off M0. GPU and Playwright were not run here. QA-M0 and the two specialist lanes retain their own verdicts. To reconcile subsequent receipts, advance the pinned main commit, add a reader that checks each new child's actual provenance and limitations, regenerate with `python -B index.py --emit > baseline-index.json`, then review the changes and rerun both checks.

At this snapshot #16 has CPU specimens only; its missing list is about CPU samples, not visual, motion, or publication acceptance. #17 exposes only the archive digest as reported in its public receipt. #18 preserves both failed preferred commands and alternate-loader results. Issue closure is separate: #14, #15, #17 were closed and #16, #18 open at reconciliation.
