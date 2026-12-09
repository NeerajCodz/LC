# BAS-003: ten-specimen CPU cohort

Frozen commit: `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`. This covers the ten models in `tests/ten-specimen-geometry.test.ts`. The source test passed 59/59. This is partial evidence for #16, not a visual or whole-plant acceptance result.

The capture samples the front side of each top-level low-quality surface at the vertices nearest UV (0.5, 0), (0.5, 0.5), and (0.5, 1). It interpolates actual folded/open geometry buffers using the assembly's indexed bloom easing at 0, 0.25, 0.5, 0.75, and 1, then applies the authored rest cluster transform. Coordinates are in rest assembly units rounded to six decimals. Surface order, landmark order, and stage order matter. Per-stage SHA-256 covers all surface indexes and their measured XYZs; the JSON also keeps explicit XYZ arrays for the first surface of each role. Anatomy counts distinguish top-level organ/surface names from instance prototype names and pose counts.

Not measured: scene/world placement, stem/foliage paths, instanced prototype vertices or per-pose geometry, organ coordinates, wind/contact or elapsed-time motion, camera, pixels, runtime performance, GPU and browser behavior. Bloom is a controlled input, not a time sequence.

## Replay

From the evidence checkout, make a separate detached worktree for the frozen commit. Copy only this cohort's capture there, preserving its relative path. With Node v24.22.3 and pnpm 10.28.2, run from the frozen worktree:

```sh
pnpm install --frozen-lockfile
d=tests/evidence/tickets/BAS-003/cohorts/ten-specimen
node --import tsx --test tests/ten-specimen-geometry.test.ts
node --import tsx "$d/capture.ts" > /tmp/lc-ten-first.json
node --import tsx "$d/capture.ts" > /tmp/lc-ten-replay.json
cmp /tmp/lc-ten-first.json /tmp/lc-ten-replay.json
sha256sum /tmp/lc-ten-first.json
```

The two fresh processes produced identical bytes. Expected SHA-256 of the emitted and checked-in JSON: `31a31b554ece03c31bba90e7b1fc001f36060e8b3ef0264ace147cdd722425cc`.
