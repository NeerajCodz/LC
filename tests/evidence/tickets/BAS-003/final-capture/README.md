# BAS-003 normal-lane capture integration

Refs #16. The folder name means **final-capture integration**, not acceptance.
This bundles real saved pixels and the exact hosted CPU command with the already
merged geometry/motion receipts. Independent review still decides whether the
explicit omissions are acceptable for BAS-003 and, separately, QA-M0.

## What is actually here

| Evidence | Exact scope | Not established |
| --- | --- | --- |
| [Rose original](images/rose-inspection-1920x1100-dpr1.png) and [Borage original](images/borage-inspection-1920x1100-dpr1.png) | Two unretouched 1920 × 1100 viewport PNGs from frozen V1 `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`; all seven inspection tiles visible for each pilot. | Not 87-species visual coverage, all-angle anatomy, a video, a raw-linear export, a GPU benchmark, or a scientific fidelity pass. |
| [Existing CPU join](existing-evidence.json) | All 87 source-derived slugs point into immutable, already merged receipts. 84 local-geometry witnesses and three distinct per-head mesh-hash witnesses; 61 slugs have scoped timed-solver records. | These dimensions are not interchangeable complete meshes. This join is not a new solver replay or a new geometry capture. |
| [Exact hosted command](hosted/test.stdout) | Literal `pnpm test`, unchanged frozen package script `tsx --test tests/*.test.ts`: 134 test files, 906 pass, zero fail/cancelled/skipped/todo, exit 0. | Not Playwright, real GPU/driver validation, browser correctness, V2 implementation, or automatic milestone acceptance. |
| [Manifest](manifest.json) | Source hashes, actual file hashes/sizes, observed versus source-derived settings, explicit view/stage omissions, and a row for every slug. | Nothing absent is inferred from an aggregate board or from an old test name. |

The other **85 visual rows are unattempted in this documented session**, not
failed or device-blocked. A working LOQ renderer existed for the pilots. This
bundle does not reuse the old “no graphics lane” excuse. Each such row retains
an explicit omission and withheld visual claim for the acceptance reviewer.
No historical document or PW-003 output is relabeled as a fresh normal capture.

## Capture receipt and comparison limits

The capture operator attested a clean frozen checkout and a local development
server on the required port **1607**, Node 24.22.3, pnpm 10.28.2, Next 16.3.4.
The source attestation is distinguished from this integrator's independent byte
and pixel review. No runtime renderer or camera matrices were read back.

The existing `/dev/inspection/` route was used with **Specimen detail, Standard
detail, Botanical palette and Wind study off**. Native DevTools device controls
were set to Responsive **1920 × 1100 CSS pixels, DPR 1, zoom 100%, no throttling**;
Fit-to-window scaled the tool presentation, not the saved pixel dimensions.
Native **Capture screenshot** produced the original viewport PNGs. Rose's saved
file timestamp was `2026-12-09T22:53:56.3298000Z`; Borage's was
`2026-12-09T22:54:38.0584964Z`. These are save timestamps, not an invented exact
simulation time or capture-start measurement.

The actual browser surface was Brave. The alongside-session installed
executable product version was `159.1.101.63`; the runtime engine version and
GPU renderer were **not attested**. “Standard detail” is a selected geometry
quality override, not hardware detection or a performance result.

Seven source-defined tuples are recorded individually in `manifest.json`:
front/full, side/full, 45°/full, macro/full, front/bud, front/half and side/bud.
Standard specimen detail means **high nonmacro / ultra macro**, not one common
geometry tier. The camera uses FOV 36° and per-tile/species bounds fitting.
Therefore the framing algorithm and viewport are comparable, **not identical
camera distances or calibrated physical scale**. Whole-plant tiles retain the
visible stems; the macro intentionally crops lower anatomy and is not a whole
plant image. Requested targeted anatomy views are not implied by that macro.

The manifest separately records source-derived `FlowerPlant` defaults
(scale 1, head origin `rooted=false`, `hashString(type)` seed), disabled entrance
and interaction, and reduced motion. The screenshots are not paired to a CPU
solver frame. Wind-off is an operator/source-setting attestation; the button-only
PNG does not itself prove its state.

Lighting uses the frozen rig with `shadows=false` and `followCursor=false`.
The spotlight is still statically mounted. Tone mapping is source-defined
`NeutralToneMapping`; actual renderer exposure/output-color-space was not
instrumented. PNGs are 8-bit RGBA, fully opaque, with only IHDR/IDAT/IEND chunks,
valid CRCs and no text, EXIF, ICC, sRGB or gamma metadata. They are **display-only**
images, not independently colorimetrically validated output. No raw-linear export
was available in the used fixture/capture operation. The cursor/glow overlay and
Next development indicator are retained. There is no browser chrome, account
information, private path or personal image in either original.

