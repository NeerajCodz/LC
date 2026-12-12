# Rose calyx support preview

Private renderer-neutral experiment for part of the Rose work in #78 / #75.
It transcribes LC's authored Rose at frozen
`6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`, not a measured botanical asset or
an accepted V2 species contract. No app, workspace, registry, adapter, or public
entry point consumes it.

- **Collar:** The capped 24-segment, 24-side organic tube (602 vertices,
  1,200 triangles), from authored centerline Y values `[-.15, -.04, .025]`
  and radius endpoints `.045 → .075`. Returns caller-owned indexed positions,
  normals, and linear-sRGB vertex colors. It has no UVs or morph buffers and
  uses the identity head-local matrix. Quality does not change the collar.
- **Sepals:** Five head-local placement matrices and a reference to one
  **unresolved** prototype: the V1 `Calyx.tsx` call to
  `createPetalGeometry` with the sepal profile, seed 32, and supplied quality.
  The source's actual arrangement is `T(0,-.045,0) * Ry(2πi/5) * Rx(1.8)`,
  ordinal `i=0…4`. The source initializes an absolute folded target but
  leaves its weight at zero; it does not animate Calyx. This package does
  **not** generate sepal bodies, retain any of their seven source buffers as
  fixtures, or substitute a petal-whorl shell or placeholder.
- **Scope:** Units are authored and uncalibrated; indices here are source
  ordinals, not stable engine IDs. Matrices are binary64, column-major,
  head-local; they exclude the actual head tilt, world transform, stem/root
  offset, and motion. The V1 Calyx exists even with Stem disabled. No stem,
  leaves, full Rose, material program, render, performance, or export is
  implemented or validated here.

## Bounded checks

From the repository root with its pinned development dependencies and the
frozen Git object above available:

```sh
node --import tsx --test packages/species/rose-calyx-preview/test/*.test.ts
pnpm exec tsc --project packages/species/rose-calyx-preview/tsconfig.test.json
pnpm exec eslint packages/species/rose-calyx-preview
node packages/species/rose-calyx-preview/test/verify-emitted.mjs
```

The CPU oracle verifies Git blob IDs before transpiling and running the unchanged
V1 Rose → FlowerPlant → FlowerInteraction → Calyx source and geometry helpers
with real Three r185 groups, meshes, normal/matrix methods, and morph
initialization. The JSX/lifecycle shim omits unrelated organs and materials and
does not schedule any frame; it is not a React or browser test. The collar checks
all four actual buffers and identity placement. All five tiers, bloom 0 and 1,
and Stem enabled and disabled exercise the placement contract. The test checks
the sepal prototype's seven source buffers exist, checks the source profile and
shared mesh, and applies each neutral placement to the **source** base positions
and normals only as a placement proof, not as sepal-geometry parity. Controls
reject reversed X/Y rotation order, nonzero fold, and a stem-gated omission.
The emitted runtime is also loaded without DOM, Three, React, or Node libraries
in its module contexts; its only import is the local neutral collar module.
