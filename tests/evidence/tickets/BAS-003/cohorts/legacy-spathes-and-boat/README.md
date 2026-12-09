# Anthurium and bird-of-paradise: frozen local geometry

Partial BAS-003 evidence (Refs #16), overview quality. Anthurium contributes a morphing spathe and an indexed spadix with no morph or UV. Its bloom-driven spadix group scale does not change the measured local buffers. Bird-of-paradise contributes the boat surface and five blade placements. The three sepals use distinct procedural seeds; the two blue petals share one local prototype (393) but have different authored positions and rotations. The capture reconstructs the JSX placements; it does not evaluate scene matrices.

All buffer hashes cover the typed array bytes, including indices, base attributes and absolute folded position/normal targets where emitted. Samples are local-space vertex triples. Folded weights correspond to blooms 0, 0.5 and 1; they are analytic, not frame captures. No pixels, materials, wind, transforms, complete plants, GPU, browser or performance measurements.

## Replay

Set `E` to the absolute path of this directory. In a clean detached checkout of `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5` with frozen pnpm dependencies, Node 24.22.3 and a little-endian machine:

```sh
set -eu
node --import tsx "$E/capture.cjs" > /tmp/lc-spathes-first.json
node --import tsx "$E/capture.cjs" > /tmp/lc-spathes-second.json
cmp /tmp/lc-spathes-first.json /tmp/lc-spathes-second.json
cmp /tmp/lc-spathes-first.json "$E/receipt.json"
```
