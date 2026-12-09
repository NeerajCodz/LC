# Passionflower crown and reproductive prototypes (BAS-003, partial)

This records the four high-quality local filament geometries instantiated by
PassionHeart, plus one static axis, stamen and style prototype. Ring counts
64/56/40/32 describe the authored layout, not measured instances. The run
does not apply the placement RNG (615 + ring × 29), JSX transforms, lighting,
materials, wind, interaction, or separate corolla and vine generators.

Each attribute hash covers the bytes of its typed-array view on a little-endian
host. Each stage hashes every local-space position as a little-endian float64
triple, interpolated between the actual base and absolute closed morph at
closed weights 1, 0.5 and 0 (not scene timestamps). Both position and normal
targets are captured; no blended-normal or rendered result is inferred.
The three reproductive meshes are recorded without inventing morph targets.

## Replay

With Node v24.22.3, use a separate clean V1 checkout at
`6c3604f3b660f96d1cb708fa9261b44c0e8a78d5` and install its frozen lockfile
with pnpm 10.28.2. Run from its root, setting D to this evidence directory's
absolute path in the PR checkout:

```sh
node --import tsx "$D/capture.cjs" > /tmp/passion-a.json
node --import tsx "$D/capture.cjs" > /tmp/passion-b.json
cmp /tmp/passion-a.json /tmp/passion-b.json && cmp /tmp/passion-a.json "$D/baseline.json"
```

Two fresh processes matched SHA-256
`58ccb057cddf8623bb02b6c4082e75aa701b1a41114ea1ac65a478147ac18523`.
This is not full-specimen, performance, visual or GPU evidence.
