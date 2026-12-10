# Legacy plant spring replay preview

Private, renderer-neutral CPU slice for [PHY-002 #109](https://github.com/NeerajCodz/LC/issues/109) R3/R5 and narrow R4 separation. It ports **only** the two independent classical stem springs and head rise/bend drop from frozen LC V1 `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, not the lifecycle, force resolver or deformation stack.

## Inputs and clock

`createPlantSpringReplay(profile, initial)` returns independent `advance(input)`, `seek(point)`, `reset()` and `snapshot()` operations. Supply authored `stiffness`, `damping`, free `bendingLength`, and full `stemLength`; lengths and positions are uncalibrated legacy source units. The constructor and seek take a point with `observedSeconds`, `growth` and `bloom`. The latter two are already-evaluated control inputs in [0, 1], not solver time or phenological evidence. The replay does not evaluate rest shape or animate growth/bloom itself. The advance input also carries already-resolved `targetX` and `targetZ`, and optional `paused` / `reducedMotion` booleans.

- **Observed clock:** Nonnegative, monotonic caller-supplied seconds, preferably relative to the host session. `advance` never reads a global clock. An explicit `seek` may change the time in either direction.
- **Simulation clock:** Advancement admits whole 120 Hz ticks, with up to 50 ms (six ticks) per ordinary call. A truly longer unobserved gap admits exactly one six-tick batch, discarding the rest and pre-gap fractional carry. Fractional time from ordinary calls is retained; a fixed tolerance of `1e-9` tick accommodates binary64 representations at tick boundaries. Very large clock readings can lose sub-tick precision before they reach this API. Paused samples update the observed timestamp but freeze the published spring, stage, and simulation counters and drop the fractional carry. The first unpaused sample establishes the new observed origin without running a batch across the pause.
- **Input sampling:** Each admitted tick uses the newest sample's targets for that call (zero target under reduced motion, which lets a moving spring relax rather than abruptly zeroing its state). Partition equivalence is demonstrated **only** for partitions that admit the same ticks and resolve to identical per-tick targets, not arbitrary host-frame sampling of changing forces. A new bloom alone does not move the stem; growth affects the vertical rise independently of spring response.
- **Seek/reset:** A seek sets the observed clock and authored growth/bloom exactly and starts at tick zero with cleared spring velocities, positions and fraction. It does not invent prior forces or seek a physical simulation through unknown time. A reset restores the constructor baseline. Snapshots are copied, including both spring axes and output motion. Invalid values and computed overflow reject a transition before any observable or hidden replay state changes.

The numeric step is the frozen `stepPlantSpring(..., 1/120, ...)` update in `lib/flowers/wind.ts`. Drop and stem-local `headY` preserve the operation order of the actual assignments in `components/flowers/FlowerPlant.tsx`, using free length for bending drop and full length for rise. The fixed replay and pause/reset policy is **new**; the frozen V1 app's arbitrary-`dt` callback is not claimed equivalent.

## Scoped verification

With the frozen repository's ordinary development dependencies installed:

```sh
test_dir=packages/physics/tests/legacy-plant-spring-replay-preview
src_dir=packages/physics/src/legacy-plant-spring-replay-preview
node --import tsx --test "$test_dir/replay.test.mts"
out=$(mktemp -d)
node_modules/.bin/tsc --project "$src_dir/tsconfig.json" --outDir "$out"
node_modules/.bin/tsc --project "$test_dir/tsconfig.json"
LC_PLANT_SPRING_EMITTED="$out/index.js" node --import tsx --test "$test_dir/replay.test.mts"
node "$test_dir/mutations.mjs"
node_modules/.bin/eslint "$src_dir/index.ts" "$test_dir/replay.test.mts" "$test_dir/mutations.mjs"
```

The test loads actual pinned Git objects, independently checks their SHA-256 and working-file byte equality, then imports the **unmodified** V1 spring. It reads the Torenia stem length from the actual structure, uses the frozen Torenia stiffness/damping and gust fixture, and executes the original head rise/drop expressions from the frozen AST. The two signed axes are compared at all 3,600 fixed ticks, with the original gust case sampled at the new replay rate and a dedicated signed Z control. The emitted module runs the same oracles plus an ES-only VM check with no imports or clock APIs. Mutants verify that the tests reject changes to damping, axis separation, hidden/resume gaps, seek/reset carry and output overflow.

No renderer, DOM, root/organ/contact/pulse state, measured mechanical behavior, visual or motion signoff, runtime integration, or public package/API is implied. #147 and #155 remain required gates; #109, #110 and #111 are not completed by this result. Only local scoped verification was run.
