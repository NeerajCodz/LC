# Frozen Canna leaf-carrier preview

This pre-gate CPU experiment evaluates one **stem-local, pitched and scaled leaf
carrier**. In frozen V1, Canna puts the blade and neck below this carrier and the
sheath under a distinct unpitched affine node decoration. This is not the
collar frame from #614 and does not emit any leaf meshes or world transforms.

`evaluateLegacyStemLeafFrame(node, ordinal, pose)` accepts a normalized authored
height, azimuth, optional scale/offset, stem length/support, optional base tilt,
authored growth, and already resolved stem motion `{x,z,drop}`. Lengths are the
original, uncalibrated scene quantities. Rotation is Euler radians in the
returned explicit order; the four Canna nodes use `YXZ` because their authored
base pitch is defined, including a defined zero. An absent tilt follows the V1
default `XYZ` behavior. Fresh outputs are returned or invalid inputs/outputs
throw; no caller data or previous result is touched. A zero scale caused by
numeric underflow is also rejected.

The caller supplies **retained scene phase in seconds** and **resolved blade
wind**; the evaluator does not infer either from spring replay timestamps. V1
advances the phase with active, clamped `dt × animationSpeed`; its blade wind
is `windStrength × profile.flutter` (Canna `0.43`), or zero in reduced motion.
This does not zero residual stem spring deflection. For #613, pass only
`growth` and `motion.{x,z,drop}`, never `bloom` or `motion.headY`.

## Scoped verification

Run from a non-shallow LC clone with lockfile dependencies already installed
(`pnpm install --frozen-lockfile --ignore-scripts` if needed). Fetch the exact
reviewed upstream draft object if absent; the tests never fetch or fall back to a
different branch, and they do not read candidate oracle source from the working
tree.

```sh
git fetch --no-tags origin 1e4f3227bf2a4027b4f47f02fc5b810b82cf0ea2
d=packages/physics/src/legacy-stem-leaf-frame-preview
t=packages/physics/tests/legacy-stem-leaf-frame-preview
node --import tsx --test "$t/frame.test.mts"
node_modules/.bin/tsc -p "$t/tsconfig.json"
out=$(mktemp -d ./.lc-leaf-frame-build-XXXXXX)
node_modules/.bin/tsc -p "$d/tsconfig.json" --outDir "$out"
LC_STEM_LEAF_EMITTED="$out/index.js" node --import tsx --test "$t/frame.test.mts"
node "$t/mutations.mjs"
node_modules/.bin/eslint "$d/index.ts" "$t" --max-warnings 0
```

The test hashes the relevant immutable V1 Git blobs from
`6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, executes the **actual** frozen
BotanicalStem leaf statements/growth initializer on real Three `0.185.0` groups,
and compares raw TRS and local matrices. Test-only AST extraction excludes the
separate decoration statements and does not rewrite the leaf formulas. A
hash-verified #613 source emits the exact independently pinned spring
JavaScript for a signed-motion Canna trace. Renderer-neutral source and emitted
code are checked separately; the latter is also run with host/dependency
access denied. The #613 replay is not an application or production dependency
of this preview.

No actual application attachment or React lifecycle, editor scheduling,
headExtras, dynamic/world bounds, collar/cage behavior, biological properties,
materials, rendering, browser/GPU or full-plant parity is claimed. This does not
satisfy the open #109/#110/#155 gates or authorize publication.
