# Frozen cymes and spikes CPU references

Ten original renders' model inputs, including Torenia's reduced stigma model, are selected by the frozen repository's `tests/cymes-and-spikes-models.ts`. This is not a render comparison. The first four models own their stalk attachments; the last six use a bridge. Stalk endpoints here are their authored points, not frame-deformed roots.

Each stage is a **raw surface openness parameter**, not scene time or an eased global growth value. Three local UV landmarks on every direct and instance-prototype surface contribute to each digest. The first surface is also inspectable as coordinates. Anatomy hashes cover direct organs and clusters, stalks, instance organs and instance poses; grouped surfaces are sampled once per prototype, not transformed per instance. Digests use SHA-256 of UTF-8 JSON; surface and motion coordinates are rounded to eight decimals.

The constrained CPU cage uses authored cluster transforms, fully open eased surfaces, production pin setup and a constant gust of 2.4. It measures frames 0, 1 and 12 at 60 Hz. Pinned nodes must remain exactly at rest; all sampled positions must be finite. Growth animation, nod, bridge deformation, desktop physics, pointer/pulse, release, reduced motion, pixels, GPU, performance and export are not measured.

## Replay

With this PR as your checkout and Node 24.22.3 / pnpm 10.28.2, run from its root (use a new worktree directory):

```sh
D=tests/evidence/tickets/BAS-003/cohorts/cymes-and-spikes
git worktree add --detach ../lc-cymes-frozen 6c3604f3b660f96d1cb708fa9261b44c0e8a78d5
mkdir -p "../lc-cymes-frozen/$D"
cp "$D/capture.ts" "../lc-cymes-frozen/$D/"
(cd ../lc-cymes-frozen && pnpm install --frozen-lockfile && node --import tsx "$D/capture.ts") > /dev/null
(cd ../lc-cymes-frozen && node --import tsx "$D/capture.ts") | cmp - "$D/baseline.json"
```

Two independent local process runs produced identical bytes: `0634b1527f311c2f0d60c3f71dd7266cd6af09b3d23f3d87bba29adc1d9d661f`.
