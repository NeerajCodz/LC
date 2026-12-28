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

### Static crown union and motion diagnostic

With a seated pose as input, create a separate editable Blender revision:

```sh
"$BLENDER" --background --factory-startup --disable-autoexec --threads 4 --python-exit-code 1 \
  --python pipelines/blender/scripts/join_rose_crown.py -- \
  --input "$WORK/rose-seated-open.blend" --output "$WORK/rose-joined-open.blend"
```

This unites only the stem axis and collar. Original operands remain inspectable in the hidden crown-joint source collection. Prickles and all remaining contacts stay separate. The Blender topology and intersection checks do not establish a production-grade joint, new chart quality, or exact-rational intersection certification. The neutral pack still describes separate stem and collar buffers, so do not run the unchanged-source verifier on a joined file.

Run `node tests/species/rose-interpolation-audit.mjs` to inspect the original and seated neutral keys. Linear interpolation is a diagnostic only. It reverses some face/corner-normal relationships even though correspondence is stable, so interpolation and animation export remain disabled.

For static contact review, open the **original** poses, not the seated or
joined revisions. Pass the matching packed directory:

```sh
"$BLENDER" --background --disable-autoexec "$WORK/rose-open.blend" \
  --python-exit-code 1 --python pipelines/blender/scripts/audit_rose_contacts.py -- \
  --input "$WORK/open-input"
```

The audit checks world frames and exact petal position/topology against the
packed input, samples all 259 neighboring-whorl pairs and reports a first
triangle witness per category. Repeat for `rose-bud.blend` / `bud-input` and
`rose-half.blend` / `half-input`; `--pair OUTER_ID INNER_ID` narrows the replay.
Blender 4.5.18 LTS (`4b433dc91dcc`, authored seed 1234) observed:

| Original pose | Pairs with transverse crossings | Pairs with positive gaps within 50 µm | Pairs with ambiguous or coplanar contacts |
| --- | ---: | ---: | ---: |
| Bud | 51 | 52 | 35 |
| Half-open | 33 | 39 | 21 |
| Open | 20 | 22 | 9 |

Categories can overlap within one organ pair. The 50 µm radius is a review
setting, not a clearance tolerance. The audit is read-only and does not
classify penetration depth, whole-organ containment, nonadjacent contacts,
sepals or continuous motion. Static crossings remain even at full bloom.

### Local open-pose petal correction

Try a bounded offset on one free-edge contact in the original open pose.
Omit `--output` for an in-memory report. A refused candidate writes nothing;
an accepted candidate can only be saved to a fresh local path.

```sh
"$BLENDER" --background --disable-autoexec "$WORK/rose-open.blend" \
  --python-exit-code 1 --python pipelines/blender/scripts/relax_rose_contacts.py -- \
  --input "$WORK/open-input" --output "$WORK/rose-open-contact-study-a.blend"
```

The local Blender run on `awtyljp` / `vjmggob` reduced 12 crossing and 14
near triangle pairs to zero, with no ambiguous contacts. The maximum offset
was 249.999755 µm across 64 vertices and 174 faces. The paired-skin thickness
vectors were unchanged, the minimum face area ratio was 0.9767971, and the
minimum face-normal cosine was 0.8977895, with no new corner-normal
disagreements. Blender confirmed the original world anchors, organ links,
sealed topology and corner UVs. The separate revision reopened and rendered
in Cycles; the original file was unchanged.

The comparison screened edited faces against 65 other organs, including
sepals and nonadjacent petals. Eight pairs needed triangle-level checks;
none had a conflict on the edited faces, and the self-contact check found
none. This does not clear the other original contacts or establish
containment, continuous motion, or release readiness.

### Local seated-open Study A

This check transfers only the saved Study A petal patch onto the separate,
unjoined bloom-1 seated study. Use the frozen original open pack, saved
unseated Study A `.blend`, seated open pack, and matching pre-edit seated
`.blend`. The script requires the exact SHA-256 pins for both pack manifests,
both geometry buffers, and both `.blend` files; another build or re-save is
not interchangeable. The names below are examples for your private copies.

```sh
"$BLENDER" --background --factory-startup --disable-autoexec --threads 4 --python-exit-code 1 \
  --python pipelines/blender/scripts/audit_rose_seated_contact_composition.py -- \
  --open-input "$WORK/open-input" \
  --study-a "$WORK/rose-open-contact-study-a.blend" \
  --seated-input "$WORK/seated-open-input" \
  --seated-blend "$WORK/rose-seated-open.blend"
```

The default is an in-memory check and JSON receipt; it saves no `.blend`.
To save a separate local candidate, append
`--output "$WORK/rose-seated-contact-study-a.blend"`. Its parent directory
must already exist outside Git checkouts and both input packs. An existing
destination is never overwritten. The script stages the candidate, reopens it
with automatic scripts disabled, and checks the exact stored patch, evaluated
contacts, and unchanged organ links, UVs, metadata and tissue settings before
publishing the verified bytes. It rechecks the input fingerprints before
publication.

In the local readback, the exact 64-vertex patch touched 174 faces without
overlapping the protected seated basal and normal regions. The
`awtyljp` / `vjmggob` target went from 12 crossing and 14 near triangle
pairs to zero, with zero ambiguous pairs. The touched faces were screened
against 65 other organs; eight needed triangle-level checks. No conflicts
were found on the touched faces against those organs or the edited petal
itself. The saved candidate was also reviewed separately in Cycles macro and
insertion views. Keep the `.blend` files, review images and receipts with
local paths private.

This is a static local review of one petal patch, not a crown join, GLB
export, motion study, global clearance check, or release approval.

### Static GLB interchange diagnostic

Export from the unedited seated `.blend` and its corresponding neutral input.
Neither the joined `.blend` nor the seated Study A candidate is an input to
this diagnostic.

```sh
"$BLENDER" --background --factory-startup --disable-autoexec "$WORK/rose-seated-open.blend" \
  --threads 4 --python-exit-code 1 --python pipelines/blender/scripts/export_rose_study.py -- \
  export --input "$WORK/seated-open-input" --output "$WORK/rose-seated-open.glb"
"$BLENDER" --background --factory-startup --disable-autoexec --threads 4 --python-exit-code 1 \
  --python pipelines/blender/scripts/export_rose_study.py -- \
  verify --input "$WORK/seated-open-input" --glb "$WORK/rose-seated-open.glb" \
  --source-blend "$WORK/rose-seated-open.blend"
node tests/species/rose-glb-replay.mjs \
  --input "$WORK/seated-open-input" --glb "$WORK/rose-seated-open.glb"
```

Three validates the exported tangent sign against the stored chart; Blender
reimport checks geometry but does not restore tangents. The GLB uses an
opaque vertex-color material, not the Cycles tissue nodes. These checks do
not approve a portable master, animation, material parity, or a release.
