# Iris, poppy and columbine: frozen CPU geometry evidence (Refs #16)

These are unmounted V1 geometry prototypes, not new species or whole-plant baselines. FlowerPlant's single default blossom uses index zero. Each measured whorl uses its actual exported structure, the high-quality profile and the seed hashString(slug) + 127 × layerIndex. The receipt includes the complete layer inputs, indexed or non-indexed triangle counts, typed-array digests, and absolute folded position and normal digests when present. The tip sample is the vertex nearest UV (0.5, 1) on the front half. Its half position is object-space interpolation, not an animation timestamp.

| Species | Distinct whorl prototypes (triangles each) | Other measured geometry |
|---|---|---|
| Iris | Fall 8,836; standard 8,576; 3 authored placements per layer | Beard omitted: its geometry assembly is local to the React component, not a standalone exported factory. |
| Poppy | Outer and inner 11,176 each; different position digests; 2 placements each | Poppy heart assembly 178,800; one sepal prototype 11,176 with seed 741. The two JSX mounts reuse the sepal geometry. |
| Columbine | Outer sepal 7,016; inner petal 9,096; 5 placements each | Spur prototype 12,440; joined 34-stamen ring 61,200. The five spur mounts have separate transforms and delays, not five distinct prototype shapes. |

Local materials, mount transforms, retraction/visibility, lifecycle, contacts and frames were not evaluated. Counts are not draw calls, full specimen budgets, timing, or botanical/visual validation. No browser, GPU, asset export or renderer was used. #16 remains open.

## Reproduce

From a checkout containing these evidence files, with Node 24.22.3 and the frozen project's pnpm version:
```sh
D="$(pwd)/tests/evidence/tickets/BAS-003/cohorts/legacy-iris-poppy-columbine"
git worktree add --detach ../lc-frozen-ipc 6c3604f3b660f96d1cb708fa9261b44c0e8a78d5
cd ../lc-frozen-ipc
pnpm install --frozen-lockfile
node --import tsx "$D/capture.cjs" > /tmp/lc-ipc-first.json
node --import tsx "$D/capture.cjs" > /tmp/lc-ipc-second.json
cmp /tmp/lc-ipc-first.json /tmp/lc-ipc-second.json && cmp /tmp/lc-ipc-first.json "$D/receipt.json"
```

Observed SHA-256 of receipt.json: `94c27321ef6ddc6fff89368a6af9ebb639a0f725070d1855e713914f651c986f`. Modules are resolved from the frozen checkout, not this migration branch.
