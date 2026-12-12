# LC V2 math preview (private)

Refs #54. This is **working but provisional renderer-neutral library code**,
not an evidence-only evaluator and not a stable or published LC package. The
application does not consume it. QA-M0 permits scoped M1 work only; #52 and
#53 remain prerequisites for contract acceptance. This draft does not establish
CORE-004 acceptance, the complete core contract or V2 cutover.
There is intentionally no package name, export map, dependency or root-workspace
registration. No registry name has been reserved.

## Bounded design

The input convention follows separately reviewed #591 at
`1a0eb4d75e31cfe26774cef90f5c807ec8dcce96` (not imported or changed). This preview
supports only explicitly synthetic, unmeasured **right-handed, +Y-up, +Z-front,
metre** coordinates and column-major affine 4x4 matrices. It rejects unknown
calibration, missing axes, other units/handedness and projective matrices instead
of guessing. Legacy display units do not become measured SI through this API.

`createSyntheticTransform(frame, matrix)` snapshots its inputs and exposes:

| Operation                      | Behavior                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------- |
| `point(p)`                     | Affine position `A*p + translation`                                             |
| `vector(v)`                    | Linear displacement `A*v`, with magnitude retained                              |
| `normal(n)`                    | Normalized inverse-transpose `A^-T*n`                                           |
| `tangentFrame(n, t, sign)`     | Normalized transformed normal/tangent; reflection flips sign                    |
| `triangle(positions, indices)` | Exactly 3 positions and a permutation of `[0,1,2]`; reflection reverses winding |

The three-position helper is not a mesh/buffer schema. It rejects repeated,
noninteger/out-of-range indices and geometric degeneracy before returning any
result. The positions list, each vertex and every other numeric array must
have their expected length and own data elements at every index. The preview
snapshots those elements without invoking index accessors or user-supplied
array methods and rejects nonfinite numbers. Results do not alias inputs;
matrix and frame input mutation cannot change a created transform. Normals
and tangents must have nonzero length and be mutually perpendicular.

Triangle checks apply to both the input coordinates and the actual rounded
output coordinates. The existing finite, nonzero rounded cross-length check
still determines the supported arithmetic domain (including overflow and
underflow rejection). An exact integer cross-product check additionally
rejects collinearity of the binary64 vertices, even when rounded edge
subtraction produced a spurious nonzero area. It adds no area epsilon and
does not recover triangles outside the existing rounded-area domain.

This preview uses JS numbers and a source normal/tangent orthogonality tolerance
of `1e-12`. It retains the initial rounded-cofactor `abs(det(A)) >= 1e-12` domain,
but that magnitude alone is **not a singularity test**: cancellation can leave a
nonzero rounded determinant for an exactly singular matrix.

Construction now also evaluates the six signed determinant products with
**outward-rounded intervals**. Each elementary addition/multiplication expands
to its adjacent representable doubles, including around signed zero/subnormals.
Starting from singleton intervals for the exact input doubles therefore encloses
the exact determinant polynomial. Construction rejects if this interval includes
zero, if its sign disagrees with the cofactor result, or if an intermediate or
interval endpoint is nonfinite. This is intentionally conservative: a nonzero
exact determinant may still be unsupported when cancellation makes its sign
uncertain. It is not an exact-value determinant API, a condition-number estimate,
a guarantee of normal accuracy for ill-conditioned matrices, or approved SDK
numerical policy. The existing absolute bound and finite-arithmetic restrictions
remain; arbitrary tiny/huge scale support is not claimed.