Earlier clipped 1600-pixel/full-page trials and the different normal-page 25%/75%
observations are **excluded**. The manifest records why. They are not counted,
retouched into valid evidence or offered as alternate comparable views.

## Representative motion pointers (R3)

The exact merged capture code, source commit, artifact bytes and JSON pointers
are retained in `existing-evidence.json`. In particular:

- **Borage:** normalized geometry inputs 0/.25/.5/.75/1; constrained full-bloom
  motion states at steps 0/12/22/46 for initial/gust/contact/release. Identity
  plant × authored cluster transforms; no new seed override.
- **Next-ten:** both cage tiers, independently reset rest inputs 1/.5/0/1;
  saved steps 0/8/18. Wind/pulse cease after step 8 but proximity remains 1.
- **Next-specimen:** both cage tiers and the same independent stage order;
  saved steps **8/18 only**. Frame-zero reset is asserted in source, not persisted
  as a frame-zero hash. Proximity also remains 1 during wind/pulse release.
- **Five floral forms:** nonidentity plant × cluster transforms, constrained
  full-bloom steps 0/12/22/46. This is **not rooted-versus-head-origin proof**.
- **Three later solver cohorts:** exact frozen records for 20 additional slugs,
  each with both cage tiers and steps 0/1/30/60/90. The join totals 61, without
  counting geometry-only pose/morph records as timed simulations.

Stage resets are not continuous reverse blooming. The 26 legacy paths without a
merged timed-solver receipt remain explicit; Rose live motion, continuous motion,
rendered contact, origin comparisons and biological calibration are unverified.
No new generic geometry, React shim or copied solver was invented to conceal them.

## Hosted full-suite provenance

[PR #596](https://github.com/NeerajCodz/LC/pull/596) supplied the workflow at head
`7b6325b5ff5a86f7b0a41f38f250b38d78ab481e`; it was independently reviewed and
merged as `2deb4c09b88ee9c0a5d0ad09db1efe895c010c5c`.
[Run 48424882607](https://github.com/NeerajCodz/LC/actions/runs/48424882607), attempt 1,
job `148735687681`, produced artifact `16343099344`. All **13 original text
files** are copied unchanged into `hosted/`; their original checksum file is
preserved. The upstream ZIP's hash and size are recorded without duplicating the
archive. All 137 source fingerprints match frozen Git bytes and all 134 test
files match its root test set.

The full test window was `2026-12-09T22:53:24.793301493Z` to
`2026-12-09T22:56:04.341514056Z`. Node 24.22.3 and pnpm 10.28.2 are recorded in
`hosted/run.json`. stderr is empty. The install log retains the ignored
dependency-build-script warning, and the upstream Actions Node20-to24 notice
remains nonfailure context. No warning was suppressed by altering frozen source,
approving scripts, or running a different test command. Earlier BAS-002 failures
remain historical records rather than being overwritten.

## Verification and acceptance boundaries

From a full clone containing the frozen source and pinned evidence snapshot:

```sh
cd tests/evidence/tickets/BAS-003/final-capture
python -B evidence.py
python -B verify.py
python -B -m unittest discover -s . -p 'test_*.py'
sha256sum -c SHA256SUMS
```

`verify.py` checks actual files and source pointers, the exact catalog join,
per-image dimensions/hash/PNG structure, explicit omissions, hosted log hashes,
source fingerprints and command/result provenance. Mutation tests reject missing
slugs, image/hash/dimension/path errors, wrong view/stage/source, unsupported
visual claims, empty omission reasons and changed command/acceptance claims.
This is **integrity/accounting validation**, not a visual or scientific judge.
The full project suite evidence is the separate exact hosted command above;
no new local full-suite, browser or GPU run is claimed by these Python checks.

| Acceptance item | Evidence now available | Review question / limitation |
| --- | --- | --- |
| AC1 / R1 | Every frozen slug resolves to its existing distinct CPU witness and input/source records. | Sparse local samples/hashes versus assembled geometry remain explicit. |
| AC2 / R2 | Two actual seven-tile pilots, comparable preset/settings, display metadata and itemized omissions. | Decide sufficiency of 85 unattempted species and missing views/stages/raw output; no full-catalog visual claim. |
| AC3 / R3 | Exact fixture controls/state pointers, reset semantics and 61 scoped solver species. | Uncaptured live/origin/continuous behaviors and 26 legacy solver omissions remain explicit. |
| AC4 / R4 | One row per slug; prior receipts versus these two new visual originals distinguished. | No historical/PW output is substituted for new pixels or scientific evidence. |

Only LC-owned app screenshots and synthetic/public repository evidence are
included under the owner's authorization. This does not clear third-party asset
rights, establish a release license, authorize registry publication or replace
the separate rights review. BAS-003 acceptance and QA-M0 signoff remain separate
independent decisions; there is no automatic issue-closing keyword in this change.
