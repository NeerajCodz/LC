# BAS-003: next-specimen cohort

This is CPU evidence for cyclamen, snapdragon, hardy begonia, hydrangea, and king protea at the frozen v1 commit. It does not close #16.

At five bloom settings, capture three deterministic vertex indices (0, floor(N/3), floor(2N/3)) per low-quality primary surface. Interpolate absolute morphs with the authored easing, apply the cluster transform, round XYZ to seven decimal places, and hash the ordered rows. For each instance group, use the original CPU instance-update routine to obtain each pose matrix and morph weight. Sample the same three vertices on each prototype surface and organ for every pose, apply pose and cluster transforms, and hash the nested rows in source order. First and last examples make the numbers inspectable; these sparse landmarks are not mesh equality or silhouette checks.

For both cage configurations, reset independently at openness 1, 0.5, 0 and 1. Apply the original fixed 60 Hz, eight-frame gust followed by ten release frames. Each step requires finite displacements below one source unit and exactly zero pinned-node displacement. Record maximum displacement and hashes of all rounded node coordinates at frames 8 and 18. Verify rest restoration and first/last open-state replay. This measures solver response, not live animation, touch behavior, or real-time costs.

## Replay

Use a clean detached checkout of 6c3604f3b660f96d1cb708fa9261b44c0e8a78d5 with Node v24.22.3 and dependencies installed from the frozen lockfile using the BAS-001 tooling. Copy this cohort folder into its identical relative path in that checkout. Run from its root:

```sh
D=tests/evidence/tickets/BAS-003/cohorts/next-specimen
node --import tsx --test tests/next-specimen-geometry.test.ts tests/next-specimen-dynamics.test.ts
node --import tsx "$D/capture.ts" > /tmp/lc-next-specimen.json
cmp /tmp/lc-next-specimen.json "$D/capture.json"
sha256sum /tmp/lc-next-specimen.json
```

Expected SHA-256: `331b117a5637213dd30ac696ed4c74883836db6768aff73c0d801c17b5b2e00c`. No browser, GPU, Playwright, screenshots, shader/material results, non-instanced organ geometry, separately authored leaf modules, or performance measurements are included.
