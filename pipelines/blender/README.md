# Local Blender · Rose study

Build and review the original Rose from [PR #628](https://github.com/NeerajCodz/LC/pull/628) using its full static geometry. This workflow does not replace the web Rose, fit an authorized reference specimen, apply the experimental lower stem grafts, or select the production toolchain in [DEC-005](https://github.com/NeerajCodz/LC/issues/60). No generated `.blend`, buffers, EXR or PNG belong in Git. Keep all outputs in a private, explicitly chosen directory under [ADR-015](../../tests/evidence/tickets/DEC-004/rights-policy-decision.md).

## Build, reopen, and review

Use Node 24 and a local Blender candidate. Set `BLENDER` to the full executable path and `WORK` to an existing private output directory. Run from the repository root; the pack, `.blend` and review paths must not already exist.

```sh
node pipelines/blender/scripts/pack_rose_study.mjs --bloom 1 --output "$WORK/open-input"
"$BLENDER" --background --factory-startup --disable-autoexec --threads 4 --python-exit-code 1 \
  --python pipelines/blender/scripts/build_rose_study.py -- \
  --input "$WORK/open-input" --output "$WORK/rose-open.blend"
"$BLENDER" --background --factory-startup --disable-autoexec "$WORK/rose-open.blend" \
  --threads 4 --python-exit-code 1 --python pipelines/blender/scripts/verify_rose_study.py -- \
  --input "$WORK/open-input"
"$BLENDER" --background --factory-startup --disable-autoexec "$WORK/rose-open.blend" \
  --threads 4 --python-exit-code 1 --python pipelines/blender/scripts/review_rose_study.py -- \
  --output "$WORK/open-macro-back" --view macro --light back --size 768 --samples 32 --threads 4
```

Repeat with `--bloom 0` for bud and `--bloom 0.5` for the authored intermediate pose, each with unique input and output paths. The three files are separate editable static poses, not sampled animation. For local visual review, choose `front`, `side`, `three-quarter`, `macro`, or the under-crown `insertion` view and pair that camera with `front`, `grazing`, or `back` lighting. Framing is per pose. The light setup and camera live only in the review process, not in the saved asset. Leave `OCIO` unset to use the bundled color configuration; the render receipt records its file hashes.

## Inspect and correct

Open the `.blend` normally in Blender with automatic scripts disabled. In `LC Rose Study`, select an organ by stable ID and edit its mesh normally. The stem is the cut-base root; rachises, leaflets, collar, sepals and petals retain their direct mesh parents. Positions are in authored metres. Import maps neutral `(x, y, z)` to Blender `(x, -z, y)` without an extra head tilt or triangle reversal.

`LC Chart` is the draw view stored on mesh corners, so UV seams do not split the physical editable mesh. `LC Botanical` retains the authored source coordinates, including their known degeneracies or wraps. The reopen verifier checks the unedited source against Blender field values and applies an independent in-memory edit without modifying the file. Repacking regenerates the procedural source; it does not keep edits made in Blender. Keep any hand-authored correction as a separate local revision with the input digest and organ ID recorded, and do not overwrite the original build.

To review the fixed-rim correction, append `--fixed-basal-rims` to the pack command and use fresh paths. This holds the physical basal skin rows at the existing half-open positions at all three keys. A narrow radial adjustment to the collar seats the rows inside its actual triangulated surface. The corrected petals, sepals and collar record their revision in **Custom Properties → lc_lineage**. The original poses remain the default. Seating the rows is not a weld or proof of clearance: petal/sepal intersections, lower-stem contacts, the stem-to-crown joint, and interpolated motion remain open.

The reopen verifier computes Blender tangent frames from `LC Chart` and checks length, orthogonality and orientation on each static pose. It does not establish UV padding, baked normal-map fidelity, animated tangents, or interchange. Render colors and response are authored. Visual review here does not establish botanical calibration, usable morphs, V1 parity, portable exports, or clearance for publication.
