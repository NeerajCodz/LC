# Isolated Rose shell verification

Run from the repository root after installing the locked dependencies:

```sh
node --import tsx --test packages/geometry/tests/rose-shell-preview/*.test.ts
node --import tsx packages/geometry/tests/rose-shell-preview/verify-emitted.mjs
```

The first command runs **108 tests**: the unchanged 95 petal checks (including
90 genuine-oracle cases), plus 10 support oracle cases and 3 support API checks.
The second compiles only the preview with TypeScript 7, `lib: ["ES2022"]`,
`types: []`, then executes it in a VM with no `require`, DOM or Three available.
It reruns all **90 petal + 10 support comparisons**, each against all seven ordered
buffers byte-for-byte, and compiles a consumer of the emitted declarations,
including negative type cases for arbitrary profiles/seed overrides. Temporary
emitted files are removed on success or failure.

## Oracle provenance

These `.ts.txt` files are unmodified source bytes from repository revision
`6c3604f3b660f96d1cb708fa9261b44c0e8a78d5`. The extension keeps them out of normal
project typechecking; `oracle.ts` checks SHA-256, transpiles them with the installed
TypeScript JS API, and resolves only their known original imports. Type imports
are erased. No geometry equations, profile values or expected arrays are replaced
by test doubles. Three version is asserted to be exactly `0.185.0`.

| Fixture                | Original source                            | SHA-256                                                            |
| ---------------------- | ------------------------------------------ | ------------------------------------------------------------------ |
| `geometry.ts.txt`      | `lib/three/geometry.ts`                    | `7a2f746e46b76fc9e53fcb8d8d89b965255452370018cfa611dd48b0ecb191e6` |
| `noise.ts.txt`         | `lib/three/noise.ts`                       | `d5ace314791867e7f82b1cf489d1fad7708a0f7cf8bae09594cdc7d831e92b14` |
| `roseStructure.ts.txt` | `components/flowers/rose/roseStructure.ts` | `b0bebc188406f563933379420922d70a239135805c186786751221a273164e02` |

Tests pass actual source profile objects to the legacy function; the neutral
implementation's private authored profiles are independently compared by their
outputs. Returned legacy geometries are disposed after each case.

### Support-call oracle (no new raw fixture copies)

`support-oracle.ts` uses `git show` to read these exact original objects from the
same frozen revision, checks SHA-256, then parses them with the TypeScript AST.
The repository must have that revision in its local history. Missing history or a
hash mismatch fails explicitly; the test does not fetch or substitute data.

| Original source | SHA-256 |
| --- | --- |
| `components/flowers/Calyx.tsx` | `5101b6be745e195a0392ee7b7a208508dacd136789de8f56332d1476802e8aaa` |
| `components/flowers/LeafSprig.tsx` | `d90ac06f5731a2ff3007d7ae4d728475a771f0b2b63277ff57514d4b35c1ce02` |
| `lib/flowers/foliage.ts` | `8388f049c9af7ec3b9665902fa3ad9b99951bec6b4044d6e81b3a7451a83a45d` |

The AST selection checks the unique named component and body variable, its
`useMemo` arrow callback, the `createPetalGeometry` callee, argument structure and
original `PETAL` spread/quality binding. Leaf profile binding must be the original
`FOLIAGE[type]`. Only the original `FOLIAGE` object and call expressions execute;
React components, material/shader callbacks and other geometry are not executed.
The original expression supplies its own profile fields, conditionals, defaults
and fixed seed. The new runtime's profiles are never used by the oracle. Actual
frozen `PETAL` and `createPetalGeometry` come from the existing hash-checked fixture
loader using **Three 0.185.0**. Each returned geometry is disposed after comparison.

## Private support extension verification (2026-12-10)

Exact authenticated #604 base: `160cad2096777bc6b31041a3693b259814c11b2e`.
Only the two isolated shell-preview directories changed. No remote is configured
in this private checkout and no remote branch, PR, app or workspace is updated.

- Before changes: original **95/95** checks passed.
- Red: **13/13 new support checks failed** because the support wrapper was missing;
  the emitted-runtime check separately failed its missing-export assertion after
  the original 90 comparisons.
- Green: **108/108 focused checks** passed, preserving the original cases.
- Standalone emitted ES2022 VM: **90 petal + 10 support cases**, all seven arrays
  byte-exact, with declaration consumer and negative type cases passing.
- Focused test-source typecheck and scoped ESLint passed. Test-source typecheck
  uses `ESNext`/`Bundler` like the project because the existing oracle uses
  `import.meta`; the isolated emitted kernel remains `NodeNext`/ES2022-only.
- No broad root suites, project-wide build, browser, GPU or Playwright run in this
  extension. Earlier base results below are historical, not a fresh integration
  verification for this extension.

Focused source-typecheck command (no root config changes):

```sh
node node_modules/@typescript/native/bin/tsc --ignoreConfig --noEmit \
  --target ES2022 --module ESNext --moduleResolution Bundler --esModuleInterop \
  --strict --skipLibCheck --types node \
  packages/geometry/tests/rose-shell-preview/shell.test.ts \
  packages/geometry/tests/rose-shell-preview/support.test.ts \
  packages/geometry/tests/rose-shell-preview/support-oracle.ts
node node_modules/eslint/bin/eslint.js \
  packages/geometry/src/rose/legacy-shell-preview \
  packages/geometry/tests/rose-shell-preview
```

## Original base verification (2026-12-10; historical)

Base: `5334a3d40f11d7391186a3b6de82b4c2f92ddcbe`.
Node `24.22.3`; pnpm `10.28.2`; Three `0.185.0`; TypeScript native compiler `7.0.2`;
TypeScript API resolved through the pinned `@typescript/typescript6@6.0.2` alias
(package reports `6.0.2`; underlying JS API reports `6.0.3`).

- Red: initial missing implementation failed the shell assertion; expanded oracle
  and invalid-input tests also failed before implementation.
- Green: **95/95 isolated tests**.
- Emitted standalone runtime: **90/90 comparisons, all seven arrays byte-exact**;
  generated declaration consumer passes.
- Existing `tests/geometry.test.ts`: **6/6** before implementation.
- Project TypeScript check (`node node_modules/@typescript/native/bin/tsc --noEmit
--incremental false`): passed after fixing two new test nullability diagnostics.
- Scoped ESLint on the two owned directories: passed.
- Exact `corepack pnpm test`: blocked before test cases by tsx IPC `listen EPERM`.
  It is not recorded as a passing run.
- Alternate `node --import tsx --test tests/*.test.ts`: **906/906 passed**
  (156 seconds). This is distinct from the blocked exact command.

No browser, GPU, Playwright, visual, calibrated-unit, full-plant, placement,
production or V2-acceptance verification is claimed. The normal root test script
only selects `tests/*.test.ts`; these isolated checks must currently be run with
the explicit commands above. Root configuration and CI are unchanged.
