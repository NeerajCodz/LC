# BAS-003 visual addendum: recovered original display captures

Refs #16. Supplemental evidence after [PR #600](https://github.com/NeerajCodz/LC/pull/600),
merged as `6f625d0b9738a8942c8a171ff188c22839996bbd`. This directory leaves the
immutable [`final-capture`](../final-capture/README.md) bundle unchanged.
**This is not a new rendering run, full R2 coverage, or BAS-003/QA-M0 acceptance.**

## What these files establish

Seven original, unretouched viewport PNGs were recovered on December 10 from the
December 9 normal-lane inspection session. Four show additional distinct species
in all seven inspection tiles; three preserve partial or blank attempts. The
positive files do not erase the negative observations.

| Species / original | Saved-file time, 2026-12-09 UTC | Pixel observation | Accounting |
| --- | --- | --- | --- |
| [Lotus initial](images/lotus-inspection-1920x1100-dpr1.png) | 23:04:47.4421421 | Flowers visible in seven tiles, but macro panel extends beyond right viewport edge. | Partial framing; not a complete board. |
| [Lotus reloaded](images/lotus-inspection-1920x1100-dpr1-reloaded.png) | 23:05:58.5474386 | Seven rendered tiles; macro lower stem meets bottom boundary. | One new rendered species. |
| [Orchid](images/orchid-inspection-1920x1100-dpr1.png) | 23:06:25.9344645 | Seven rendered tiles; macro crops lower foliage. | One new rendered species. |
| [Sunflower](images/sunflower-inspection-1920x1100-dpr1.png) | 23:06:55.4157429 | Seven rendered tiles; macro crops lower stem/foliage. | One new rendered species. |
| [Hoya blank](images/hoya-inspection-1920x1100-dpr1-blank.png) | 23:07:30.3817518 | Hoya selection and panel labels visible, no flower pixels. | One attempted-blank-only species; not proof it is unrenderable. |
| [Lily blank](images/lily-inspection-1920x1100-dpr1-blank.png) | 23:08:00.1527174 | Blank tiles and the Next development badge reading **2 Issues**. Cause not verified. | Negative observation retained, no added rendered species. |
| [Lily reloaded](images/lily-inspection-1920x1100-dpr1-reloaded.png) | 23:08:35.2735187 | Seven rendered tiles. | One new rendered species, not proof of a fixed root cause. |

These are original filesystem save timestamps, **not exact frame/simulation
capture times**. “Reloaded” is the original operator filename designation, not a
claim that this integration reran the application. The first Lotus layout is
visibly different; equal output dimensions alone do not establish equal framing.

### Coverage overlay, not a replacement baseline

The base bundle contains 87 frozen catalog slugs and two rendered pilots, Rose
and Borage. This addendum joins by slug, not by number of files:

- **6 distinct rendered:** Rose, Borage, Lotus, Orchid, Sunflower, Lily.
- **1 attempted blank only:** Hoya.
- **80 unattempted:** the base catalog minus those seven distinct slugs.

`manifest.json` records the five changed species and explicit disjoint sets;
`check.py` computes the remainder against the hash-pinned base manifest. Every
unlisted slug remains **unattempted**, not silently classified as unavailable.
The existing CPU/geometry/motion receipts and their limitations are unchanged.
No flower has been added to the product catalog by this change.

## Provenance and comparability boundaries

The prior operator reported capture from the frozen revision
`6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, via native DevTools viewport screenshots
of `/dev/inspection/` in Brave on Windows. The integrator independently checked
the recovered bytes and visible content, **not the live server**. A later
read-only operator check at `2026-12-10T04:51:28.7497445Z` found that same detached
HEAD; Git ownership restrictions prevented a fresh clean-worktree check. That
later observation does not attest the exact worktree or runtime at capture.
No safety setting was changed for the check.

All seven images actually decode to **1920 × 1100**, 8-bit RGBA with opaque alpha.
The visible selectors read **Specimen detail / Standard detail / Botanical
palette**, matching the two pilots' visible labels. The tile labels are front,
side, 45-degree and macro at full input, front at bud/half, and side at bud.
These labels do not measure actual solver poses. Wind off and DPR 1 were reported
by the original operator; neither filenames nor these PNG labels independently
verify runtime wind, DPR, CSS viewport or zoom.

The source-defined camera fitting, lighting, tone mapping and seed defaults in
`final-capture` remain source context. This recovery did not measure camera
matrices/distances, renderer version, GPU, physical scale, solver time or output
color space. Per-species/tile bounds fitting is not identical camera distance.
No cross-renderer, scientific-realism or performance result is implied.

All seven originals were visually inspected for private content and decoded
without image modification. They contain LC app content only, no browser chrome,
accounts or private paths. Cursor/glow and development indicators remain intact.
PNG CRCs are valid, only IHDR/IDAT/IEND chunks are present, and no ancillary text,
EXIF, ICC, sRGB or gamma metadata or trailing bytes are present. This is
**display-converted evidence**, not raw-linear or colorimetrically validated
output. Exact original SHA-256 and byte sizes are retained in the manifest and
checksum file. No raw private recovery receipt is included.

## Later Hoya retry: separate, report-only

On December 10 the operator reported that an isolated tab displayed
**Interactive 3D is unavailable**. After one reload, reselecting Hoya/Standard,
and one explicit retry, the fallback remained. Native capture was unavailable,
so **no new PNG was produced**. This report does not count as another visual
artifact or species, identify a root cause, or prove Hoya cannot render. No
browser, Playwright or GPU operation was performed by this integration task.

## Remaining omissions

All six rendered species still lack parts of the requested deep inspection:
back/overhead, targeted underside/reproductive/leaf/stem views, 25%/75% stage
receipts, raw-linear output and rendered wind/contact/origin comparisons. A
seven-tile board is not all requested views. Head macros are not whole-plant
captures; lower-anatomy clipping remains explicit. Eighty catalog species still
have no attempt in these accepted original files. This addition does not decide
whether those omissions are sufficient for issue acceptance.

## Integrity checks

From the repository root, using only Python standard-library dependencies:

```sh
python3 -B tests/evidence/tickets/BAS-003/visual-addendum/check.py
python3 -B -m unittest discover -s tests/evidence/tickets/BAS-003/visual-addendum -p 'test_*.py'
(cd tests/evidence/tickets/BAS-003/visual-addendum && sha256sum -c SHA256SUMS)
(cd tests/evidence/tickets/BAS-003/final-capture && sha256sum -c SHA256SUMS)
```

The checker reuses the base PNG/CRC parser and rejects changed hashes/sizes,
missing/duplicate/cross-species files, promoted blank/partial attempts, coverage
overcounting, changed base provenance and unsupported acceptance claims. These
are **integrity and accounting tests, not automated visual judgements**. No
application, production-build, CPU suite, Playwright or GPU rerun is claimed;
PR #600 preserves the separate exact hosted CPU receipt. Independent review and
all outstanding acceptance decisions remain necessary.
