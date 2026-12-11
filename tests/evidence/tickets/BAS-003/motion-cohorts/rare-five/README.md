# Rare-five solver motion receipt (BAS-003 / #16)

This is a replay oracle for five **frozen production cage models**, not a timing or visual baseline. For bat-flower, gloriosa, jade-vine, kangaroo-paw and nigella it records desktop and constrained states after 0, 1, 30, 60 and 90 steps. Compare the complete position/previous-position/velocity SHA-256 values, not just the first mobile node shown for inspection. The two cage tiers both ran on one CPU.

The adapter uses the exact merged BAS-005 sampler (hash pinned). It substitutes the model imports, source list and output paths only; the solver, authored cluster transform composition, full-bloom rest, pins, reset, fixed 1/60-second step, prescribed wind/interaction and little-endian double encoding are unchanged. There is no new solver seed; model construction uses frozen authored values, including the bat flower's internal seed 824. This does **not** cover animated changing rest poses, whole-plant motion, rendering, GPU, device performance or the other 82 catalog entries.

## Replay

Use Node 24.22.3 and pnpm 10.28.2. From a checkout containing this receipt, make a separate clean worktree at the frozen commit and install its locked dependencies:

```sh
git worktree add --detach ../lc-frozen 6c3604f3b660f96d1cb708fa9261b44c0e8a78d5
(cd ../lc-frozen && pnpm install --frozen-lockfile)
python3 tests/evidence/tickets/BAS-003/motion-cohorts/rare-five/replay.py ../lc-frozen tests/evidence/tickets/BAS-005/checkpoints.ts
```

Normal replay never updates the expected receipt. Two independent Node processes produced identical states for all ten runs; a differing receipt must fail comparison. This uses the Node tsx loader directly and neither invokes Playwright nor requires a GPU.
