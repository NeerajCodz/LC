# BAS-003: Daffodil corona and Calla Lily spathe

The frozen V1 source produces five distinct local geometries in this CPU-only sample. At the FlowerPlant default high quality, the two Daffodil whorls each reuse one 4,550-vertex petal mesh three times. Neither mesh is the separate 6,222-vertex trumpet. Calla Lily has no radial whorls, but its spathe has 6,222 vertices and its spadix has 18,530. The corona and spathe have the same vertex/index counts but different position buffers. Counts are per generated mesh, not plant totals.

The receipt fingerprints all emitted base/index and morph arrays from these five generator calls, with SHA-256 over typed-array bytes on little-endian hosts. Four meshes emit one absolute folded position/normal target; the spadix has no target. The structure and generator sources listed in the receipt are hashed separately. Shape names and assembly below refer to frozen source, not visual classification.

- Daffodil: one default blossom, two three-tepal whorls. The actual whorl inputs (including the second delay of 0.04) and effective seeds are in the receipt. The corona uses a separate FloralSurfacePart with delay 0.12. The stamen/style assembly is present in JSX but **not** captured here.
- Calla Lily: the parent group scales by 0.9; the spathe additionally scales by 0.72 and rotates by π about Y. Its sibling OrganAssembly uses createSpadix(high, false). Neither the parent transform nor the OrganAssembly's bloom-dependent scale is baked into these buffers.
- FlowerPlant placement, GPU materials, bloom timing, wind, render quality, continuous animation, whole-plant fidelity and performance are **not tested**. Rest/target arrays are generator output, not screen-space frames.

## Replay

Use a separate clean checkout at `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, on little-endian Node 24 with dependencies installed from its frozen pnpm lockfile (tsx 4.23.13; Three 0.185.0). Set E to this evidence directory in the migration checkout before changing directory:

```sh
E="$(pwd)/tests/evidence/tickets/BAS-003/cohorts/legacy-corona-spathe"
cd "$FROZEN_LC"
pnpm install --frozen-lockfile
work=$(mktemp -d)
node --import tsx "$E/capture.cjs" > "$work/one.json" &&
node --import tsx "$E/capture.cjs" > "$work/two.json" &&
cmp "$work/one.json" "$work/two.json" &&
cmp "$work/one.json" "$E/receipt.json"
```
