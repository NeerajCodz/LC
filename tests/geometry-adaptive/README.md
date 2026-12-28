# GEO-006 paired CPU experiment

This opt-in test compares uniform vs stage-aware axial sampling of one Rose
petal and two Borage surfaces. It compares equal output and a shared
planning-plus-emission budget, and checks the source-evaluation ledger,
semantic UVs, periodic wrap, and direct held-out bloom geometry at 5/16.
It does not measure physical dimensions or renderer
performance, certify a flower, approve a release, or close issue #80.

## Run

Use the repository's locked dependencies: Node 24, tsx 4.23.13 and Three
0.185.0. The test uses Git objects, not branch names or a copy of another PR's
code. Imported worktree sources must match the pinned blob exactly or use its
Git-converted CRLF representation. The test does not fetch objects, write
report files or modify the worktree.

From the repository root, provision any **missing** pins yourself. The PR
ref is public but can move. If its tip differs from the pinned commit,
stop rather than testing a replacement.

```sh
(
  set -eu
  export GIT_NO_LAZY_FETCH=1 GIT_NO_REPLACE_OBJECTS=1
  lc=https://github.com/NeerajCodz/LC.git
  base=d0d365e56b837539a27552d880d9fbaa3a5e09e8
  rose=80ebe6ab172f152fc0486e2028834d9051b38ac1

  if ! git cat-file -e "$base^{commit}" 2>/dev/null; then
    git fetch --no-tags --depth=1 "$lc" "$base"
    test "$(git rev-parse --verify FETCH_HEAD)" = "$base"
  fi
  if ! git cat-file -e "$rose^{commit}" 2>/dev/null; then
    git fetch --no-tags --depth=1 "$lc" refs/pull/609/head
    test "$(git rev-parse --verify FETCH_HEAD)" = "$rose" || {
      printf '%s\n' 'PR #609 changed: expected pinned 80ebe6ab.' >&2
      exit 1
    }
  fi
  git cat-file -e "$base^{commit}"
  git cat-file -e "$rose^{commit}"
  TSX_DISABLE_CACHE=1 node --import tsx --test tests/geometry-adaptive/paired.test.ts
)
```

The nested entry is not selected by the default `tests/*.test.ts` glob.
The normal test run does not print measurement data. After provisioning the
pins, opt in to one JSON document on stdout with the same assertions and
comparison, without the Node test reporter:

```sh
TSX_DISABLE_CACHE=1 node --import tsx tests/geometry-adaptive/paired.test.ts --geo006-report
```

This command does not write an evidence file. It emits the document only
after the assertions complete. Read `inputs` and `protocol` for the pinned
source and evaluator hashes, fixture settings, sampling and scoring method,
and runtime versions. Each `results` entry contains the equal-output grids
and the `equalBudget` uniform grid (compared with the same adaptive grid),
per-stage errors and coverage, seam/landmark checks, topology and position hashes,
held-out point correspondence, worst stage and UV by metric, the call
ledger and the decision. `null` seam error means the fixture is not periodic.
The AABB frame is sampled on the training poses, not a bound over all
continuous poses. Projected error uses orthographic XY/ZY at 80% of a
1024×1024 viewport per fixture, not macro-camera or rendered-image evidence.

## Offline visual review

After provisioning the same pins, save a diagnostic SVG outside the worktree:

```sh
TSX_DISABLE_CACHE=1 node --import tsx tests/geometry-adaptive/paired.test.ts --geo006-review-svg > "${TMPDIR:-/tmp}/geo006-review.svg"
```

This flag is separate from `--geo006-report`. The SVG is written to stdout
only after the same assertions pass and the re-emitted topology and
first-cast position hashes match the scored meshes. The SVG stores those
hashes on each panel's path; the visualization calls are outside the
measured work ledger. Keep the saved SVG local.

Open the sheet offline. For each fixture, compare the equal-output uniform
grid and the adaptive grid, then compare the adaptive grid against uniform
at the shared work cap. The lobe reuses the same uniform grid in both
comparisons. Each stage (closed, partial, open, and direct held-out 5/16,
not the key blend) has XY and ZY wireframes, with identical centering and
magnification within each fixture. Look for differences in contour, fold
and sample distribution in both views and consult the JSON scores for
error and work. All triangle edges are shown through the midsurface, so
projected overlap does not itself establish a crack or a join. The sheet
does not show shell thickness, whole plants or independent neighbor
patches. Teeth and pressure poses are absent from the tested inputs.

