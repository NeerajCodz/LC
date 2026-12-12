# CORE-003 fixture proposal

Refs #53. Draft while DEC-001 (#56) awaits QA-M0 (#147). Nothing here defines workspace packages, runs in CI, validates production imports or signs off an acceptance criterion.

## Read the matrix

Use each `boundary-cases.json` record as a specification for a future isolated consumer fixture. A negative control should fail for its named reason, not because its fixture cannot resolve its dependencies. Pair negative controls with buildable allowed controls under identical toolchain settings. For ambient DOM, canvas and WebGPU names, exercise both exposed declarations and implementation references; absence of an import statement alone proves nothing. A transitive bridge must be followed after resolution; a type-only edge still counts. For Blender, distinguish an authorized local sidecar from an executable import and a sidecar without rights.

## Before moving sources

These are selected seams from the [frozen snapshot](https://github.com/NeerajCodz/LC/tree/6c3604f3b660f96d1cb708fa9261b44c0e8a78d5), not a complete move manifest. Recheck exact paths, callers, public types and cycles against the actual migration base.

| Frozen path | Proposed owner | Regression to preserve |
| --- | --- | --- |
| `lib/flowers/types.ts` | Core contracts; React props in adapter | Neutral consumer needs no React types |
| `lib/three/noise.ts` | Portable math | Seeded outputs agree before and after move |
| `lib/three/specimenModel.ts` | Neutral model, geometry and physics; Three adapter | Preserve special fields and framing without leaking Three types |
| `tests/geometry.test.ts` | Package + adapter integration coverage | Keep existing assertions during staged extraction |
| `package.json`, `pnpm-lock.yaml`, `tsconfig.json` | Private root wrappers, single root lockfile, shared and per-package TS configs | Port 1607 for dev/start and existing CI entrypoints; root alias not exported |

After prerequisites, verify frozen install and build from clean checkout; exercise root wrappers and inspect real resolved graph, package exports, cycles and a standalone Node consumer without Next. Installed geometry must evaluate offline. Generated or licensed large assets belong in permissioned storage, not this fixture. A successful fixture suite alone does not establish real workspace enforcement. No package publication or asset rights decision is implied.
