# Public-input reproduction verification, 2026-12-10

## Clean public baseline

This origin-only, local candidate starts directly at public #612
`b4fe287079f7e68c0b46d20aff09350c1c73fee9`, whose sole parent is unchanged #604
`160cad2096777bc6b31041a3693b259814c11b2e`. A fresh Git repository fetched that
exact public head and the three public input heads using ordinary read-only Git
transport. No remote was configured, implementation history was imported or
other PR history was merged. Only this directory is part of the tracked delta.

The exact public #609, #610 and #611 commit/subtree IDs, #612 module tree and
runtime blob, and full calyx notice blob are listed in `README.md` and enforced
by `test/public-inputs.mts`. The three dependency directories are restored from
immutable public objects as untracked inputs. No sibling checkout or external
filesystem path is needed. The committed #612 geometry remains unchanged.

The toolchain was installed into this checkout with
`corepack pnpm install --frozen-lockfile --ignore-scripts`: 423 locked packages,
Node 24.22.3, pnpm 10.28.2, Three 0.185.0, TypeScript 6.0.2, native TypeScript
7.0.2 and tsx 4.23.13. No lifecycle scripts ran; package manifests and lockfile
remain byte-exact to #612. Dependency installation is explicit setup, never a
side effect of tests or the materializer.

## Semantic metadata only; numerical code unchanged

Assembly metadata is `assemblyRevision:'mature-support-bodies-v1'` and
`supersedesAssemblyRevision:'mature-transform-only-preview'`. Source identity
remains frozen V1 `6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`.

An external comparison with the previously verified support-body implementation
transpiled both runtime files to CommonJS ES2022 with comments removed. Replacing
only the superseded metadata property/value yielded identical executable text,
SHA-256 `669017630bad5ffdd22e9c44f1bdbf15ab2db265570d7b60d3a610ef9d913c28`.
No geometry, pose, morph, bounds, flag or finite-output arithmetic changed.
The frozen-source oracle callbacks and hashes remain unchanged; its Git reader
now explicitly disables replacement objects and lazy network fetches.

## Fresh bounded results

| Check                                                  | Result                                                                               |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Initial offline setup TDD cases against a stub         | **7/7 failed** before implementation                                                 |
| Assembly source tests, including setup                 | **115/115 passed**                                                                   |
| Combined bounded source regression                     | **269/269 passed**, zero skipped                                                     |
| Special-file-mode negative before guard correction     | **1/1 failed** with missing expected exception                                       |
| Public setup negative/positive cases                   | **10/10 passed**                                                                     |
| Public provenance and full-notice checks               | **4/4 passed**                                                                       |
| Emitted assembly                                       | **40/40** actual-source parity cases; six neutral modules and declarations verified  |
| Emitted unchanged shell/support kernel                 | **90 petal + 10 support** comparisons, seven arrays byte-exact, zero runtime imports |
| Scoped TypeScript, ESLint and Prettier                 | Passed                                                                               |
| Exact public input verification and `git diff --check` | Passed                                                                               |

The combined count is shell/support kernel 108, head layout 32, stem 5, calyx 9
and assembly 115. Assembly includes availability 1, contracts 34, public-input
checks 4, offline setup 10, actual-source oracle/controls 60 and body integration
contracts 6. Tests are restricted to these preview modules, not root suites.

Setup tests use disposable detached worktrees at the public base. They verify
only three exact untracked subtrees are created, refuse existing destinations,
reject each missing/wrong/stripped notice, byte drift, extra files, executable
and special mode drift, symlink destinations and symlink contents, and fail before writing
when exact public objects are unavailable. Every regular mode/path/blob and byte
is checked. Notice bytes additionally include the entire installed Three r185
license verbatim. Setup performs no fetch/install, including lazy Git fetching.

## Preserved CPU evidence and limits

The 40 parity cases are 32 overview combinations of wrapper, output space,
identity/nontrivial outer pose and flags, plus four higher qualities in both
world and head-local space. All 19 source files are SHA-256 checked against
frozen Git objects. The real source Rose and active children run unchanged
ordered layout/frame callbacks, including the priority -2 head update and
attachment copy, on real Three r185 CPU objects.

Actual source calls verify seeds 32/73. Every support body has a real source
Mesh, zero fold and seven distinct buffers byte-checked. Source sepals share
one geometry; three source sprigs allocate three byte-equal leaflet geometries.
No Rose hair children are present. Old instance and geometry prefixes remain
unchanged. Totals are 67/11 all-on, 49/9 without leaves and 48/8 without Stem.
No stale transform-only records remain. Support matrices/vertices use `2e-14`
tolerance; prior petal Float32 witnesses and tolerances remain unchanged.

Thirteen baseline-proven comparator mutations reject wrapper/tilt/order/origin
errors, petal fold clamping, wrong support prototype, omitted body, nonzero
support fold, stale visits, wrong support transform, dormant-target corruption
and initial sprig pose. Additional tests reject ignoring either foliage flag.
An independent XYZ `[3,2,2]` witness rejects stale bounds with the correct new
visit count: minX changes from approximately `-.852` to `-1.079`. Identity-pose
support bodies remain contained; the test accepts unchanged global faces.

Overflow guards remain tested: world scale `1e308` with hidden Stem rejects its
nonfinite axis base; the same head-local case succeeds when representable.
The asymmetric finite `8.25e307` control passes with all 67 bodies, and the
48-case finite-extreme-input invariant requires rejection or entirely finite
derived output. No arbitrary scale cap is added.

## Commands after explicit public setup

```sh
GIT_NO_LAZY_FETCH=1 TSX_DISABLE_CACHE=1 node --import tsx --test \
  packages/geometry/tests/rose-shell-preview/shell.test.ts \
  packages/geometry/tests/rose-shell-preview/support.test.ts \
  packages/species/rose-head-layout-preview/test/*.test.ts \
  packages/species/rose-stem-preview/test/*.test.ts \
  packages/species/rose-calyx-preview/test/*.test.ts \
  packages/species/rose-origin-preview/test/*.test.ts
node node_modules/@typescript/native/bin/tsc -p packages/species/rose-origin-preview/tsconfig.test.json
node node_modules/eslint/bin/eslint.js packages/species/rose-origin-preview
node node_modules/prettier/bin/prettier.cjs --check packages/species/rose-origin-preview
GIT_NO_LAZY_FETCH=1 node --import tsx packages/species/rose-origin-preview/test/verify-emitted.mjs
GIT_NO_LAZY_FETCH=1 node --import tsx packages/geometry/tests/rose-shell-preview/verify-emitted.mjs
node --experimental-strip-types packages/species/rose-origin-preview/test/public-inputs.mts verify
git diff --check
```

The emitted assembly compiles with ES2022 only and runs six allowlisted neutral
modules without Node, DOM, React or Three in the runtime context. The host oracle
provides CPU comparisons. The unchanged kernel check needs `--import tsx` for
its existing TypeScript oracle imports; dependency files are not modified.

## Outstanding gates

The complete #611 notice covers only its stated Three-derived portions, not
all LC or frozen V1 content. No top-level LICENSE exists in pinned #612. Broader
rights, independent review and explicit publication authorization remain
unresolved. This is reproducibility preparation, not a license clearance.

No broad root suite, production build, browser, GPU, Playwright, material,
shading, dynamic/visual/full #78 or release validation was performed. No push,
PR, post, merge, issue closure or publication. #78 and related work remain open.
