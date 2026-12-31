# Isolated Rose shell verification

Run from the repository root after installing the locked dependencies:

```sh
node --import tsx --test packages/geometry/tests/rose-shell-preview/shell.test.ts
node --experimental-vm-modules --import tsx packages/geometry/tests/rose-shell-preview/verify-emitted.mjs
```

The first command runs 120 genuine-oracle comparisons plus a first-shell
regression, a six-vs-42 scope check, and checks for determinism, fresh buffers,
invalid inputs, negative zero and default quality. The second compiles the preview
and its internal geometry dependencies with TypeScript 7, `lib: ["ES2022"]` and
`types: []`. It executes the emitted ES modules in a VM with no Node or DOM
globals supplied. The VM linker only resolves relative imports within the emitted
tree, without Node package resolution or dynamic imports, so Three is available
to the independent oracle but not to the preview. The verifier repeats all 120
oracle comparisons, plus two negative-zero cases, and compiles a consumer of
the emitted declarations, including negative type cases. Temporary emitted files
are removed on success or failure.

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

## Historical verification before consolidation (2026-12-10)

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
