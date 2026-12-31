# BAS-EPIC: historical evidence index (#19)

This normal-lane index pins the merged receipts for all five children without asserting all five are complete. From this directory, run `python -B index.py` to validate the checked-in JSON using Git objects and `python -B -m unittest test_index` for mutation checks. Use a full clone containing the pinned commits. No package install, network, rendering, or browser is needed.

Every artifact path is relative to that child's root; open it at its evidenceMainCommit. The captureSource is instead the revision the child examined. BAS-001's source map and capture describe ownership, port, toolchain, and package fingerprints. BAS-002's original commands, retries, and diagnostic supplements stay separate: a passing supplement does not replace a failed original. “missing-at-snapshot” means no evidence root was merged at that snapshot, not a verdict or live GitHub issue state.

This partial index does not verify later changes, clear asset rights, authorize publication, close child issues, or sign off M0. To reconcile subsequent receipts, advance the pinned main commit, add a reader that checks each new child's actual provenance and limitations, regenerate with `python -B index.py --emit > baseline-index.json`, then review the changes and rerun both checks.

The index pins main commit `5334a3d40f11d7391186a3b6de82b4c2f92ddcbe`.
Its frozen workload is still `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`.
The previously indexed geometry and motion counts did not change: 84
local-geometry, 3 distinct per-head mesh-hash, 15 organ-morphology, 73 pose/morph,
and 61 timed-solver witnesses across 87 catalog specimens. Each is a distinct
kind of evidence, not a count of fully validated flowers.

## Lane owners and historical scope

| Lane | Evidence owners | Gate | Indexed scope |
|---|---|---|---|
| Normal | BAS-001 through BAS-005 (the five child roots in the index) | [QA-M0 #147](https://github.com/NeerajCodz/LC/issues/147) | Separate child receipts only; no normal gate verdict. |
| GPU | [GPU-001 #84](https://github.com/NeerajCodz/LC/issues/84), [GPU-002 #85](https://github.com/NeerajCodz/LC/issues/85), [GPU-003 #86](https://github.com/NeerajCodz/LC/issues/86) | [GPU-G0 #100](https://github.com/NeerajCodz/LC/issues/100) | `not-run` in indexed evidence. |
| Playwright | [PW-001 #119](https://github.com/NeerajCodz/LC/issues/119), [PW-002 #120](https://github.com/NeerajCodz/LC/issues/120), [PW-003 #121](https://github.com/NeerajCodz/LC/issues/121) | [PW-G0 #138](https://github.com/NeerajCodz/LC/issues/138) | `not-run` in indexed evidence. |

The specialist links identify owners and gates, not evidence of execution or
the live state of those issues, tools or devices. No specialist result blocks or
passes QA-M0, and BAS-EPIC adds no prerequisite, combined result or signoff.

The [BAS-005 §21.4 workload table](https://github.com/NeerajCodz/LC/blob/5cac1c0dd630837a4a16dae8b92820b515f5b29e/tests/evidence/tickets/BAS-005/README.md#L13-L22)
separates the isolated CPU step measurement from unmeasured workloads.
The [public BAS-004 audit summary](https://github.com/NeerajCodz/LC/blob/4a136680de2451bcb3a043b9ccb6924dcb216b9a/tests/evidence/tickets/BAS-004/README.md)
records unresolved rights without exposing the private archive or granting clearance.

## BAS-003 display and hosted CPU receipts

- [Final capture (#600)](../BAS-003/final-capture/manifest.json) contains
  the source-bound Rose and Borage pilot images and the archived frozen
  [GitHub Actions run](https://github.com/NeerajCodz/LC/actions/runs/48424882607).
  Its literal `pnpm test` command ran 134 test files and recorded 906 passed,
  zero failed/skipped/cancelled/todo and exit 0. The index points to its
  original logs, which are distinct from BAS-005's benchmark and behavior
  commands. BAS-002's original failed `pnpm test` and blocked
  `pnpm flowers:check` both still show exit 1; their retry and supplement
  records remain separate.
- [Visual addendum (#602)](../BAS-003/visual-addendum/manifest.json) records
  visible rendered Lotus, Orchid, Sunflower and Lily boards, plus the first
  clipped Lotus and blank Lily and Hoya attempts. The combined accounting
  is **6 with a visible render, 1 attempted blank-only (Hoya), and 80
  unattempted**. The operator-reported Hoya retry supplied no new image
  and does not diagnose a cause. The two pilots and seven recovered PNGs
  remain in their respective BAS-003 roots; no images are copied here.
- These static display receipts do not cover all requested angles, anatomy,
  bloom stages, raw-linear data, or live motion. The addendum reports its
  frozen source; it does not independently attest a clean worktree at capture
  or matched runtime settings. A blank attempt does not establish that a
  species is unrenderable. No scientific realism, BAS-003 or QA-M0 acceptance,
  GPU, or Playwright pass is inferred.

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

Issue states are not inferred from artifacts. The indexed receipts and
`baseline-index.json` form an immutable evidence snapshot, not a live tracker,
acceptance verdict or release clearance. BAS-003 still has visual gaps.

## Later public reports, outside the indexed snapshot

These December 11, 2026 reports describe independent reviews of privately
retained 1920 × 1100 PNG originals. The links are report pointers, not publicly
inspectable image receipts or inputs to `baseline-index.json`. The historical
accounting above is unchanged.

- **Crown Imperial:** [Display capture report](https://github.com/NeerajCodz/LC/issues/16#issuecomment-7616445895).
  The report covers seven standard panels and a separate axial/oblique
  bell-interior board. The first magnified, clipped standard attempt remains
  recorded as failed. Macro and interior framing crops surrounding anatomy.
- **Hoya:** [Display retry report](https://github.com/NeerajCodz/LC/issues/16#issuecomment-7616673513).
  The report covers seven rendered standard panels, not the single-floret
  study. The earlier blank attempt remains recorded; this retry neither
  identifies a cause nor establishes a defect fix.
- **Wishbone Flower (Torenia):** [Bounded display report](https://github.com/NeerajCodz/LC/issues/16#issuecomment-7616868122).
  The seven standard panels are nonblank but underframed, including the
  labelled macro panel. The separate full and bud single-floret studies crop
  neighbouring anatomy. Neither board establishes settled macro framing or
  detailed morphology parity.

These are static, display-converted observations. Where reported, wind-off,
device pixel ratio and browser zoom are operator-recorded rather than
independently measured renderer state. The index does not revalidate the
private originals. The reports establish no raw-linear output, reproducible
live motion, scientific-realism validation, specialist-lane result, publication
clearance, issue acceptance or QA-M0 signoff.
