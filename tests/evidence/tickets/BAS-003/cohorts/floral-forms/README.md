# BAS-003: floral forms (10 frozen models)

Partial CPU evidence for #16. For each named model the capture visits every low-tier surface, organ and instance prototype once (triangle and vertex counts do not multiply shared prototypes by their pose counts). The geometry SHA-256 includes names of buffer slots, array types and sizes, index, ordinary attributes and every morph target; it measures authored geometry, not a rasterized frame.

A separate uninterrupted constrained cage simulation in each model's authored cluster frames traverses bloom 0 → 0.5 → 1 → 0.5 → 0. Each stage takes six fixed 1/60-second steps. Seeds 917–926 drive wind and pulse with LC's own seeded generator; no pointer force is applied. Checkpoints hash the full rest, position, normal and velocity buffers, count contact events and verify every zero-inverse-mass insertion remains exactly at its rest position. Stage offsets are model units, not calibrated distances. Where a model declares instance groups, the actual updater supplies pose matrices and morph weights at three bloom settings with reduced motion enabled; those are measured on CPU, not inferred from pose counts.

## Independent replay

With Node 24.22.3 on little-endian Linux, create a **separate clean checkout** at the recorded revision. In that checkout use pnpm 10.28.2 to run `pnpm install --frozen-lockfile`. From this evidence directory:

```sh
node capture.cjs /absolute/path/to/frozen-LC > /tmp/floral-forms-replay.json
cmp measurements.json /tmp/floral-forms-replay.json
sha256sum measurements.json
```

Expected measurement digest: `d89e2e96ddd0a43a2200047e2c733a1525e5653327db941515dd2df5ead0da2e`. Exact-byte replay is a pinned-toolchain check, not a cross-platform tolerance contract. This slice does not capture browser/GPU output, wall-clock timings, carrier-to-surface distance or other species; it does not establish visual parity or close BAS-003.
