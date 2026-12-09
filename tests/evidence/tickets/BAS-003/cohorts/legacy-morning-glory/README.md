# Morning glory: corolla and reproductive organs

Partial V1 migration evidence for #16. The frozen MorningGlory.tsx calls both factories in morningGloryGeometry.ts with the component quality. This capture uses high quality. At bloom inputs 0, 0.5 and 1, the maximum local radius around the Y axis is 0.19191, 0.54938 and 1.16333 respectively (mesh units, not physical measurements). The corolla contains 17,080 vertices; the reproductive mesh contains 6,040.

The frame callback assigns target 0 the weight `1 - petalOpenness(bloom, 0.03, 0.7)`. The script calls the frozen easing function and evaluates this expression analytically on the absolute position target; intermediate positions are rounded to Float32 before hashing. It fingerprints both sets of normals but does not simulate normal shading. The reproductive mesh has no morph targets.

## Replay

From a clean separate checkout of `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, on Linux little-endian with Node 24.22.3 and pnpm 10.28.2, install with `pnpm install --frozen-lockfile`. Point EVIDENCE at this directory in the migration checkout:

```sh
set -eu
node --import tsx "$EVIDENCE/capture.cjs" > /tmp/lc-morning-glory.json
cmp /tmp/lc-morning-glory.json "$EVIDENCE/capture.json"
node --import tsx "$EVIDENCE/capture.cjs" | cmp - /tmp/lc-morning-glory.json
```

Buffer hashes use raw little-endian typed-array bytes. This is not a render or a whole-plant baseline: sepals, pubescence, vine, assembly transforms, materials, shader uniforms, wind, pointer interaction, actual frame callbacks, device performance and GPU output were not exercised.
