# Five specimen models: low-quality shell landmarks

Refs #16. This is CPU evidence from the frozen v1 model, not a rendering or closure of BAS-003.

The capture builds each of the 189 low-quality surface meshes. On the first shell skin it selects the nearest mesh UV to (0.5,0), (0.5,0.5), and (0.5,1): proximal, middle and distal parametric landmarks, not surveyed anatomical tips. At each bloom stage, it interpolates folded/open position buffers with SpecimenAssembly's per-surface petalOpenness delay/phase and maps through the authored static cluster transform. Units are model-space, not calibrated millimeters. Three landmarks per surface produce 567 XYZ triples per stage. For readability JSON shows the first surface per role with exact sampled UVs; ordered [surface index, XYZ triples] for every surface feed the per-stage SHA-256 (JSON, coordinates rounded to six decimals). Three sweet-pea and three bougainvillea branch insertions are checked separately against their authored local shoot height range and radial bounds; they are not animated attachment or collision proofs.

**Replay**: use an isolated checkout at the source SHA in measurements.json. Copy this entire directory to the same path in that checkout. With Node 24.22.3 and pnpm 10.28.2, run from checkout root:

```sh
pnpm install --frozen-lockfile
p=tests/evidence/tickets/BAS-003/cohorts/specimen-geometry
node --import tsx "$p/capture.ts" > /tmp/lc-specimen-measurements.json
cmp /tmp/lc-specimen-measurements.json "$p/measurements.json"
sha256sum /tmp/lc-specimen-measurements.json
```

Lockfile versions used: tsx 4.23.13, three 0.185.0. Two fresh processes produced byte-identical output, SHA-256 `3aeb75daf679ef6564c213dec6bd1502b084e98b196d0d3bb2afb8eab43fc16b`. No runtime wind, pressure, touch, contact physics, organ-carrier deformation, GPU rendering, browser, or visual assessment was sampled. Additional species, timed motion, and visual evidence remain open.
