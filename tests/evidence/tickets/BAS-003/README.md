# BAS-003: two CPU pilots, not a visual baseline

Frozen application: `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5` (see BAS-001). Node v24.22.3, Linux x64, dependencies from the frozen lockfile. No authored asset or renderer change. This records authored coordinates in model units, not botanical measurements.

| Fixture | Captured | Withheld |
| --- | --- | --- |
| Rose / roseStructure + createPetalGeometry | Six radial layer definitions; one seeded low-quality local shell per layer, full position/normal digests and three vertex samples per shell. | Not a posed or assembled blossom: radial placements, bloom stages, supports and motion are not measured. |
| Borage / BORAGE_MODEL | All 96 authored surface patches, three UVs each, at normalized bloom 0/.25/.5/.75/1; opening delay per surface; authored cluster transforms; 138 organ centerlines (folded keys where defined). Local surface coordinates, not triangulated world coordinates. | No leaf meshes, shell thickness/normal capture, full mesh export, organ interpolation, or whole-shoot capture. |
| Borage / specimenCages + PetalDynamics | Constrained cage at full bloom; 46 fixed 1/60-second steps, four snapshots of an actual free node and digests of all node positions. Simulated pinned nodes match rest at the sample frames. Gust, proximity and release controls and target recorded. No RNG. | No rooted vs head-origin comparison, other stage dynamics, calibrated tissue mechanics or evidence of a rendered interaction. |
| 85 other slugs | Explicitly enumerated as omitted from this two-fixture pilot. | No implied geometry or motion pass. |

All 87 typed slugs reconcile exactly once with the constructed catalog. Stage input uses the frozen petalOpenness easing (index × .31 variation as in the CPU fixture). Borage positions use author-provided surfaces and geometry, not generic petal substitutes. Inputs inherit deterministic model initialization from the frozen source. Scalar array digests use SHA-256 of the JavaScript JSON decimal array; file digests include the final newline.

No desktop/mobile front, side, oblique, back, overhead, macro, underside, leaf-face, support, stage or motion images were captured for any slug. Camera, scale, lighting, color pipeline, viewport, DPR and raw/display pixels are therefore absent, not defaulted. Browser, GPU and PW-003 results were not used. See BAS-002 for the exact pnpm test attempt and its recorded IPC failure; this pilot does not claim a new successful full-suite run.

## Replay
From a checkout of the frozen SHA with the locked dependencies installed, copy this directory into the same relative location, then run from the repository root:

```sh
D=tests/evidence/tickets/BAS-003
node --import tsx "$D/capture.ts" > /tmp/bas-003-replay.json
cmp /tmp/bas-003-replay.json "$D/receipt.json"
sha256sum "$D/capture.ts" "$D/receipt.json"
```

Two independently started capture processes produced byte-identical output (cmp exit 0). The script rejects non-finite coordinates, duplicate slugs and mismatched inventories and exercises those negative inputs. Receipt JSON is compact to make byte comparison straightforward; inspect individual specimens with e.g. `jq '.borage.motion' receipt.json`.

- capture.ts: `f8d085c71d70bf760d9cd3ade4fc7d370701c92fffca3849a5416bf4c74b050d`
- receipt.json: `80f4c1f60cca63f7e071b0273f2c3c457d9297754380fe6ea947f6641330f7bb`

Remaining work belongs to #16. Neither the two pilots nor explicit omissions constitute project-wide visual or scientific signoff.
