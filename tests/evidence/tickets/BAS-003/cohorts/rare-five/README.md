# Five rare specimens: deterministic CPU geometry

Refs #16. These are frozen V1 head-model measurements, not V2 ports or a rendering benchmark. Each frame evaluates all low-quality specimen surfaces and organ tube vertices at bloom 0, 0.25, 0.5, 0.75 and 1. The surface opening delay and phase come from the frozen model; ordinary organs use their cluster carrier. Positions interpolate the first absolute folded morph toward the open mesh with no pressure. Cluster transforms yield **head-model-local** coordinates, not a scene bounding box or physical units. For Nigella, prototype surface and organ buffers are evaluated for each pose with its opening delay, folded position, rotation and scale (zero wind); instance counts and prototype counts are separate.

Frames report vertex entries (including seams and repeated instances, not unique points or triangles). The SHA-256 input is each part in authored order: UTF-8 JSON array of part key and vertex count plus LF, followed by XYZ positions rounded to millionths as signed 32-bit little-endian integers. Bounds use the same rounding. A junction entry checks the modeled pedicel tip against its flower origin; Nigella instead records folded and open bract root radii against the frozen interval. Radius pairs are **open then folded**. These checks do not establish continuity at every tissue junction.

## Replay

From a clean checkout of the source commit below, install its frozen dependencies with pnpm 10.28.2. Use Node v24.22.3. Set EVIDENCE to the absolute path of this directory in the PR checkout; do not switch the PR working tree to the old revision.

```bash
test "$(git rev-parse HEAD)" = 6c3604f3b660f96d1cb708fa9261b44c0e8a78d5
pnpm install --frozen-lockfile
set -o pipefail
node --require tsx/cjs "$EVIDENCE/capture.cjs" | cmp - "$EVIDENCE/measurements.json"
```

Two fresh processes matched the committed output byte for byte in the capture environment. No React scene, foliage outside the head model, material/shader appearance, GPU simulation, browser interactions, runtime performance, exports, or botanical correctness was validated. No visual release gate is satisfied by this evidence.