Review #6270831748 supplied an exactly singular safe-integer matrix whose third
row is the sum of the first two; the old cofactor expression rounded its zero
determinant to `-4`. An independent BigInt fixture now proves exact singularity,
and the runtime rejects it and its power-of-two-scaled/reflected variants.
Positive controls retain the nearby nonsingular integer case, uniform scales
from `1e-4` through `5e102`, reflection parity, a mixed-scale diagonal and the
small-scale determinant boundary. A separate exact-nonzero cancellation fixture
shows the explicitly narrower supported domain. The same old weakness was found
in the pinned #591 test oracle; that separately owned draft is **unchanged**, and
agreement with it is not sufficient proof. See [determinant roundoff background](https://www.cs.cmu.edu/~quake/robust.html).

Overflow and degenerate output are rejected. General basis/unit adapters,
animated interpolation, typed binary buffers, hierarchy, general topology,
tangent generation and production specimens are not implemented here.

### Frozen V1 seed compatibility

The [adopted DEC-001 boundary](https://github.com/NeerajCodz/LC/blob/74b289755e074edca845f1a950e4ec223eb886cd/tests/evidence/tickets/DEC-001/architecture-boundary-decision.md)
assigns portable seeded randomness to Math. The separate private source module
`src/legacy-seed.mts` is a compatibility reference, not a stable package
entrypoint or new export-map decision.

`hashLegacySeedV1(text)` returns the unsigned FNV-1a-style hash of the supplied
primitive string's exact UTF-16 code units. It does not normalize, re-encode or
prefix the input. `createLegacySeedStreamV1(seed)` accepts integer numbers from
`0` to `2^32 - 1` (`-0` acts as `0`). Invalid inputs are rejected without
coercion. Each `next()` advances Mulberry32 once and returns an unsigned 32-bit
word divided by `2^32`. Reset rewinds only that stream to its original seed;
callers own draw order. This does not select a V2 seed namespace or traversal,
replace the V1 RNG, or reset a physics/evaluation system.

The [frozen V1 noise source](https://github.com/NeerajCodz/LC/blob/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5/lib/three/noise.ts)
is a read-only arithmetic oracle. Tests use synthetic strings and numeric seeds,
not the production seed corpus or geometry. [Seed verification](./legacy-seed-verification.json)
binds the new tests and records their limits separately from the original
transform receipt.

## Run the code without an install

Node **24.22.3** was used (native TypeScript stripping). From the repo root:

```sh
node --test packages/math/test/*.test.mjs
node --input-type=module <<'JS'
import { createSyntheticTransform } from './packages/math/src/index.mts';
const transform = createSyntheticTransform(
  { handedness: 'right', up: '+Y', front: '+Z', units: 'm', calibration: 'synthetic-not-measured' },
  [2,0,0,0, 0,3,0,0, 0,0,4,0, 1,2,3,1],
);
console.log(transform.point([1,2,3]));  // [3,8,15]
console.log(transform.vector([1,2,3])); // [2,6,12]
JS
```

Alternatively run `npm test --prefix packages/math`. The direct source entrypoint
is provisional; no production `@lc/core` or SDK import is being claimed.
Type-check with `tsc -p packages/math/tsconfig.json` using the repository toolchain
(TypeScript 7.0.2 was used). The local config has no DOM or Node type dependencies.

## What the tests prove

Analytic expectations are handwritten: nonuniform scale, shear to catch a
transpose mistake, negative scale/winding/parity, a rotated/translated front
axis, distinct head/root points and three explicit time-sample matrices. There
is no self-generated expected-value roundtrip. Sparse arrays are rejected at all
matrix/vector/tangent/index positions. Triangle regressions cover source and
output collinearity independently, nearby noncollinear controls, and array
accessors or overridden methods. These are CPU mathematical checks, not visual
or physical validation.

A fresh temporary Node consumer copies the actual source, runs real point/vector
operations, verifies window/document are absent, and records its resolution
boundary. Exactly the source module is resolved, with zero package imports. A
negative control prepends a renderer import and must fail that boundary. This
proves **this private source module** is headless, not packaging of the future
core or absence of Node builtins from the test harness itself.

Initial identity-return stub: 27 tests failed before implementation. Historical
transform results and exact hashes at `5dc6b3f029e55ffa74f0482667624d32ab04236c`
remain recorded in `verification.json`.
Root `npm test`, `npm run lint` and `npm run typecheck` were attempted in this
clean checkout but could not start because `tsx`, `eslint` and `tsc` respectively
were not installed there. Scoped type checking uses the cached repository
compiler. Scoped lint against the cached repository ESLint config also passes
with a React-version-detection warning because React is absent from this clean
checkout. No full-suite, browser/GPU, app integration, rendered specimen,
production build or release verification is claimed.