This diagnostic is not a replacement for the authored flower models or
evidence of rendered fidelity. Record manual observations separately from
the automated JSON receipt, with the reviewer, date, fixture, stage, view,
comparison and any limitations. The recorded Windows receipt predates
this opt-in and does not record a visual review. Generating the sheet is
not a review or completion of issue #80.

## What the checks establish

- Rose uses the authored first radial petal (layer 0, seed 1234); dedicated
  Borage uses cluster 1's first lobe and periodic fused tube. The candidate
  changes V rows only. Floors (U × V segments) are 20 × 28 for Rose and
  12 × 16 for both Borage surfaces; at equal output both samplers use 12 × 20
  for the lobe and 20 × 16 for the tube. The report lists locked loci by
  fixture. They include sides, root/tip-end rows and sampled midline or
  midrib on the petal surfaces, lobe shoulder/acumen stations, and the
  tube's rings, five lobe-facing stations and periodic seam. They do not
  establish tooth or vein fidelity, pressure-zone behavior or attachment fit.
- Each sampler keeps its own shared UV/index lattice and fixture ID at
  closed (0), partial (1/2), open (1), and withheld partial (5/16). The
  tensor-grid and incidence assertions check conformity within each surface,
  not between separately modeled organs. At 5/16 a fresh source sample is
  scored, and the vertex interpolation from 0 to 1/2 is compared separately.
  The tube's direct stage trajectory is linear; it does not establish
  nonlinear interpolation fidelity. Pressure poses, topology-changing
  growth and distinct LOD transitions are `not-run`. Do not force
  topology-changing growth into these standard morph sequences.
- The XYZ first-cast bounds are `2e-7`, `1e-7` and `2e-8` in fixture order,
  in authored units. These are numerical roundoff limits scaled to the
  inputs, not visual or tissue-thickness limits. Paired comparisons allow
  twice each cast bound for both sides' rounding, normalized by the
  fixture's reference diagonal or converted to pixels as appropriate.
  The `0.001°` angle slack is numerical only, and the Borage tube's
  `1e-15` seam check allows trigonometric roundoff at one full turn.
- Equal output size is not equal evaluation work. Adaptive scouting adds
  source calls; the comparison charges planning plus emission and itemizes
  probe/scoring, verification and shared view-frame costs separately.
  The shared-cap arm spends at most adaptive planning plus emission on
  uniform emission, keeping U, the floors, exact locked V stations, all
  stages and all score sites fixed. It takes the largest admissible uniform
  V segment count. Uniform can reach 37 segments for Rose (69 calls unused)
  and 20 for the tube (52 unused). The lobe can afford up to 31 segments
  before the station constraint, but the next grid that contains both
  0.25 and 0.35 needs 40. Its original 20-segment grid is the best uniform
  within budget and its scores are reused (585 calls unused). No calls are
  added to pad these residuals; none of the pairs has exactly equal work.
  Score tables are separate from eligibility: adaptive must improve the
  worst spatial maximum beyond roundoff slack without regressions beyond
  slack or a normal-coverage change. Qualifying at the cap would not
  establish an improvement at no greater observed work. A separately
  justified higher-detail comparison is `not-run`. Retaining uniform does
  not certify its surface normals. None of the counts is a GPU measurement.

Preserve the authored source independently of target tessellation. These
organ-midsurface checks address contour/fold approximation and selected
landmark curves, not whole-plant habit, leaf/stem structure, assembly or
inflorescence fidelity. They do not justify added subdivision, random
microstructure, new texture resolutions or subpixel claims.

The [Windows replay receipt](../evidence/tickets/GEO-006/windows-study.json)
records the sampled errors, work and numerical slacks. No adaptive candidate
qualified at the shared work cap, so retain uniform for the tested inputs.
The paired XY/ZY wireframe review covered all four samples of all three
fixtures. It showed the nonuniform row concentration on the Rose and lobe
and clear strips of coarse spacing in the adaptive tube. The two uniform
lobe columns match because the work-cap arm reuses the station-preserving
grid. The visual review supports the scope of the mesh comparisons; it does
not establish shell or assembly conformity. The reviewed SVG SHA-256 is
`f3d21edcf0e69838946c895bf5b5a71b260998dedd4ab739adc960ea892f56a9`.
See [the §15.2 guardrail dispositions](../evidence/tickets/GEO-006/optimization-guardrails.json)
for the distinction between experiment assertions and downstream compiler
requirements. Neither record is a production or fidelity approval.
